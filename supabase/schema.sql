create extension if not exists pgcrypto;

create table organizations (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  description text,
  logo_url text,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete restrict,
  full_name text not null,
  student_id text not null,
  school_email text not null,
  college text not null,
  program text,
  year_level text not null,
  section text not null default '',
  scholarship_type text,
  scholarship_other text,
  qr_token_hash text unique not null,
  status text not null default 'active' check (status in ('active','inactive')),
  created_at timestamptz not null default now(),
  unique (organization_id, student_id),
  unique (organization_id, school_email)
);

create table events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete restrict,
  event_name text not null,
  event_theme text,
  description text,
  venue text,
  guest_speaker text,
  event_date date not null,
  event_start_at timestamptz,
  event_end_at timestamptz,
  entrance_opens_at timestamptz,
  entrance_closes_at timestamptz,
  exit_opens_at timestamptz,
  exit_closes_at timestamptz,
  status text not null default 'upcoming' check (status in ('upcoming','active','completed','cancelled')),
  created_at timestamptz not null default now(),
  constraint events_attendance_schedule_valid check (
    (event_start_at is null and event_end_at is null and entrance_opens_at is null and entrance_closes_at is null and exit_opens_at is null and exit_closes_at is null)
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
  )
);

create table attendance (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete restrict,
  event_id uuid not null references events(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  attendance_timestamp timestamptz not null default now(),
  attendance_type text not null default 'entrance' check (attendance_type in ('entrance','exit')),
  status text not null default 'present' check (status in ('present','late','excused')),
  unique (event_id, member_id, attendance_type)
);

create table admin_users (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('platform_admin','organization_admin','officer','sub_admin','revoked_sub_admin')),
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

create table registration_attempts (
  id bigint generated always as identity primary key,
  organization_id uuid references organizations(id),
  ip_identifier text not null,
  attempt_status text not null,
  created_at timestamptz not null default now()
);

create table attendance_otps (
  id bigint generated always as identity primary key,
  member_id uuid not null references members(id) on delete cascade,
  code_hash text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index members_org_idx on members(organization_id);
create index members_email_idx on members(school_email);
create index events_org_status_idx on events(organization_id,status);
create index events_attendance_sessions_idx on events(organization_id,entrance_opens_at,entrance_closes_at,exit_opens_at,exit_closes_at);
create index attendance_org_event_idx on attendance(organization_id,event_id);
create index registration_attempt_ip_idx on registration_attempts(ip_identifier,created_at);

insert into organizations (slug,name,description,settings) values
('scholar-circle','Scholars'' Circle','A community for scholars committed to academic excellence, service, and leadership.',
 '{"requireScholarship":true}'::jsonb),
('confickers','Confickers','A campus organization for collaboration, skills, and community.',
 '{"requireScholarship":false}'::jsonb)
on conflict (slug) do update set name=excluded.name, description=excluded.description, settings=excluded.settings;
