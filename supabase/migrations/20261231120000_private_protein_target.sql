-- Milestone 5. Crew members can read each other's profiles, so a protein target stored there
-- isn't private. This moves it to its own table that only its owner can read.

create table public.protein_targets (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  target_g int not null check (target_g between 30 and 400)
);

alter table public.protein_targets enable row level security;
revoke all on public.protein_targets from anon, authenticated;
grant select, insert, update, delete on public.protein_targets to authenticated;
create policy "own protein target" on public.protein_targets
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- The old column stays, but empty and no longer writable from the app.
insert into public.protein_targets (user_id, target_g)
  select id, protein_target_g from public.profiles where protein_target_g is not null;
update public.profiles set protein_target_g = null where protein_target_g is not null;
revoke update (protein_target_g) on public.profiles from authenticated;
