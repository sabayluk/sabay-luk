import { supabaseServerAdmin } from '../../../../lib/supabaseServer';
import { getPhnomPenhDateStr } from '../../../../lib/planExpiryAlertEngine';
import { getStorePlanExpiryInfo, STORE_PLANS } from '../../../../lib/stores';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function addDaysToYmd(ymd, deltaDays) {
  const [y, m, d] = String(ymd).split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

async function dispatchTelegramCronAction({ origin, action, store, expiry, autoPurgeScheduledDate = '' }) {
  const planInfo = STORE_PLANS[store.plan] || { name: store.plan || 'PAID' };
  const renewalUrl = `${origin}/plans?store=${store.slug || store.id}`;
  const cronSecret = (process.env.CRON_SECRET || process.env.ADMIN_SECRET || '').trim();

  const res = await fetch(`${origin}/api/telegram`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(cronSecret ? { 'x-cron-secret': cronSecret } : {})
    },
    body: JSON.stringify({
      action,
      storeId: store.id,
      storeSlug: store.slug,
      storeName: store.name,
      ownerName: store.owner_name || 'ម្ចាស់ហាង',
      phone: store.phone || '',
      telegram: store.telegram || '',
      telegramChatId: store.settings?.telegramChatId || '',
      telegramBotUsername: store.settings?.telegramBotUsername || '',
      planKey: store.plan,
      planName: planInfo.name,
      daysUsed: expiry.daysUsed,
      daysLeft: expiry.daysLeft,
      isExpired: expiry.isExpired,
      formattedExpiry: expiry.formattedExpiry,
      autoPurgeScheduledDate,
      renewalUrl
    })
  });
  return res.json().catch(() => ({ success: false }));
}

async function purgeStoreFromDatabaseServer(store, reason = 'អត់បង់ប្រាក់លើស ៣ ខែ (Auto-Purge)') {
  const targetId = store.id;
  const targetSlug = store.slug || store.id;

  // Record deletion in flagship store's deleted_stores_log before removing
  try {
    const { data: flagshipRow } = await supabaseServerAdmin
      .from('stores')
      .select('settings')
      .eq('id', 'store_default_sabayluk')
      .maybeSingle();
    if (flagshipRow) {
      const curLogs = Array.isArray(flagshipRow.settings?.deleted_stores_log) ? flagshipRow.settings.deleted_stores_log : [];
      const logEntry = {
        id: targetId,
        slug: targetSlug,
        name: store.name || targetSlug,
        plan: store.plan || 'FREE',
        owner_name: store.owner_name || '',
        phone: store.phone || '',
        reason,
        deleted_by: 'System Auto-Cron',
        deleted_at: new Date().toISOString()
      };
      await supabaseServerAdmin
        .from('stores')
        .update({
          settings: {
            ...(flagshipRow.settings || {}),
            deleted_stores_log: [logEntry, ...curLogs].slice(0, 200)
          }
        })
        .eq('id', 'store_default_sabayluk');
    }
  } catch (_) {}

  const tables = [
    'products',
    'orders',
    'customers',
    'categories',
    'expenses',
    'feedbacks',
    'subscription_payments'
  ];

  for (const tbl of tables) {
    try {
      await supabaseServerAdmin
        .from(tbl)
        .delete()
        .or(`store_id.eq.${targetId},store_id.eq.${targetSlug}`);
    } catch (e) {
      console.warn(`Auto-purge cleanup notice (${tbl}):`, e?.message || e);
    }
  }

  try {
    await supabaseServerAdmin.from('store_secrets').delete().eq('store_id', targetId);
  } catch (_) {}

  await supabaseServerAdmin
    .from('stores')
    .delete()
    .or(`id.eq.${targetId},slug.eq.${targetSlug}`);
}

// ⭐️ Daily Cron Job: 7-Day Expiry Alerts + 90-Day (3-Month) Unpaid Auto-Purge with Warning ⭐️
export async function GET(request) {
  try {
    const url = new URL(request.url);

    // 🛡️ SECURITY GUARD: Protect Cron Trigger against unauthorized external spam 🛡️
    const cronSecret = process.env.CRON_SECRET;
    const authHeader = request.headers.get('authorization');
    const secretQuery = url.searchParams.get('secret');
    const isLocalDev = process.env.NODE_ENV === 'development' || url.hostname === 'localhost' || url.hostname === '127.0.0.1';

    if (!isLocalDev && cronSecret && authHeader !== `Bearer ${cronSecret}` && secretQuery !== cronSecret) {
      return Response.json({ success: false, error: 'Unauthorized cron invocation' }, { status: 401 });
    }

    const force = url.searchParams.get('force') === 'true';
    const origin = url.origin || process.env.NEXT_PUBLIC_SITE_URL || 'https://www.sabayluk.com';
    const todayStr = getPhnomPenhDateStr();

    const { data: rawStores, error: storesErr } = await supabaseServerAdmin
      .from('stores')
      .select('id, name, slug, telegram, phone, owner_name, plan, created_at, updated_at, settings, status');

    if (storesErr) throw storesErr;

    const results = [];

    for (const raw of (rawStores || [])) {
      const store = {
        ...raw,
        plan_expires_at: raw.settings?.plan_expires_at || null,
        billing_cycle: raw.settings?.billing_cycle || 'monthly'
      };
      if (store.id === 'store_default_sabayluk') continue;

      // 0. FREE Plan Rules:
      //    (a) 90-Day Inactivity (មិនអនឡាញ ៣ ខែ): Warn & auto-delete entire store + all data!
      //    (b) 90-Day Excess-Data Cleanup: Keep 15 Free products + 1 Admin, delete ONLY excess!
      if (store.plan === 'FREE') {
        const lastActiveStr = store.settings?.last_activity_at || store.updated_at || store.created_at;
        const inactivityDays = lastActiveStr
          ? Math.max(0, Math.floor((Date.now() - new Date(lastActiveStr).getTime()) / (1000 * 60 * 60 * 24)))
          : 0;

        if (inactivityDays >= 83) {
          const inactivePurgeDate = store.settings?.freeInactivePurgeDate || '';
          const lastActFormatted = lastActiveStr ? new Date(lastActiveStr).toISOString().slice(0, 10) : '—';
          const expiryMock = { daysUsed: inactivityDays, daysLeft: -(inactivityDays), isExpired: true, formattedExpiry: lastActFormatted };

          if (!inactivePurgeDate) {
            const nextPurgeDate = inactivityDays >= 90
              ? addDaysToYmd(todayStr, 1)
              : addDaysToYmd(todayStr, Math.max(1, 90 - inactivityDays));

            await dispatchTelegramCronAction({
              origin,
              action: 'store_purge_warning',
              store,
              expiry: expiryMock,
              autoPurgeScheduledDate: nextPurgeDate
            });

            await supabaseServerAdmin
              .from('stores')
              .update({
                settings: {
                  ...(store.settings || {}),
                  freeInactivePurgeDate: nextPurgeDate,
                  lastExpiryAlertDate: todayStr
                },
                updated_at: new Date().toISOString()
              })
              .eq('id', store.id);

            results.push({
              store: store.name,
              action: 'free_inactive_purge_warning_sent',
              inactivityDays,
              autoPurgeScheduledDate: nextPurgeDate
            });
            continue;
          }

          if (inactivityDays >= 90 && todayStr >= inactivePurgeDate) {
            const delNotice = await dispatchTelegramCronAction({
              origin,
              action: 'store_auto_deleted_unpaid',
              store,
              expiry: expiryMock
            });
            await purgeStoreFromDatabaseServer(store, 'គម្រោង Free មិនអនឡាញលើស ៣ ខែ (Auto-Purge)');
            results.push({
              store: store.name,
              action: 'auto_purged_free_inactive_3_months',
              inactivityDays,
              notifiedStoreOwner: Boolean(delNotice?.sentToStoreOwner)
            });
            continue;
          }
        }

        const downgradedAtRaw = store.settings?.downgradedToFreeAt;
        if (downgradedAtRaw && !store.settings?.freeExcessPurgedAt) {
          const daysFrozen = Math.max(0, Math.floor((Date.now() - new Date(downgradedAtRaw).getTime()) / (1000 * 60 * 60 * 24)));
          const { data: prodRows } = await supabaseServerAdmin
            .from('products')
            .select('id, created_at')
            .or(`store_id.eq.${store.id},store_id.eq.${store.slug || store.id}`)
            .order('created_at', { ascending: true });
          const excessProdIds = Array.isArray(prodRows) && prodRows.length > 15
            ? prodRows.slice(15).map(r => r.id)
            : [];

          if (daysFrozen >= 90 && excessProdIds.length > 0) {
            await supabaseServerAdmin.from('products').delete().in('id', excessProdIds);
            const curStaff = Array.isArray(store.settings?.staff_list) ? store.settings.staff_list : null;
            const trimmedStaff = curStaff && curStaff.length > 1 ? [curStaff[0]] : curStaff;
            await supabaseServerAdmin
              .from('stores')
              .update({
                settings: {
                  ...(store.settings || {}),
                  ...(trimmedStaff ? { staff_list: trimmedStaff } : {}),
                  freeExcessPurgedAt: todayStr
                },
                updated_at: new Date().toISOString()
              })
              .eq('id', store.id);
            results.push({ store: store.name, action: 'purged_free_excess_only', deletedProducts: excessProdIds.length });
          } else if (daysFrozen >= 83 && daysFrozen < 90 && excessProdIds.length > 0 && store.settings?.lastExpiryAlertDate !== todayStr) {
            const expiryMock = { daysUsed: daysFrozen, daysLeft: -(daysFrozen), isExpired: true, formattedExpiry: addDaysToYmd(downgradedAtRaw.slice(0, 10), 90) };
            await dispatchTelegramCronAction({
              origin,
              action: 'store_purge_warning',
              store,
              expiry: expiryMock,
              autoPurgeScheduledDate: addDaysToYmd(downgradedAtRaw.slice(0, 10), 90)
            });
            await supabaseServerAdmin
              .from('stores')
              .update({
                settings: { ...(store.settings || {}), lastExpiryAlertDate: todayStr },
                updated_at: new Date().toISOString()
              })
              .eq('id', store.id);
            results.push({ store: store.name, action: 'free_excess_purge_warning_sent', daysLeft: 90 - daysFrozen });
          }
        }
        continue;
      }

      const expiry = getStorePlanExpiryInfo(store);
      const overdueDays = expiry?.isExpired ? Math.max(0, Math.abs(expiry.daysLeft || 0)) : 0;
      const hasPendingPayment = Boolean(store.settings?.pending_payment);

      // 1. 90-Day (3-Month) Auto-Purge Check (with mandatory pre-deletion warning first)
      if (overdueDays >= 83 && !hasPendingPayment) {
        const scheduledDate = store.settings?.autoPurgeScheduledDate || '';

        if (!scheduledDate) {
          const nextPurgeDate = overdueDays >= 90
            ? addDaysToYmd(todayStr, 1)
            : addDaysToYmd(todayStr, Math.max(1, 90 - overdueDays));

          const warnRes = await dispatchTelegramCronAction({
            origin,
            action: 'store_purge_warning',
            store,
            expiry,
            autoPurgeScheduledDate: nextPurgeDate
          });

          await supabaseServerAdmin
            .from('stores')
            .update({
              settings: {
                ...(store.settings || {}),
                autoPurgeScheduledDate: nextPurgeDate,
                lastPurgeWarningDate: todayStr,
                lastExpiryAlertDate: todayStr
              },
              updated_at: new Date().toISOString()
            })
            .eq('id', store.id);

          results.push({
            store: store.name,
            action: 'purge_warning_sent',
            autoPurgeScheduledDate: nextPurgeDate,
            sentToStoreOwner: Boolean(warnRes?.sentToStoreOwner)
          });
          continue;
        }

        if (overdueDays >= 90 && todayStr >= scheduledDate) {
          const delNotice = await dispatchTelegramCronAction({
            origin,
            action: 'store_auto_deleted_unpaid',
            store,
            expiry
          });
          await purgeStoreFromDatabaseServer(store);
          results.push({
            store: store.name,
            action: 'auto_purged_unpaid_3_months',
            overdueDays,
            notifiedStoreOwner: Boolean(delNotice?.sentToStoreOwner)
          });
          continue;
        }
      }

      // 2. Normal <= 7 Days Expiring / Overdue Daily Alert
      if (expiry.daysLeft <= 7 && store.status !== 'SUSPENDED') {
        const lastSent = store.settings?.lastExpiryAlertDate;
        if (!force && lastSent === todayStr) {
          results.push({ store: store.name, status: 'skipped_already_sent_today' });
          continue;
        }

        const res = await dispatchTelegramCronAction({
          origin,
          action: 'store_plan_expiring_alert',
          store,
          expiry
        });

        if (res?.success) {
          await supabaseServerAdmin
            .from('stores')
            .update({
              settings: { ...(store.settings || {}), lastExpiryAlertDate: todayStr },
              updated_at: new Date().toISOString()
            })
            .eq('id', store.id);
        }

        results.push({ store: store.name, daysLeft: expiry.daysLeft, ...res });
      }
    }

    return Response.json({
      success: true,
      today: todayStr,
      totalChecked: (rawStores || []).length,
      actionsProcessed: results.length,
      results
    });
  } catch (err) {
    return Response.json({
      success: false,
      error: err.message
    }, { status: 500 });
  }
}
