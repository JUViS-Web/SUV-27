create table if not exists public.grade_course_group_rooms (
  id uuid primary key default gen_random_uuid(),
  grade_course_group_id uuid not null references public.grade_course_groups(id) on delete cascade,
  room_id uuid not null references public.rooms(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (grade_course_group_id, room_id)
);
create index if not exists grade_course_group_rooms_room_id_idx
  on public.grade_course_group_rooms(room_id);

create table if not exists public.class_rooms (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  room_id uuid not null references public.rooms(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (class_id, room_id)
);
create index if not exists class_rooms_room_id_idx on public.class_rooms(room_id);

alter table public.grade_course_group_rooms enable row level security;
alter table public.class_rooms enable row level security;

create policy "Authenticated users can read grade course group rooms"
  on public.grade_course_group_rooms for select to authenticated using (true);
create policy "Administrators and planners can manage grade course group rooms"
  on public.grade_course_group_rooms for all to authenticated
  using (private.current_user_has_role(array['administrator','planner']))
  with check (private.current_user_has_role(array['administrator','planner']));

create policy "Authenticated users can read class rooms"
  on public.class_rooms for select to authenticated using (true);
create policy "Administrators and planners can manage class rooms"
  on public.class_rooms for all to authenticated
  using (private.current_user_has_role(array['administrator','planner']))
  with check (private.current_user_has_role(array['administrator','planner']));

grant select, insert, update, delete on public.grade_course_group_rooms to authenticated;
grant select, insert, update, delete on public.class_rooms to authenticated;

insert into public.grade_course_group_rooms (grade_course_group_id, room_id)
select gc.grade_course_group_id, gc.room_id from public.grade_courses gc
where gc.room_id is not null on conflict (grade_course_group_id, room_id) do nothing;
insert into public.class_rooms (class_id, room_id)
select c.id, c.room_id from public.classes c
where c.room_id is not null on conflict (class_id, room_id) do nothing;
