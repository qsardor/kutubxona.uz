import { api, tasks } from 'sdk';
import { escapeHtml, decodeBase64Url } from '../lib/nlp.js';
import { executeSearch, getFastServerStats, searchScopus, getTopUniLibraryBooks, getUniversities, getAcademicJournals } from '../lib/providers.js';
import { searchAudioBooks } from '../lib/audio.js';
import {
  isUserAdmin,
  trackUserActivity,
  getUserPref,
  getRecentQueries,
  checkRateLimit,
  recordLog,
  needsMenuRefresh,
  markMenuRefreshed,
  renderAdminDashboard,
  renderAdminLogs,
} from '../lib/storage.js';
import {
  SOURCE_LABELS,
  MAIN_MENU_KEYBOARD,
  ABOUT_TEXT,
  buildResultsView,
  buildUserSettingsView,
  buildSearchPromptView,
  buildSchoolClassesView,
  buildAudioMenuView,
  buildAudioResultsView,
  buildScopusPromptView,
  buildScopusResultsView,
  buildTopBooksView,
  buildUniversitiesView,
  buildJournalsView,
} from '../lib/ui.js';

async function sendStats(chatId) {
  const waitMsg = await api.sendMessage({
    chat_id: chatId,
    text: '🔄 <i>Serverlar bilan aloqa tekshirilmoqda...</i>',
    parse_mode: 'HTML',
  });
  const stats = await getFastServerStats();
  try {
    await api.editMessageText({
      chat_id: chatId,
      message_id: waitMsg.message_id,
      text: stats,
      parse_mode: 'HTML',
    });
  } catch {
    await api.sendMessage({
      chat_id: chatId,
      text: stats,
      parse_mode: 'HTML',
      reply_markup: MAIN_MENU_KEYBOARD,
    });
  }
}

async function ensureMenuUpToDate(chatId, userId) {
  if (!userId) return;
  if (await needsMenuRefresh(userId)) {
    try {
      await api.sendMessage({
        chat_id: chatId,
        text: '✨ <i>Bot menyusi avtomatik yangilandi.</i>',
        parse_mode: 'HTML',
        reply_markup: MAIN_MENU_KEYBOARD,
        disable_notification: true,
      });
      await markMenuRefreshed(userId);
    } catch {}
  }
}

export async function runTextSearch(chatId, from, query, overrideSource, byAuthor = false) {
  const userId = from?.id || 0;
  const username = from?.username ? `@${from.username}` : (from?.first_name || "Noma'lum");

  const rateCheck = await checkRateLimit(userId);
  if (!rateCheck.allowed) {
    await recordLog({
      type: 'rate_limit',
      level: 'warn',
      userId,
      username,
      query,
      detail: rateCheck.reason,
    });
    await api.sendMessage({
      chat_id: chatId,
      text:
        `⏳ <b>Iltimos, biroz kuting!</b>\n\n` +
        `${rateCheck.reason}\n<i>Kutish vaqti: ~${rateCheck.retryAfterSec || 2} soniya.</i>`,
      parse_mode: 'HTML',
    });
    return;
  }

  const [, userSourcePref, shouldRefresh] = await Promise.all([
    trackUserActivity(from, query),
    overrideSource ? Promise.resolve(overrideSource) : getUserPref(from?.id),
    needsMenuRefresh(userId),
  ]);
  const userSource = overrideSource || userSourcePref;

  // If user has an outdated ReplyKeyboard, attach MAIN_MENU_KEYBOARD on waitMsg so Telegram refreshes it silently with zero extra messages!
  const waitMsg = await api.sendMessage({
    chat_id: chatId,
    text: `🔍 <i>"${escapeHtml(query)}" bo'yicha qidirilmoqda... [${SOURCE_LABELS[userSource] || userSource}]</i>`,
    parse_mode: 'HTML',
    ...(shouldRefresh ? { reply_markup: MAIN_MENU_KEYBOARD } : {}),
  });
  if (shouldRefresh) await markMenuRefreshed(userId);

  const startTime = Date.now();
  try {
    const {
      itemsOnPage, total, totalPages, page, note, didYouMean, pdfOnly, isCacheHit, providerLatencies, pendingProviders,
    } = await executeSearch(query, userSource, 1, false);
    const durationMs = Date.now() - startTime;

    await recordLog({
      type: 'search',
      level: 'info',
      userId,
      username,
      query,
      source: userSource,
      page,
      resultsCount: total,
      durationMs,
      providerLatencies,
      cacheHit: isCacheHit,
    });

    const { text, reply_markup } = await buildResultsView(
      query, userSource, page, itemsOnPage, total, totalPages, note, didYouMean, pdfOnly
    );
    await api.editMessageText({
      chat_id: chatId,
      message_id: waitMsg.message_id,
      text,
      parse_mode: 'HTML',
      reply_markup,
    });

    // Fan-out slower .uz providers into isolated background tasks so the fast response is never blocked
    if (Array.isArray(pendingProviders) && pendingProviders.length > 0) {
      await Promise.allSettled(
        pendingProviders.map((provider) =>
          tasks.enqueue('fetchProvider', {
            provider,
            query,
            source: userSource,
            page: 1,
            pdfOnly: false,
            byAuthor,
            chatId,
            messageId: waitMsg.message_id,
          })
        )
      );
    }
  } catch (err) {
    const durationMs = Date.now() - startTime;
    await recordLog({
      type: 'error',
      level: 'error',
      userId,
      username,
      query,
      source: userSource,
      durationMs,
      error: err?.message || String(err),
    });
    await api.editMessageText({
      chat_id: chatId,
      message_id: waitMsg.message_id,
      text: `⚠️ Qidiruvda xatolik yuz berdi: ${escapeHtml(err?.message || "Noma'lum xatolik")}`,
      parse_mode: 'HTML',
    });
  }
}

export default async function (message) {
  if (!message?.text || !message?.chat?.id) return;

  const chatId = message.chat.id;
  const from = message.from;
  const raw = message.text.trim();
  if (!raw) return;

  const parts = raw.split(/\s+/);
  const cmd = raw.startsWith('/') ? parts[0].split('@')[0].toLowerCase() : null;
  const payload = parts.slice(1).join(' ').trim();

  if (cmd === '/start') {
    await trackUserActivity(from);
    if (payload.startsWith('b_')) {
      const decoded = decodeBase64Url(payload.slice(2)).trim();
      if (decoded.length >= 2) {
        await runTextSearch(chatId, from, decoded);
        return;
      }
    } else if (payload.startsWith('q_')) {
      try {
        const decoded = decodeURIComponent(payload.slice(2).replace(/_/g, ' ')).trim();
        if (decoded.length >= 2) {
          await runTextSearch(chatId, from, decoded);
          return;
        }
      } catch {}
    }

    const welcome =
      `📚 <b>kutubxona.uz — O'zbekiston Milliy va Akademik Kutubxonalari Agregatori</b>\n\n` +
      `Telegram Serverless asosida 5 ta milliy kutubxonadan kitob va darsliklarni qidirib, PDF holida chatga yuboradi:\n\n` +
      `• 🎓 <b>UniLibrary.uz</b> — 111 ta OTM, 684,000+ o'quv adabiyotlari\n` +
      `• 🌐 <b>ZiyoNET.uz</b> — 141,000+ ochiq ta'limiy resurslar\n` +
      `• 🏛️ <b>Milliy Kutubxona QR</b> — Ochiq elektron kitob fondi\n` +
      `• 🏫 <b>Kitob.uz</b> — Maktab darsliklari (1–11 sinflar, 0 ms)\n` +
      `• 📜 <b>Diss.natlib.uz</b> — 50,000+ dissertatsiya va avtoreferatlar\n\n` +
      `🔍 <b>Qidirish uchun kitob nomi yoki muallifini yozing!</b>\n` +
      `<i>Istalgan chatda <code>@kutubxona_uz_app Fizika</code> yozib inline ulashishingiz ham mumkin.</i>`;

    await api.sendMessage({
      chat_id: chatId,
      text: welcome,
      parse_mode: 'HTML',
      reply_markup: MAIN_MENU_KEYBOARD,
    });
    if (from?.id) await markMenuRefreshed(from.id);
    return;
  }

  // Handle legacy removed button gracefully and refresh keyboard immediately
  if (cmd === '/bookmarks' || raw === '🔖 Saqlanganlar') {
    await api.sendMessage({
      chat_id: chatId,
      text:
        `✨ <b>Menyu yangilandi!</b>\n\n` +
        `Yuklab olingan barcha PDF kitoblar shu chatning <b>Fayllar (Files)</b> bo'limida avtomatik saqlanadi — ularni istalgan payt ochishingiz yoki Saved Messages'ga yo'naltirishingiz mumkin.`,
      parse_mode: 'HTML',
      reply_markup: MAIN_MENU_KEYBOARD,
    });
    if (from?.id) await markMenuRefreshed(from.id);
    return;
  }

  if (cmd === '/otm' || cmd === '/universities') {
    await ensureMenuUpToDate(chatId, from?.id);
    const { items, total, page, totalPages } = await getUniversities(1);
    const { text, reply_markup } = buildUniversitiesView(page, items, total, totalPages);
    await api.sendMessage({ chat_id: chatId, text, parse_mode: 'HTML', reply_markup });
    return;
  }

  if (cmd === '/jurnal' || cmd === '/journals') {
    await ensureMenuUpToDate(chatId, from?.id);
    const { items, total, page, totalPages } = await getAcademicJournals(1);
    const { text, reply_markup } = buildJournalsView(page, items, total, totalPages);
    await api.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      reply_markup,
    });
    return;
  }

  if (cmd === '/press' || cmd === '/matbuot') {
    await ensureMenuUpToDate(chatId, from?.id);
    await runTextSearch(chatId, from, payload || 'Adolat', 'press');
    return;
  }

  if (cmd === '/top' || cmd === '/popular') {
    await ensureMenuUpToDate(chatId, from?.id);
    const { items, total, page, totalPages } = await getTopUniLibraryBooks('downloads', 1);
    const { text, reply_markup } = buildTopBooksView('downloads', page, items, total, totalPages);
    await api.sendMessage({ chat_id: chatId, text, parse_mode: 'HTML', reply_markup });
    return;
  }

  if (cmd === '/audio' || cmd === '/audiokitob' || raw === '🎧 Audiokitoblar') {
    await ensureMenuUpToDate(chatId, from?.id);
    if (!payload || raw === '🎧 Audiokitoblar') {
      const { text, reply_markup } = buildAudioMenuView();
      await api.sendMessage({ chat_id: chatId, text, parse_mode: 'HTML', reply_markup });
      return;
    }
    const items = searchAudioBooks(payload);
    const { text, reply_markup } = await buildAudioResultsView(`Audiokitob: ${payload}`, items, 1, 'q', payload);
    await api.sendMessage({ chat_id: chatId, text, parse_mode: 'HTML', reply_markup });
    return;
  }

  if (cmd === '/scopus' || raw === '🔬 Scopus') {
    await ensureMenuUpToDate(chatId, from?.id);
    if (!payload || raw === '🔬 Scopus') {
      const { text, reply_markup } = await buildScopusPromptView();
      await api.sendMessage({ chat_id: chatId, text, parse_mode: 'HTML', reply_markup });
      return;
    }
    const waitMsg = await api.sendMessage({
      chat_id: chatId,
      text: `🔬 <i>Scopus bazasidan "${escapeHtml(payload)}" qidirilmoqda...</i>`,
      parse_mode: 'HTML',
    });
    await tasks.enqueue('fetchScopus', {
      query: payload,
      page: 1,
      chatId,
      messageId: waitMsg.message_id,
    });
    return;
  }

  if (cmd === '/darslik' || cmd === '/darsliklar' || cmd === '/school' || raw === '🏫 Darsliklar') {
    await ensureMenuUpToDate(chatId, from?.id);
    const { text, reply_markup } = buildSchoolClassesView();
    await api.sendMessage({ chat_id: chatId, text, parse_mode: 'HTML', reply_markup });
    return;
  }

  if (cmd === '/settings' || raw === '⚙️ Sozlamalar') {
    await trackUserActivity(from);
    await ensureMenuUpToDate(chatId, from?.id);
    const userSource = await getUserPref(from?.id);
    const { text, reply_markup } = buildUserSettingsView(userSource);
    await api.sendMessage({ chat_id: chatId, text, parse_mode: 'HTML', reply_markup });
    return;
  }

  if (
    cmd === '/status' ||
    cmd === '/stats' ||
    ['⚡ Serverlar', 'Serverlar', 'Server', 'Status', '📡 Status', '📊 Statistika'].includes(raw)
  ) {
    await sendStats(chatId);
    return;
  }

  if (cmd === '/about' || raw === 'ℹ️ Muallif & Aloqa') {
    await api.sendMessage({
      chat_id: chatId,
      text: ABOUT_TEXT,
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      reply_markup: MAIN_MENU_KEYBOARD,
    });
    return;
  }

  if (cmd === '/help') {
    const helpText =
      `📖 <b>Qidiruv bo'yicha maslahatlar:</b>\n\n` +
      `• <b>Fan va sinf:</b> <i>"fizika 9-sinf"</i> yoki <code>/darslik</code> menyusi\n` +
      `• <b>Mavzu bo'yicha:</b> <i>"differensial tenglamalar"</i>, <i>"sun'iy intellekt"</i>\n` +
      `• <b>Muallif bo'yicha:</b> <i>"Alisher Navoiy"</i>, <i>"Abdulla Qodiriy"</i>\n` +
      `• <b>Alifbo:</b> Kirill yoki Lotin alifbosida yozing — ikkalasida ham topiladi.\n` +
      `• <b>Faqat PDF:</b> Natijalar ostidagi <code>📄 Faqat PDF</code> tugmasi bilan saralang.\n` +
      `• <b>Inline rejim:</b> Istalgan chatda <code>@kutubxona_uz_app kitob nomi</code> yozing.`;

    await api.sendMessage({
      chat_id: chatId,
      text: helpText,
      parse_mode: 'HTML',
      reply_markup: MAIN_MENU_KEYBOARD,
    });
    return;
  }

  if (cmd === '/search' || raw === '🔍 Qidirish') {
    await ensureMenuUpToDate(chatId, from?.id);
    const recent = await getRecentQueries(from?.id);
    const { text, reply_markup } = await buildSearchPromptView(recent);
    await api.sendMessage({ chat_id: chatId, text, parse_mode: 'HTML', reply_markup });
    return;
  }

  if (cmd === '/update_users' || cmd === '/refresh_menu') {
    if (!(await isUserAdmin(from?.id))) {
      await api.sendMessage({ chat_id: chatId, text: "[-] Ushbu buyruq faqat bot administratori uchun mo'ljallangan." });
      return;
    }
    await tasks.enqueue('refreshUsers', { offset: 0, adminChatId: chatId });
    await api.sendMessage({
      chat_id: chatId,
      text: '🚀 <b>Barcha eski foydalanuvchilar menyusini yangilash boshlandi!</b>\n<i>Yakunlangach hisobot keladi.</i>',
      parse_mode: 'HTML',
    });
    return;
  }

  if (cmd === '/admin' || cmd === '/dashboard') {
    if (!(await isUserAdmin(from?.id))) {
      await api.sendMessage({ chat_id: chatId, text: "[-] Ushbu buyruq faqat bot administratori uchun mo'ljallangan." });
      return;
    }
    const { text, reply_markup } = await renderAdminDashboard();
    await api.sendMessage({ chat_id: chatId, text, parse_mode: 'HTML', reply_markup });
    return;
  }

  if (cmd === '/logs' || cmd === '/log') {
    if (!(await isUserAdmin(from?.id))) {
      await api.sendMessage({ chat_id: chatId, text: "[-] Ushbu buyruq faqat bot administratori uchun mo'ljallangan." });
      return;
    }
    const { text, reply_markup } = await renderAdminLogs();
    await api.sendMessage({ chat_id: chatId, text, parse_mode: 'HTML', reply_markup });
    return;
  }

  if (cmd) return;

  await runTextSearch(chatId, from, raw);
}
