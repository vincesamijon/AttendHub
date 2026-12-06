alter table public.events
  drop constraint if exists events_attendance_schedule_valid,
  add constraint events_attendance_schedule_valid check (
    (event_start_at is null and event_end_at is null and entrance_opens_at is null and exit_closes_at is null)
    or (
      event_start_at is not null
      and event_end_at is not null
      and entrance_opens_at is not null
      and exit_closes_at is not null
      and event_start_at < event_end_at
      and entrance_opens_at < event_start_at
      and timezone('Asia/Manila', entrance_opens_at)::date = timezone('Asia/Manila', event_start_at)::date
      and exit_closes_at >= event_end_at
    )
  );
