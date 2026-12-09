alter table public.classes
  add column if not exists long_name text,
  add column if not exists room_id uuid references public.rooms(id) on delete set null,
  add column if not exists main_hours_per_day integer,
  add column if not exists max_daily_hours integer,
  add column if not exists lunch_break boolean not null default false;

alter table public.classes
  drop constraint if exists classes_main_hours_per_day_positive,
  add constraint classes_main_hours_per_day_positive check (main_hours_per_day is null or main_hours_per_day > 0),
  drop constraint if exists classes_max_daily_hours_positive,
  add constraint classes_max_daily_hours_positive check (max_daily_hours is null or max_daily_hours > 0);

comment on column public.classes.long_name is 'Vollständiger Klassenname.';
comment on column public.classes.room_id is 'Stammraum der Klasse; verweist auf die bestehende Raumverwaltung.';
comment on column public.classes.main_hours_per_day is 'Hauptunterrichtsstunden pro Tag.';
comment on column public.classes.max_daily_hours is 'Vorgesehene bzw. maximale Unterrichtsstunden pro Tag.';
comment on column public.classes.lunch_break is 'Berücksichtigt die Mittagspausenregelung der Klasse.';
