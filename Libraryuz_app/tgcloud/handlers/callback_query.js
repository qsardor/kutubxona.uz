import { api, tasks } from 'sdk';
import { escapeHtml, formatBytes } from '../lib/nlp.js';
import {
  PAGE_SIZE,
  executeSearch,
  getFastServerStats,
  getKitobByClass,
  searchScopus,
  getTopUniLibraryBooks,
  getUniversities,
  getUniversityBooks,
  getAcademicJournals,
} from '../lib/providers.js';
import { getAudioByCategory, searchAudioBooks, fetchLiveAudioFeed, fetchLiveAudioByLang } from '../lib/audio.js';
import {
  isUserAdmin,
  setUserPref,
  recordLog,
  getCachedFileId,
  decodeQueryCallback,
  renderAdminDashboard,
  renderAdminUsers,
  renderAdminLogs,
} from '../lib/storage.js';
import {
  SOURCE_LABELS,
  FALLBACK_COVER,
  buildResultsView,
  buildFilterView,
  buildUserSettingsView,
  buildBookActionKeyboard,
  buildAudioMenuView,
  buildAudioResultsView,
  buildLiveAudioFeedView,
  buildScopusResultsView,
  buildTopBooksView,
  buildUniversitiesView,
  buildUniversityBooksView,
  buildJournalsView,
} from '../lib/ui.js';
import { runTextSearch } from './message.js';

function parsePdfAndToken(parts, pfIndex) {
  if (parts.length > pfIndex + 1 && (parts[pfIndex] === '0' || parts[pfIndex] === '1')) {
    return { pdfOnly: parts[pfIndex] === '1', qToken: parts.slice(pfIndex + 1).join(':') };
  }
  return { pdfOnly: false, qToken: parts.slice(pfIndex).join(':') };
}

async function sendBookCardAndDispatchPdf(chatId, from, item, actionMarkup) {
  const userId = from?.id || 0;
  const username = from?.username ? `@${from.username}` : (from?.first_name || "Noma'lum");

  try {
    await api.sendChatAction({ chat_id: chatId, action: 'upload_photo' });
  } catch {}

  const rawDesc = (item.description || 'Ushbu manba uchun tavsif kiritilmagan.').trim();
  const clampedRawDesc = rawDesc.length > 2500 ? rawDesc.slice(0, 2500) + '...' : rawDesc;
  const safeDesc = escapeHtml(clampedRawDesc);
  const cover = item.coverUrl || FALLBACK_COVER;

  const cleanItemTitle = String(item.title || '').slice(0, 200);
  const cleanItemAuthor = item.author ? String(item.author).slice(0, 100) : '';

  let cardCaption = `📖 <b>${escapeHtml(cleanItemTitle)}</b>\n\n`;
  if (cleanItemAuthor) cardCaption += `👤 <b>Muallif:</b> ${escapeHtml(cleanItemAuthor)}\n`;
  cardCaption += `🏛️ <b>Manba:</b> ${item.provider} ${item.year ? `(${item.year})` : ''}\n`;
  if (item.size) cardCaption += `💾 <b>Hajmi:</b> ${formatBytes(item.size)}\n`;
  cardCaption += `\n📝 <b>Tavsif:</b>\n<blockquote expandable>${safeDesc}</blockquote>`;

  if (cardCaption.length <= 1024) {
    try {
      await api.sendPhoto({ chat_id: chatId, photo: cover, caption: cardCaption, parse_mode: 'HTML', reply_markup: actionMarkup });
    } catch {
      await api.sendMessage({ chat_id: chatId, text: cardCaption, parse_mode: 'HTML', reply_markup: actionMarkup });
    }
  } else {
    const shortCaption =
      `📖 <b>${escapeHtml(cleanItemTitle)}</b>\n\n` +
      (cleanItemAuthor ? `👤 <b>Muallif:</b> ${escapeHtml(cleanItemAuthor)}\n` : '') +
      `🏛️ <b>Manba:</b> ${item.provider} ${item.year ? `(${item.year})` : ''}\n` +
      (item.size ? `💾 <b>Hajmi:</b> ${formatBytes(item.size)}\n` : '');
    try {
      await api.sendPhoto({ chat_id: chatId, photo: cover, caption: shortCaption, parse_mode: 'HTML', reply_markup: actionMarkup });
    } catch {
      await api.sendMessage({ chat_id: chatId, text: shortCaption, parse_mode: 'HTML', reply_markup: actionMarkup });
    }
    await api.sendMessage({
      chat_id: chatId,
      text: `📝 <b>Tavsif:</b>\n<blockquote expandable>${safeDesc}</blockquote>`,
      parse_mode: 'HTML',
    });
  }

  // TIER 0: Instant Telegram file_id Cache (<100ms, zero upstream fetch!)
  const cachedFileId = await getCachedFileId(item.provider, item.id);
  if (cachedFileId) {
    const docCaption =
      `📚 <b>${escapeHtml(String(item.title || '').slice(0, 250))}</b>\n` +
      (item.author ? `👤 <i>${escapeHtml(String(item.author).slice(0, 100))}</i>\n` : '') +
      `🏛️ <i>${item.provider}</i>\n\n@kutubxona_uz_app`;
    try {
      await api.sendDocument({ chat_id: chatId, document: cachedFileId, caption: docCaption, parse_mode: 'HTML' });
      await recordLog({
        type: 'download',
        userId,
        username,
        fileTitle: item.title,
        source: item.provider,
        cacheHit: true,
        detail: 'Tier 0: Instant Telegram file_id cache',
      });
      return;
    } catch (e) {
      console.warn('Tier 0 file_id failed, falling back to background deliverBook task:', e?.message || e);
    }
  }

  // Enqueue isolated background PDF resolution + Tier 1/2/3 delivery (fresh 3,000ms budget)
  await tasks.enqueue('deliverBook', {
    chatId,
    userId,
    username,
    item: {
      id: item.id,
      provider: item.provider,
      title: item.title,
      author: item.author || '',
      fileUrl: item.fileUrl,
      detailUrl: item.detailUrl,
      size: item.size,
    },
  });
}

export default async function (cq) {
  if (!cq?.data) return;

  const data = cq.data;
  const from = cq.from;
  const chatId = cq.message?.chat?.id;
  const messageId = cq.message?.message_id;

  const safeAnswer = async (opts = {}) => {
    try {
      await api.answerCallbackQuery({ callback_query_id: cq.id, ...opts });
    } catch {}
  };

  // Admin panel
  if (data.startsWith('admin:')) {
    if (!(await isUserAdmin(from?.id))) {
      await safeAnswer({ text: 'Ruxsat etilmagan!', show_alert: true });
      return;
    }
    const action = data.split(':')[1];
    if (action === 'dashboard' || action === 'refresh') {
      await safeAnswer({ text: 'Yangilanmoqda...' });
      const { text, reply_markup } = await renderAdminDashboard();
      try { await api.editMessageText({ chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup }); } catch {}
      return;
    }
    if (action === 'users') {
      await safeAnswer();
      const { text, reply_markup } = await renderAdminUsers();
      try { await api.editMessageText({ chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup }); } catch {}
      return;
    }
    if (action === 'logs') {
      await safeAnswer();
      const { text, reply_markup } = await renderAdminLogs();
      try { await api.editMessageText({ chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup }); } catch {}
      return;
    }
    if (action === 'servers') {
      await safeAnswer({ text: 'Serverlar tekshirilmoqda...' });
      const liveStats = await getFastServerStats();
      try {
        await api.editMessageText({
          chat_id: chatId,
          message_id: messageId,
          text: `👑 <b>Admin: Serverlar Holati</b>\n\n${liveStats}`,
          parse_mode: 'HTML',
          reply_markup: { inline_keyboard: [[{ text: '◀️ Boshqaruv paneli', callback_data: 'admin:dashboard' }]] },
        });
      } catch {}
      return;
    }
  }

  if (data === 'close') {
    await safeAnswer();
    if (chatId && messageId) {
      try { await api.deleteMessage({ chat_id: chatId, message_id: messageId }); } catch {}
    }
    return;
  }
  if (data === 'page_first') { await safeAnswer({ text: 'Siz 1-sahifadasiz' }); return; }
  if (data === 'page_last') { await safeAnswer({ text: 'Siz oxirgi sahifadasiz' }); return; }
  if (data === 'noop') { await safeAnswer(); return; }

  // Instant 0ms School Textbooks by Grade: cls:<1..11>
  if (data.startsWith('cls:')) {
    const grade = parseInt(data.slice(4), 10);
    if (isNaN(grade) || grade < 1 || grade > 11) {
      await safeAnswer({ text: "Noto'g'ri sinf." });
      return;
    }
    await safeAnswer({ text: `🏫 ${grade}-sinf darsliklari...` });
    const gradeQuery = `${grade}-sinf`;
    const allItems = getKitobByClass(grade);
    const itemsOnPage = allItems.slice(0, PAGE_SIZE);
    const total = allItems.length;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const { text, reply_markup } = await buildResultsView(
      gradeQuery, 'kitob', 1, itemsOnPage, total, totalPages, undefined, undefined, false
    );
    try {
      await api.editMessageText({ chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup });
    } catch {
      await api.sendMessage({ chat_id: chatId, text, parse_mode: 'HTML', reply_markup });
    }
    return;
  }

  // 112 Universities & Per-University Books + 2,130 Academic Journals
  if (data.startsWith('uni:')) {
    const page = parseInt(data.slice(4), 10) || 1;
    await safeAnswer({ text: `🏛️ OTMlar sahifa ${page}...` });
    const { items, total, totalPages } = await getUniversities(page);
    const { text, reply_markup } = buildUniversitiesView(page, items, total, totalPages);
    try { await api.editMessageText({ chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup }); } catch {}
    return;
  }

  if (data.startsWith('ub:')) {
    const parts = data.split(':');
    const uniId = parseInt(parts[1], 10);
    const page = parseInt(parts[2], 10) || 1;
    await safeAnswer({ text: '📚 OTM fondi yuklanmoqda...' });
    const { items, total, totalPages } = await getUniversityBooks(uniId, page);
    const { text, reply_markup } = buildUniversityBooksView(uniId, page, items, total, totalPages);
    try { await api.editMessageText({ chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup }); } catch {}
    return;
  }

  if (data.startsWith('udl:')) {
    const parts = data.split(':');
    const idx = parseInt(parts[1], 10);
    const uniId = parseInt(parts[2], 10);
    const page = parseInt(parts[3], 10) || 1;
    if (!chatId) return;
    const { items } = await getUniversityBooks(uniId, page);
    const item = items[idx];
    if (!item) { await safeAnswer({ text: 'Kitob topilmadi.' }); return; }
    await safeAnswer({ text: `📥 "${item.title.slice(0, 25)}" tayyorlanmoqda...` });
    const actionMarkup = await buildBookActionKeyboard(item.author);
    await sendBookCardAndDispatchPdf(chatId, from, item, actionMarkup);
    return;
  }

  if (data.startsWith('jrn:')) {
    const page = parseInt(data.slice(4), 10) || 1;
    await safeAnswer({ text: `📑 Jurnallar sahifa ${page}...` });
    const { items, total, totalPages } = await getAcademicJournals(page);
    const { text, reply_markup } = buildJournalsView(page, items, total, totalPages);
    try {
      await api.editMessageText({
        chat_id: chatId,
        message_id: messageId,
        text,
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
        reply_markup,
      });
    } catch {}
    return;
  }

  // UniLibrary Top / Popular / New Books: top:<mode>:<page> and tdl:<idx>:<mode>:<page>
  if (data.startsWith('top:')) {
    const parts = data.split(':');
    const mode = parts[1] || 'downloads';
    const page = parseInt(parts[2], 10) || 1;
    await safeAnswer({ text: '🔥 Top kitoblar yuklanmoqda...' });
    const { items, total, totalPages } = await getTopUniLibraryBooks(mode, page);
    const { text, reply_markup } = buildTopBooksView(mode, page, items, total, totalPages);
    try { await api.editMessageText({ chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup }); } catch {}
    return;
  }

  if (data.startsWith('tdl:')) {
    const parts = data.split(':');
    const idx = parseInt(parts[1], 10);
    const mode = parts[2] || 'downloads';
    const page = parseInt(parts[3], 10) || 1;
    if (!chatId) return;
    const { items } = await getTopUniLibraryBooks(mode, page);
    const item = items[idx];
    if (!item) {
      await safeAnswer({ text: 'Kitob topilmadi.' });
      return;
    }
    await safeAnswer({ text: `📥 "${item.title.slice(0, 25)}" tayyorlanmoqda...` });
    const actionMarkup = await buildBookActionKeyboard(item.author);
    await sendBookCardAndDispatchPdf(chatId, from, item, actionMarkup);
    return;
  }

  // Live ZiyoNET Audio feed (8,311 audiobooks): al:<mode>:<page> and alang:<uz|ru|en>:<page>
  if (data.startsWith('al:')) {
    const parts = data.split(':');
    const mode = parts[1] || 'popular';
    const page = parseInt(parts[2], 10) || 1;
    const labels = {
      popular: '🔥 Mashhur audiokitoblar',
      downloads: "📥 Eng ko'p yuklangan audiokitoblar",
      best: '⭐ Eng yaxshi audiokitoblar',
      recent: '🆕 Yangi audiokitoblar',
    };
    await safeAnswer({ text: '🎧 Yuklanmoqda...' });
    const { items, total, totalPages } = await fetchLiveAudioFeed(mode, page);
    const { text, reply_markup } = buildLiveAudioFeedView(labels[mode] || 'Audiokitoblar', items, page, total, totalPages, 'al', mode);
    try { await api.editMessageText({ chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup }); } catch {}
    return;
  }

  if (data.startsWith('alang:')) {
    const parts = data.split(':');
    const lang = parts[1] || 'uz';
    const page = parseInt(parts[2], 10) || 1;
    const labels = { uz: "🇺🇿 O'zbekcha audiokitoblar", ru: '🇷🇺 Ruscha audiokitoblar', en: '🇬🇧 Inglizcha audiokitoblar' };
    await safeAnswer({ text: '🎧 Yuklanmoqda...' });
    const { items, total, totalPages } = await fetchLiveAudioByLang(lang, page);
    const { text, reply_markup } = buildLiveAudioFeedView(labels[lang] || 'Audiokitoblar', items, page, total, totalPages, 'alang', lang);
    try { await api.editMessageText({ chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup }); } catch {}
    return;
  }

  // Audio menu / category / pagination / MP3 delivery
  if (data === 'amenu') {
    await safeAnswer();
    const { text, reply_markup } = buildAudioMenuView();
    try { await api.editMessageText({ chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup }); } catch {}
    return;
  }

  if (data.startsWith('ac:')) {
    const catIdx = parseInt(data.slice(3), 10);
    const { label, items } = getAudioByCategory(catIdx);
    await safeAnswer({ text: `${label}...` });
    const { text, reply_markup } = await buildAudioResultsView(label, items, 1, 'c', catIdx);
    try { await api.editMessageText({ chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup }); } catch {}
    return;
  }

  if (data.startsWith('ap:')) {
    const parts = data.split(':');
    const mode = parts[1];
    const page = parseInt(parts[2], 10) || 1;
    const rawKey = parts.slice(3).join(':');
    await safeAnswer({ text: `Sahifa ${page}...` });
    let label = 'Audiokitoblar';
    let items = [];
    let key = rawKey;
    if (mode === 'c') {
      const cat = getAudioByCategory(parseInt(rawKey, 10));
      label = cat.label;
      items = cat.items;
    } else {
      const q = await decodeQueryCallback(rawKey, from?.id);
      label = `Audiokitob: ${q}`;
      items = searchAudioBooks(q);
      key = q;
    }
    const { text, reply_markup } = await buildAudioResultsView(label, items, page, mode, key);
    try { await api.editMessageText({ chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup }); } catch {}
    return;
  }

  if (data.startsWith('ad:')) {
    const audioId = parseInt(data.slice(3), 10);
    if (!chatId || isNaN(audioId)) return;
    await safeAnswer({ text: '🎧 Audiokitob yuklanmoqda...' });
    await tasks.enqueue('deliverAudio', {
      chatId,
      userId: from?.id || 0,
      username: from?.username ? `@${from.username}` : (from?.first_name || "Noma'lum"),
      audioId,
    });
    return;
  }

  // Author-targeted search (uses UniLibrary authors= filter): au:<queryToken>
  if (data.startsWith('au:')) {
    const q = await decodeQueryCallback(data.slice(3), from?.id);
    await safeAnswer({ text: `👤 "${q.slice(0, 25)}" kitoblari...` });
    if (chatId) await runTextSearch(chatId, from, q, undefined, true);
    return;
  }

  // Elsevier Scopus search & pagination: sc:<page>:<queryToken>
  if (data.startsWith('sc:')) {
    const parts = data.split(':');
    const page = parseInt(parts[1], 10) || 1;
    const query = await decodeQueryCallback(parts.slice(2).join(':'), from?.id);
    await safeAnswer({ text: `🔬 Scopus sahifa ${page}...` });
    await tasks.enqueue('fetchScopus', { query, page, chatId, messageId });
    return;
  }

  // Recent / quick / didYouMean search chip: rq:<queryToken>
  if (data.startsWith('rq:')) {
    const q = await decodeQueryCallback(data.slice(3), from?.id);
    await safeAnswer({ text: `🔍 "${q.slice(0, 25)}" qidirilmoqda...` });
    if (chatId) await runTextSearch(chatId, from, q);
    return;
  }

  // PDF-only filter toggle: pdf:<0|1>:<source>:<qToken>
  if (data.startsWith('pdf:')) {
    const parts = data.split(':');
    const pdfOnly = parts[1] === '1';
    const source = parts[2] || 'all';
    const query = await decodeQueryCallback(parts.slice(3).join(':'), from?.id);
    await safeAnswer({ text: pdfOnly ? '📄 Faqat PDF fayllar...' : '📚 Barcha natijalar...' });
    try {
      const { itemsOnPage, total, totalPages, note, didYouMean, pendingProviders } =
        await executeSearch(query, source, 1, pdfOnly);
      const { text, reply_markup } = await buildResultsView(
        query, source, 1, itemsOnPage, total, totalPages, note, didYouMean, pdfOnly
      );
      await api.editMessageText({ chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup });
      if (pendingProviders?.length > 0 && chatId && messageId) {
        await Promise.allSettled(
          pendingProviders.map((provider) =>
            tasks.enqueue('fetchProvider', { provider, query, source, page: 1, pdfOnly, chatId, messageId })
          )
        );
      }
    } catch (err) {
      await safeAnswer({ text: `Xatolik: ${err?.message || err}` });
    }
    return;
  }

  if (data.startsWith('setpref:')) {
    const source = data.split(':')[1] || 'all';
    if (from?.id) await setUserPref(from.id, source);
    await safeAnswer({ text: `✅ Doimiy asosiy manba saqlandi: ${SOURCE_LABELS[source]}` });
    const { text, reply_markup } = buildUserSettingsView(source);
    try { await api.editMessageText({ chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup }); } catch {}
    return;
  }

  if (data.startsWith('savecur:')) {
    const source = data.split(':')[1] || 'all';
    if (from?.id) await setUserPref(from.id, source);
    await safeAnswer({
      text: `✅ "${SOURCE_LABELS[source]}" barcha yangi qidiruvlar uchun doimiy manba qilib belgilandi!`,
      show_alert: true,
    });
    return;
  }

  if (data.startsWith('cfg:')) {
    const parts = data.split(':');
    const page = parseInt(parts[1], 10) || 1;
    const source = parts[2] || 'all';
    const { pdfOnly, qToken } = parsePdfAndToken(parts, 3);
    const query = await decodeQueryCallback(qToken, from?.id);
    await safeAnswer();
    const { text, reply_markup } = await buildFilterView(query, source, page, pdfOnly);
    try { await api.editMessageText({ chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup }); } catch {}
    return;
  }

  if (data.startsWith('p:')) {
    const parts = data.split(':');
    const page = parseInt(parts[1], 10) || 1;
    const source = parts[2] || 'all';
    const { pdfOnly, qToken } = parsePdfAndToken(parts, 3);
    const query = await decodeQueryCallback(qToken, from?.id);
    await safeAnswer({ text: `Sahifa ${page}...` });

    const startTime = Date.now();
    try {
      const { itemsOnPage, total, totalPages, note, didYouMean, isCacheHit, providerLatencies, pendingProviders } =
        await executeSearch(query, source, page, pdfOnly);
      await recordLog({
        type: 'search',
        level: 'info',
        userId: from?.id || 0,
        username: from?.username ? `@${from.username}` : (from?.first_name || "Noma'lum"),
        query,
        source,
        page,
        resultsCount: total,
        durationMs: Date.now() - startTime,
        providerLatencies,
        cacheHit: isCacheHit,
      });
      const { text, reply_markup } = await buildResultsView(
        query, source, page, itemsOnPage, total, totalPages, note, didYouMean, pdfOnly
      );
      await api.editMessageText({ chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup });
      if (pendingProviders?.length > 0 && chatId && messageId) {
        await Promise.allSettled(
          pendingProviders.map((provider) =>
            tasks.enqueue('fetchProvider', { provider, query, source, page, pdfOnly, chatId, messageId })
          )
        );
      }
    } catch (err) {
      await safeAnswer({ text: `Xatolik: ${err?.message || err}` });
    }
    return;
  }

  if (data.startsWith('s:')) {
    const parts = data.split(':');
    const source = parts[1] || 'all';
    const page = parseInt(parts[2], 10) || 1;
    const { pdfOnly, qToken } = parsePdfAndToken(parts, 3);
    const query = await decodeQueryCallback(qToken, from?.id);

    if (from?.id && !String(source).startsWith('zt')) await setUserPref(from.id, source);
    await recordLog({
      type: 'pref_change',
      level: 'info',
      userId: from?.id || 0,
      username: from?.username ? `@${from.username}` : (from?.first_name || "Noma'lum"),
      source,
    });
    await safeAnswer({ text: `🔍 ${SOURCE_LABELS[source]} bo'yicha qidirilmoqda...` });

    try {
      const { itemsOnPage, total, totalPages, note, didYouMean, pendingProviders } =
        await executeSearch(query, source, page, pdfOnly);
      const { text, reply_markup } = await buildResultsView(
        query, source, page, itemsOnPage, total, totalPages, note, didYouMean, pdfOnly
      );
      await api.editMessageText({ chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup });
      if (pendingProviders?.length > 0 && chatId && messageId) {
        await Promise.allSettled(
          pendingProviders.map((provider) =>
            tasks.enqueue('fetchProvider', { provider, query, source, page, pdfOnly, chatId, messageId })
          )
        );
      }
    } catch (err) {
      await safeAnswer({ text: `Xatolik: ${err?.message || err}` });
    }
    return;
  }

  // Download book: dl:<index>:<page>:<source>[:<pf>]:<qToken>
  if (data.startsWith('dl:')) {
    const parts = data.split(':');
    const index = parseInt(parts[1], 10);
    const page = parseInt(parts[2], 10) || 1;
    const source = parts[3] || 'all';
    const { pdfOnly, qToken } = parsePdfAndToken(parts, 4);
    const query = await decodeQueryCallback(qToken, from?.id);

    if (!chatId) return;
    try {
      const { itemsOnPage } = await executeSearch(query, source, page, pdfOnly);
      const item = itemsOnPage[index];
      if (!item) {
        await safeAnswer({ text: 'Kitob topilmadi yoki eskirgan.' });
        return;
      }

      await safeAnswer({ text: `📥 "${item.title.slice(0, 25)}" tayyorlanmoqda...` });

      const actionMarkup = await buildBookActionKeyboard(item.author);
      await sendBookCardAndDispatchPdf(chatId, from, item, actionMarkup);
    } catch (err) {
      await safeAnswer({ text: `Xatolik: ${err?.message || err}` });
    }
    return;
  }

  await safeAnswer();
}
