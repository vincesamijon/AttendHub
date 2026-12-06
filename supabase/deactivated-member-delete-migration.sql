drop policy if exists members_admin_delete on public.members;

create policy members_admin_delete on public.members
for delete using (
  status = 'inactive'
  and (is_platform_admin() or organization_id in (select admin_write_organization_ids()))
);
