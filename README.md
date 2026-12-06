# attendhub

## Updating existing Supabase projects

Before deploying the attendance-window changes, run `supabase/event-independent-attendance-windows-migration.sql` in the Supabase SQL Editor. It adds explicit entrance and exit scan-window times and preserves existing event schedules. Run `supabase/event-edit-locks-migration.sql` to prevent updates to active or completed events, `supabase/deactivated-member-delete-migration.sql` to allow admins to permanently delete only deactivated members, and `supabase/reversible-sub-admin-access-migration.sql` to allow reversible sub-admin access. Then deploy the updated Edge Functions and Vercel frontend. Revoked accounts from before this migration can be restored by entering their existing BISU account email in the Restore access form.