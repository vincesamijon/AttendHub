alter table public.events
  add column if not exists event_theme text,
  add column if not exists guest_speaker text,
  add column if not exists event_start_at timestamptz,
  add column if not exists event_end_at timestamptz,
  add column if not exists attendance_opens_at timestamptz,
  add column if not exists attendance_closes_at timestamptz;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'events_attendance_schedule_valid'
      and conrelid = 'public.events'::regclass
  ) then
    alter table public.events
      add constraint events_attendance_schedule_valid check (
        (event_start_at is null and event_end_at is null and attendance_opens_at is null and attendance_closes_at is null)
        or (
          event_start_at is not null
          and event_end_at is not null
          and attendance_opens_at is not null
          and attendance_closes_at is not null
          and event_start_at < event_end_at
          and attendance_opens_at < event_start_at
          and attendance_closes_at >= event_end_at
        )
      );
  end if;
end $$;

create index if not exists events_attendance_window_idx
  on public.events(organization_id, attendance_opens_at, attendance_closes_at);
