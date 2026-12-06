alter table public.members
add column if not exists program text;

update public.members as member
set program = 'BS Computer Science (BSCS)'
from public.organizations as organization
where organization.id = member.organization_id
  and organization.slug = 'confickers'
  and (member.program is null or btrim(member.program) = '');
