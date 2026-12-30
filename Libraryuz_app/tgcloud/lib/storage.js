import { db, cache, kv } from 'sdk';
import { eq, desc, sql } from 'sdk/db';
import { users, logs, queryStats } from '../schema.js';
import { escapeHtml, cleanQuery, hashKey } from './nlp.js';

export const MENU_VERSION = 4;

export function makeBookKey(provider, id) {
  return `${provider}:${String(id)}`.slice(0, 80);
}

export async function needsMenuRefresh(userId) {
  if (!userId) return false;
  try {
    const v = await kv.get(`mv:${userId}`);
    return v !== MENU_VERSION;
  } catch {
    return false;
  }
}

export async function markMenuRefreshed(userId) {
  if (!userId) return;
  try {
    await kv.set(`mv:${userId}`, MENU_VERSION);
  } catch {}
}

// ---------------------------------------------------------
// Admin Check
// ---------------------------------------------------------
export async function isUserAdmin(userId) {
  if (!userId) return false;
  try {
    const ids = await kv.get('admin:ids');
    if (Array.isArray(ids)) return ids.includes(Number(userId));
  } catch {}
  return false;
}

// ---------------------------------------------------------
// Tier 0: Telegram PDF file_id Cache (persistent kv, 30-day TTL)
// ---------------------------------------------------------
export async function getCachedFileId(provider, id) {
  try {
    const key = `pfid:${hashKey(makeBookKey(provider, id))}`;
    return (await kv.get(key)) || null;
  } catch {
    return null;
  }
}

export async function setCachedFileId(provider, id, fileId) {
  if (!fileId) return;
  try {
    const key = `pfid:${hashKey(makeBookKey(provider, id))}`;
    await kv.set(key, fileId, { ttl: 2592000 }); // 30 days (max tgcloud ttl)
  } catch {}
}

// ---------------------------------------------------------
// Collision-Free Query Tokens (kv, 7-day TTL)
// ---------------------------------------------------------
export async function encodeQueryCallback(query) {
  const clean = cleanQuery(query);
  const bytes = new TextEncoder().encode(clean).length;
  if (bytes <= 28 && !clean.includes(':')) return clean;
  const tok = hashKey(clean).slice(0, 10);
  try {
    await kv.set(`qt:${tok}`, clean, { ttl: 604800 });
  } catch {}
  return tok;
}

export async function decodeQueryCallback(token, userId) {
  if (!token || token === '_last') {
    return (await getLastQuery(userId)) || 'Fizika';
  }
  if (token.length === 10 && /^[0-9a-f]{10}$/i.test(token)) {
    try {
      const val = await kv.get(`qt:${token}`);
      if (val) return val;
    } catch {}
    const last = await getLastQuery(userId);
    if (last) return last;
  }
  return token;
}

// ---------------------------------------------------------
// Recent Queries (kv, last 5 per user)
// ---------------------------------------------------------
export async function pushRecentQuery(userId, query) {
  const clean = String(query || '').trim();
  if (!userId || clean.length < 2) return;
  try {
    const existing = (await kv.get(`rq:${userId}`)) || [];
    const list = (Array.isArray(existing) ? existing : []).filter(
      (q) => String(q).toLowerCase() !== clean.toLowerCase()
    );
    list.unshift(clean.slice(0, 60));
    await kv.set(`rq:${userId}`, list.slice(0, 5), { ttl: 2592000 });
  } catch {}
}

export async function getRecentQueries(userId) {
  if (!userId) return [];
  try {
    const list = await kv.get(`rq:${userId}`);
    if (Array.isArray(list) && list.length > 0) return list;
  } catch {}
  const last = await getLastQuery(userId);
  return last ? [last] : [];
}

// ---------------------------------------------------------
// User Activity & Preferences (SQLite)
// ---------------------------------------------------------
export async function trackUserActivity(user, query) {
  if (!user?.id) return;
  const now = new Date();
  const username = user.username ? `@${user.username}` : null;
  const firstName = user.first_name || null;

  try {
    const existing = await db.select().from(users).where(eq(users.tgId, user.id)).get();
    if (existing) {
      const patch = { lastSeen: now };
      if (username) patch.username = username;
      if (firstName) patch.firstName = firstName;
      if (query) {
        patch.lastQuery = query;
        patch.queriesCount = (existing.queriesCount || 0) + 1;
      }
      await db.update(users).set(patch).where(eq(users.tgId, user.id)).run();
    } else {
      await db.insert(users).values({
        tgId: user.id,
        username,
        firstName,
        prefSource: 'all',
        lastQuery: query || null,
        queriesCount: query ? 1 : 0,
        firstSeen: now,
        lastSeen: now,
      }).run();
    }
    if (query) await pushRecentQuery(user.id, query);
  } catch (e) {
    console.error('trackUserActivity error:', e);
  }
}

export async function getUserPref(userId) {
  if (!userId) return 'all';
  try {
    const row = await db.select({ prefSource: users.prefSource }).from(users).where(eq(users.tgId, userId)).get();
    if (row && ['all', 'unilib', 'ziyonet', 'natlib', 'kitob', 'diss', 'press'].includes(row.prefSource)) {
      return row.prefSource;
    }
  } catch {}
  return 'all';
}

export async function setUserPref(userId, source) {
  if (!userId) return;
  try {
    await db.insert(users).values({
      tgId: userId,
      prefSource: source,
    }).onConflictDoUpdate({
      target: users.tgId,
      set: { prefSource: source, lastSeen: new Date() },
    }).run();
  } catch (e) {
    console.error('setUserPref error:', e);
  }
}

export async function getLastQuery(userId) {
  if (!userId) return '';
  try {
    const row = await db.select({ lastQuery: users.lastQuery }).from(users).where(eq(users.tgId, userId)).get();
    return row?.lastQuery || '';
  } catch {
    return '';
  }
}

// ---------------------------------------------------------
// Rate Limiting (cache)
// ---------------------------------------------------------
export async function checkRateLimit(userId) {
  if (!userId) return { allowed: true };
  try {
    const cdOk = await cache.add(`rl:cd:${userId}`, 1, { ttl: 2 });
    if (!cdOk) {
      return {
        allowed: false,
        retryAfterSec: 2,
        reason: "Kutubxona serverlariga bosim tushirmaslik uchun iltimos biroz kuting.",
      };
    }
    const burst = await cache.incr(`rl:min:${userId}`, 1, { ttl: 60 });
    if (burst > 25) {
      return {
        allowed: false,
        retryAfterSec: 30,
        reason: "1 daqiqa ichidagi qidiruv limiti (25 ta) to'ldi. Server yuklamasini himoyalash maqsadida kuting.",
      };
    }
  } catch {}
  return { allowed: true };
}

// ---------------------------------------------------------
// Logging & Admin Views (SQLite)
// ---------------------------------------------------------
export async function recordLog(entry) {
  try {
    await db.insert(logs).values({
      type: entry.type,
      level: entry.level || (entry.type === 'error' || entry.error ? 'error' : entry.type === 'rate_limit' ? 'warn' : 'info'),
      userId: entry.userId || 0,
      username: entry.username || null,
      query: entry.query || null,
      source: entry.source || null,
      page: entry.page ?? null,
      resultsCount: entry.resultsCount ?? null,
      durationMs: entry.durationMs ?? null,
      providerLatencies: entry.providerLatencies || null,
      cacheHit: Boolean(entry.cacheHit),
      fileTitle: entry.fileTitle || null,
      detail: entry.detail || null,
      error: entry.error || null,
    }).run();

    if (entry.type === 'search' && entry.query) {
      const q = entry.query.toLowerCase().trim();
      if (q) {
        await db.insert(queryStats).values({
          query: q,
          count: 1,
          lastSearched: new Date(),
        }).onConflictDoUpdate({
          target: queryStats.query,
          set: {
            count: sql`${queryStats.count} + 1`,
            lastSearched: new Date(),
          },
        }).run();
      }
    }
  } catch (e) {
    console.error('recordLog error:', e);
  }
}

function formatTashkentTime(d) {
  try {
    return new Date(d).toLocaleTimeString('uz-UZ', { timeZone: 'Asia/Tashkent' });
  } catch {
    return new Date(d).toISOString().slice(11, 19);
  }
}

function formatTashkentDateTime(d) {
  try {
    return new Date(d).toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent' });
  } catch {
    return new Date(d).toISOString().slice(0, 19).replace('T', ' ');
  }
}

export async function renderAdminDashboard() {
  const [userCount, totalSearches, inlineSearches, cacheHits, totalDownloads, rateLimitBlocks, errors, recentUsers, topQueries] =
    await Promise.all([
      db.$count(users),
      db.$count(logs, eq(logs.type, 'search')),
      db.$count(logs, eq(logs.type, 'inline')),
      db.$count(logs, sql`${logs.type} = 'search' AND ${logs.cacheHit} = 1`),
      db.$count(logs, eq(logs.type, 'download')),
      db.$count(logs, eq(logs.type, 'rate_limit')),
      db.$count(logs, eq(logs.type, 'error')),
      db.select().from(users).orderBy(desc(users.lastSeen)).limit(5).all(),
      db.select().from(queryStats).orderBy(desc(queryStats.count)).limit(5).all(),
    ]);

  const cacheRate = totalSearches > 0 ? ((cacheHits / totalSearches) * 100).toFixed(1) : '0.0';
  const topQueriesStr =
    topQueries.map((q, i) => `  ${i + 1}. <i>${escapeHtml(q.query)}</i> (${q.count}x)`).join('\n') ||
    "  (Hozircha yo'q)";

  let usersSection = '';
  if (recentUsers.length > 0) {
    usersSection =
      '\n<b>Oxirgi faol foydalanuvchilar:</b>\n' +
      recentUsers
        .map((u) => {
          const name = u.username || u.firstName || `ID: ${u.tgId}`;
          const lastQ = u.lastQuery ? ` | <i>"${escapeHtml(u.lastQuery)}"</i>` : '';
          return `• <b>${escapeHtml(name)}</b> (${u.queriesCount || 0} ta qidiruv)${lastQ}`;
        })
        .join('\n') +
      '\n';
  }

  const text =
    `👑 <b>KUTUBXONA.UZ — ADMIN PANELI</b>\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    `👥 <b>Jami foydalanuvchilar:</b> ${userCount} ta\n` +
    `🔍 <b>Jami qidiruvlar:</b> ${totalSearches} ta (Inline: ${inlineSearches})\n` +
    `⚡ <b>Kesh samaradorligi:</b> ${cacheRate}%\n` +
    `📥 <b>Yuklab olishlar:</b> ${totalDownloads} ta\n` +
    `🚫 <b>Rate-limit bloklari:</b> ${rateLimitBlocks} ta\n` +
    `⚠️ <b>Xatoliklar:</b> ${errors} ta\n` +
    usersSection +
    `\n<b>Top qidiruvlar:</b>\n${topQueriesStr}\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    `<i>Toshkent vaqti: ${formatTashkentTime(Date.now())}</i>`;

  const reply_markup = {
    inline_keyboard: [
      [
        { text: '🔄 Yangilash', callback_data: 'admin:dashboard' },
        { text: '👥 Foydalanuvchilar', callback_data: 'admin:users' },
      ],
      [
        { text: '📝 Oxirgi loglar', callback_data: 'admin:logs' },
        { text: '⚡ Serverlar holati', callback_data: 'admin:servers' },
      ],
    ],
  };

  return { text, reply_markup };
}

export async function renderAdminUsers() {
  const [total, list] = await Promise.all([
    db.$count(users),
    db.select().from(users).orderBy(desc(users.lastSeen)).limit(25).all(),
  ]);

  const lines =
    list.length === 0
      ? ["<i>Hozircha foydalanuvchilar yo'q.</i>"]
      : list.map((u, i) => {
          const uname = u.username ? `<b>${escapeHtml(u.username)}</b>` : `(Ism: ${escapeHtml(u.firstName || "Noma'lum")})`;
          const q = u.lastQuery ? `\n   Oxirgi so'rov: <i>"${escapeHtml(u.lastQuery)}"</i>` : '';
          const date = u.lastSeen ? formatTashkentDateTime(u.lastSeen) : '-';
          return `${i + 1}. ${uname} [<code>${u.tgId}</code>]\n   Qidiruvlar: ${u.queriesCount || 0} ta | Oxirgi: ${date}${q}`;
        });

  const text =
    `👥 <b>FOYDALANUVCHILAR RO'YXATI (${total} ta)</b>\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    lines.join('\n\n') + '\n' +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━`;

  const reply_markup = {
    inline_keyboard: [[
      { text: '🔄 Yangilash', callback_data: 'admin:users' },
      { text: '◀️ Boshqaruv paneli', callback_data: 'admin:dashboard' },
    ]],
  };

  return { text, reply_markup };
}

export async function renderAdminLogs() {
  const recent = await db.select().from(logs).orderBy(desc(logs.id)).limit(10).all();

  const lines = recent.map((l, i) => {
    const time = l.createdAt ? formatTashkentTime(l.createdAt) : '';
    const user = l.username || `ID:${l.userId}`;
    const dur = l.durationMs ? `(${l.durationMs}ms)` : '';
    const count = l.resultsCount !== null && l.resultsCount !== undefined ? `[${l.resultsCount} ta]` : '';
    const icon =
      l.type === 'error' ? '🔴' :
      l.type === 'rate_limit' ? '🟡' :
      l.type === 'download' ? '📥' :
      l.type === 'inline' ? '🔎' :
      l.cacheHit ? '⚡' : '🟢';

    let latInfo = '';
    if (l.providerLatencies) {
      const parts = [];
      if (l.providerLatencies.unilib !== undefined) parts.push(`U:${l.providerLatencies.unilib}ms`);
      if (l.providerLatencies.ziyonet !== undefined) parts.push(`Z:${l.providerLatencies.ziyonet}ms`);
      if (l.providerLatencies.natlib !== undefined) parts.push(`N:${l.providerLatencies.natlib}ms`);
      if (l.providerLatencies.kitob !== undefined) parts.push(`K:${l.providerLatencies.kitob}ms`);
      if (l.providerLatencies.diss !== undefined) parts.push(`D:${l.providerLatencies.diss}ms`);
      if (parts.length > 0) latInfo = `\n   ↳ <i>${parts.join(' | ')}</i>`;
    }

    const qStr = l.query
      ? `<i>"${escapeHtml(l.query)}"</i>`
      : l.fileTitle
      ? `<i>"${escapeHtml(l.fileTitle)}"</i>`
      : `<i>${l.type}</i>`;
    const errStr = l.error ? `\n   ⚠️ <code>${escapeHtml(l.error.slice(0, 100))}</code>` : '';

    return `${icon} <b>#${i + 1}</b> [${time}] <b>${escapeHtml(user)}</b>\n   ${qStr} ${count} ${dur}${latInfo}${errStr}`;
  });

  const text =
    `📝 <b>OXIRGI 10 TA QIDIRUV & SERVER LOGLARI</b>\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    (lines.length > 0 ? lines.join('\n\n') : '<i>Loglar mavjud emas.</i>') + '\n' +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    `<i>💾 Telegram Serverless SQLite + KV + Cache faol</i>`;

  const reply_markup = {
    inline_keyboard: [[
      { text: '🔄 Yangilash', callback_data: 'admin:logs' },
      { text: '◀️ Boshqaruv paneli', callback_data: 'admin:dashboard' },
    ]],
  };

  return { text, reply_markup };
}
