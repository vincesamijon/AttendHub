create table if not exists qr_reissue_limits (
  organization_id uuid not null references organizations(id) on delete cascade,
  student_id_hash text not null check (student_id_hash ~ '^[a-f0-9]{64}$'),
  request_date date not null,
  request_count smallint not null check (request_count between 1 and 2),
  updated_at timestamptz not null default now(),
  primary key (organization_id, student_id_hash)
);

alter table qr_reissue_limits enable row level security;

create or replace function public.consume_qr_reissue_request(
  p_organization_id uuid,
  p_student_id_hash text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  manila_date date := (now() at time zone 'Asia/Manila')::date;
  affected_rows integer;
begin
  if p_student_id_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid Student ID hash';
  end if;

  insert into public.qr_reissue_limits as limits (
    organization_id,
    student_id_hash,
    request_date,
    request_count
  )
  values (
    p_organization_id,
    p_student_id_hash,
    manila_date,
    1
  )
  on conflict (organization_id, student_id_hash)
  do update set
    request_date = excluded.request_date,
    request_count = case
      when limits.request_date = excluded.request_date
        then limits.request_count + 1
      else 1
    end,
    updated_at = now()
  where limits.request_date <> excluded.request_date
     or limits.request_count < 2;

  get diagnostics affected_rows = row_count;
  return affected_rows = 1;
end;
$$;

revoke all on function public.consume_qr_reissue_request(uuid, text) from public, anon, authenticated;
grant execute on function public.consume_qr_reissue_request(uuid, text) to service_role;
