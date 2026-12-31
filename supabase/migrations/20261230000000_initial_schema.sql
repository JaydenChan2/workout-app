-- Workout app schema + 7 splits to pick from
-- Run once in the Supabase SQL editor on a fresh project.
-- All weights are in lb. For assisted pull-ups, log assistance as a negative
-- number (-40 = 40 lb of help), so "add weight" still means "harder".

-- ---------- Tables ----------

create table public.crews (
  id uuid primary key default gen_random_uuid(),
  name text not null
);

create table public.splits (
  id int generated always as identity primary key,
  slug text not null unique,
  name text not null,
  description text not null,
  min_days int not null check (min_days between 1 and 7),
  max_days int not null check (max_days between 1 and 7),
  check (max_days >= min_days)
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'New lifter',
  crew_id uuid references public.crews (id) on delete set null,
  active_split_id int references public.splits (id) on delete set null,
  protein_target_g int check (protein_target_g between 30 and 400),
  created_at timestamptz not null default now()
);

create table public.exercises (
  id int generated always as identity primary key,
  slug text not null unique,
  name text not null,
  muscle_group text not null,
  swap_group text not null,              -- same group = good swap if it's taken
  aliases text[] not null default '{}',  -- nicknames for typed/voice logging
  weight_step_lb numeric(4,1) not null default 5
);

create table public.split_days (
  id int generated always as identity primary key,
  split_id int not null references public.splits (id) on delete cascade,
  position int not null,
  name text not null,
  is_optional boolean not null default false,
  unique (split_id, position)
);

create table public.planned_exercises (
  id int generated always as identity primary key,
  split_day_id int not null references public.split_days (id) on delete cascade,
  exercise_id int not null references public.exercises (id),
  position int not null,
  sets int not null check (sets between 1 and 10),
  rep_min int not null check (rep_min > 0),
  rep_max int not null,
  rest_seconds int not null default 120,
  check (rep_max >= rep_min),
  unique (split_day_id, position)
);

-- Workout and set ids can be generated on the phone, so offline sets
-- can be re-sent safely with an upsert.
create table public.workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  split_day_id int references public.split_days (id) on delete set null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (id, user_id)
);

-- Separate from workouts so your friend can't see your check-ins or pain notes.
create table public.workout_checkins (
  workout_id uuid primary key,
  user_id uuid not null default auth.uid(),
  sleep int check (sleep between 1 and 5),           -- 1 bad, 5 great
  soreness int check (soreness between 1 and 5),     -- 1 fresh, 5 wrecked
  session_effort int check (session_effort between 1 and 10),
  pain_note text,
  foreign key (workout_id, user_id)
    references public.workouts (id, user_id) on delete cascade
);

create table public.set_logs (
  id uuid primary key default gen_random_uuid(),
  workout_id uuid not null,
  user_id uuid not null default auth.uid(),
  exercise_id int not null references public.exercises (id),
  set_number int not null check (set_number > 0),
  weight_lb numeric(6,1) not null check (weight_lb between -300 and 2000),
  reps int not null check (reps between 0 and 200),
  rir int check (rir between 0 and 4),               -- 4 means "4+", null = skipped
  source text not null default 'manual' check (source in ('manual', 'text', 'voice')),
  note text,
  logged_at timestamptz not null default now(),
  foreign key (workout_id, user_id)
    references public.workouts (id, user_id) on delete cascade
);

create table public.bodyweight_logs (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  logged_on date not null default current_date,
  weight_lb numeric(5,1) not null check (weight_lb between 50 and 1000),
  primary key (user_id, logged_on)
);

create table public.protein_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  logged_on date not null default current_date,
  meal text,
  protein_g int not null check (protein_g between 0 and 500)
);

create table public.ai_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  week_start date not null,
  review jsonb not null,
  created_at timestamptz not null default now(),
  unique (user_id, week_start)
);

create index on public.workouts (user_id, started_at desc);
create index on public.set_logs (user_id, exercise_id, logged_at desc);
create index on public.set_logs (workout_id);
create index on public.protein_logs (user_id, logged_on);

-- ---------- Auto-create a profile on signup ----------

create schema if not exists private;
grant usage on schema private to authenticated;

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, active_split_id)
  values (new.id, (select id from public.splits where slug = 'upper-lower'));
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------- Security: you edit your stuff, your crew can see your lifts ----------

create function private.can_view(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select target = auth.uid() or exists (
    select 1 from public.profiles me
    join public.profiles them on them.crew_id = me.crew_id
    where me.id = auth.uid() and them.id = target
  );
$$;
revoke all on function private.can_view(uuid) from public;
grant execute on function private.can_view(uuid) to authenticated;

alter table public.crews enable row level security;
alter table public.profiles enable row level security;
alter table public.exercises enable row level security;
alter table public.splits enable row level security;
alter table public.split_days enable row level security;
alter table public.planned_exercises enable row level security;
alter table public.workouts enable row level security;
alter table public.workout_checkins enable row level security;
alter table public.set_logs enable row level security;
alter table public.bodyweight_logs enable row level security;
alter table public.protein_logs enable row level security;
alter table public.ai_reviews enable row level security;

revoke all on all tables in schema public from anon, authenticated;
grant select on public.exercises, public.splits, public.split_days, public.planned_exercises,
  public.profiles to authenticated;
-- crew_id is left out on purpose so nobody can add themselves to your crew.
grant update (display_name, protein_target_g, active_split_id) on public.profiles to authenticated;
grant select, insert, update, delete on public.workouts, public.workout_checkins,
  public.set_logs, public.bodyweight_logs, public.protein_logs, public.ai_reviews
  to authenticated;

create policy "read exercises" on public.exercises for select to authenticated using (true);
create policy "read splits" on public.splits for select to authenticated using (true);
create policy "read split days" on public.split_days for select to authenticated using (true);
create policy "read plan" on public.planned_exercises for select to authenticated using (true);

create policy "view crew profiles" on public.profiles
  for select to authenticated using (private.can_view(id));
create policy "edit own profile" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy "own workouts" on public.workouts
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "view crew workouts" on public.workouts
  for select to authenticated using (private.can_view(user_id));
create policy "own sets" on public.set_logs
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "view crew sets" on public.set_logs
  for select to authenticated using (private.can_view(user_id));

create policy "own checkins" on public.workout_checkins
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own bodyweight" on public.bodyweight_logs
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own protein" on public.protein_logs
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own reviews" on public.ai_reviews
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- Exercises ----------

insert into public.exercises (slug, name, muscle_group, swap_group, aliases, weight_step_lb) values
  ('bench-press', 'Barbell Bench Press', 'chest', 'chest-press', '{bench,"flat bench"}', 5),
  ('incline-db-press', 'Incline Dumbbell Press', 'chest', 'chest-press', '{"incline press","incline dumbbells"}', 5),
  ('machine-chest-press', 'Machine Chest Press', 'chest', 'chest-press', '{"chest press"}', 5),
  ('pec-deck', 'Pec Deck', 'chest', 'chest-fly', '{"chest fly","machine fly"}', 5),
  ('cable-fly', 'Cable Fly', 'chest', 'chest-fly', '{"cable flies"}', 5),
  ('chest-supported-row', 'Chest-Supported Row', 'back', 'row', '{"supported row","t-bar row"}', 5),
  ('seated-cable-row', 'Seated Cable Row', 'back', 'row', '{"cable row","seated row"}', 5),
  ('one-arm-db-row', 'One-Arm Dumbbell Row', 'back', 'row', '{"dumbbell row","db row"}', 5),
  ('lat-pulldown', 'Lat Pulldown', 'back', 'vertical-pull', '{pulldown,pulldowns,lats}', 5),
  ('pull-up', 'Pull-Up (or Assisted)', 'back', 'vertical-pull', '{pullups,"pull ups","assisted pullups"}', 5),
  ('db-shoulder-press', 'Dumbbell Shoulder Press', 'shoulders', 'shoulder-press', '{"shoulder press","overhead press"}', 5),
  ('machine-shoulder-press', 'Machine Shoulder Press', 'shoulders', 'shoulder-press', '{}', 5),
  ('db-lateral-raise', 'Dumbbell Lateral Raise', 'shoulders', 'side-delt', '{"lat raise","lateral raises","side raises"}', 2.5),
  ('cable-lateral-raise', 'Cable Lateral Raise', 'shoulders', 'side-delt', '{}', 2.5),
  ('reverse-pec-deck', 'Reverse Pec Deck', 'shoulders', 'rear-delt', '{"rear delt fly","rear delts"}', 5),
  ('face-pull', 'Face Pull', 'shoulders', 'rear-delt', '{"face pulls"}', 5),
  ('db-curl', 'Dumbbell Curl', 'biceps', 'curl', '{curls,"bicep curls"}', 2.5),
  ('incline-db-curl', 'Incline Dumbbell Curl', 'biceps', 'curl', '{"incline curls"}', 2.5),
  ('cable-curl', 'Cable Curl', 'biceps', 'curl', '{}', 5),
  ('triceps-pushdown', 'Triceps Pushdown', 'triceps', 'triceps', '{pushdowns,"tricep pushdown"}', 5),
  ('overhead-triceps-extension', 'Overhead Cable Triceps Extension', 'triceps', 'triceps', '{"overhead extension","overhead tris"}', 5),
  ('back-squat', 'Barbell Back Squat', 'quads', 'squat', '{squat,squats}', 5),
  ('hack-squat', 'Hack Squat', 'quads', 'squat', '{hack}', 10),
  ('leg-press', 'Leg Press', 'quads', 'squat', '{}', 10),
  ('leg-extension', 'Leg Extension', 'quads', 'quad-isolation', '{"leg extensions"}', 5),
  ('romanian-deadlift', 'Romanian Deadlift', 'hamstrings', 'hinge', '{rdl,rdls}', 5),
  ('db-romanian-deadlift', 'Dumbbell Romanian Deadlift', 'hamstrings', 'hinge', '{"dumbbell rdl"}', 5),
  ('leg-curl', 'Leg Curl', 'hamstrings', 'leg-curl', '{"hamstring curl","seated leg curl","lying leg curl"}', 5),
  ('hip-thrust', 'Hip Thrust', 'glutes', 'glute', '{"hip thrusts"}', 10),
  ('glute-bridge-machine', 'Glute Bridge Machine', 'glutes', 'glute', '{"glute bridge"}', 10),
  ('calf-raise', 'Calf Raise', 'calves', 'calves', '{calves,"calf raises"}', 5),
  ('cable-crunch', 'Cable Crunch', 'abs', 'abs', '{abs,crunches}', 5),
  ('hanging-knee-raise', 'Hanging Knee Raise', 'abs', 'abs', '{"knee raises","leg raises"}', 2.5);

-- ---------- Splits ----------

insert into public.splits (slug, name, description, min_days, max_days) values
  ('upper-lower', 'Upper/Lower', 'Every muscle twice a week. Best default for 4 to 5 days.', 4, 5),
  ('ul-ppl', 'Upper/Lower + Push/Pull/Legs', 'Five different days, still hits everything twice.', 5, 5),
  ('ppl', 'Push/Pull/Legs', 'Each day twice a week. Only pick this if you can really do 6 days.', 6, 6),
  ('arnold', 'Arnold Split', 'Chest with back, shoulders with arms, then legs. Twice a week each.', 6, 6),
  ('body-part', 'Body Part Split', 'One main muscle a day. Fun, but most muscles only get hit once a week.', 5, 5),
  ('full-body-3', 'Full Body', 'Everything, three times a week. Great for beginners or busy terms.', 3, 3),
  ('busy-week', 'Busy Week', 'Two full body days to hold onto your gains during exams.', 2, 2);

insert into public.split_days (split_id, position, name, is_optional)
select s.id, d.pos, d.name, d.optional
from (values
  ('upper-lower', 1, 'Upper A', false),
  ('upper-lower', 2, 'Lower A', false),
  ('upper-lower', 3, 'Upper B', false),
  ('upper-lower', 4, 'Lower B', false),
  ('upper-lower', 5, 'Arms + Shoulders', true),
  ('ul-ppl', 1, 'Upper', false),
  ('ul-ppl', 2, 'Lower', false),
  ('ul-ppl', 3, 'Push', false),
  ('ul-ppl', 4, 'Pull', false),
  ('ul-ppl', 5, 'Legs', false),
  ('ppl', 1, 'Push A', false),
  ('ppl', 2, 'Pull A', false),
  ('ppl', 3, 'Legs A', false),
  ('ppl', 4, 'Push B', false),
  ('ppl', 5, 'Pull B', false),
  ('ppl', 6, 'Legs B', false),
  ('arnold', 1, 'Chest + Back A', false),
  ('arnold', 2, 'Shoulders + Arms A', false),
  ('arnold', 3, 'Legs A', false),
  ('arnold', 4, 'Chest + Back B', false),
  ('arnold', 5, 'Shoulders + Arms B', false),
  ('arnold', 6, 'Legs B', false),
  ('body-part', 1, 'Chest', false),
  ('body-part', 2, 'Back', false),
  ('body-part', 3, 'Legs', false),
  ('body-part', 4, 'Shoulders + Abs', false),
  ('body-part', 5, 'Arms', false),
  ('full-body-3', 1, 'Full Body A', false),
  ('full-body-3', 2, 'Full Body B', false),
  ('full-body-3', 3, 'Full Body C', false),
  ('busy-week', 1, 'Busy A', false),
  ('busy-week', 2, 'Busy B', false)
) as d(split, pos, name, optional)
join public.splits s on s.slug = d.split;

-- split, day, order, exercise, sets, min reps, max reps, rest seconds
insert into public.planned_exercises
  (split_day_id, exercise_id, position, sets, rep_min, rep_max, rest_seconds)
select d.id, e.id, p.pos, p.sets, p.rmin, p.rmax, p.rest
from (values
  ('upper-lower', 1, 1, 'bench-press', 3, 5, 8, 180),
  ('upper-lower', 1, 2, 'chest-supported-row', 3, 8, 10, 120),
  ('upper-lower', 1, 3, 'incline-db-press', 3, 8, 12, 120),
  ('upper-lower', 1, 4, 'lat-pulldown', 3, 8, 12, 120),
  ('upper-lower', 1, 5, 'db-lateral-raise', 3, 12, 20, 60),
  ('upper-lower', 1, 6, 'triceps-pushdown', 2, 10, 15, 60),
  ('upper-lower', 1, 7, 'db-curl', 2, 10, 15, 60),
  ('upper-lower', 2, 1, 'back-squat', 3, 5, 8, 180),
  ('upper-lower', 2, 2, 'romanian-deadlift', 3, 8, 10, 150),
  ('upper-lower', 2, 3, 'leg-press', 2, 10, 15, 120),
  ('upper-lower', 2, 4, 'leg-curl', 3, 10, 15, 90),
  ('upper-lower', 2, 5, 'calf-raise', 3, 10, 15, 60),
  ('upper-lower', 2, 6, 'cable-crunch', 3, 10, 15, 60),
  ('upper-lower', 3, 1, 'pull-up', 3, 6, 10, 150),
  ('upper-lower', 3, 2, 'db-shoulder-press', 3, 6, 10, 150),
  ('upper-lower', 3, 3, 'seated-cable-row', 3, 8, 12, 120),
  ('upper-lower', 3, 4, 'machine-chest-press', 3, 8, 12, 120),
  ('upper-lower', 3, 5, 'cable-lateral-raise', 3, 12, 20, 60),
  ('upper-lower', 3, 6, 'reverse-pec-deck', 3, 12, 20, 60),
  ('upper-lower', 3, 7, 'incline-db-curl', 2, 10, 15, 60),
  ('upper-lower', 3, 8, 'overhead-triceps-extension', 2, 10, 15, 60),
  ('upper-lower', 4, 1, 'hack-squat', 3, 8, 12, 150),
  ('upper-lower', 4, 2, 'hip-thrust', 3, 8, 12, 120),
  ('upper-lower', 4, 3, 'leg-curl', 3, 10, 15, 90),
  ('upper-lower', 4, 4, 'leg-extension', 2, 12, 15, 60),
  ('upper-lower', 4, 5, 'calf-raise', 3, 10, 15, 60),
  ('upper-lower', 4, 6, 'hanging-knee-raise', 3, 8, 15, 60),
  ('upper-lower', 5, 1, 'cable-lateral-raise', 3, 12, 20, 60),
  ('upper-lower', 5, 2, 'pec-deck', 3, 10, 15, 60),
  ('upper-lower', 5, 3, 'cable-curl', 3, 10, 15, 60),
  ('upper-lower', 5, 4, 'triceps-pushdown', 3, 10, 15, 60),
  ('upper-lower', 5, 5, 'face-pull', 3, 12, 20, 60),
  ('ul-ppl', 1, 1, 'bench-press', 3, 5, 8, 180),
  ('ul-ppl', 1, 2, 'chest-supported-row', 3, 8, 10, 120),
  ('ul-ppl', 1, 3, 'db-shoulder-press', 3, 6, 10, 150),
  ('ul-ppl', 1, 4, 'lat-pulldown', 3, 8, 12, 120),
  ('ul-ppl', 1, 5, 'db-lateral-raise', 3, 12, 20, 60),
  ('ul-ppl', 1, 6, 'db-curl', 2, 10, 15, 60),
  ('ul-ppl', 1, 7, 'triceps-pushdown', 2, 10, 15, 60),
  ('ul-ppl', 2, 1, 'back-squat', 3, 5, 8, 180),
  ('ul-ppl', 2, 2, 'romanian-deadlift', 3, 8, 10, 150),
  ('ul-ppl', 2, 3, 'leg-extension', 2, 12, 15, 60),
  ('ul-ppl', 2, 4, 'leg-curl', 2, 10, 15, 90),
  ('ul-ppl', 2, 5, 'calf-raise', 3, 10, 15, 60),
  ('ul-ppl', 2, 6, 'cable-crunch', 3, 10, 15, 60),
  ('ul-ppl', 3, 1, 'incline-db-press', 3, 8, 12, 120),
  ('ul-ppl', 3, 2, 'machine-chest-press', 3, 8, 12, 120),
  ('ul-ppl', 3, 3, 'pec-deck', 2, 10, 15, 60),
  ('ul-ppl', 3, 4, 'cable-lateral-raise', 3, 12, 20, 60),
  ('ul-ppl', 3, 5, 'overhead-triceps-extension', 3, 10, 15, 60),
  ('ul-ppl', 4, 1, 'pull-up', 3, 6, 10, 150),
  ('ul-ppl', 4, 2, 'seated-cable-row', 3, 8, 12, 120),
  ('ul-ppl', 4, 3, 'one-arm-db-row', 2, 8, 12, 120),
  ('ul-ppl', 4, 4, 'reverse-pec-deck', 3, 12, 20, 60),
  ('ul-ppl', 4, 5, 'incline-db-curl', 3, 10, 15, 60),
  ('ul-ppl', 5, 1, 'hack-squat', 3, 8, 12, 150),
  ('ul-ppl', 5, 2, 'hip-thrust', 3, 8, 12, 120),
  ('ul-ppl', 5, 3, 'leg-press', 2, 10, 15, 120),
  ('ul-ppl', 5, 4, 'leg-curl', 3, 10, 15, 90),
  ('ul-ppl', 5, 5, 'calf-raise', 3, 10, 15, 60),
  ('ul-ppl', 5, 6, 'hanging-knee-raise', 3, 8, 15, 60),
  ('ppl', 1, 1, 'bench-press', 3, 5, 8, 180),
  ('ppl', 1, 2, 'db-shoulder-press', 3, 6, 10, 150),
  ('ppl', 1, 3, 'pec-deck', 2, 10, 15, 60),
  ('ppl', 1, 4, 'db-lateral-raise', 3, 12, 20, 60),
  ('ppl', 1, 5, 'triceps-pushdown', 3, 10, 15, 60),
  ('ppl', 2, 1, 'pull-up', 3, 6, 10, 150),
  ('ppl', 2, 2, 'chest-supported-row', 3, 8, 10, 120),
  ('ppl', 2, 3, 'face-pull', 3, 12, 20, 60),
  ('ppl', 2, 4, 'db-curl', 3, 10, 15, 60),
  ('ppl', 3, 1, 'back-squat', 3, 5, 8, 180),
  ('ppl', 3, 2, 'romanian-deadlift', 3, 8, 10, 150),
  ('ppl', 3, 3, 'leg-extension', 2, 12, 15, 60),
  ('ppl', 3, 4, 'calf-raise', 3, 10, 15, 60),
  ('ppl', 3, 5, 'cable-crunch', 3, 10, 15, 60),
  ('ppl', 4, 1, 'incline-db-press', 3, 8, 12, 120),
  ('ppl', 4, 2, 'machine-chest-press', 3, 8, 12, 120),
  ('ppl', 4, 3, 'cable-lateral-raise', 3, 12, 20, 60),
  ('ppl', 4, 4, 'overhead-triceps-extension', 3, 10, 15, 60),
  ('ppl', 5, 1, 'lat-pulldown', 3, 8, 12, 120),
  ('ppl', 5, 2, 'seated-cable-row', 3, 8, 12, 120),
  ('ppl', 5, 3, 'reverse-pec-deck', 3, 12, 20, 60),
  ('ppl', 5, 4, 'incline-db-curl', 3, 10, 15, 60),
  ('ppl', 6, 1, 'hack-squat', 3, 8, 12, 150),
  ('ppl', 6, 2, 'hip-thrust', 3, 8, 12, 120),
  ('ppl', 6, 3, 'leg-press', 2, 10, 15, 120),
  ('ppl', 6, 4, 'leg-curl', 4, 10, 15, 90),
  ('ppl', 6, 5, 'calf-raise', 3, 10, 15, 60),
  ('ppl', 6, 6, 'hanging-knee-raise', 3, 8, 15, 60),
  ('arnold', 1, 1, 'bench-press', 3, 5, 8, 180),
  ('arnold', 1, 2, 'chest-supported-row', 3, 8, 10, 120),
  ('arnold', 1, 3, 'incline-db-press', 3, 8, 12, 120),
  ('arnold', 1, 4, 'lat-pulldown', 3, 8, 12, 120),
  ('arnold', 2, 1, 'db-shoulder-press', 3, 6, 10, 150),
  ('arnold', 2, 2, 'db-lateral-raise', 3, 12, 20, 60),
  ('arnold', 2, 3, 'reverse-pec-deck', 3, 12, 20, 60),
  ('arnold', 2, 4, 'db-curl', 3, 10, 15, 60),
  ('arnold', 2, 5, 'triceps-pushdown', 3, 10, 15, 60),
  ('arnold', 3, 1, 'back-squat', 3, 5, 8, 180),
  ('arnold', 3, 2, 'romanian-deadlift', 3, 8, 10, 150),
  ('arnold', 3, 3, 'leg-extension', 2, 12, 15, 60),
  ('arnold', 3, 4, 'calf-raise', 3, 10, 15, 60),
  ('arnold', 3, 5, 'cable-crunch', 3, 10, 15, 60),
  ('arnold', 4, 1, 'machine-chest-press', 3, 8, 12, 120),
  ('arnold', 4, 2, 'pull-up', 3, 6, 10, 150),
  ('arnold', 4, 3, 'cable-fly', 3, 10, 15, 60),
  ('arnold', 4, 4, 'seated-cable-row', 3, 8, 12, 120),
  ('arnold', 5, 1, 'machine-shoulder-press', 3, 8, 12, 120),
  ('arnold', 5, 2, 'cable-lateral-raise', 3, 12, 20, 60),
  ('arnold', 5, 3, 'face-pull', 3, 12, 20, 60),
  ('arnold', 5, 4, 'cable-curl', 3, 10, 15, 60),
  ('arnold', 5, 5, 'overhead-triceps-extension', 3, 10, 15, 60),
  ('arnold', 6, 1, 'hack-squat', 3, 8, 12, 150),
  ('arnold', 6, 2, 'hip-thrust', 3, 8, 12, 120),
  ('arnold', 6, 3, 'leg-press', 2, 10, 15, 120),
  ('arnold', 6, 4, 'leg-curl', 4, 10, 15, 90),
  ('arnold', 6, 5, 'calf-raise', 3, 10, 15, 60),
  ('arnold', 6, 6, 'hanging-knee-raise', 3, 8, 15, 60),
  ('body-part', 1, 1, 'bench-press', 4, 5, 8, 180),
  ('body-part', 1, 2, 'incline-db-press', 3, 8, 12, 120),
  ('body-part', 1, 3, 'machine-chest-press', 3, 8, 12, 120),
  ('body-part', 1, 4, 'cable-fly', 2, 10, 15, 60),
  ('body-part', 2, 1, 'pull-up', 3, 6, 10, 150),
  ('body-part', 2, 2, 'chest-supported-row', 3, 8, 10, 120),
  ('body-part', 2, 3, 'lat-pulldown', 3, 8, 12, 120),
  ('body-part', 2, 4, 'seated-cable-row', 3, 8, 12, 120),
  ('body-part', 3, 1, 'back-squat', 4, 5, 8, 180),
  ('body-part', 3, 2, 'romanian-deadlift', 4, 8, 10, 150),
  ('body-part', 3, 3, 'leg-press', 3, 10, 15, 120),
  ('body-part', 3, 4, 'leg-curl', 4, 10, 15, 90),
  ('body-part', 3, 5, 'leg-extension', 3, 12, 15, 60),
  ('body-part', 3, 6, 'calf-raise', 4, 10, 15, 60),
  ('body-part', 4, 1, 'db-shoulder-press', 4, 6, 10, 150),
  ('body-part', 4, 2, 'db-lateral-raise', 3, 12, 20, 60),
  ('body-part', 4, 3, 'cable-lateral-raise', 3, 12, 20, 60),
  ('body-part', 4, 4, 'reverse-pec-deck', 4, 12, 20, 60),
  ('body-part', 4, 5, 'cable-crunch', 3, 10, 15, 60),
  ('body-part', 4, 6, 'hanging-knee-raise', 3, 8, 15, 60),
  ('body-part', 5, 1, 'cable-curl', 4, 10, 15, 60),
  ('body-part', 5, 2, 'triceps-pushdown', 4, 10, 15, 60),
  ('body-part', 5, 3, 'incline-db-curl', 3, 10, 15, 60),
  ('body-part', 5, 4, 'overhead-triceps-extension', 3, 10, 15, 60),
  ('full-body-3', 1, 1, 'back-squat', 3, 5, 8, 180),
  ('full-body-3', 1, 2, 'bench-press', 3, 5, 8, 180),
  ('full-body-3', 1, 3, 'chest-supported-row', 3, 8, 10, 120),
  ('full-body-3', 1, 4, 'leg-curl', 3, 10, 15, 90),
  ('full-body-3', 1, 5, 'db-lateral-raise', 3, 12, 20, 60),
  ('full-body-3', 1, 6, 'db-curl', 2, 10, 15, 60),
  ('full-body-3', 2, 1, 'romanian-deadlift', 3, 8, 10, 150),
  ('full-body-3', 2, 2, 'db-shoulder-press', 3, 6, 10, 150),
  ('full-body-3', 2, 3, 'lat-pulldown', 3, 8, 12, 120),
  ('full-body-3', 2, 4, 'leg-press', 3, 10, 15, 120),
  ('full-body-3', 2, 5, 'triceps-pushdown', 3, 10, 15, 60),
  ('full-body-3', 2, 6, 'cable-crunch', 3, 10, 15, 60),
  ('full-body-3', 3, 1, 'hack-squat', 3, 8, 12, 150),
  ('full-body-3', 3, 2, 'incline-db-press', 3, 8, 12, 120),
  ('full-body-3', 3, 3, 'seated-cable-row', 3, 8, 12, 120),
  ('full-body-3', 3, 4, 'pec-deck', 2, 10, 15, 60),
  ('full-body-3', 3, 5, 'leg-curl', 2, 10, 15, 90),
  ('full-body-3', 3, 6, 'cable-lateral-raise', 3, 12, 20, 60),
  ('full-body-3', 3, 7, 'calf-raise', 3, 10, 15, 60),
  ('busy-week', 1, 1, 'back-squat', 3, 5, 8, 180),
  ('busy-week', 1, 2, 'bench-press', 3, 5, 8, 180),
  ('busy-week', 1, 3, 'lat-pulldown', 3, 8, 12, 120),
  ('busy-week', 1, 4, 'leg-curl', 2, 10, 15, 90),
  ('busy-week', 1, 5, 'db-lateral-raise', 2, 12, 20, 60),
  ('busy-week', 2, 1, 'romanian-deadlift', 3, 8, 10, 150),
  ('busy-week', 2, 2, 'incline-db-press', 3, 8, 12, 120),
  ('busy-week', 2, 3, 'seated-cable-row', 3, 8, 12, 120),
  ('busy-week', 2, 4, 'leg-press', 3, 10, 15, 120),
  ('busy-week', 2, 5, 'db-curl', 2, 10, 15, 60),
  ('busy-week', 2, 6, 'triceps-pushdown', 2, 10, 15, 60)
) as p(split, day, pos, slug, sets, rmin, rmax, rest)
join public.splits s on s.slug = p.split
join public.split_days d on d.split_id = s.id and d.position = p.day
join public.exercises e on e.slug = p.slug;

-- ---------- After you've BOTH signed up, run this separately ----------
-- It puts everyone who has an account in one crew, so check
-- Authentication > Users first and make sure it's only you two.
--
-- with c as (insert into public.crews (name) values ('Gym crew') returning id)
-- update public.profiles set crew_id = (select id from c);
--
-- Then turn off new signups in the Supabase auth settings.
