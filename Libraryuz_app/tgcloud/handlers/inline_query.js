import { api } from 'sdk';
import { escapeHtml, formatBytes, encodeBase64Url } from '../lib/nlp.js';
import { executeSearch } from '../lib/providers.js';
import { recordLog } from '../lib/storage.js';
import { PROVIDER_ICONS, FALLBACK_COVER } from '../lib/ui.js';

export default async function (iq) {
  if (!iq?.id) return;
  const q = String(iq.query || '').trim();

  if (q.length < 2) {
    await api.answerInlineQuery({
      inline_query_id: iq.id,
      cache_time: 60,
      results: [
        {
          type: 'article',
          id: 'hint',
          title: '📚 Kitob nomini yoki muallifini yozing...',
          description: 'Masalan: Fizika 9-sinf, Alisher Navoiy, Algoritmlar',
          input_message_content: {
            message_text: "📚 <b>kutubxona.uz</b> — 1,000,000+ o'zbekcha kitob, 8,311 audiokitob va darsliklar boti: @kutubxona_uz_app",
            parse_mode: 'HTML',
          },
        },
      ],
    });
    return;
  }

  const t0 = Date.now();
  try {
    const { itemsOnPage, total, isCacheHit } = await executeSearch(q, 'all', 1, false);
    await recordLog({
      type: 'inline',
      userId: iq.from?.id || 0,
      username: iq.from?.username ? `@${iq.from.username}` : (iq.from?.first_name || "Noma'lum"),
      query: q,
      resultsCount: total,
      durationMs: Date.now() - t0,
      cacheHit: isCacheHit,
    });

    const results = itemsOnPage.slice(0, 8).map((item, idx) => {
      const icon = PROVIDER_ICONS[item.provider] || '📚';
      const descLine = [item.provider, item.author, item.year, item.size ? formatBytes(item.size) : '']
        .filter(Boolean)
        .join(' • ');
      const safeTitle = escapeHtml(String(item.title || '').slice(0, 180));
      const safeAuthor = item.author ? `\n👤 <b>Muallif:</b> ${escapeHtml(String(item.author).slice(0, 100))}` : '';
      const rawDesc = String(item.description || '').trim().slice(0, 350);
      const descBlock = rawDesc ? `\n\n<blockquote expandable>${escapeHtml(rawDesc)}</blockquote>` : '';

      let titleForDeep = String(item.title || '').trim().slice(0, 32);
      let b64 = encodeBase64Url(titleForDeep);
      while (b64.length > 60 && titleForDeep.length > 4) {
        titleForDeep = titleForDeep.slice(0, -3);
        b64 = encodeBase64Url(titleForDeep);
      }

      const inline_keyboard = [
        [{ text: '📥 Botda PDF yuklab olish', url: `https://t.me/Libraryuz_app?start=b_${b64}` }],
      ];
      if (item.fileUrl && /^https?:\/\//i.test(item.fileUrl)) {
        inline_keyboard.push([{ text: "🌐 To'g'ridan-to'g'ri havola", url: item.fileUrl }]);
      } else if (item.detailUrl && /^https?:\/\//i.test(item.detailUrl)) {
        inline_keyboard.push([{ text: "🌐 Portalda ko'rish", url: item.detailUrl }]);
      }

      return {
        type: 'article',
        id: `${idx}_${String(item.id).slice(0, 24)}`,
        title: `${icon} ${String(item.title || '').slice(0, 80)}`,
        description: descLine.slice(0, 120),
        thumbnail_url: item.coverUrl || FALLBACK_COVER,
        input_message_content: {
          message_text:
            `📖 <b>${safeTitle}</b>${safeAuthor}\n` +
            `🏛️ <b>Manba:</b> ${item.provider}${item.year ? ` (${item.year})` : ''}${descBlock}\n\n` +
            `<i>@kutubxona_uz_app orqali topildi</i>`,
          parse_mode: 'HTML',
        },
        reply_markup: { inline_keyboard },
      };
    });

    await api.answerInlineQuery({
      inline_query_id: iq.id,
      cache_time: 120,
      results,
    });
  } catch (err) {
    console.error('inline_query error:', err);
    await api.answerInlineQuery({
      inline_query_id: iq.id,
      cache_time: 10,
      results: [],
    });
  }
}
