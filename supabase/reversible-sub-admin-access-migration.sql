alter table public.admin_users
  drop constraint if exists admin_users_role_check,
  add constraint admin_users_role_check
    check (role in ('platform_admin','organization_admin','officer','sub_admin','revoked_sub_admin'));
