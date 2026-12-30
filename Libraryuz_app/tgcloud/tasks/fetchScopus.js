import { api } from 'sdk';
import { searchScopus } from '../lib/providers.js';
import { buildScopusResultsView } from '../lib/ui.js';

/**
 * Isolated background task for Elsevier Scopus search (fresh 3,000ms wall-clock budget).
 */
export default async function (input) {
  const { query, page = 1, chatId, messageId } = input || {};
  if (!query || !chatId || !messageId) return;

  const { items, total, totalPages } = await searchScopus(query, page);
  const { text, reply_markup } = await buildScopusResultsView(query, page, items, total, totalPages);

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
}
