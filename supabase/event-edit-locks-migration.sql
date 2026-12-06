drop policy if exists events_admin_update on public.events;

create policy events_admin_update on public.events
for update using (
  (is_platform_admin() or organization_id in (select admin_write_organization_ids()))
  and (event_start_at is null or event_end_at is null or now() < event_start_at or now() > event_end_at)
) with check (
  (is_platform_admin() or organization_id in (select admin_write_organization_ids()))
  and (event_start_at is null or event_end_at is null or now() < event_start_at or now() > event_end_at)
);
