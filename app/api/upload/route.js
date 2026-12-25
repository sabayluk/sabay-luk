import { NextResponse } from 'next/server';
import { isR2Configured, uploadBufferToR2 } from '../../../lib/r2Storage';
import { checkRateLimit, rateLimitResponse } from '../../../lib/rateLimit';

const ALLOWED_BUCKETS = new Set(['products', 'slips']);
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB

function sanitizeFileName(name) {
  return String(name || `img_${Date.now()}.jpg`)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/\.{2,}/g, '.')
    .slice(0, 120);
}

/**
 * POST /api/upload
 * Uploads compressed product images, banners, and payment slips to Cloudflare R2 (0$ Egress!).
 * If R2 env vars are not yet configured, returns { success: false, fallback: true }
 * so clients transparently fall back to Supabase Storage without breaking anything.
 */
export async function POST(request) {
  try {
    if (!isR2Configured()) {
      return NextResponse.json({
        success: false,
        fallback: true,
        reason: 'R2_NOT_CONFIGURED',
      });
    }

    const rl = checkRateLimit(request, { key: 'media_upload', limit: 60, windowMs: 60_000 });
    if (!rl.allowed) return rateLimitResponse(rl.retryAfterSec);

    const formData = await request.formData();
    const file = formData.get('file');
    const rawBucket = String(formData.get('bucket') || 'products').trim().toLowerCase();
    const bucket = ALLOWED_BUCKETS.has(rawBucket) ? rawBucket : 'products';
    const rawFileName = formData.get('fileName') || (file && typeof file.name === 'string' ? file.name : '');
    const fileName = sanitizeFileName(rawFileName);

    if (!file || typeof file.arrayBuffer !== 'function') {
      return NextResponse.json({ success: false, error: 'Missing file' }, { status: 400 });
    }

    const mimeType = String(file.type || 'image/jpeg').toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return NextResponse.json({ success: false, error: 'Only image files (JPEG, PNG, WebP, GIF) are allowed.' }, { status: 400 });
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ success: false, error: 'Image is too large (max 8 MB).' }, { status: 413 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const key = `${bucket}/${fileName}`;

    const publicUrl = await uploadBufferToR2({
      key,
      body: buffer,
      contentType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
      cacheControl: 'public, max-age=31536000, immutable',
    });

    return NextResponse.json({
      success: true,
      provider: 'r2',
      key,
      url: publicUrl,
    });
  } catch (err) {
    console.error('R2 upload API error:', err?.message || err);
    return NextResponse.json(
      { success: false, fallback: true, error: err?.message || 'Upload failed' },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    provider: isR2Configured() ? 'cloudflare-r2' : 'supabase-storage-fallback',
    configured: isR2Configured(),
  });
}
