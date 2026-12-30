import { fetch, cache } from 'sdk';
import audioCatalog from './audio_catalog.js';
import { cleanQuery, latinToCyrillic, cyrillicToLatin, normalizeApostrophes } from './nlp.js';

export const AUDIO_PAGE_SIZE = 8;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const AUDIO_HEADERS = {
  'User-Agent': UA,
  Accept: 'application/json',
  Origin: 'https://audio.ziyonet.uz',
  Referer: 'https://audio.ziyonet.uz/',
};

function mapLiveAudioItem(b) {
  const cover = b.cover && !String(b.cover).includes('default_cover') && String(b.cover).startsWith('http') ? b.cover : undefined;
  return {
    id: b.id,
    t: String(b.title || "Noma'lum").trim(),
    a: String(b.author || '').trim(),
    d: String(b.duration || '').trim(),
    c: b.category?.name || '',
    y: b.year || undefined,
    img: cover,
  };
}

async function fetchAudioApiPages(urlBase, cachePrefix, startIdx, pageSize) {
  const endIdx = startIdx + pageSize;
  const firstApiPage = Math.floor(startIdx / 18) + 1;
  const lastApiPage = Math.floor((endIdx - 1) / 18) + 1;
  const pages = [];
  for (let p = firstApiPage; p <= lastApiPage; p++) pages.push(p);

  const fetched = await Promise.all(
    pages.map(async (apiPage) => {
      const cKey = `${cachePrefix}:p${apiPage}`;
      let data = null;
      try { data = await cache.get(cKey); } catch {}
      if (!data) {
        try {
          const sep = urlBase.includes('?') ? '&' : '?';
          const res = await fetch(`${urlBase}${sep}page=${apiPage}`, { headers: AUDIO_HEADERS });
          if (res.ok) {
            const json = await res.json();
            data = {
              items: (json?.data || []).map(mapLiveAudioItem),
              records: json?.pagination?.records || (json?.data || []).length,
            };
            try { await cache.set(cKey, data, { ttl: 1800 }); } catch {}
          }
        } catch {}
      }
      return data || { items: [], records: 0 };
    })
  );

  const merged = fetched.flatMap((d) => d.items || []);
  const total = fetched.find((d) => d.records > 0)?.records || merged.length;
  const localOffset = startIdx - (firstApiPage - 1) * 18;
  return {
    items: merged.slice(localOffset, localOffset + pageSize),
    total,
  };
}

/** Live ZiyoNET Audio feed across all 8,311 audiobooks (340–1,200ms direct!) */
export async function fetchLiveAudioFeed(mode = 'popular', page = 1, limit = AUDIO_PAGE_SIZE) {
  const validModes = ['recent', 'popular', 'downloads', 'best'];
  const safeMode = validModes.includes(mode) ? mode : 'popular';
  const pageSize = Math.min(50, Math.max(5, parseInt(limit, 10) || AUDIO_PAGE_SIZE));
  const startIdx = (page - 1) * pageSize;
  const { items, total } = await fetchAudioApiPages(
    `https://api.ziyonet.uz/api/uz/audio?show=${safeMode}`,
    `zaud2:show:${safeMode}`,
    startIdx,
    pageSize
  );
  return {
    items,
    total,
    page,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

/** Live ZiyoNET Audio filter by language alias (STRICTLY string alias 'uz'|'ru'|'en', never numeric ID!) */
export async function fetchLiveAudioByLang(langAlias = 'uz', page = 1, limit = AUDIO_PAGE_SIZE) {
  const safeLang = ['uz', 'ru', 'en'].includes(langAlias) ? langAlias : 'uz';
  const pageSize = Math.min(50, Math.max(5, parseInt(limit, 10) || AUDIO_PAGE_SIZE));
  const startIdx = (page - 1) * pageSize;
  const { items, total } = await fetchAudioApiPages(
    `https://api.ziyonet.uz/api/uz/audio/language/${safeLang}`,
    `zaud2:lang:${safeLang}`,
    startIdx,
    pageSize
  );
  return {
    items,
    total,
    page,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

/** On-demand metadata lookup for any of the 8,311 audiobooks not in local 299-item catalog */
export async function fetchAudioDetailById(id) {
  const local = getAudioById(id);
  if (local) return local;
  try {
    const res = await fetch(`https://api.ziyonet.uz/api/uz/audio/${id}`, { headers: AUDIO_HEADERS });
    if (res.ok) {
      const json = await res.json();
      if (json?.data?.id) return mapLiveAudioItem(json.data);
    }
  } catch {}
  return null;
}

export const AUDIO_CATEGORIES = [
  { id: 0, label: '🌍 Jahon adabiyoti', match: 'Jahon adabiyoti' },
  { id: 1, label: "🇺🇿 O'zbek adabiyoti", match: 'O‘zbek adabiyoti' },
  { id: 2, label: '📖 Badiiy adabiyotlar', match: 'Badiiy adabiyotlar' },
  { id: 3, label: '🧚 Audioertaklar', match: 'Audioertaklar' },
  { id: 4, label: "🎓 Ta'lim", match: 'Ta’lim' },
  { id: 5, label: '🧠 Pedagogika', match: 'Pedagogika va psixologiya' },
  { id: 6, label: "📚 O'zbek tili", match: 'O‘zbek tili' },
  { id: 7, label: '💼 Iqtisodiyot', match: 'Iqtisodiyot' },
];

export function getAudioCount() {
  return audioCatalog.length;
}

export function getAudioById(id) {
  const numId = Number(id);
  return audioCatalog.find((b) => b.id === numId) || null;
}

export function parseDurationSeconds(durStr) {
  if (!durStr) return undefined;
  const parts = String(durStr).split(':').map((n) => parseInt(n, 10));
  if (parts.some(isNaN)) return undefined;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || undefined;
}

export function getAudioByCategory(catIndex) {
  const cat = AUDIO_CATEGORIES[Number(catIndex)];
  if (!cat) return { label: 'Audiokitoblar', items: audioCatalog };
  const target = normalizeApostrophes(cat.match.toLowerCase());
  const items = audioCatalog.filter((b) => normalizeApostrophes((b.c || '').toLowerCase()) === target);
  return { label: cat.label, items };
}

export function searchAudioBooks(query) {
  const clean = cleanQuery(query).toLowerCase();
  if (!clean || clean.length < 2) return audioCatalog;
  const tokens = Array.from(new Set([clean, latinToCyrillic(clean), cyrillicToLatin(clean)])).filter(Boolean);
  const scored = [];

  for (const b of audioCatalog) {
    const t = normalizeApostrophes((b.t || '').toLowerCase());
    const tLat = cyrillicToLatin(t);
    const a = normalizeApostrophes((b.a || '').toLowerCase());
    const c = normalizeApostrophes((b.c || '').toLowerCase());
    let score = 0;
    for (const tok of tokens) {
      if (t === tok || tLat === tok) score += 100;
      else if (t.startsWith(tok) || tLat.startsWith(tok)) score += 60;
      else if (t.includes(tok) || tLat.includes(tok)) score += 30;
      if (a.includes(tok)) score += 25;
      if (c.includes(tok)) score += 10;
    }
    if (score > 0) scored.push({ b, score });
  }

  scored.sort((x, y) => y.score - x.score);
  return scored.map((x) => x.b);
}
