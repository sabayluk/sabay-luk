-- 🧹 Sabay Luk: Database Cleanup & Storage Saving Maintenance SQL
-- Run this in Supabase Dashboard → SQL Editor
-- Safely deletes old analytics logs to keep Database Size well under 0.5 GB (Free Plan).

-- 1. Preview how many visitor analytics rows are older than 30 days
SELECT count(*) AS rows_older_than_30_days
FROM public.store_visitor_events
WHERE created_at < NOW() - INTERVAL '30 days';

-- 2. Delete visitor analytics rows older than 30 days
DELETE FROM public.store_visitor_events
WHERE created_at < NOW() - INTERVAL '30 days';

-- 3. (Optional) Reclaim disk space after large deletes
-- VACUUM ANALYZE public.store_visitor_events;

-- 4. (Optional) Auto-clean every day at 03:00 AM UTC if pg_cron extension is enabled
-- Enable pg_cron in Supabase Dashboard → Database → Extensions first.
/*
SELECT cron.schedule(
  'sabay_cleanup_old_visitor_events',
  '0 3 * * *',
  $$DELETE FROM public.store_visitor_events WHERE created_at < NOW() - INTERVAL '30 days';$$
);
*/

-- 5. Check largest tables in your database
SELECT
  schemaname || '.' || tablename AS table_name,
  pg_size_pretty(pg_total_relation_size(schemaname || '.' || tablename)) AS total_size
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY pg_total_relation_size(schemaname || '.' || tablename) DESC;
