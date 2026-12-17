import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import input from 'input';
import { TelegramClient } from 'telegram';
import { StringSession } from 'telegram/sessions/index.js';

async function main() {
  console.log('🔐 រៀបចំភ្ជាប់ Telegram Userbot Listener សម្រាប់ស្ដាប់ PayWay by ABA & Wing...');
  let apiId = Number(process.env.TG_API_ID || 0);
  let apiHash = String(process.env.TG_API_HASH || '').trim();

  if (!apiId) {
    const rawId = await input.text('សូមបញ្ចូល TG_API_ID (យកពី https://my.telegram.org): ');
    apiId = Number(rawId.trim());
  }
  if (!apiHash) {
    apiHash = (await input.text('សូមបញ្ចូល TG_API_HASH (យកពី https://my.telegram.org): ')).trim();
  }
  if (!apiId || !apiHash) {
    console.error('❌ ត្រូវការ TG_API_ID និង TG_API_HASH ដើម្បី Login!');
    process.exit(1);
  }

  const client = new TelegramClient(new StringSession(''), apiId, apiHash, {
    connectionRetries: 5,
  });

  await client.start({
    phoneNumber: async () => await input.text('📱 លេខទូរស័ព្ទ Telegram (ឧ. +85510723080): '),
    password: async () => await input.text('🔑 ពាក្យសម្ងាត់ 2FA (បើមាន, បើអត់ចុច Enter): '),
    phoneCode: async () => await input.text('💬 កូដ OTP ដែល Telegram ផ្ញើមក: '),
    onError: (err) => console.error('⚠️ Login error:', err?.message || err),
  });

  const sessionStr = client.session.save();
  const envPath = path.join(process.cwd(), '.env');
  let envContent = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';

  const upsertEnv = (key, val) => {
    const line = `${key}=${val}`;
    const re = new RegExp(`^${key}=.*$`, 'm');
    if (re.test(envContent)) {
      envContent = envContent.replace(re, line);
    } else {
      envContent = envContent.trimEnd() + (envContent ? '\n' : '') + line + '\n';
    }
  };

  upsertEnv('TG_API_ID', String(apiId));
  upsertEnv('TG_API_HASH', apiHash);
  upsertEnv('TG_USER_SESSION', sessionStr);
  fs.writeFileSync(envPath, envContent, 'utf8');

  console.log('\n✅ Login ជោគជ័យ! បានរក្សាទុក TG_USER_SESSION ចូលក្នុង .env រួចរាល់!');
  console.log('👉 ឥឡូវបងអាចបើក bot វិញបាន៖ npm start (ឬ node index.js)');
  await client.disconnect();
  process.exit(0);
}

main().catch((err) => {
  console.error('❌ Error:', err);
  process.exit(1);
});
