/**
 * 🧹 Safe Storage Cleanup Script (Dry-run by default!)
 * Lists (and optionally deletes) old payment slips / location photos older than N days
 * from Supabase Storage buckets (`slips` and `products` slip_/loc_ prefixes).
 *
 * Usage:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/cleanup_storage.mjs
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/cleanup_storage.mjs --days=120 --apply
 */

import { createClient } from '@supabase/supabase-js';

const args = process.argv.slice(2);
const applyDelete = args.includes('--apply');
const daysArg = args.find((a) => a.startsWith('--days='));
const maxAgeDays = Math.max(30, Number(daysArg ? daysArg.split('=')[1] : 120) || 120);

const supabaseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

if (!supabaseUrl || !serviceKey) {
  console.error('❌ Please set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY environment variables.');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const cutoffMs = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000;

async function scanBucket(bucket, onlyPrefixes = []) {
  console.log(`\n📦 Scanning bucket "${bucket}" (older than ${maxAgeDays} days)...`);
  const candidates = [];
  let offset = 0;
  const pageSize = 100;

  while (true) {
    const { data: files, error } = await supabase.storage
      .from(bucket)
      .list('', { limit: pageSize, offset, sortBy: { column: 'created_at', order: 'asc' } });

    if (error) {
      console.error(`  ⚠️ Error listing "${bucket}":`, error.message);
      break;
    }
    if (!files || files.length === 0) break;

    for (const f of files) {
      if (!f.name || f.id === null) continue; // skip folders
      if (onlyPrefixes.length > 0 && !onlyPrefixes.some((p) => f.name.startsWith(p))) continue;
      const createdMs = f.created_at ? new Date(f.created_at).getTime() : NaN;
      if (!Number.isFinite(createdMs) || createdMs >= cutoffMs) continue;
      candidates.push({
        name: f.name,
        created_at: f.created_at,
        sizeBytes: f.metadata?.size || 0,
      });
    }

    if (files.length < pageSize) break;
    offset += pageSize;
  }

  const totalBytes = candidates.reduce((acc, c) => acc + c.sizeBytes, 0);
  console.log(`  Found ${candidates.length} old file(s), ~${(totalBytes / (1024 * 1024)).toFixed(2)} MB`);

  if (candidates.length === 0) return;

  if (!applyDelete) {
    console.log('  ℹ️ Dry-run mode (nothing deleted). Sample files:');
    candidates.slice(0, 10).forEach((c) => console.log(`    - ${c.name} (${c.created_at})`));
    console.log('  👉 Re-run with --apply to permanently delete these files.');
    return;
  }

  // Delete in batches of 50
  for (let i = 0; i < candidates.length; i += 50) {
    const batch = candidates.slice(i, i + 50).map((c) => c.name);
    const { error: delErr } = await supabase.storage.from(bucket).remove(batch);
    if (delErr) {
      console.error(`  ❌ Delete batch failed:`, delErr.message);
    } else {
      console.log(`  ✅ Deleted ${batch.length} file(s) from "${bucket}"`);
    }
  }
}

await scanBucket('slips', []);
await scanBucket('products', ['slip_', 'loc_']);
console.log('\nDone.');
