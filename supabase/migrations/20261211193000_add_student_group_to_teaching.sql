-- Freies Kennzeichen einer Schülergruppe je Unterricht.
-- Wird in SUV 27 nur gespeichert und angezeigt; es beeinflusst keine Planungslogik.
alter table public.grade_course_groups
  add column if not exists student_group text;
