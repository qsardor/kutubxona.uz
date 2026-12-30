import { api, tasks, EndpointError } from 'sdk';
import { escapeHtml, formatBytes } from '../lib/nlp.js';
import { getCachedFileId, recordLog } from '../lib/storage.js';

export default async function (input, ctx) {
  const user = ctx?.initData?.user;
  const chatId = user?.id;
  if (!chatId) {
    throw new EndpointError('Foydalanuvchi aniqlanmadi.', { code: 'NO_USER' });
  }

  const username = user.username ? `@${user.username}` : (user.first_name || "Noma'lum");
  const kind = String(input?.kind || 'book');
  const item = input?.item;
  if (!item) {
    throw new EndpointError("Ma'lumot yetarli emas.", { code: 'NO_ITEM' });
  }

  if (kind === 'audio') {
    const audioId = parseInt(item.id, 10);
    if (isNaN(audioId)) throw new EndpointError("Noto'g'ri audio ID.", { code: 'BAD_AUDIO_ID' });
    await tasks.enqueue('deliverAudio', { chatId, userId: chatId, username, audioId });
    return { ok: true, status: 'queued', message: '🎧 Audiokitob chatga yuborilmoqda!' };
  }

  // Book delivery: instant Tier-0 file_id check, otherwise enqueue background deliverBook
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
        userId: chatId,
        username,
        fileTitle: item.title,
        source: item.provider,
        cacheHit: true,
        detail: 'MiniApp Tier 0: Instant file_id cache',
      });
      return { ok: true, status: 'sent', message: '⚡ PDF darhol chatga yuborildi!' };
    } catch {}
  }

  await tasks.enqueue('deliverBook', {
    chatId,
    userId: chatId,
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

  return {
    ok: true,
    status: 'queued',
    message: `📥 "${String(item.title || 'Kitob').slice(0, 35)}" chatga yuborilmoqda${item.size ? ` (${formatBytes(item.size)})` : ''}!`,
  };
}
