/**
 * 🚚 Safe Supabase Storage → Cloudflare R2 Migration Script (Dry-run by default!)
 * Copies existing images from Supabase Storage (`products`, `slips`) into Cloudflare R2
 * so your old product links also switch from `*.supabase.co` to `https://media.sabayluk.com/...` ($0 Egress!).
 *
 * Usage (Dry-run first — changes NOTHING):
 *   SUPABASE_URL=https://bimrytgbvglhumkybjop.supabase.co \
 *   SUPABASE_SERVICE_ROLE_KEY=... \
 *   R2_ACCOUNT_ID=... \
 *   R2_ACCESS_KEY_ID=... \
 *   R2_SECRET_ACCESS_KEY=... \
 *   R2_BUCKET_NAME=sabay-luk-media \
 *   R2_PUBLIC_URL=https://media.sabayluk.com \
 *   node scripts/migrate_to_r2.mjs
 *
 * Apply (uploads to R2 + updates image URLs in Supabase `products` & `sliders`):
 *   ... add --apply
 */

import { createClient } from '@supabase/supabase-js';
import { isR2Configured, uploadBufferToR2 } from '../lib/r2Storage.js';

const applyMode = process.argv.includes('--apply');
const supabaseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const r2PublicUrl = (process.env.R2_PUBLIC_URL || '').trim().replace(/\/+$/, '');

if (!supabaseUrl || !serviceKey) {
  console.error('❌ Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}
if (!isR2Configured()) {
  console.error('❌ Missing Cloudflare R2 env vars (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, R2_PUBLIC_URL)');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const OLD_PREFIX = `${supabaseUrl}/storage/v1/object/public/`;

function mapToR2Url(url) {
  if (!url || typeof url !== 'string') return url;
  if (!url.startsWith(OLD_PREFIX)) return url;
  const relKey = url.slice(OLD_PREFIX.length);
  return `${r2PublicUrl}/${relKey}`;
}

async function migrateBucket(bucket) {
  console.log(`\n📦 Scanning Supabase bucket "${bucket}"...`);
  let offset = 0;
  const pageSize = 100;
  let total = 0;
  let migrated = 0;

  while (true) {
    const { data: files, error } = await supabase.storage
      .from(bucket)
      .list('', { limit: pageSize, offset, sortBy: { column: 'name', order: 'asc' } });

    if (error) {
      console.error(`  ⚠️ Error listing "${bucket}":`, error.message);
      break;
    }
    if (!files || files.length === 0) break;

    for (const f of files) {
      if (!f.name || f.id === null) continue;
      total += 1;
      const r2Key = `${bucket}/${f.name}`;
      if (!applyMode) {
        if (total <= 5) console.log(`  [dry-run] ${r2Key} -> ${r2PublicUrl}/${r2Key}`);
        continue;
      }

      const { data: blob, error: dlErr } = await supabase.storage.from(bucket).download(f.name);
      if (dlErr || !blob) {
        console.error(`  ❌ Download failed for ${r2Key}:`, dlErr?.message || 'empty');
        continue;
      }
      const buffer = Buffer.from(await blob.arrayBuffer());
      const contentType = f.metadata?.mimetype || blob.type || 'image/jpeg';
      await uploadBufferToR2({
        key: r2Key,
        body: buffer,
        contentType,
        cacheControl: 'public, max-age=31536000, immutable',
      });
      migrated += 1;
      if (migrated % 25 === 0) console.log(`  ✅ Uploaded ${migrated} file(s)...`);
    }

    if (files.length < pageSize) break;
    offset += pageSize;
  }

  console.log(`  Summary "${bucket}": found ${total} file(s)` + (applyMode ? `, uploaded ${migrated}` : ' (dry-run only)'));
}

async function rewriteTableUrls(table, urlCols) {
  console.log(`\n📝 Checking table "${table}" URL columns: ${urlCols.join(', ')}`);
  const { data: rows, error } = await supabase.from(table).select(['id', ...urlCols].join(', '));
  if (error || !Array.isArray(rows)) {
    console.warn(`  ⚠️ Skipping "${table}":`, error?.message || 'no rows');
    return;
  }

  let updated = 0;
  for (const row of rows) {
    const patch = {};
    for (const col of urlCols) {
      const val = row[col];
      if (typeof val === 'string' && val.startsWith(OLD_PREFIX)) {
        patch[col] = mapToR2Url(val);
      } else if (Array.isArray(val)) {
        const mapped = val.map((item) => (typeof item === 'string' ? mapToR2Url(item) : item));
        if (JSON.stringify(mapped) !== JSON.stringify(val)) patch[col] = mapped;
      }
    }
    if (Object.keys(patch).length === 0) continue;
    updated += 1;
    if (!applyMode) {
      if (updated <= 5) console.log(`  [dry-run] ${table}#${row.id} ->`, patch);
      continue;
    }
    const { error: upErr } = await supabase.from(table).update(patch).eq('id', row.id);
    if (upErr) console.error(`  ❌ Failed updating ${table}#${row.id}:`, upErr.message);
  }

  console.log(`  Summary "${table}": ${updated} row(s) match Supabase URLs` + (applyMode ? ' (updated)' : ' (dry-run only)'));
}

console.log(`🚀 Mode: ${applyMode ? 'APPLY (REAL MIGRATION)' : 'DRY-RUN (safe preview)'}`);
console.log(`   Target R2 Public URL: ${r2PublicUrl}`);

await migrateBucket('products');
await migrateBucket('slips');
await rewriteTableUrls('products', ['image_url', 'image']);
await rewriteTableUrls('sliders', ['image']);

console.log('\nDone.');
