# attendhub

## Updating existing Supabase projects

Before deploying the attendance-window changes, run `supabase/event-independent-attendance-windows-migration.sql` in the Supabase SQL Editor. It adds explicit entrance and exit scan-window times and preserves existing event schedules. Run `supabase/event-edit-locks-migration.sql` to prevent updates to active or completed events, and `supabase/deactivated-member-delete-migration.sql` to allow admins to permanently delete only deactivated members. Then deploy the updated `record-attendance` Edge Function and Vercel frontend.