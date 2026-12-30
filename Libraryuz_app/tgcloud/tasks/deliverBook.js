import { api, fetch, InputFile } from 'sdk';
import { escapeHtml, formatBytes } from '../lib/nlp.js';
import { resolveBookPdf, readResponseBytes } from '../lib/providers.js';
import { setCachedFileId, recordLog } from '../lib/storage.js';

/**
 * Isolated background task for PDF resolution & Tier 1/2/3 document delivery.
 */
export default async function (input) {
  const { chatId, userId = 0, username = "Noma'lum", item } = input || {};
  if (!chatId || !item) return;

  let resolvedUrl = item.fileUrl;
  let resolvedSize = item.size;

  if (!resolvedUrl) {
    const resolved = await resolveBookPdf(item);
    if (resolved.fileUrl) {
      resolvedUrl = resolved.fileUrl;
      resolvedSize = resolved.size || resolvedSize;
    }
  }

  if (!resolvedUrl) {
    const reply_markup = item.detailUrl
      ? { inline_keyboard: [[{ text: "🌐 Portal sahifasida ko'rish", url: item.detailUrl }]] }
      : undefined;
    await api.sendMessage({
      chat_id: chatId,
      text: `ℹ️ <i>Ushbu resurs uchun to'g'ridan-to'g'ri elektron PDF fayl biriktirilmagan yoki kutubxonada qog'oz formatda saqlanadi.</i>`,
      parse_mode: 'HTML',
      reply_markup,
    });
    return;
  }

  if (resolvedSize && resolvedSize > 50 * 1024 * 1024) {
    await api.sendMessage({
      chat_id: chatId,
      text:
        `⚠️ <b>Fayl hajmi Telegram chekovidan katta (${formatBytes(resolvedSize)}):</b>\n\n` +
        `Telegram boti orqali fayl yuborish chegarasi 50 MB.\n` +
        `Ushbu kitobni quyidagi tugma orqali to'g'ridan-to'g'ri yuklab olishingiz mumkin:`,
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: [[{ text: "📥 To'g'ridan-to'g'ri yuklab olish", url: resolvedUrl }]] },
    });
    return;
  }

  try {
    await api.sendChatAction({ chat_id: chatId, action: 'upload_document' });
  } catch {}

  const cleanTitle = String(item.title || 'kitob').replace(/[\/\\?%*:|"<>]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 60);
  const filename = `${cleanTitle || 'kitob'}.pdf`;
  const docCaption =
    `📚 <b>${escapeHtml(String(item.title || '').slice(0, 250))}</b>\n` +
    (item.author ? `👤 <i>${escapeHtml(String(item.author).slice(0, 100))}</i>\n` : '') +
    `🏛️ <i>${item.provider}</i>\n\n@kutubxona_uz_app`;

  // TIER 1: Direct Telegram Server-to-Server URL ingestion
  try {
    const sent = await api.sendDocument({
      chat_id: chatId,
      document: resolvedUrl,
      caption: docCaption,
      parse_mode: 'HTML',
    });
    const fid = sent?.document?.file_id;
    if (fid) await setCachedFileId(item.provider, item.id, fid);
    await recordLog({
      type: 'download',
      userId,
      username,
      fileTitle: item.title,
      source: item.provider,
      detail: `Tier 1: Direct URL (${formatBytes(resolvedSize || 0)})`,
    });
    return;
  } catch (e) {
    console.warn('Task Tier 1 direct sendDocument failed:', e?.message || e);
  }

  // TIER 2: Serverless fetch relay with Origin headers + %PDF check
  const originHeaders = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  };
  if (item.provider === 'UniLibrary') {
    originHeaders.Origin = 'https://unilibrary.uz';
    originHeaders.Referer = 'https://unilibrary.uz/';
  } else if (item.provider === 'ZiyoNET') {
    originHeaders.Origin = 'https://library.ziyonet.uz';
    originHeaders.Referer = 'https://library.ziyonet.uz/';
  } else if (item.provider === 'NatLib') {
    originHeaders.Origin = 'https://qr.natlib.uz';
    originHeaders.Referer = 'https://qr.natlib.uz/';
  } else if (item.provider === 'Dissertatsiya') {
    originHeaders.Origin = 'https://diss.natlib.uz';
    originHeaders.Referer = 'https://diss.natlib.uz/';
  } else if (item.provider === 'Kitob.uz') {
    originHeaders.Origin = 'https://kitob.uzedu.uz';
    originHeaders.Referer = 'https://kitob.uzedu.uz/';
  } else if (item.provider === 'Press') {
    originHeaders.Origin = 'https://press.natlib.uz';
    originHeaders.Referer = 'https://press.natlib.uz/';
  }

  try {
    const fileRes = await fetch(resolvedUrl, { headers: originHeaders });
    if (fileRes.ok) {
      const ct = (fileRes.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('text/html')) throw new Error('HTML instead of PDF');
      const bytes = await readResponseBytes(fileRes, 50 * 1024 * 1024);
      const headStr = new TextDecoder('ascii').decode(bytes.subarray(0, 1024));
      if (!headStr.includes('%PDF')) throw new Error('Missing %PDF magic');
      const sent = await api.sendDocument({
        chat_id: chatId,
        document: new InputFile(bytes, filename, { type: 'application/pdf' }),
        caption: docCaption,
        parse_mode: 'HTML',
      });
      const fid = sent?.document?.file_id;
      if (fid) await setCachedFileId(item.provider, item.id, fid);
      await recordLog({
        type: 'download',
        userId,
        username,
        fileTitle: item.title,
        source: item.provider,
        detail: `Tier 2: Relay (${formatBytes(bytes.byteLength)})`,
      });
      return;
    }
  } catch (e) {
    console.warn('Task Tier 2 relay failed:', e?.message || e);
  }

  // TIER 3: Direct link fallback
  const link = item.provider === 'Dissertatsiya' && item.detailUrl ? item.detailUrl : (resolvedUrl || item.detailUrl || 'https://unilibrary.uz');
  const rows = [[{ text: "🌐 To'g'ridan-to'g'ri yuklab olish", url: link }]];
  if (item.detailUrl && item.detailUrl !== link) {
    rows.push([{ text: '📄 Portal sahifasi', url: item.detailUrl }]);
  }
  await api.sendMessage({
    chat_id: chatId,
    text: `⚠️ <b>PDF faylni to'g'ridan-to'g'ri yuborib bo'lmadi.</b>\n\nQuyidagi tugma orqali ochib yuklab olishingiz mumkin:`,
    parse_mode: 'HTML',
    reply_markup: { inline_keyboard: rows },
  });
}
