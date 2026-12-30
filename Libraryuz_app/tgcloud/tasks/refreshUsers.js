import { api, db, tasks } from 'sdk';
import { asc } from 'sdk/db';
import { users } from '../schema.js';
import { MENU_VERSION, needsMenuRefresh, markMenuRefreshed } from '../lib/storage.js';
import { MAIN_MENU_KEYBOARD } from '../lib/ui.js';

const BATCH_SIZE = 15;

/**
 * Background batch task: pushes the updated ReplyKeyboard (MENU_VERSION)
 * to all existing users in SQLite who haven't received it yet.
 * Chains itself in batches of 15 (1s delay) to stay well within Telegram's
 * 30 msg/s rate limit and 3,000ms serverless wall timer.
 */
export default async function (input, ctx) {
  const offset = Number(input?.offset || 0);
  const adminChatId = input?.adminChatId;
  let updated = Number(input?.updated || 0);
  let skipped = Number(input?.skipped || 0);
  let failed = Number(input?.failed || 0);

  const batch = await db
    .select({ tgId: users.tgId })
    .from(users)
    .orderBy(asc(users.tgId))
    .limit(BATCH_SIZE)
    .offset(offset)
    .all();

  if (batch.length === 0) {
    if (adminChatId) {
      try {
        await api.sendMessage({
          chat_id: adminChatId,
          text:
            `✅ <b>Menyu yangilash yakunlandi (v${MENU_VERSION})</b>\n\n` +
            `• Yangilandi: <b>${updated}</b> ta\n` +
            `• Allaqachon yangi: <b>${skipped}</b> ta\n` +
            `• Yetib bormadi (bloklangan): <b>${failed}</b> ta`,
          parse_mode: 'HTML',
        });
      } catch {}
    }
    return;
  }

  for (const row of batch) {
    const uid = row.tgId;
    if (!(await needsMenuRefresh(uid))) {
      skipped++;
      continue;
    }
    try {
      await api.sendMessage({
        chat_id: uid,
        text:
          `✨ <b>kutubxona.uz boti yangilandi!</b>\n\n` +
          `Menyu va yangi imkoniyatlar (🏫 1–11 sinf darsliklari, 📄 Faqat PDF filtri, tezkor qidiruv) avtomatik ulandi.`,
        parse_mode: 'HTML',
        reply_markup: MAIN_MENU_KEYBOARD,
        disable_notification: true,
      });
      await markMenuRefreshed(uid);
      updated++;
    } catch {
      failed++;
    }
  }

  if (batch.length === BATCH_SIZE) {
    await tasks.enqueue(
      ctx?.task?.name || 'refreshUsers',
      { offset: offset + BATCH_SIZE, adminChatId, updated, skipped, failed },
      { delay: 1 }
    );
  } else if (adminChatId) {
    try {
      await api.sendMessage({
        chat_id: adminChatId,
        text:
          `✅ <b>Menyu yangilash yakunlandi (v${MENU_VERSION})</b>\n\n` +
          `• Yangilandi: <b>${updated}</b> ta\n` +
          `• Allaqachon yangi: <b>${skipped}</b> ta\n` +
          `• Yetib bormadi (bloklangan): <b>${failed}</b> ta`,
        parse_mode: 'HTML',
      });
    } catch {}
  }
}
