-- Milestone 2. Adds two columns; existing data is not changed.

-- What was planned that day: exercises, set counts, rep ranges and rest times.
-- Without it, a deliberately shorter workout looks like missed sets.
alter table public.workouts
  add column plan jsonb check (plan is null or jsonb_typeof(plan) = 'array');

-- When the current split was started, for the "stick with it for 8 weeks" nudge.
-- The app sends the user's local date. Null means they haven't trained on it yet.
alter table public.profiles add column split_started_on date;
grant update (split_started_on) on public.profiles to authenticated;
