alter table public.events
  add column if not exists entrance_closes_at timestamptz,
  add column if not exists exit_opens_at timestamptz;

update public.events
set entrance_closes_at = coalesce(entrance_closes_at, event_start_at),
    exit_opens_at = coalesce(exit_opens_at, greatest(event_start_at, event_end_at - interval '1 hour'))
where event_start_at is not null
  and event_end_at is not null
  and (entrance_closes_at is null or exit_opens_at is null);

alter table public.events
  drop constraint if exists events_attendance_schedule_valid,
  add constraint events_attendance_schedule_valid check (
    (
      event_start_at is null
      and event_end_at is null
      and entrance_opens_at is null
      and entrance_closes_at is null
      and exit_opens_at is null
      and exit_closes_at is null
    )
    or (
      event_start_at is not null
      and event_end_at is not null
      and entrance_opens_at is not null
      and entrance_closes_at is not null
      and exit_opens_at is not null
      and exit_closes_at is not null
      and event_start_at < event_end_at
      and entrance_opens_at < entrance_closes_at
      and exit_opens_at < exit_closes_at
      and (entrance_closes_at <= exit_opens_at or exit_closes_at <= entrance_opens_at)
    )
  );

drop index if exists public.events_attendance_sessions_idx;
create index events_attendance_sessions_idx
  on public.events(organization_id, entrance_opens_at, entrance_closes_at, exit_opens_at, exit_closes_at);
