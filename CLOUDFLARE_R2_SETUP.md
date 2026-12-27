# ☁️ Cloudflare R2 Setup Guide (`media.sabayluk.com`)

ប្តូរលីងរូបភាពទាំងអស់ពី `bimrytgbvglhumkybjop.supabase.co` មក **`https://media.sabayluk.com/...`** ដើម្បី៖
- លីងរូបភាពស្អាត និងគួរឱ្យទុកចិត្តជាងមុន (ឈ្មោះ `sabayluk.com`)
- **Storage 10 GB Free**
- **Egress \$0 (ឥតគិតថ្លៃគ្មានកំណត់!)**

---

## ជំហានទី 1 — បង្កើត R2 Bucket ក្នុង Cloudflare
1. ចូល **Cloudflare Dashboard → R2 Object Storage → Create bucket**។
2. ដាក់ឈ្មោះ៖ `sabay-luk-media` (Location: **APAC / Auto**) → ចុច **Create bucket**។

## ជំហានទី 2 — ភ្ជាប់ Custom Domain `media.sabayluk.com`
1. ចូលទៅ Bucket `sabay-luk-media` → ផ្ទាំង **Settings** → **Public Access → Custom Domains**។
2. ចុច **Connect Domain** → វាយ **`media.sabayluk.com`** → ចុច **Continue → Connect Domain**។
   *(បើ `sabayluk.com` នៅលើ Cloudflare រួចហើយ វាបង្កើត DNS record ដោយស្វ័យប្រវត្តិ!)*

## ជំហានទី 3 — បង្កើត R2 API Token
1. ទៅ **R2 Overview → Manage R2 API Tokens → Create API token**។
2. ជ្រើស Permissions៖ **Object Read & Write** (Apply to bucket: `sabay-luk-media`)។
3. ចម្លង **Account ID**, **Access Key ID**, និង **Secret Access Key**។

## ជំហានទី 4 — ដាក់ Environment Variables ក្នុង Vercel
ចូល **Vercel → Project Settings → Environment Variables** បន្ថែម 5 តម្លៃនេះ៖

```env
R2_ACCOUNT_ID=your_cloudflare_account_id
R2_ACCESS_KEY_ID=your_r2_access_key_id
R2_SECRET_ACCESS_KEY=your_r2_secret_access_key
R2_BUCKET_NAME=sabay-luk-media
R2_PUBLIC_URL=https://media.sabayluk.com
```

រួចចុច **Redeploy**។  
ពិនិត្យស្ថានភាពដោយបើក៖ **`https://www.sabayluk.com/api/upload`**  
បើឃើញ `{ "ok": true, "provider": "cloudflare-r2", "configured": true }` គឺរួចរាល់! រូបភាពថ្មីទាំងអស់នឹងឡើងជា **`https://media.sabayluk.com/products/...`**!

---

## ជំហានទី 5 (ជម្រើស) — ផ្ទេររូបភាពចាស់ៗពី Supabase → `media.sabayluk.com`
```bash
# 1. Dry-run preview (សុវត្ថិភាព 100% មិនកែអ្វីទេ)
SUPABASE_URL=https://bimrytgbvglhumkybjop.supabase.co \
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key \
R2_ACCOUNT_ID=... \
R2_ACCESS_KEY_ID=... \
R2_SECRET_ACCESS_KEY=... \
R2_BUCKET_NAME=sabay-luk-media \
R2_PUBLIC_URL=https://media.sabayluk.com \
node scripts/migrate_to_r2.mjs

# 2. បើពិនិត្យរួចហើយចង់ផ្ទេរពិតប្រាកដ៖
# (បន្ថែម --apply នៅខាងចុង)
```
