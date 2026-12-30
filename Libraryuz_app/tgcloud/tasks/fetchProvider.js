import { api, cache } from 'sdk';
import {
  PAGE_SIZE,
  searchUniLibrary,
  searchNatLib,
  searchDissNatLib,
  searchCacheKey,
  applyPdfFilter,
  balanceBuckets,
} from '../lib/providers.js';
import { buildResultsView } from '../lib/ui.js';

/**
 * Isolated background task for slower .uz library upstreams (UniLibrary, NatLib, Dissertatsiya).
 * Each task gets its own clean 3,000ms wall-clock budget. If it succeeds, it merges results into
 * cache and progressively edits the user's message so fast results are never blocked.
 */
export default async function (input) {
  const { provider, query, source, page = 1, pdfOnly = false, byAuthor = false, chatId, messageId } = input || {};
  if (!provider || !query || !chatId || !messageId) return;

  let fetched = { items: [], total: 0 };
  if (provider === 'unilib') {
    fetched = await searchUniLibrary(query, page, byAuthor);
  } else if (provider === 'natlib') {
    fetched = await searchNatLib(query, page);
  } else if (provider === 'diss') {
    fetched = await searchDissNatLib(query);
  }

  if (!fetched.items || fetched.items.length === 0) {
    // If user explicitly filtered ONLY this provider, update the waiting message cleanly
    if (source === provider) {
      const { text, reply_markup } = await buildResultsView(
        query, source, page, [], 0, 1, undefined, undefined, pdfOnly
      );
      try {
        await api.editMessageText({
          chat_id: chatId,
          message_id: messageId,
          text,
          parse_mode: 'HTML',
          reply_markup,
        });
      } catch {}
    }
    return;
  }

  const cKey = searchCacheKey(query, source, page, pdfOnly);
  let merged;

  if (source === provider) {
    const filtered = applyPdfFilter(fetched.items, pdfOnly);
    const start = provider === 'diss' ? (page - 1) * PAGE_SIZE : 0;
    const effTotal = pdfOnly ? filtered.length : fetched.total;
    merged = {
      itemsOnPage: filtered.slice(start, start + PAGE_SIZE),
      total: effTotal,
      totalPages: Math.max(1, Math.ceil(effTotal / PAGE_SIZE)),
      page,
      pdfOnly,
    };
  } else {
    const existing = (await cache.get(cKey)) || { itemsOnPage: [], total: 0, totalPages: 1, page, pdfOnly };
    const { itemsOnPage, filteredCount } = balanceBuckets(
      [...(existing.itemsOnPage || []), ...fetched.items],
      query,
      pdfOnly
    );
    const total = pdfOnly ? filteredCount : (existing.total || 0) + fetched.total;
    merged = {
      ...existing,
      itemsOnPage,
      total,
      totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
      page,
      pdfOnly,
    };
  }

  try {
    const payload = JSON.parse(JSON.stringify(merged));
    if (JSON.stringify(payload).length < 58000) {
      await cache.set(cKey, payload, { ttl: 1800 });
    }
  } catch {}

  const { text, reply_markup } = await buildResultsView(
    query,
    source,
    page,
    merged.itemsOnPage,
    merged.total,
    merged.totalPages,
    merged.note,
    merged.didYouMean,
    pdfOnly
  );
  try {
    await api.editMessageText({
      chat_id: chatId,
      message_id: messageId,
      text,
      parse_mode: 'HTML',
      reply_markup,
    });
  } catch {}
}
