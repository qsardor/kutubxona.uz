import { PAGE_SIZE } from './providers.js';
import { AUDIO_PAGE_SIZE, AUDIO_CATEGORIES, getAudioCount } from './audio.js';
import { escapeHtml, formatBytes } from './nlp.js';
import { encodeQueryCallback } from './storage.js';

export const SOURCE_LABELS = {
  all: 'Barchasi',
  unilib: 'UniLibrary',
  ziyonet: 'ZiyoNET',
  natlib: 'Milliy Kutubxona',
  kitob: 'Kitob.uz',
  diss: 'Dissertatsiya',
  press: 'Matbuot Arxivi',
  zt6: 'Kurs ishi',
  zt10: 'Diplom ishi',
  zt2: 'Referat',
  zt21: 'Taqdimot',
  zt13: "Ma'ruza matni",
  zt15: 'Avtoreferat',
};

export const PROVIDER_ICONS = {
  UniLibrary: '🎓',
  ZiyoNET: '🌐',
  NatLib: '🏛️',
  'Kitob.uz': '🏫',
  Dissertatsiya: '📜',
  Press: '📰',
};

export const FALLBACK_COVER =
  'https://static.vecteezy.com/system/resources/previews/004/141/669/non_2x/no-photo-or-blank-image-icon-loading-images-or-missing-image-mark-image-not-available-or-image-coming-soon-sign-simple-nature-silhouette-in-frame-isolated-illustration-vector.jpg';

export const MAIN_MENU_KEYBOARD = {
  keyboard: [
    [{ text: '🔍 Qidirish' }, { text: '🏫 Darsliklar' }],
    [{ text: '🎧 Audiokitoblar' }, { text: '🔬 Scopus' }],
    [{ text: '⚙️ Sozlamalar' }, { text: '⚡ Serverlar' }],
    [{ text: 'ℹ️ Muallif & Aloqa' }],
  ],
  resize_keyboard: true,
};

export const ABOUT_TEXT =
  `🏛️ <b>kutubxona.uz — O'zbekiston Milliy va Akademik Kutubxonalari Agregatori</b>\n\n` +
  `Telegram Serverless platformasida ishlovchi 5 ta milliy kutubxona (UniLibrary, ZiyoNET, Milliy Kutubxona QR, Kitob.uz va Dissertatsiyalar) qidiruv tizimi.\n\n` +
  `✨ <b>Imkoniyatlar:</b>\n` +
  `• Istalgan chatda <code>@kutubxona_uz_app kitob nomi</code> yozib inline ulashish\n` +
  `• 🏫 1–11 sinf maktab darsliklari (0 ms tezkor katalog)\n` +
  `• 📄 Faqat PDF filtri + ⚡ Telegram file_id tezkor keshi\n\n` +
  `👨‍💻 <b>Muallif:</b> Q.S@RDOR\n` +
  `🐙 <b>GitHub:</b> <a href="https://github.com/qsardor/library.uz">github.com/qsardor/library.uz</a>`;

export async function buildSearchPromptView(recentQueries) {
  let text =
    `🔍 <b>Qidiruv:</b>\n\n` +
    `Qidirmoqchi bo'lgan kitob, darslik, dissertatsiya nomi yoki muallifini yozing.\n` +
    `<i>Shuningdek, istalgan chatda <code>@kutubxona_uz_app Fizika</code> yozib kitob ulashishingiz mumkin.</i>`;

  const chips =
    recentQueries && recentQueries.length > 0
      ? recentQueries.slice(0, 4)
      : ['Fizika 9-sinf', 'Alisher Navoiy', 'Algoritmlar', 'Iqtisodiyot'];

  text += recentQueries && recentQueries.length > 0
    ? `\n\n🕒 <b>Oxirgi qidiruvlaringiz:</b>`
    : `\n\n💡 <b>Namuna qidiruvlar:</b>`;

  const inline_keyboard = [];
  for (let i = 0; i < chips.length; i += 2) {
    const row = [];
    const q1 = chips[i];
    row.push({ text: `🔎 ${q1.slice(0, 22)}`, callback_data: `rq:${await encodeQueryCallback(q1)}` });
    if (chips[i + 1]) {
      const q2 = chips[i + 1];
      row.push({ text: `🔎 ${q2.slice(0, 22)}`, callback_data: `rq:${await encodeQueryCallback(q2)}` });
    }
    inline_keyboard.push(row);
  }
  inline_keyboard.push([
    { text: '🔥 Top kitoblar', callback_data: 'top:downloads:1' },
    { text: '⚡️ Inline qidiruv', switch_inline_query_current_chat: '' },
  ]);

  return { text, reply_markup: { inline_keyboard } };
}

export function buildUniversitiesView(page, items, total, totalPages) {
  const shown = items.slice(0, 8);
  let text = `🏛️ <b>O'zbekiston OTM kutubxonalari (${total} ta)</b> • Sahifa <b>${page}/${totalPages}</b>\n\n`;
  shown.forEach((u, i) => {
    const reg = u.region ? ` <i>(${escapeHtml(u.region)})</i>` : '';
    text += `<b>${i + 1}.</b> ${escapeHtml(u.fullName || u.name)}${reg}\n`;
  });
  text += `\n<i>📚 OTM fondidagi kitoblarni ko'rish uchun raqamni bosing:</i>`;

  const inline_keyboard = [];
  if (shown.length > 0) {
    inline_keyboard.push(shown.slice(0, 4).map((u, i) => ({ text: `${i + 1}`, callback_data: `ub:${u.id}:1` })));
  }
  if (shown.length > 4) {
    inline_keyboard.push(shown.slice(4, 8).map((u, i) => ({ text: `${i + 5}`, callback_data: `ub:${u.id}:1` })));
  }
  if (totalPages > 1) {
    inline_keyboard.push([
      { text: '⬅️', callback_data: page > 1 ? `uni:${page - 1}` : 'page_first' },
      { text: `📄 ${page}/${totalPages}`, callback_data: 'noop' },
      { text: '➡️', callback_data: page < totalPages ? `uni:${page + 1}` : 'page_last' },
    ]);
  }
  inline_keyboard.push([{ text: '❌ Yopish', callback_data: 'close' }]);
  return { text, reply_markup: { inline_keyboard } };
}

export function buildUniversityBooksView(uniId, page, items, total, totalPages) {
  let text = `🏛️ <b>OTM Kutubxonasi (#${uniId})</b>\n`;
  text += `Jami resurslar: <b>${total.toLocaleString('en-US')}</b> • Sahifa <b>${page}/${totalPages}</b>\n\n`;
  if (!items || items.length === 0) {
    text += `<i>Ushbu OTM fondida ochiq resurs topilmadi.</i>`;
  } else {
    items.forEach((item, idx) => {
      const pdfMark = item.fileUrl ? ' 📄' : '';
      const authorStr = item.author ? `${escapeHtml(item.author.slice(0, 45))} – ` : '';
      const yearStr = item.year ? ` <i>(${item.year})</i>` : '';
      text += `<b>${idx + 1}.</b> 🎓 ${authorStr}<b>${escapeHtml(item.title.slice(0, 105))}</b>${yearStr}${pdfMark}\n`;
    });
    text += `\n<i>📥 PDF yuklab olish uchun raqamni bosing:</i>`;
  }

  const inline_keyboard = [];
  if (items.length > 0) {
    inline_keyboard.push(items.slice(0, 4).map((_, i) => ({ text: `${i + 1}`, callback_data: `udl:${i}:${uniId}:${page}` })));
  }
  if (items.length > 4) {
    inline_keyboard.push(items.slice(4, 8).map((_, i) => ({ text: `${i + 5}`, callback_data: `udl:${i + 4}:${uniId}:${page}` })));
  }
  if (totalPages > 1) {
    inline_keyboard.push([
      { text: '⬅️', callback_data: page > 1 ? `ub:${uniId}:${page - 1}` : 'page_first' },
      { text: `📄 ${page}/${totalPages}`, callback_data: 'noop' },
      { text: '➡️', callback_data: page < totalPages ? `ub:${uniId}:${page + 1}` : 'page_last' },
    ]);
  }
  inline_keyboard.push([
    { text: '🔙 OTMlar ro\'yxati', callback_data: 'uni:1' },
    { text: '❌ Yopish', callback_data: 'close' },
  ]);
  return { text, reply_markup: { inline_keyboard } };
}

export function buildJournalsView(page, items, total, totalPages) {
  const shown = items.slice(0, 8);
  let text = `📑 <b>Ilmiy Jurnallar (${total.toLocaleString('en-US')} ta — UniLibrary)</b> • Sahifa <b>${page}/${totalPages}</b>\n\n`;
  shown.forEach((j, i) => {
    const meta = [j.uni, j.field].filter(Boolean).join(' • ');
    text += `<b>${i + 1}.</b> <a href="${escapeHtml(j.url)}">${escapeHtml(j.name.slice(0, 110))}</a>\n`;
    if (meta) text += `   <i>${escapeHtml(meta.slice(0, 100))}</i>\n`;
  });

  const inline_keyboard = [];
  if (totalPages > 1) {
    inline_keyboard.push([
      { text: '⬅️', callback_data: page > 1 ? `jrn:${page - 1}` : 'page_first' },
      { text: `📄 ${page}/${totalPages}`, callback_data: 'noop' },
      { text: '➡️', callback_data: page < totalPages ? `jrn:${page + 1}` : 'page_last' },
    ]);
  }
  inline_keyboard.push([{ text: '❌ Yopish', callback_data: 'close' }]);
  return { text, reply_markup: { inline_keyboard } };
}

export function buildTopBooksView(mode, page, items, total, totalPages) {
  const titles = {
    downloads: "🔥 Eng ko'p yuklangan kitoblar (UniLibrary)",
    views: "👁 Eng ko'p ko'rilgan kitoblar (UniLibrary)",
    new: "🆕 Eng yangi qo'shilgan kitoblar (UniLibrary)",
  };
  let text = `<b>${titles[mode] || titles.downloads}</b>\n`;
  text += `Jami fond: <b>${total.toLocaleString('en-US')}</b> • Sahifa <b>${page}/${totalPages}</b>\n\n`;

  if (!items || items.length === 0) {
    text += `<i>Ma'lumot yuklanmadi, qayta urinib ko'ring.</i>`;
  } else {
    items.forEach((item, idx) => {
      const pdfMark = item.fileUrl ? ' 📄' : '';
      const authorStr = item.author ? `${escapeHtml(item.author.slice(0, 45))} – ` : '';
      const yearStr = item.year ? ` <i>(${item.year})</i>` : '';
      const viewsStr = item.views ? ` • 👁 ${item.views}` : '';
      text += `<b>${idx + 1}.</b> 🎓 ${authorStr}<b>${escapeHtml(item.title.slice(0, 105))}</b>${yearStr}${viewsStr}${pdfMark}\n`;
    });
    text += `\n<i>📥 PDF yuklab olish uchun raqamni bosing:</i>`;
  }

  const inline_keyboard = [];
  if (items.length > 0) {
    inline_keyboard.push(items.slice(0, 4).map((_, i) => ({ text: `${i + 1}`, callback_data: `tdl:${i}:${mode}:${page}` })));
  }
  if (items.length > 4) {
    inline_keyboard.push(items.slice(4, 8).map((_, i) => ({ text: `${i + 5}`, callback_data: `tdl:${i + 4}:${mode}:${page}` })));
  }
  inline_keyboard.push([
    { text: `${mode === 'downloads' ? '✅ ' : ''}🔥 Yuklangan`, callback_data: 'top:downloads:1' },
    { text: `${mode === 'views' ? '✅ ' : ''}👁 Ko'rilgan`, callback_data: 'top:views:1' },
    { text: `${mode === 'new' ? '✅ ' : ''}🆕 Yangi`, callback_data: 'top:new:1' },
  ]);
  if (totalPages > 1) {
    inline_keyboard.push([
      { text: '⬅️', callback_data: page > 1 ? `top:${mode}:${page - 1}` : 'page_first' },
      { text: `📄 ${page}/${totalPages}`, callback_data: 'noop' },
      { text: '➡️', callback_data: page < totalPages ? `top:${mode}:${page + 1}` : 'page_last' },
    ]);
  }
  inline_keyboard.push([{ text: '❌ Yopish', callback_data: 'close' }]);

  return { text, reply_markup: { inline_keyboard } };
}

export function buildSchoolClassesView() {
  const text =
    `🏫 <b>Maktab darsliklari (Kitob.uz — 1–11 sinflar)</b>\n\n` +
    `Kerakli sinfni tanlang — barcha rasmiy PDF darsliklar darhol chiqadi:`;

  const inline_keyboard = [];
  let row = [];
  for (let g = 1; g <= 11; g++) {
    row.push({ text: `${g}-sinf`, callback_data: `cls:${g}` });
    if (g % 4 === 0 || g === 11) {
      inline_keyboard.push(row);
      row = [];
    }
  }
  inline_keyboard.push([{ text: '❌ Yopish', callback_data: 'close' }]);
  return { text, reply_markup: { inline_keyboard } };
}

export async function buildResultsView(
  query,
  source,
  page,
  itemsOnPage,
  total,
  totalPages,
  note,
  didYouMean,
  pdfOnly = false
) {
  const startItem = itemsOnPage.length > 0 ? (page - 1) * PAGE_SIZE + 1 : 0;
  const endItem = (page - 1) * PAGE_SIZE + itemsOnPage.length;
  const pdfFlag = pdfOnly ? ' • 📄 Faqat PDF' : '';

  let text = `🔍 <b>${escapeHtml(query.slice(0, 100))}</b>\n`;
  text += `Natijalar: <b>${startItem}-${endItem} / ${total}</b> • [${SOURCE_LABELS[source] || source}]${pdfFlag}\n`;
  if (note) text += `\n<i>${escapeHtml(note.slice(0, 200))}</i>\n`;
  text += '\n';

  if (itemsOnPage.length === 0) {
    text += pdfOnly
      ? `<i>Faqat PDF filtrida kitob topilmadi. "📄 Faqat PDF" tugmasini bosib filtrni o'chiring.</i>`
      : `<i>Ushbu bo'limda kitob topilmadi. Manba filtridan boshqa kutubxonani tanlab ko'ring.</i>`;
  } else {
    itemsOnPage.forEach((item, idx) => {
      const icon = PROVIDER_ICONS[item.provider] || '📚';
      const pdfMark = item.fileUrl ? ' 📄' : '';
      const cleanAuthor = item.author ? item.author.slice(0, 55) : '';
      const authorStr = cleanAuthor ? `${escapeHtml(cleanAuthor)} – ` : '';
      const yearStr = item.year ? ` <i>(${item.year})</i>` : '';
      text += `<b>${idx + 1}.</b> ${icon} ${authorStr}<b>${escapeHtml(item.title.slice(0, 115))}</b>${yearStr}${pdfMark}\n`;
    });
    text += `\n<i>📥 PDF yuklab olish uchun raqamni bosing (📄 = tayyor fayl):</i>`;
  }

  const qToken = await encodeQueryCallback(query);
  const pf = pdfOnly ? '1' : '0';
  const inline_keyboard = [];

  if (itemsOnPage.length > 0) {
    const row1 = [];
    for (let i = 0; i < Math.min(itemsOnPage.length, 4); i++) {
      row1.push({ text: `${i + 1}`, callback_data: `dl:${i}:${page}:${source}:${pf}:${qToken}` });
    }
    inline_keyboard.push(row1);
  }

  if (itemsOnPage.length > 4) {
    const row2 = [];
    for (let i = 4; i < Math.min(itemsOnPage.length, 8); i++) {
      row2.push({ text: `${i + 1}`, callback_data: `dl:${i}:${page}:${source}:${pf}:${qToken}` });
    }
    inline_keyboard.push(row2);
  }

  if (didYouMean && didYouMean.toLowerCase() !== query.toLowerCase().trim()) {
    inline_keyboard.push([
      { text: `💡 Balki: "${didYouMean.slice(0, 28)}"?`, callback_data: `rq:${await encodeQueryCallback(didYouMean)}` },
    ]);
  }

  if (totalPages > 1) {
    inline_keyboard.push([
      { text: '⬅️', callback_data: page > 1 ? `p:${page - 1}:${source}:${pf}:${qToken}` : 'page_first' },
      { text: `📄 ${page}/${totalPages}`, callback_data: 'noop' },
      { text: '➡️', callback_data: page < totalPages ? `p:${page + 1}:${source}:${pf}:${qToken}` : 'page_last' },
    ]);
  }

  inline_keyboard.push([
    { text: `⚙️ ${SOURCE_LABELS[source] || source}`, callback_data: `cfg:${page}:${source}:${pf}:${qToken}` },
    { text: pdfOnly ? '✅ Faqat PDF' : '📄 Faqat PDF', callback_data: `pdf:${pdfOnly ? '0' : '1'}:${source}:${qToken}` },
  ]);
  inline_keyboard.push([
    { text: '📤 Ulashish', switch_inline_query: query.slice(0, 40) },
    { text: '❌ Yopish', callback_data: 'close' },
  ]);

  return { text, reply_markup: { inline_keyboard } };
}

export async function buildBookActionKeyboard(author) {
  if (author && author.trim().length >= 3 && author.trim().length <= 45) {
    const cleanAuth = await encodeQueryCallback(author.trim());
    return { inline_keyboard: [[{ text: '👤 Muallif kitoblari', callback_data: `au:${cleanAuth}` }]] };
  }
  return undefined;
}

export function buildAudioMenuView() {
  const text =
    `🎧 <b>Audiokitoblar (8,311 ta — ZiyoNET Audio)</b>\n\n` +
    `Jonli reyting, til yoki kategoriyani tanlang, yoki <code>/audio kitob nomi</code> deb qidiring:`;

  const inline_keyboard = [
    [
      { text: '🔥 Mashhur', callback_data: 'al:popular:1' },
      { text: "📥 Ko'p yuklangan", callback_data: 'al:downloads:1' },
    ],
    [
      { text: '⭐ Eng yaxshi', callback_data: 'al:best:1' },
      { text: '🆕 Yangilar', callback_data: 'al:recent:1' },
    ],
    [
      { text: "🇺🇿 O'zbekcha", callback_data: 'alang:uz:1' },
      { text: '🇷🇺 Ruscha', callback_data: 'alang:ru:1' },
    ],
  ];
  for (let i = 0; i < AUDIO_CATEGORIES.length; i += 2) {
    const row = [{ text: AUDIO_CATEGORIES[i].label, callback_data: `ac:${AUDIO_CATEGORIES[i].id}` }];
    if (AUDIO_CATEGORIES[i + 1]) {
      row.push({ text: AUDIO_CATEGORIES[i + 1].label, callback_data: `ac:${AUDIO_CATEGORIES[i + 1].id}` });
    }
    inline_keyboard.push(row);
  }
  inline_keyboard.push([{ text: '❌ Yopish', callback_data: 'close' }]);
  return { text, reply_markup: { inline_keyboard } };
}

export function buildLiveAudioFeedView(label, items, page, total, totalPages, prefix, key) {
  const start = (page - 1) * AUDIO_PAGE_SIZE;
  let text = `🎧 <b>${escapeHtml(label)}</b>\n`;
  text += `Natijalar: <b>${total > 0 ? start + 1 : 0}-${start + items.length} / ${total.toLocaleString('en-US')}</b>\n\n`;

  if (!items || items.length === 0) {
    text += `<i>Audiokitoblar topilmadi.</i>`;
  } else {
    items.forEach((b, idx) => {
      const auth = b.a ? `${escapeHtml(b.a.slice(0, 40))} – ` : '';
      const dur = b.d ? ` <i>(${escapeHtml(b.d)})</i>` : '';
      text += `<b>${idx + 1}.</b> 🎧 ${auth}<b>${escapeHtml(b.t.slice(0, 100))}</b>${dur}\n`;
    });
    text += `\n<i>▶️ Tinglash uchun raqamni bosing (MP3 to'g'ridan-to'g'ri chatga keladi):</i>`;
  }

  const inline_keyboard = [];
  if (items.length > 0) {
    inline_keyboard.push(items.slice(0, 4).map((b, i) => ({ text: `▶️ ${i + 1}`, callback_data: `ad:${b.id}` })));
  }
  if (items.length > 4) {
    inline_keyboard.push(items.slice(4, 8).map((b, i) => ({ text: `▶️ ${i + 5}`, callback_data: `ad:${b.id}` })));
  }
  if (totalPages > 1) {
    inline_keyboard.push([
      { text: '⬅️', callback_data: page > 1 ? `${prefix}:${key}:${page - 1}` : 'page_first' },
      { text: `📄 ${page}/${totalPages}`, callback_data: 'noop' },
      { text: '➡️', callback_data: page < totalPages ? `${prefix}:${key}:${page + 1}` : 'page_last' },
    ]);
  }
  inline_keyboard.push([
    { text: '🔙 Audio menyu', callback_data: 'amenu' },
    { text: '❌ Yopish', callback_data: 'close' },
  ]);
  return { text, reply_markup: { inline_keyboard } };
}

export async function buildAudioResultsView(label, items, page, mode, key) {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / AUDIO_PAGE_SIZE));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * AUDIO_PAGE_SIZE;
  const slice = items.slice(start, start + AUDIO_PAGE_SIZE);

  let text = `🎧 <b>${escapeHtml(label)}</b>\n`;
  text += `Natijalar: <b>${total > 0 ? start + 1 : 0}-${start + slice.length} / ${total}</b>\n\n`;

  if (slice.length === 0) {
    text += `<i>Ushbu so'rov bo'yicha audiokitob topilmadi.</i>`;
  } else {
    slice.forEach((b, idx) => {
      const auth = b.a ? `${escapeHtml(b.a.slice(0, 40))} – ` : '';
      const dur = b.d ? ` <i>(${escapeHtml(b.d)})</i>` : '';
      text += `<b>${idx + 1}.</b> 🎧 ${auth}<b>${escapeHtml(b.t.slice(0, 100))}</b>${dur}\n`;
    });
    text += `\n<i>▶️ Tinglash uchun raqamni bosing (MP3 to'g'ridan-to'g'ri chatga keladi):</i>`;
  }

  const inline_keyboard = [];
  if (slice.length > 0) {
    inline_keyboard.push(slice.slice(0, 4).map((b, i) => ({ text: `▶️ ${i + 1}`, callback_data: `ad:${b.id}` })));
  }
  if (slice.length > 4) {
    inline_keyboard.push(slice.slice(4, 8).map((b, i) => ({ text: `▶️ ${i + 5}`, callback_data: `ad:${b.id}` })));
  }

  const tok = mode === 'q' ? await encodeQueryCallback(String(key)) : String(key);
  if (totalPages > 1) {
    inline_keyboard.push([
      { text: '⬅️', callback_data: safePage > 1 ? `ap:${mode}:${safePage - 1}:${tok}` : 'page_first' },
      { text: `📄 ${safePage}/${totalPages}`, callback_data: 'noop' },
      { text: '➡️', callback_data: safePage < totalPages ? `ap:${mode}:${safePage + 1}:${tok}` : 'page_last' },
    ]);
  }
  inline_keyboard.push([
    { text: '🔙 Kategoriyalar', callback_data: 'amenu' },
    { text: '❌ Yopish', callback_data: 'close' },
  ]);

  return { text, reply_markup: { inline_keyboard } };
}

export async function buildScopusPromptView() {
  const text =
    `🔬 <b>Elsevier Scopus — Xalqaro ilmiy maqolalar (5.2M+)</b>\n\n` +
    `Qidirish uchun <code>/scopus mavzu</code> deb yozing (ingliz tilida eng ko'p natija chiqadi).\n\n` +
    `💡 <b>Namuna so'rovlar:</b>`;

  const samples = ['machine learning', 'renewable energy', 'uzbekistan economy', 'quantum physics'];
  const inline_keyboard = [];
  for (let i = 0; i < samples.length; i += 2) {
    const row = [{ text: `🔬 ${samples[i]}`, callback_data: `sc:1:${await encodeQueryCallback(samples[i])}` }];
    if (samples[i + 1]) {
      row.push({ text: `🔬 ${samples[i + 1]}`, callback_data: `sc:1:${await encodeQueryCallback(samples[i + 1])}` });
    }
    inline_keyboard.push(row);
  }
  inline_keyboard.push([{ text: '❌ Yopish', callback_data: 'close' }]);
  return { text, reply_markup: { inline_keyboard } };
}

export async function buildScopusResultsView(query, page, items, total, totalPages) {
  let text = `🔬 <b>Scopus: ${escapeHtml(query.slice(0, 80))}</b>\n`;
  text += `Jami: <b>${total.toLocaleString('en-US')}</b> maqola • Sahifa <b>${page}/${totalPages}</b>\n\n`;

  if (!items || items.length === 0) {
    text += `<i>Ushbu mavzuda Scopus maqolalari topilmadi. Ingliz tilida qidirib ko'ring.</i>`;
  } else {
    items.forEach((it, idx) => {
      const num = (page - 1) * 5 + idx + 1;
      const meta = [it.author, it.journal, it.year].filter(Boolean).join(' • ');
      const cite = it.citedBy > 0 ? ` • 📊 ${it.citedBy} iqtibos` : '';
      const linkStr = it.doi ? ` | <a href="https://doi.org/${escapeHtml(it.doi)}">DOI</a>` : '';
      const scStr = it.scopusUrl ? `<a href="${escapeHtml(it.scopusUrl)}">Scopus</a>` : `<a href="${escapeHtml(it.url)}">Ochish</a>`;
      text += `<b>${num}. ${escapeHtml(it.title.slice(0, 140))}</b>\n`;
      if (meta) text += `<i>${escapeHtml(meta.slice(0, 120))}</i>${cite}\n`;
      text += `🔗 ${scStr}${linkStr}\n\n`;
    });
  }

  const qToken = await encodeQueryCallback(query);
  const inline_keyboard = [];
  if (totalPages > 1) {
    inline_keyboard.push([
      { text: '⬅️', callback_data: page > 1 ? `sc:${page - 1}:${qToken}` : 'page_first' },
      { text: `📄 ${page}/${totalPages}`, callback_data: 'noop' },
      { text: '➡️', callback_data: page < totalPages ? `sc:${page + 1}:${qToken}` : 'page_last' },
    ]);
  }
  inline_keyboard.push([{ text: '❌ Yopish', callback_data: 'close' }]);
  return { text, reply_markup: { inline_keyboard } };
}

export async function buildFilterView(query, currentSource, page, pdfOnly = false) {
  const qToken = await encodeQueryCallback(query);
  const pf = pdfOnly ? '1' : '0';
  let text = `⚙️ <b>Qidiruv manbasi filtri</b>\n\n`;
  text += `🔍 Qidiruv so'zi: <b>${escapeHtml(query)}</b>\n`;
  text += `Hozirgi ko'rilayotgan manba: <b>${SOURCE_LABELS[currentSource] || currentSource}</b>\n\n`;
  text += `Natijalarni ushbu manba bo'yicha ko'rish uchun bosing:\n`;

  const options = [
    { type: 'all', icon: '🏛️', title: 'Barcha kutubxonalar (5 ta manba)' },
    { type: 'unilib', icon: '🎓', title: 'UniLibrary.uz (OTM fondi, 684k+)' },
    { type: 'ziyonet', icon: '🌐', title: 'ZiyoNET.uz (Ochiq manbalar, 141k+)' },
    { type: 'natlib', icon: '🏛️', title: 'Milliy Kutubxona QR (qr.natlib.uz)' },
    { type: 'kitob', icon: '🏫', title: 'Kitob.uz (Maktab darsliklari, 1-11)' },
    { type: 'diss', icon: '📜', title: 'Diss.natlib.uz (Ilmiy ishlar, 51k+)' },
    { type: 'press', icon: '📰', title: 'Press.natlib.uz (Gazeta/Jurnal, 127k+)' },
  ];

  const inline_keyboard = options.map((opt) => [
    {
      text: `${currentSource === opt.type ? '✅ ' : '⚪️ '}${opt.icon} ${opt.title}`,
      callback_data: `s:${opt.type}:1:${pf}:${qToken}`,
    },
  ]);

  // ZiyoNET student document type quick filters (verified ?type_id= API)
  inline_keyboard.push([
    { text: `${currentSource === 'zt6' ? '✅ ' : ''}📝 Kurs ishi`, callback_data: `s:zt6:1:${pf}:${qToken}` },
    { text: `${currentSource === 'zt10' ? '✅ ' : ''}🎓 Diplom ishi`, callback_data: `s:zt10:1:${pf}:${qToken}` },
    { text: `${currentSource === 'zt2' ? '✅ ' : ''}📄 Referat`, callback_data: `s:zt2:1:${pf}:${qToken}` },
  ]);
  inline_keyboard.push([
    { text: `${currentSource === 'zt21' ? '✅ ' : ''}📊 Taqdimot`, callback_data: `s:zt21:1:${pf}:${qToken}` },
    { text: `${currentSource === 'zt13' ? '✅ ' : ''}📖 Ma'ruza`, callback_data: `s:zt13:1:${pf}:${qToken}` },
    { text: `${currentSource === 'zt15' ? '✅ ' : ''}🔬 Avtoreferat`, callback_data: `s:zt15:1:${pf}:${qToken}` },
  ]);

  if (!String(currentSource).startsWith('zt')) {
    inline_keyboard.push([
      { text: `💾 "${SOURCE_LABELS[currentSource]}"ni doimiy saqlash`, callback_data: `savecur:${currentSource}:${qToken}` },
    ]);
  }
  inline_keyboard.push([
    { text: '🔙 Qidiruv natijalariga qaytish', callback_data: `p:${page}:${currentSource}:${pf}:${qToken}` },
  ]);

  return { text, reply_markup: { inline_keyboard } };
}

export function buildUserSettingsView(currentSource) {
  let text = `⚙️ <b>Qidiruv sozlamalari (Doimiy asosiy manba)</b>\n\n`;
  text += `Hozirgi asosiy manba: <b>${SOURCE_LABELS[currentSource] || currentSource}</b>\n\n`;
  text += `Yangi qidiruvlar avtomatik tarzda ushbu tanlangan manbadan olinadi. O'zgartirish uchun tanlang:\n`;

  const options = [
    { type: 'all', icon: '🏛️', title: 'Barcha kutubxonalar (Tavsiya etiladi)' },
    { type: 'unilib', icon: '🎓', title: 'UniLibrary.uz (OTM fondi, 684k+)' },
    { type: 'ziyonet', icon: '🌐', title: 'ZiyoNET.uz (Ochiq manbalar, 141k+)' },
    { type: 'natlib', icon: '🏛️', title: 'Milliy Kutubxona QR (qr.natlib.uz)' },
    { type: 'kitob', icon: '🏫', title: 'Kitob.uz (Maktab darsliklari, 1-11)' },
    { type: 'diss', icon: '📜', title: 'Diss.natlib.uz (Ilmiy dissertatsiyalar)' },
    { type: 'press', icon: '📰', title: 'Press.natlib.uz (Gazeta va jurnallar)' },
  ];

  const inline_keyboard = options.map((opt) => [
    {
      text: `${currentSource === opt.type ? '✅ ' : '⚪️ '}${opt.icon} ${opt.title}`,
      callback_data: `setpref:${opt.type}`,
    },
  ]);

  inline_keyboard.push([{ text: '❌ Sozlamalarni yopish', callback_data: 'close' }]);

  return { text, reply_markup: { inline_keyboard } };
}
