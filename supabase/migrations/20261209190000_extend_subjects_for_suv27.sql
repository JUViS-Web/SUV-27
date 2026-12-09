alter table public.subjects
  add column if not exists long_name text,
  add column if not exists is_active boolean not null default true;

comment on column public.subjects.long_name is 'Ausführliche Fachbezeichnung für SUV 27.';
comment on column public.subjects.is_active is 'Kennzeichnet, ob das Fach in SUV 27 aktiv verwendet wird.';
