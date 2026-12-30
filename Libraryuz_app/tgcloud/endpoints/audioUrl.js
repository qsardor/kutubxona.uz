import { fetch, kv, EndpointError } from 'sdk';
import { getAudioById } from '../lib/audio.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

/**
 * Resolves a ZiyoNET audiobook ID to its direct Nginx static MP3 URL
 * (which supports HTTP 206 Partial Content byte-range seeking & iOS WKWebView!).
 * Cached in kv for 30 days (<15ms repeat).
 */
export default async function (input) {
  const id = parseInt(input?.id, 10);
  if (isNaN(id) || id <= 0) {
    throw new EndpointError("Noto'g'ri audio ID.", { code: 'BAD_ID' });
  }

  const cKey = `amp3:${id}`;
  try {
    const cached = await kv.get(cKey);
    if (cached && cached.url) return { ...cached, cached: true };
  } catch {}

  const local = getAudioById(id);
  let cover = String(input?.cover || local?.img || '');
  const streamUrl = `https://api.ziyonet.uz/api/uz/audio/stream/${id}`;

  const tasks = [
    fetch(streamUrl, {
      method: 'HEAD',
      headers: { 'User-Agent': UA, Referer: 'https://audio.ziyonet.uz/' },
    }).catch(() => null),
  ];

  if (!cover || !cover.includes('/uploads/audiobooks/')) {
    tasks.push(
      fetch(`https://api.ziyonet.uz/api/uz/audio/${id}`, {
        headers: {
          'User-Agent': UA,
          Accept: 'application/json',
          Origin: 'https://audio.ziyonet.uz',
          Referer: 'https://audio.ziyonet.uz/',
        },
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
    );
  }

  const [headRes, detailJson] = await Promise.all(tasks);
  if (detailJson?.data?.cover && String(detailJson.data.cover).includes('/uploads/audiobooks/')) {
    cover = detailJson.data.cover;
  }

  let finalUrl = streamUrl;
  let seekable = false;

  const cd = headRes?.headers?.get('content-disposition') || '';
  const fnMatch = cd.match(/filename=["']?([^"';\s]+\.mp3)["']?/i);
  const folderMatch = cover.match(/(https?:\/\/api\.ziyonet\.uz\/uploads\/audiobooks\/[^/]+\/)/i);

  if (fnMatch && folderMatch) {
    finalUrl = `${folderMatch[1]}${fnMatch[1]}`;
    seekable = true;
  }

  const result = { id, url: finalUrl, streamUrl, cover: cover || undefined, seekable };
  try {
    await kv.set(cKey, result, { ttl: 2592000 });
  } catch {}

  return { ...result, cached: false };
}
