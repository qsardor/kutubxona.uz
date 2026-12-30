import { api, fetch, kv, InputFile } from 'sdk';
import { escapeHtml } from '../lib/nlp.js';
import { fetchAudioDetailById, parseDurationSeconds } from '../lib/audio.js';
import { readResponseBytes } from '../lib/providers.js';
import { recordLog } from '../lib/storage.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

/**
 * Isolated background task for ZiyoNET Audiobook MP3 delivery (Tier 0 kv file_id -> Tier 1 direct URL -> Tier 2 relay -> Tier 3 portal link).
 */
export default async function (input) {
  const { chatId, userId = 0, username = "Noma'lum", audioId } = input || {};
  if (!chatId || !audioId) return;

  const book = await fetchAudioDetailById(audioId);
  if (!book) {
    await api.sendMessage({ chat_id: chatId, text: '⚠️ Audiokitob topilmadi.' });
    return;
  }

  const streamUrl = `https://api.ziyonet.uz/api/uz/audio/stream/${book.id}`;
  const detailUrl = `https://audio.ziyonet.uz/uz/book/${book.id}`;
  const duration = parseDurationSeconds(book.d);
  const caption =
    `🎧 <b>${escapeHtml(book.t.slice(0, 200))}</b>\n` +
    (book.a ? `👤 <i>${escapeHtml(book.a.slice(0, 100))}</i>\n` : '') +
    (book.c ? `📂 <i>${escapeHtml(book.c)}</i>` : '') +
    (book.d ? ` • ⏱ ${escapeHtml(book.d)}` : '') +
    `\n\n@kutubxona_uz_app`;

  // TIER 0: Cached Telegram audio file_id (<100ms)
  try {
    const cachedFid = await kv.get(`afid:${book.id}`);
    if (cachedFid) {
      await api.sendAudio({
        chat_id: chatId,
        audio: cachedFid,
        caption,
        parse_mode: 'HTML',
        title: book.t.slice(0, 120),
        performer: book.a ? book.a.slice(0, 80) : 'ZiyoNET Audio',
        ...(duration ? { duration } : {}),
      });
      await recordLog({
        type: 'download',
        userId,
        username,
        fileTitle: `[Audio] ${book.t}`,
        source: 'ZiyoNET Audio',
        cacheHit: true,
        detail: 'Tier 0: Instant audio file_id cache',
      });
      return;
    }
  } catch {}

  try {
    await api.sendChatAction({ chat_id: chatId, action: 'upload_voice' });
  } catch {}

  // TIER 1: Direct Telegram Server-to-Server MP3 URL ingestion
  try {
    const sent = await api.sendAudio({
      chat_id: chatId,
      audio: streamUrl,
      caption,
      parse_mode: 'HTML',
      title: book.t.slice(0, 120),
      performer: book.a ? book.a.slice(0, 80) : 'ZiyoNET Audio',
      ...(duration ? { duration } : {}),
    });
    const fid = sent?.audio?.file_id;
    if (fid) {
      try { await kv.set(`afid:${book.id}`, fid, { ttl: 2592000 }); } catch {}
    }
    await recordLog({
      type: 'download',
      userId,
      username,
      fileTitle: `[Audio] ${book.t}`,
      source: 'ZiyoNET Audio',
      detail: 'Tier 1: Direct MP3 stream URL',
    });
    return;
  } catch (e) {
    console.warn('Audio Tier 1 direct URL failed:', e?.message || e);
  }

  // TIER 2: Serverless fetch relay for smaller MP3 files (within 3s budget)
  try {
    const res = await fetch(streamUrl, {
      headers: { 'User-Agent': UA, Referer: 'https://audio.ziyonet.uz/' },
    });
    if (res.ok) {
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (!ct.includes('text/html')) {
        const bytes = await readResponseBytes(res, 25 * 1024 * 1024);
        const safeName = book.t.replace(/[\/\\?%*:|"<>]/g, '_').trim().slice(0, 50) || `audio_${book.id}`;
        const sent = await api.sendAudio({
          chat_id: chatId,
          audio: new InputFile(bytes, `${safeName}.mp3`, { type: 'audio/mpeg' }),
          caption,
          parse_mode: 'HTML',
          title: book.t.slice(0, 120),
          performer: book.a ? book.a.slice(0, 80) : 'ZiyoNET Audio',
          ...(duration ? { duration } : {}),
        });
        const fid = sent?.audio?.file_id;
        if (fid) {
          try { await kv.set(`afid:${book.id}`, fid, { ttl: 2592000 }); } catch {}
        }
        await recordLog({
          type: 'download',
          userId,
          username,
          fileTitle: `[Audio] ${book.t}`,
          source: 'ZiyoNET Audio',
          detail: `Tier 2: MP3 relay (${bytes.byteLength} bytes)`,
        });
        return;
      }
    }
  } catch (e) {
    console.warn('Audio Tier 2 relay failed:', e?.message || e);
  }

  // TIER 3: Direct audio player link fallback
  await api.sendMessage({
    chat_id: chatId,
    text:
      `🎧 <b>${escapeHtml(book.t)}</b>\n` +
      (book.a ? `👤 <i>${escapeHtml(book.a)}</i>\n` : '') +
      `\nAudio fayl hajmi katta bo'lgani uchun quyidagi tugma orqali to'g'ridan-to'g'ri tinglashingiz mumkin:`,
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [
        [{ text: '▶️ MP3 oqimni ochish', url: streamUrl }],
        [{ text: '🌐 ZiyoNET Audio sahifasi', url: detailUrl }],
      ],
    },
  });
}
