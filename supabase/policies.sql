alter table organizations enable row level security;
alter table members enable row level security;
alter table events enable row level security;
alter table attendance enable row level security;
alter table admin_users enable row level security;

create or replace function is_platform_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from admin_users
    where user_id=auth.uid() and role='platform_admin'
  );
$$;

create or replace function admin_organization_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select organization_id from admin_users
  where user_id=auth.uid() and role in ('organization_admin','officer','sub_admin');
$$;

create or replace function admin_write_organization_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select organization_id from admin_users
  where user_id=auth.uid() and role in ('organization_admin','officer');
$$;

create policy organizations_public_read on organizations
for select using (true);

create policy admin_users_self_read on admin_users
for select using (user_id=auth.uid() or is_platform_admin());

create policy members_admin_read on members
for select using (
  is_platform_admin() or organization_id in (select admin_organization_ids())
);
create policy members_admin_update on members
for update using (
  is_platform_admin() or organization_id in (select admin_write_organization_ids())
) with check (
  is_platform_admin() or organization_id in (select admin_write_organization_ids())
);
create policy members_admin_delete on members
for delete using (
  status = 'inactive'
  and (is_platform_admin() or organization_id in (select admin_write_organization_ids()))
);

create policy events_admin_read on events
for select using (
  is_platform_admin() or organization_id in (select admin_organization_ids())
);

create policy events_admin_insert on events
for insert with check (
  is_platform_admin() or organization_id in (select admin_write_organization_ids())
);

create policy events_admin_update on events
for update using (
  (is_platform_admin() or organization_id in (select admin_write_organization_ids()))
  and (event_start_at is null or event_end_at is null or now() < event_start_at or now() > event_end_at)
) with check (
  (is_platform_admin() or organization_id in (select admin_write_organization_ids()))
  and (event_start_at is null or event_end_at is null or now() < event_start_at or now() > event_end_at)
);

create policy events_admin_delete on events
for delete using (
  is_platform_admin() or organization_id in (select admin_write_organization_ids())
);

create policy attendance_admin_read on attendance
for select using (
  is_platform_admin() or organization_id in (select admin_organization_ids())
);
