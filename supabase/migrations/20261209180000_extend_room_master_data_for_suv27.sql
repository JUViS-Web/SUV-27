-- SUV 27: Erweiterung der gemeinsamen SUV-Raumstammdaten
alter table public.rooms
  add column if not exists long_name text,
  add column if not exists fallback_room_id uuid,
  add column if not exists weighting smallint not null default 2,
  add column if not exists is_dislocated boolean not null default false,
  add column if not exists department text,
  add column if not exists corridors text,
  add column if not exists external_name text,
  add column if not exists building text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'rooms_fallback_room_id_fkey' and conrelid = 'public.rooms'::regclass) then
    alter table public.rooms add constraint rooms_fallback_room_id_fkey
      foreign key (fallback_room_id) references public.rooms(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'rooms_weighting_check' and conrelid = 'public.rooms'::regclass) then
    alter table public.rooms add constraint rooms_weighting_check check (weighting between 1 and 4);
  end if;
end $$;

create table if not exists public.room_subjects (
  room_id uuid not null references public.rooms(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (room_id, subject_id)
);
alter table public.room_subjects enable row level security;
drop policy if exists "Authenticated users can read" on public.room_subjects;
create policy "Authenticated users can read" on public.room_subjects for select to authenticated using (true);
drop policy if exists "Administrators and planners can manage" on public.room_subjects;
create policy "Administrators and planners can manage" on public.room_subjects for all to authenticated
  using (private.current_user_has_role(array['administrator'::text, 'planner'::text]))
  with check (private.current_user_has_role(array['administrator'::text, 'planner'::text]));
grant select, insert, update, delete on public.room_subjects to authenticated;
