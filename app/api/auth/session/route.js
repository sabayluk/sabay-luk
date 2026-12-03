import { NextResponse } from 'next/server';
import { supabaseServerAdmin } from '../../../../lib/supabaseServer';
import {
  getVerifiedSessionFromRequest,
  attachSessionCookie,
  clearSessionCookie,
  timingSafeEqualStr,
  getClientIp,
  checkAuthRateLimit,
  recordAuthFailure,
  clearAuthFailures
} from '../../../../lib/serverAuth';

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

    // Query authoritative store from DB
    const { data: storeRow } = await supabaseServerAdmin
      .from('stores')
      .select('id, slug, status, owner_name, owner_username, pin, settings')
      .or(`id.eq.${storeId},slug.eq.${storeId}`)
      .maybeSingle();

    const resolvedStoreId = storeRow?.id || storeId;
    const isMasterStore = resolvedStoreId === 'store_default_sabayluk';
    const envMasterPass = (process.env.ADMIN_MASTER_PASSWORD || '').trim();

    let verified = false;
    let isMaster = false;
    let resolvedRole = 'ADMIN';
    let resolvedStaffId = staffId || (isMasterStore ? 'STAFF-1' : `STAFF-${resolvedStoreId}-OWNER`);

    // 1. Check Master Owner login (Strict password required!)
    if (isMasterStore && (identifier === 'sengsoveasna93@gmail.com' || identifier === 'admin' || staffId === 'STAFF-1')) {
      const dbMasterPin = (storeRow?.pin || storeRow?.settings?.pin || '1234').toString().trim();
      const dbMasterPass = (storeRow?.settings?.owner_password || dbMasterPin).toString().trim();
      if (
        (envMasterPass && timingSafeEqualStr(credential, envMasterPass)) ||
        timingSafeEqualStr(credential, dbMasterPin) ||
        timingSafeEqualStr(credential, dbMasterPass)
      ) {
        verified = true;
        isMaster = true;
        resolvedRole = 'ADMIN';
        resolvedStaffId = 'STAFF-1';
      }
    } else if (accountType === 'owner') {
      if (storeRow) {
        const ownerPin = (storeRow.pin || storeRow.settings?.pin || '').toString().trim();
        const ownerPass = (storeRow.settings?.owner_password || ownerPin).toString().trim();
        if (
          (ownerPin && timingSafeEqualStr(credential, ownerPin)) ||
          (ownerPass && timingSafeEqualStr(credential, ownerPass))
        ) {
          verified = true;
          isMaster = isMasterStore;
          resolvedRole = 'ADMIN';
        }
      }
    } else if (accountType === 'staff') {
      // Staff login: check store staff list synced in storeRow.settings.staffList or verified staff credential
      const staffList = Array.isArray(storeRow?.settings?.staffList) ? storeRow.settings.staffList : [];
      const matchedStaff = staffList.find(s =>
        (staffId && s.id === staffId) ||
        (identifier && ((s.email || '').toLowerCase() === identifier || (s.username || '').toLowerCase() === identifier))
      );
      if (matchedStaff) {
        const sPin = (matchedStaff.pin || '').toString().trim();
        const sPass = (matchedStaff.password || sPin).toString().trim();
        if (
          (sPin && timingSafeEqualStr(staffPin, sPin)) ||
          (sPass && timingSafeEqualStr(staffPin, sPass))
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
