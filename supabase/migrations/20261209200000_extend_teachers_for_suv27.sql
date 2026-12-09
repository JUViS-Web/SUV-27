alter table public.teachers
  add column if not exists room_id uuid references public.rooms(id) on delete set null,
  add column if not exists free_periods_target integer not null default 0,
  add column if not exists max_daily_hours integer,
  add column if not exists lunch_break boolean not null default false;

alter table public.teachers
  drop constraint if exists teachers_free_periods_target_nonnegative,
  add constraint teachers_free_periods_target_nonnegative check (free_periods_target >= 0),
  drop constraint if exists teachers_max_daily_hours_positive,
  add constraint teachers_max_daily_hours_positive check (max_daily_hours is null or max_daily_hours > 0);

comment on column public.teachers.room_id is 'Stammraum der Lehrkraft; verweist auf die bestehende Raumverwaltung.';
comment on column public.teachers.free_periods_target is 'Gewünschte Anzahl an Hohlstunden.';
comment on column public.teachers.max_daily_hours is 'Maximale Unterrichtsstunden pro Tag; NULL bedeutet keine gesonderte Begrenzung.';
comment on column public.teachers.lunch_break is 'Berücksichtigt die Mittagspausenregelung der Lehrkraft.';
