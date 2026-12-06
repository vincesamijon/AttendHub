alter table public.admin_users
  drop constraint if exists admin_users_role_check,
  add constraint admin_users_role_check
    check (role in ('platform_admin','organization_admin','officer','sub_admin','revoked_sub_admin'));

create or replace function public.admin_organization_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select organization_id from admin_users
  where user_id=auth.uid() and role in ('organization_admin','officer','sub_admin');
$$;

create or replace function public.admin_write_organization_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select organization_id from admin_users
  where user_id=auth.uid() and role in ('organization_admin','officer');
$$;

drop policy if exists members_admin_update on public.members;
create policy members_admin_update on public.members
for update using (
  is_platform_admin() or organization_id in (select admin_write_organization_ids())
) with check (
  is_platform_admin() or organization_id in (select admin_write_organization_ids())
);

drop policy if exists members_admin_delete on public.members;
create policy members_admin_delete on public.members
for delete using (
  status = 'inactive'
  and (is_platform_admin() or organization_id in (select admin_write_organization_ids()))
);

drop policy if exists events_admin_all on public.events;
drop policy if exists events_admin_read on public.events;
drop policy if exists events_admin_insert on public.events;
drop policy if exists events_admin_update on public.events;
drop policy if exists events_admin_delete on public.events;

create policy events_admin_read on public.events
for select using (
  is_platform_admin() or organization_id in (select admin_organization_ids())
);

create policy events_admin_insert on public.events
for insert with check (
  is_platform_admin() or organization_id in (select admin_write_organization_ids())
);

create policy events_admin_update on public.events
for update using (
  (is_platform_admin() or organization_id in (select admin_write_organization_ids()))
  and (event_start_at is null or event_end_at is null or now() < event_start_at or now() > event_end_at)
) with check (
  (is_platform_admin() or organization_id in (select admin_write_organization_ids()))
  and (event_start_at is null or event_end_at is null or now() < event_start_at or now() > event_end_at)
);

create policy events_admin_delete on public.events
for delete using (
  is_platform_admin() or organization_id in (select admin_write_organization_ids())
);
