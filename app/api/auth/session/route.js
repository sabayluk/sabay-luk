import { NextResponse } from 'next/server';
import { supabaseServerAdmin, hasServiceRoleKey } from '../../../../lib/supabaseServer';
import {
  getVerifiedSessionFromRequest,
  attachSessionCookie,
  clearSessionCookie,
  timingSafeEqualStr,
  hashPasswordScrypt,
  verifyPasswordSecret,
  isHashedSecret,
  isWeakDefaultPassword,
  getClientIp,
  checkAuthRateLimit,
  recordAuthFailure,
  clearAuthFailures
} from '../../../../lib/serverAuth';

function isPlaceholderMarker(val) {
  const s = String(val ?? '').trim();
  return !s || s === '__VAULT__' || s === '__PROTECTED_IN_VAULT__' || s === '__HASHED__';
}

function verifyStoreOwnerCredential(candidate, storeRow, secretRow, isMasterStore) {
  const input = String(candidate ?? '').trim();
  if (!input) return { matched: false, usedEnvMaster: false };

  const envMasterPass = (process.env.ADMIN_MASTER_PASSWORD || '').trim();
  if (isMasterStore && envMasterPass && !isWeakDefaultPassword(envMasterPass) && timingSafeEqualStr(input, envMasterPass)) {
    return { matched: true, usedEnvMaster: true };
  }

  const vaultAdminPin = (secretRow?.admin_pin || '').trim();
  const settingsHash = (storeRow?.settings?.owner_password_hash || '').trim();

  // 1. Authoritative hashed secrets are EXCLUSIVE — NEVER fall back to stale plaintext/1234 columns!
  if (isHashedSecret(vaultAdminPin)) {
    return { matched: verifyPasswordSecret(input, vaultAdminPin), usedEnvMaster: false };
  }
  if (isHashedSecret(settingsHash)) {
    return { matched: verifyPasswordSecret(input, settingsHash), usedEnvMaster: false };
  }

  // 2. Legacy unhashed records: prefer non-weak custom password(s) and IGNORE leftover '1234' once a real password exists!
  const staffList = getStoreStaffArray(storeRow);
  const ownerStaff = staffList.find(s => s && (s.role === 'ADMIN' || s.id === 'STAFF-1' || String(s.id || '').includes('OWNER')));
  const staffAdminCreds = [ownerStaff?.passwordHash, ownerStaff?.password, ownerStaff?.pin];

  const rawCandidates = [
    vaultAdminPin,
    storeRow?.settings?.owner_password,
    storeRow?.settings?.pin,
    storeRow?.pin,
    ...staffAdminCreds
  ]
    .map(v => String(v ?? '').trim())
    .filter(v => !isPlaceholderMarker(v));

  if (rawCandidates.length === 0) {
    return { matched: isMasterStore && timingSafeEqualStr(input, '1234'), usedEnvMaster: false };
  }

  const strongCandidates = rawCandidates.filter(c => !isWeakDefaultPassword(c));
  const activePool = strongCandidates.length > 0 ? strongCandidates : rawCandidates;

  const matched = activePool.some(secret => verifyPasswordSecret(input, secret));
  return { matched, usedEnvMaster: false };
}

function getStoreStaffArray(storeRow) {
  if (Array.isArray(storeRow?.settings?.staff_list) && storeRow.settings.staff_list.length > 0) {
    return storeRow.settings.staff_list;
  }
  if (Array.isArray(storeRow?.settings?.staffList) && storeRow.settings.staffList.length > 0) {
    return storeRow.settings.staffList;
  }
  return [];
}

/**
 * 🔐 GET /api/auth/session
 * ពិនិត្យស្ថានភាព Session Cookie (HttpOnly HMAC-Signed)
 */
export async function GET(request) {
  const session = getVerifiedSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ authenticated: false, session: null }, { status: 200 });
  }
  return NextResponse.json({
    authenticated: true,
    session: {
      storeId: session.storeId,
      staffId: session.staffId,
      role: session.role,
      isMaster: Boolean(session.isMaster),
      exp: session.exp
    }
  });
}

/**
 * 🔐 POST /api/auth/session
 * ចេញ Session Cookie ផ្លូវការក្រោយផ្ទៀងផ្ទាត់ពាក្យសម្ងាត់លើ Server (មាន Rate Limit ការពារ Brute-Force ៥ ដងជាប់សោ)
 */
export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const action = body.action || 'login';

    if (action === 'logout') {
      const res = NextResponse.json({ success: true, message: 'Logged out safely' });
      return clearSessionCookie(res);
    }

    const storeId = (body.storeId || 'store_default_sabayluk').trim();
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(storeId)) {
      return NextResponse.json({ success: false, message: 'Invalid store identifier' }, { status: 400 });
    }

    // Query authoritative store from DB
    const { data: storeRow, error: storeQueryErr } = await supabaseServerAdmin
      .from('stores')
      .select('id, slug, status, owner_name, owner_username, pin, settings')
      .or(`id.eq.${storeId},slug.eq.${storeId}`)
      .maybeSingle();

    const resolvedStoreId = storeRow?.id || storeId;
    const isMasterStore = resolvedStoreId === 'store_default_sabayluk';

    let secretRow = null;
    if (hasServiceRoleKey) {
      try {
        const { data } = await supabaseServerAdmin
          .from('store_secrets')
          .select('store_id, admin_pin')
          .eq('store_id', resolvedStoreId)
          .maybeSingle();
        if (data) secretRow = data;
      } catch (_) {}
    }

    // 🔐 ACTION: Verify Admin / Super Owner Password for sensitive dashboard controls (Plan change, Suspend, Delete, Renew)
    if (action === 'verify_admin_password') {
      const ip = getClientIp(request);
      const rateKey = `${ip}:${resolvedStoreId}:verify_admin_password`;
      const rateStatus = checkAuthRateLimit(rateKey);
      if (!rateStatus.allowed) {
        return NextResponse.json({
          success: false,
          locked: true,
          retryAfterSec: rateStatus.retryAfterSec,
          message: `🛑 អ្នកបានវាយពាក្យសម្ងាត់ខុសច្រើនដងពេក! សូមរង់ចាំ ${Math.ceil(rateStatus.retryAfterSec / 60)} នាទីទៀត (${rateStatus.retryAfterSec} វិនាទី)។`
        }, { status: 429 });
      }

      const candidate = String(body.credential || body.password || '').trim();
      if (!candidate) {
        return NextResponse.json({ success: false, message: 'សូមបញ្ចូលលេខសម្ងាត់ Admin / Super Owner!' }, { status: 400 });
      }

      const checkRes = verifyStoreOwnerCredential(candidate, storeRow, secretRow, isMasterStore);
      let staffMatched = false;
      if (!checkRes.matched) {
        const staffArr = getStoreStaffArray(storeRow);
        staffMatched = staffArr.some(s =>
          s &&
          (s.role === 'ADMIN' || s.id === 'STAFF-1' || String(s.id || '').includes('OWNER')) &&
          (
            verifyPasswordSecret(candidate, s.passwordHash) ||
            verifyPasswordSecret(candidate, s.password) ||
            verifyPasswordSecret(candidate, s.pin)
          )
        );
      }

      if (!checkRes.matched && !staffMatched) {
        const failRes = recordAuthFailure(rateKey);
        return NextResponse.json({
          success: false,
          locked: failRes.locked,
          remainingAttempts: Math.max(0, 5 - failRes.count),
          message: failRes.locked
            ? `🛑 បរាជ័យ ៥ ដងជាប់គ្នា! គណនីត្រូវបានចាក់សោបណ្ដោះអាសន្ន ${Math.ceil(failRes.retryAfterSec / 60)} នាទី។`
            : `❌ លេខសម្ងាត់ Admin មិនត្រឹមត្រូវទេ! (នៅសល់ ${Math.max(0, 5 - failRes.count)} ដង)`
        }, { status: failRes.locked ? 429 : 401 });
      }

      clearAuthFailures(rateKey);
      const res = NextResponse.json({ success: true, verified: true });
      return attachSessionCookie(res, {
        storeId: resolvedStoreId,
        staffId: isMasterStore ? 'STAFF-1' : `STAFF-${resolvedStoreId}-OWNER`,
        role: 'ADMIN',
        isMaster: isMasterStore
      });
    }

    // 🔐 ACTION: Seal newly registered store password (hashes initial password immediately!)
    if (action === 'seal_new_store_password') {
      const rawPassword = String(body.password || body.credential || '').trim();
      if (!rawPassword || rawPassword.length < 6) {
        return NextResponse.json({ success: false, message: 'លេខសម្ងាត់ថ្មីត្រូវមានយ៉ាងហោចណាស់ ៦ ខ្ទង់!' }, { status: 400 });
      }
      if (!storeRow) {
        return NextResponse.json({ success: false, message: 'រកមិនឃើញហាងក្នុងប្រព័ន្ធទេ' }, { status: 404 });
      }
      const existingSecret = (secretRow?.admin_pin || '').trim();
      const existingPin = (storeRow.pin || '').trim();
      const existingHash = (storeRow.settings?.owner_password_hash || '').trim();
      if (existingSecret || existingHash || isHashedSecret(existingPin) || existingPin === '__VAULT__') {
        return NextResponse.json({ success: false, message: 'Store password already sealed' }, { status: 409 });
      }
      if (existingPin && !timingSafeEqualStr(rawPassword, existingPin)) {
        return NextResponse.json({ success: false, message: 'Unauthorized password seal attempt' }, { status: 403 });
      }

      const hashedSecret = hashPasswordScrypt(rawPassword);
      const nowIso = new Date().toISOString();
      const nextSettings = { ...(storeRow.settings || {}) };
      delete nextSettings.owner_password;
      delete nextSettings.pin;
      nextSettings.owner_password_hash = hashedSecret;

      if (hasServiceRoleKey) {
        await supabaseServerAdmin.from('store_secrets').upsert({
          store_id: resolvedStoreId,
          admin_pin: hashedSecret,
          updated_at: nowIso
        }, { onConflict: 'store_id' });
      }

      await supabaseServerAdmin
        .from('stores')
        .update({
          pin: hasServiceRoleKey ? '__VAULT__' : hashedSecret,
          settings: nextSettings,
          updated_at: nowIso
        })
        .eq('id', resolvedStoreId);

      const res = NextResponse.json({
        success: true,
        sealed: true,
        protectedInVault: hasServiceRoleKey
      });
      return attachSessionCookie(res, {
        storeId: resolvedStoreId,
        staffId: isMasterStore ? 'STAFF-1' : `STAFF-${resolvedStoreId}-OWNER`,
        role: 'ADMIN',
        isMaster: isMasterStore
      });
    }

    // 🔐 ACTION: Change Owner or Staff Password / PIN on Server (Standard Security)
    if (action === 'change_password') {
      const session = getVerifiedSessionFromRequest(request);
      if (!session) {
        return NextResponse.json({
          success: false,
          authRequired: true,
          message: '🔒 សូម Log out រួច Login ឡើងវិញម្ដងសិន ដើម្បីផ្ទៀងផ្ទាត់សិទ្ធិប្ដូរពាក្យសម្ងាត់!'
        }, { status: 401 });
      }
      if (!session.isMaster && (session.role !== 'ADMIN' || (session.storeId && session.storeId !== resolvedStoreId))) {
        return NextResponse.json({
          success: false,
          message: '⛔ មានតែម្ចាស់ហាង (Admin) ប៉ុណ្ណោះដែលមានសិទ្ធិប្ដូរពាក្យសម្ងាត់ហាងនេះ!'
        }, { status: 403 });
      }
      if (!storeRow) {
        return NextResponse.json({
          success: false,
          message: storeQueryErr?.message || `រកមិនឃើញហាង (${storeId}) ក្នុង Supabase Database ទេ!`
        }, { status: 404 });
      }

      const targetType = body.targetType === 'staff' ? 'staff' : 'owner';
      const targetStaffId = String(body.staffId || '').trim();
      const oldPassword = String(body.oldPassword || '').trim();
      const newPassword = String(body.newPassword || '').trim();

      if (!newPassword) {
        return NextResponse.json({ success: false, message: 'សូមបញ្ចូលលេខសម្ងាត់ថ្មី!' }, { status: 400 });
      }
      if (targetType === 'owner' && newPassword.length < 6) {
        return NextResponse.json({
          success: false,
          message: '🔒 ដើម្បីសុវត្ថិភាពស្តង់ដា ពាក្យសម្ងាត់ម្ចាស់ហាងត្រូវមានយ៉ាងហោចណាស់ ៦ ខ្ទង់ (គួរលាយអក្សរ និងលេខ)!'
        }, { status: 400 });
      }
      if (targetType === 'staff' && newPassword.length < 4) {
        return NextResponse.json({
          success: false,
          message: 'លេខសម្ងាត់ PIN បុគ្គលិកត្រូវមានយ៉ាងហោចណាស់ ៤ ខ្ទង់ឡើងទៅ!'
        }, { status: 400 });
      }
      if (targetType === 'owner' && isWeakDefaultPassword(newPassword)) {
        return NextResponse.json({
          success: false,
          message: `⚠️ "${newPassword}" ជាលេខសម្ងាត់ទូទៅងាយទាយ (ខ្សោយពេក)! សូមដាក់ពាក្យសម្ងាត់ផ្ទាល់ខ្លួនឱ្យរឹងមាំជាងនេះ។`
        }, { status: 400 });
      }

      const staffList = getStoreStaffArray(storeRow);

      // Verify old password when store owner changes own password (or Master changes Flagship password)
      if (targetType === 'owner' && (!session.isMaster || isMasterStore)) {
        if (!oldPassword) {
          return NextResponse.json({ success: false, message: 'សូមបញ្ចូលលេខសម្ងាត់ចាស់ដើម្បីផ្ទៀងផ្ទាត់សុវត្ថិភាព!' }, { status: 400 });
        }
        if (!verifyStoreOwnerCredential(oldPassword, storeRow, secretRow, isMasterStore).matched) {
          return NextResponse.json({ success: false, message: '❌ លេខសម្ងាត់ចាស់មិនត្រឹមត្រូវទេ! សូមពិនិត្យម្តងទៀត។' }, { status: 401 });
        }
      }

      // Collision checks against other accounts in the same store
      if (targetType === 'owner') {
        const collidingStaff = staffList.find(s =>
          s && s.role !== 'ADMIN' && !String(s.id || '').includes('OWNER') && s.id !== 'STAFF-1' &&
          (verifyPasswordSecret(newPassword, s.passwordHash) || verifyPasswordSecret(newPassword, s.pin) || verifyPasswordSecret(newPassword, s.password))
        );
        if (collidingStaff) {
          return NextResponse.json({
            success: false,
            message: `⚠️ លេខសម្ងាត់នេះជាន់គ្នាជាមួយបុគ្គលិក «${collidingStaff.name}»! សូមជ្រើសរើសលេខសម្ងាត់ផ្សេង។`
          }, { status: 400 });
        }
      } else {
        if (!targetStaffId) {
          return NextResponse.json({ success: false, message: 'សូមជ្រើសរើសបុគ្គលិកជាមុនសិន!' }, { status: 400 });
        }
        if (verifyStoreOwnerCredential(newPassword, storeRow, secretRow, isMasterStore).matched) {
          return NextResponse.json({
            success: false,
            message: '⚠️ លេខ PIN នេះជាន់គ្នាជាមួយលេខសម្ងាត់ម្ចាស់ហាង (Admin)! បុគ្គលិកត្រូវមានលេខ PIN ដាច់ដោយឡែកពីម្ចាស់ហាង។'
          }, { status: 400 });
        }
        const otherStaff = staffList.find(s =>
          s && s.id !== targetStaffId &&
          (verifyPasswordSecret(newPassword, s.passwordHash) || verifyPasswordSecret(newPassword, s.pin) || verifyPasswordSecret(newPassword, s.password))
        );
        if (otherStaff) {
          return NextResponse.json({
            success: false,
            message: `⚠️ លេខ PIN នេះត្រូវបានប្រើដោយបុគ្គលិក «${otherStaff.name}» រួចហើយ! សូមជ្រើសរើសលេខផ្សេង។`
          }, { status: 400 });
        }
      }

      const hashedSecret = hashPasswordScrypt(newPassword);
      const nowIso = new Date().toISOString();
      const nextSettings = { ...(storeRow.settings || {}) };
      delete nextSettings.staffList;

      if (targetType === 'owner') {
        delete nextSettings.owner_password;
        delete nextSettings.pin;
        nextSettings.owner_password_hash = hashedSecret;

        if (Array.isArray(staffList) && staffList.length > 0) {
          nextSettings.staff_list = staffList.map(stf => {
            if (stf && (stf.role === 'ADMIN' || stf.id === 'STAFF-1' || stf.id === `STAFF-${resolvedStoreId}-OWNER`)) {
              return {
                ...stf,
                pin: '__VAULT__',
                password: '',
                passwordHash: hashedSecret,
                pinLength: newPassword.length
              };
            }
            return stf;
          });
        }

        if (hasServiceRoleKey) {
          const { error: vaultErr } = await supabaseServerAdmin
            .from('store_secrets')
            .upsert({
              store_id: resolvedStoreId,
              admin_pin: hashedSecret,
              updated_at: nowIso
            }, { onConflict: 'store_id' });
          if (vaultErr) {
            return NextResponse.json({
              success: false,
              message: `បរាជ័យក្នុងការរក្សាទុកក្នុង Server Vault: ${vaultErr.message}`
            }, { status: 500 });
          }
        }

        const { error: storeUpErr } = await supabaseServerAdmin
          .from('stores')
          .update({
            pin: hasServiceRoleKey ? '__VAULT__' : hashedSecret,
            settings: nextSettings,
            updated_at: nowIso
          })
          .eq('id', resolvedStoreId);

        if (storeUpErr) {
          return NextResponse.json({
            success: false,
            message: `បរាជ័យក្នុងការកែប្រែពាក្យសម្ងាត់ក្នុង Database: ${storeUpErr.message}`
          }, { status: 500 });
        }

        return NextResponse.json({
          success: true,
          targetType: 'owner',
          protectedInVault: hasServiceRoleKey,
          pinLength: newPassword.length,
          message: `🎉 បានប្តូរពាក្យសម្ងាត់ម្ចាស់ហាង និងអ៊ិនគ្រីបសុវត្ថិភាពស្តង់ដារួចរាល់!`
        });
      } else {
        const targetObj = staffList.find(s => s && s.id === targetStaffId);
        if (!targetObj) {
          return NextResponse.json({ success: false, message: 'រកមិនឃើញគណនីបុគ្គលិកនេះក្នុង Database ទេ!' }, { status: 404 });
        }
        nextSettings.staff_list = staffList.map(stf => {
          if (stf && stf.id === targetStaffId) {
            return {
              ...stf,
              pin: '__HASHED__',
              password: '',
              passwordHash: hashedSecret,
              pinLength: newPassword.length
            };
          }
          return stf;
        });

        const { error: staffUpErr } = await supabaseServerAdmin
          .from('stores')
          .update({
            settings: nextSettings,
            updated_at: nowIso
          })
          .eq('id', resolvedStoreId);

        if (staffUpErr) {
          return NextResponse.json({
            success: false,
            message: `បរាជ័យក្នុងការប្ដូរ PIN បុគ្គលិក: ${staffUpErr.message}`
          }, { status: 500 });
        }

        return NextResponse.json({
          success: true,
          targetType: 'staff',
          staffId: targetStaffId,
          pinLength: newPassword.length,
          message: `🎉 បានប្តូរលេខ PIN សម្រាប់ «${targetObj.name || 'បុគ្គលិក'}» និងអ៊ិនគ្រីបសុវត្ថិភាពរួចរាល់!`
        });
      }
    }

    // 🔐 ACTION: Verify & Sign In (or quick staff PIN verification)
    const identifier = (body.identifier || '').trim().toLowerCase();
    const credential = String(body.credential || '').trim();
    const accountType = body.accountType || 'owner';
    const staffId = (body.staffId || '').trim();
    const staffPin = String(body.staffPin || credential || '').trim();

    const ip = getClientIp(request);
    const rateKey = `${ip}:${storeId}:${identifier || staffId || accountType}`;
    const rateStatus = checkAuthRateLimit(rateKey);
    if (!rateStatus.allowed) {
      return NextResponse.json({
        success: false,
        locked: true,
        retryAfterSec: rateStatus.retryAfterSec,
        message: `🛑 អ្នកបានវាយពាក្យសម្ងាត់ខុសច្រើនដងពេក! សូមរង់ចាំ ${Math.ceil(rateStatus.retryAfterSec / 60)} នាទីទៀត (${rateStatus.retryAfterSec} វិនាទី)។`
      }, { status: 429 });
    }

    if (!credential && !staffPin) {
      return NextResponse.json({ success: false, message: 'សូមបញ្ចូលពាក្យសម្ងាត់ ឬលេខ PIN!' }, { status: 400 });
    }

    let verified = false;
    let usedEnvMaster = false;
    let isMaster = false;
    let resolvedRole = 'ADMIN';
    let resolvedStaffId = staffId || (isMasterStore ? 'STAFF-1' : `STAFF-${resolvedStoreId}-OWNER`);

    // 1. Check Master Owner login
    if (isMasterStore && (identifier === 'sengsoveasna93@gmail.com' || identifier === 'admin' || staffId === 'STAFF-1')) {
      const checkRes = verifyStoreOwnerCredential(credential, storeRow, secretRow, true);
      if (checkRes.matched) {
        verified = true;
        usedEnvMaster = checkRes.usedEnvMaster;
        isMaster = true;
        resolvedRole = 'ADMIN';
        resolvedStaffId = 'STAFF-1';
      }
    } else if (accountType === 'owner') {
      if (storeRow) {
        const checkRes = verifyStoreOwnerCredential(credential, storeRow, secretRow, isMasterStore);
        if (checkRes.matched) {
          verified = true;
          usedEnvMaster = checkRes.usedEnvMaster;
          isMaster = isMasterStore;
          resolvedRole = 'ADMIN';
        }
      }
    } else if (accountType === 'staff') {
      const staffList = getStoreStaffArray(storeRow);
      const matchedStaff = staffList.find(s =>
        (staffId && s.id === staffId) ||
        (identifier && ((s.email || '').toLowerCase() === identifier || (s.username || '').toLowerCase() === identifier))
      );
      if (matchedStaff) {
        if (
          verifyPasswordSecret(staffPin, matchedStaff.passwordHash) ||
          verifyPasswordSecret(staffPin, matchedStaff.pin) ||
          verifyPasswordSecret(staffPin, matchedStaff.password)
        ) {
          verified = true;
          resolvedRole = matchedStaff.role || 'STAFF';
          resolvedStaffId = matchedStaff.id;
          isMaster = Boolean(isMasterStore && (matchedStaff.role === 'ADMIN' || matchedStaff.permissions?.stores));
        }
      }
    }

    if (!verified) {
      const failRes = recordAuthFailure(rateKey);
      return NextResponse.json({
        success: false,
        locked: failRes.locked,
        retryAfterSec: failRes.retryAfterSec,
        remainingAttempts: Math.max(0, 5 - failRes.count),
        message: failRes.locked
          ? `🛑 បរាជ័យ ៥ ដងជាប់គ្នា! គណនីត្រូវបានចាក់សោបណ្ដោះអាសន្ន ${Math.ceil(failRes.retryAfterSec / 60)} នាទី។`
          : `❌ លេខកូដ PIN ឬពាក្យសម្ងាត់មិនត្រឹមត្រូវ! (នៅសល់ ${Math.max(0, 5 - failRes.count)} ដង)`
      }, { status: failRes.locked ? 429 : 401 });
    }

    // 🔄 Opportunistic auto-seal: upgrade legacy plaintext owner password to scrypt hash & purge stale '1234' from DB!
    if (
      storeRow &&
      !usedEnvMaster &&
      (accountType === 'owner' || resolvedStaffId === 'STAFF-1' || resolvedStaffId.includes('OWNER')) &&
      !isHashedSecret(secretRow?.admin_pin) &&
      !isHashedSecret(storeRow?.settings?.owner_password_hash) &&
      !isWeakDefaultPassword(credential)
    ) {
      try {
        const hashedSecret = hashPasswordScrypt(credential);
        const nowIso = new Date().toISOString();
        const nextSettings = { ...(storeRow.settings || {}) };
        delete nextSettings.owner_password;
        delete nextSettings.pin;
        delete nextSettings.staffList;
        nextSettings.owner_password_hash = hashedSecret;
        const staffArr = getStoreStaffArray(storeRow);
        if (staffArr.length > 0) {
          nextSettings.staff_list = staffArr.map(stf =>
            stf && (stf.role === 'ADMIN' || stf.id === 'STAFF-1' || stf.id === `STAFF-${resolvedStoreId}-OWNER`)
              ? { ...stf, pin: '__VAULT__', password: '', passwordHash: hashedSecret, pinLength: credential.length }
              : stf
          );
        }
        if (hasServiceRoleKey) {
          await supabaseServerAdmin.from('store_secrets').upsert({
            store_id: resolvedStoreId,
            admin_pin: hashedSecret,
            updated_at: nowIso
          }, { onConflict: 'store_id' });
        }
        await supabaseServerAdmin.from('stores').update({
          pin: hasServiceRoleKey ? '__VAULT__' : hashedSecret,
          settings: nextSettings,
          updated_at: nowIso
        }).eq('id', resolvedStoreId);
      } catch (_) {}
    }

    clearAuthFailures(rateKey);
    const res = NextResponse.json({
      success: true,
      session: {
        storeId: resolvedStoreId,
        staffId: resolvedStaffId,
        role: resolvedRole,
        isMaster
      }
    });
    return attachSessionCookie(res, {
      storeId: resolvedStoreId,
      staffId: resolvedStaffId,
      role: resolvedRole,
      isMaster
    });
  } catch (err) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
