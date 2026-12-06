do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='events' and column_name='attendance_opens_at'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='events' and column_name='entrance_opens_at'
  ) then
    alter table public.events rename column attendance_opens_at to entrance_opens_at;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='events' and column_name='attendance_closes_at'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='events' and column_name='exit_closes_at'
  ) then
    alter table public.events rename column attendance_closes_at to exit_closes_at;
  end if;
end $$;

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
      and exit_closes_at >= event_end_at
    )
  );

alter table public.attendance
  add column if not exists attendance_type text not null default 'entrance'
    check (attendance_type in ('entrance','exit')),
  drop constraint if exists attendance_event_id_member_id_key,
  drop constraint if exists attendance_event_member_type_key,
  add constraint attendance_event_member_type_key unique (event_id, member_id, attendance_type);

create index if not exists events_attendance_sessions_idx
  on public.events(organization_id, entrance_opens_at, event_start_at, event_end_at, exit_closes_at);

drop index if exists public.events_attendance_window_idx;
