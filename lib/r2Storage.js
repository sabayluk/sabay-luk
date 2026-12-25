import crypto from 'crypto';

/**
 * Lightweight zero-dependency Cloudflare R2 (S3-compatible) uploader using Node `crypto` AWS SigV4.
 * Saves RAM & bundle size (no @aws-sdk/client-s3 needed!).
 *
 * Required env vars in Vercel / server:
 *   R2_ACCOUNT_ID        - Cloudflare Account ID
 *   R2_ACCESS_KEY_ID     - R2 API Token Access Key ID
 *   R2_SECRET_ACCESS_KEY - R2 API Token Secret Access Key
 *   R2_BUCKET_NAME       - R2 Bucket name (e.g. "sabay-luk-media")
 *   R2_PUBLIC_URL        - Public bucket base URL (e.g. "https://pub-xxxx.r2.dev" or "https://media.sabayluk.com")
 */

function getR2Config() {
  const accountId = (process.env.R2_ACCOUNT_ID || '').trim();
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || '').trim();
  const bucketName = (process.env.R2_BUCKET_NAME || '').trim();
  const publicUrl = (process.env.R2_PUBLIC_URL || '').trim().replace(/\/+$/, '');

  const configured = Boolean(accountId && accessKeyId && secretAccessKey && bucketName && publicUrl);
  return { configured, accountId, accessKeyId, secretAccessKey, bucketName, publicUrl };
}

export function isR2Configured() {
  return getR2Config().configured;
}

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmac(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function encodeR2Key(key) {
  return key
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

/**
 * Upload a Buffer to Cloudflare R2 and return its public URL.
 * @param {Object} params
 * @param {string} params.key - Object key inside the bucket (e.g. "products/item_123.jpg")
 * @param {Buffer} params.body - File bytes
 * @param {string} params.contentType - MIME type (e.g. "image/jpeg")
 * @param {string} [params.cacheControl] - Cache-Control header
 */
export async function uploadBufferToR2({
  key,
  body,
  contentType = 'application/octet-stream',
  cacheControl = 'public, max-age=31536000, immutable',
}) {
  const cfg = getR2Config();
  if (!cfg.configured) {
    throw new Error('R2_NOT_CONFIGURED');
  }

  const host = `${cfg.accountId}.r2.cloudflarestorage.com`;
  const cleanKey = String(key || '').replace(/^\/+/, '').replace(/\.\./g, '');
  const canonicalUri = `/${encodeURIComponent(cfg.bucketName)}/${encodeR2Key(cleanKey)}`;
  const endpointUrl = `https://${host}${canonicalUri}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, ''); // YYYYMMDDTHHMMSSZ
  const dateStamp = amzDate.slice(0, 8); // YYYYMMDD
  const region = 'auto';
  const service = 's3';

  const payloadHash = sha256Hex(body);

  const canonicalHeaders = [
    `cache-control:${cacheControl}`,
    `content-type:${contentType}`,
    `host:${host}`,
    `x-amz-content-sha256:${payloadHash}`,
    `x-amz-date:${amzDate}`,
  ].join('\n') + '\n';

  const signedHeaders = 'cache-control;content-type;host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    'PUT',
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmac(`AWS4${cfg.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  const authorization = `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(endpointUrl, {
    method: 'PUT',
    headers: {
      'Cache-Control': cacheControl,
      'Content-Type': contentType,
      'X-Amz-Content-Sha256': payloadHash,
      'X-Amz-Date': amzDate,
      Authorization: authorization,
    },
    body,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`R2 upload failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  return `${cfg.publicUrl}/${encodeR2Key(cleanKey)}`;
}
