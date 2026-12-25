/**
 * Client-side smart uploader:
 *   1. Tries Cloudflare R2 via `/api/upload` (10 GB Free Storage + $0 Egress!)
 *   2. Automatically falls back to Supabase Storage (with 1-year cacheControl)
 *      if R2 environment variables are not configured yet or if R2 fails.
 *
 * Returns { publicUrl, error, provider }
 */
export async function uploadMediaSmart({
  supabase,
  bucket = 'products',
  fileName,
  file,
  cacheControl = '31536000',
  upsert = false,
}) {
  // 1. Try Cloudflare R2 first (zero egress!)
  if (typeof window !== 'undefined' && file) {
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('bucket', bucket);
      formData.append('fileName', fileName);

      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && json?.url) {
        return { publicUrl: json.url, error: null, provider: 'r2' };
      }
    } catch (_) {
      // Silently fall back to Supabase Storage
    }
  }

  // 2. Graceful fallback: Supabase Storage with 1-year CDN cache
  const { error } = await supabase.storage
    .from(bucket)
    .upload(fileName, file, { cacheControl, upsert });

  if (error) {
    return { publicUrl: '', error, provider: 'supabase' };
  }

  const { data } = supabase.storage.from(bucket).getPublicUrl(fileName);
  return {
    publicUrl: data?.publicUrl || '',
    error: null,
    provider: 'supabase',
  };
}
