-- Two additions. Nothing that exists is removed.
--
-- 1. Crew codes. Until now, linking two accounts meant running SQL here by hand. Now one person gets
--    a code in the app and the other types it in.
--    crew_id still can't be written from the app. These functions are the only way to change it, and
--    they only ever change it for the person calling them.
-- 2. More exercises. Most had one free alternative for a swap, and calf raises had none.

-- ---------- Crew codes ----------

alter table public.crews add column join_code text unique;

-- 8 characters, about a trillion combinations. Leaves out 0, 1, I and O, which are easy to mix up.
create function private.new_join_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  letters constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  -- A random UUID comes from a secure source. Bytes 6 and 8 are partly fixed, so they're skipped.
  bytes constant bytea := uuid_send(gen_random_uuid());
  code text := '';
  i int;
begin
  foreach i in array array[0, 1, 2, 3, 4, 5, 9, 10] loop
    code := code || substr(letters, 1 + get_byte(bytes, i) % 32, 1);
  end loop;
  return code;
end $$;
revoke all on function private.new_join_code() from public;

-- The code to send a friend. Makes a crew first if you don't have one.
create function public.crew_code() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  me constant uuid := auth.uid();
  my_crew uuid;
  code text;
begin
  -- Locks your row, so two quick taps can't make two crews.
  select crew_id into my_crew from public.profiles where id = me for update;
  if not found then
    raise exception 'no profile';
  end if;
  if my_crew is null then
    insert into public.crews (name, join_code)
      values ('Gym crew', private.new_join_code())
      returning id, join_code into my_crew, code;
    update public.profiles set crew_id = my_crew where id = me;
    return code;
  end if;
  update public.crews
    set join_code = coalesce(join_code, private.new_join_code())
    where id = my_crew
    returning join_code into code;
  return code;
end $$;

-- Returns 'joined', 'not_found', 'same_crew' or 'in_a_crew'.
create function public.join_crew(code text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  me constant uuid := auth.uid();
  my_crew uuid;
  new_crew uuid;
begin
  select crew_id into my_crew from public.profiles where id = me for update;
  if not found then
    raise exception 'no profile';
  end if;
  select id into new_crew from public.crews
    where join_code = upper(regexp_replace(code, '[^A-Za-z0-9]', '', 'g'))
    for update;
  if new_crew is null then
    return 'not_found';
  end if;
  if new_crew = my_crew then
    return 'same_crew';
  end if;
  -- Being alone in a crew just means you tapped Invite too, so that one is dropped.
  if exists (select 1 from public.profiles where crew_id = my_crew and id <> me) then
    return 'in_a_crew';
  end if;
  update public.profiles set crew_id = new_crew where id = me;
  delete from public.crews where id = my_crew;
  -- Each code works once, so an old message can't let someone else in later.
  update public.crews set join_code = private.new_join_code() where id = new_crew;
  return 'joined';
end $$;

-- Stops sharing in both directions straight away.
create function public.leave_crew() returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  me constant uuid := auth.uid();
  my_crew uuid;
begin
  select crew_id into my_crew from public.profiles where id = me for update;
  if my_crew is null then
    return;
  end if;
  update public.profiles set crew_id = null where id = me;
  delete from public.crews c
    where c.id = my_crew and not exists (select 1 from public.profiles where crew_id = my_crew);
end $$;

-- Supabase lets everyone run new functions by default, including signed-out visitors.
revoke all on function public.crew_code(), public.join_crew(text), public.leave_crew()
  from public, anon;
grant execute on function public.crew_code(), public.join_crew(text), public.leave_crew()
  to authenticated;

-- ---------- More exercises ----------

-- Keeps these short names going straight to the usual exercise, now that others share the words.
update public.exercises set aliases = aliases || '{"bench press"}' where slug = 'bench-press';
update public.exercises set aliases = aliases || '{calf}' where slug = 'calf-raise';
update public.exercises set aliases = aliases || '{crunch}' where slug = 'cable-crunch';

insert into public.exercises (slug, name, muscle_group, swap_group, aliases, weight_step_lb) values
  ('db-bench-press', 'Dumbbell Bench Press', 'chest', 'chest-press', '{"dumbbell bench","flat dumbbell press"}', 5),
  ('smith-incline-press', 'Smith Machine Incline Press', 'chest', 'chest-press', '{"smith incline","incline smith press"}', 5),
  ('machine-row', 'Machine Row', 'back', 'row', '{"hammer strength row"}', 5),
  ('close-grip-pulldown', 'Close-Grip Pulldown', 'back', 'vertical-pull', '{"neutral grip pulldown"}', 5),
  ('straight-arm-pulldown', 'Straight-Arm Pulldown', 'back', 'vertical-pull', '{"lat pushdown"}', 5),
  ('smith-shoulder-press', 'Smith Machine Shoulder Press', 'shoulders', 'shoulder-press', '{"smith overhead press"}', 5),
  ('arnold-press', 'Arnold Press', 'shoulders', 'shoulder-press', '{arnolds}', 5),
  ('machine-lateral-raise', 'Machine Lateral Raise', 'shoulders', 'side-delt', '{}', 5),
  ('seated-db-lateral-raise', 'Seated Dumbbell Lateral Raise', 'shoulders', 'side-delt', '{"seated lateral raise"}', 2.5),
  ('cable-upright-row', 'Cable Upright Row', 'shoulders', 'side-delt', '{"upright row"}', 5),
  ('db-reverse-fly', 'Dumbbell Reverse Fly', 'shoulders', 'rear-delt', '{"bent over fly","reverse fly"}', 2.5),
  ('cable-rear-delt-fly', 'Cable Rear Delt Fly', 'shoulders', 'rear-delt', '{"cable reverse fly"}', 2.5),
  ('hammer-curl', 'Hammer Curl', 'biceps', 'curl', '{hammers}', 2.5),
  ('preacher-curl', 'Preacher Curl', 'biceps', 'curl', '{preachers}', 5),
  ('triceps-dip-machine', 'Triceps Dip Machine', 'triceps', 'triceps', '{"dip machine","machine dip"}', 5),
  ('db-skull-crusher', 'Dumbbell Skull Crusher', 'triceps', 'triceps', '{"skull crushers",skullcrushers}', 2.5),
  ('one-arm-pushdown', 'One-Arm Cable Pushdown', 'triceps', 'triceps', '{"single arm pushdown"}', 2.5),
  ('smith-squat', 'Smith Machine Squat', 'quads', 'squat', '{"smith squat"}', 5),
  ('bulgarian-split-squat', 'Bulgarian Split Squat', 'quads', 'squat', '{"split squat",bulgarians}', 5),
  ('goblet-squat', 'Goblet Squat', 'quads', 'squat', '{goblets}', 5),
  ('back-extension', 'Back Extension', 'hamstrings', 'hinge', '{hyperextension,hypers}', 5),
  ('cable-pull-through', 'Cable Pull-Through', 'hamstrings', 'hinge', '{"pull through"}', 5),
  ('cable-kickback', 'Cable Glute Kickback', 'glutes', 'glute', '{"glute kickback","cable kickback"}', 2.5),
  ('seated-calf-raise', 'Seated Calf Raise', 'calves', 'calves', '{"seated calves"}', 5),
  ('leg-press-calf-raise', 'Leg Press Calf Raise', 'calves', 'calves', '{"calf press"}', 10),
  ('smith-calf-raise', 'Smith Machine Calf Raise', 'calves', 'calves', '{"smith calves"}', 5),
  ('ab-crunch-machine', 'Ab Crunch Machine', 'abs', 'abs', '{"crunch machine","ab machine"}', 5),
  ('decline-crunch', 'Decline Crunch', 'abs', 'abs', '{"decline sit up"}', 2.5),
  ('cable-woodchop', 'Cable Woodchop', 'abs', 'abs', '{woodchopper,"wood chop"}', 5);
