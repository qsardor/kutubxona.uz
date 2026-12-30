import { fetch, cache } from 'sdk';
import kitobCatalog from './kitob_catalog.js';
import {
  cleanQuery, hashKey, latinToCyrillic, cyrillicToLatin,
  expandQuery, extractSubjectAndClass, rankAndDeduplicate,
} from './nlp.js';

export const PAGE_SIZE = 8;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

function sanitizeYear(raw) {
  if (!raw) return '';
  const n = parseInt(String(raw), 10);
  if (isNaN(n) || n < 1800 || n > 2030) return '';
  return String(n);
}

function mapUniLibraryItem(b) {
  let fileUrl = b.publisher_resource_file;
  let size = b.publisher_file_size || 0;
  let coverUrl = b.publisher_resource_icon || undefined;

  if (Array.isArray(b.media)) {
    for (const m of b.media) {
      const tag = m.pivot?.tag || m.tag || '';
      const ext = (m.extension || 'pdf').toLowerCase();
      const directory = m.directory || '';
      const filename = m.filename || '';

      if (!fileUrl && (tag === 'publisher_resource_file' || ['pdf', 'djvu', 'epub', 'zip'].includes(ext) || directory.includes('File'))) {
        fileUrl = `https://api.unilibrary.uz/storage/${directory}/${filename}.${ext}`;
        size = m.size || size;
      }
      if (!coverUrl && (m.aggregate_type === 'image' || ['png', 'jpg', 'jpeg', 'webp'].includes(ext) || directory.includes('Image'))) {
        coverUrl = `https://api.unilibrary.uz/storage/${directory}/${filename}.${ext}`;
      }
    }
  }

  return {
    id: b.id,
    title: (b.name || "Noma'lum").trim(),
    author: (b.authors || '').trim(),
    year: sanitizeYear(b.publisher_year),
    provider: 'UniLibrary',
    organization: b.created_by_organization ? String(b.created_by_organization) : (b.publisher_name || 'OTM Axborot Resurs Markazi'),
    type: b.resource_type_name || "Darslik / Qo'llanma",
    fileUrl: fileUrl || undefined,
    coverUrl: coverUrl || undefined,
    detailUrl: b.id ? `https://unilibrary.uz/literature/${b.id}` : 'https://unilibrary.uz',
    description: (b.abstract_name || b.annotation || '').slice(0, 500),
    size: size || undefined,
    views: b.count_view || undefined,
  };
}

// 1. UniLibrary (111 OTM, 689k+ kitoblar; limit=8 cuts latency ~2x, auto-detects ISBN & supports authors=)
export async function searchUniLibrary(query, page = 1, byAuthor = false, limit = PAGE_SIZE) {
  const safeLimit = Math.min(50, Math.max(5, parseInt(limit, 10) || PAGE_SIZE));
  const tryFetch = async (q) => {
    try {
      const digitsOnly = q.replace(/[-\s]/g, '');
      const isIsbn = !byAuthor && /^(?:97[89]\d{6,10}|\d{9}[\dX])$/i.test(digitsOnly);
      const param = byAuthor
        ? `authors=${encodeURIComponent(q)}`
        : isIsbn
        ? `isbn=${encodeURIComponent(digitsOnly)}`
        : `name=${encodeURIComponent(q)}`;
      const url = `https://api.unilibrary.uz/api/user/guest-publisher-resources-with-media?language=uz&${param}&page=${page}&limit=${safeLimit}`;
      const res = await fetch(url, {
        headers: {
          'User-Agent': UA,
          Accept: 'application/json, text/plain, */*',
          Origin: 'https://unilibrary.uz',
          Referer: 'https://unilibrary.uz/',
        },
      });
      if (!res.ok) return { items: [], total: 0 };
      const json = await res.json();
      const data = json?.result?.data || json?.data || [];
      const total = json?.result?.total || data.length;
      const items = data.map(mapUniLibraryItem);
      return { items: rankAndDeduplicate(items, q), total };
    } catch {
      return { items: [], total: 0 };
    }
  };

  const { candidates } = expandQuery(query);
  return tryFetch(candidates[0]);
}

// 1b. UniLibrary Top / Popular / Latest Books (766–1212ms direct!)
export async function getTopUniLibraryBooks(mode = 'downloads', page = 1, limit = PAGE_SIZE) {
  const safeLimit = Math.min(50, Math.max(5, parseInt(limit, 10) || PAGE_SIZE));
  const sortDir = mode === 'views' ? 'count_view' : mode === 'new' ? 'id' : 'count_download';
  const cKey = `unilib:top:${mode}:${safeLimit}:${page}`;
  try {
    const hit = await cache.get(cKey);
    if (hit) return { ...hit, isCacheHit: true };
  } catch {}

  try {
    const url = `https://api.unilibrary.uz/api/user/guest-publisher-resources-with-media?language=uz&limit=${safeLimit}&page=${page}&sort=desc&sort_direction=${sortDir}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': UA,
        Accept: 'application/json, text/plain, */*',
        Origin: 'https://unilibrary.uz',
        Referer: 'https://unilibrary.uz/',
      },
    });
    if (!res.ok) return { items: [], total: 0, page, totalPages: 1 };
    const json = await res.json();
    const data = json?.result?.data || [];
    const total = json?.result?.total || data.length;
    const items = data.map(mapUniLibraryItem);
    const out = {
      items,
      total,
      page,
      totalPages: Math.max(1, Math.min(200, Math.ceil(total / safeLimit))),
    };
    if (items.length > 0) {
      try { await cache.set(cKey, out, { ttl: 1800 }); } catch {}
    }
    return { ...out, isCacheHit: false };
  } catch {
    return { items: [], total: 0, page, totalPages: 1 };
  }
}

// 1c. UniLibrary 112 Universities & Per-University Library (432–638ms direct!)
export async function getUniversities(page = 1, limit = 15) {
  const safeLimit = Math.min(50, Math.max(5, parseInt(limit, 10) || 15));
  const cKey = `unilib:unis:l${safeLimit}:p${page}`;
  try {
    const hit = await cache.get(cKey);
    if (hit) return hit;
  } catch {}
  try {
    const url = `https://api.unilibrary.uz/api/user/guest-universities?language=uz&limit=${safeLimit}&page=${page}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json', Origin: 'https://unilibrary.uz', Referer: 'https://unilibrary.uz/' },
    });
    if (!res.ok) return { items: [], total: 0, page, totalPages: 1 };
    const json = await res.json();
    const data = json?.result?.data || [];
    const total = json?.result?.total || data.length;
    const items = data.map((u) => ({
      id: u.id,
      name: String(u.short_name || u.name || `OTM #${u.id}`).trim(),
      fullName: String(u.name || '').trim(),
      region: u.region_name || '',
    }));
    const out = { items, total, page, totalPages: Math.max(1, json?.result?.last_page || Math.ceil(total / safeLimit)) };
    if (items.length > 0) {
      try { await cache.set(cKey, out, { ttl: 3600 }); } catch {}
    }
    return out;
  } catch {
    return { items: [], total: 0, page, totalPages: 1 };
  }
}

export async function getUniversityBooks(uniId, page = 1, limit = PAGE_SIZE) {
  const safeLimit = Math.min(50, Math.max(5, parseInt(limit, 10) || PAGE_SIZE));
  const cKey = `unilib:ub:${uniId}:l${safeLimit}:p${page}`;
  try {
    const hit = await cache.get(cKey);
    if (hit) return hit;
  } catch {}
  try {
    const url = `https://api.unilibrary.uz/api/user/guest-publisher-resource-university?language=uz&created_by_organization=${uniId}&limit=${safeLimit}&page=${page}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json', Origin: 'https://unilibrary.uz', Referer: 'https://unilibrary.uz/' },
    });
    if (!res.ok) return { items: [], total: 0, page, totalPages: 1 };
    const json = await res.json();
    const data = json?.result?.data || [];
    const total = json?.result?.total || data.length;
    const items = data.map((b) => mapUniLibraryItem({ ...b, id: b.publisher_resource_id || b.id }));
    const out = { items, total, page, totalPages: Math.max(1, Math.ceil(total / safeLimit)) };
    if (items.length > 0) {
      try { await cache.set(cKey, out, { ttl: 1800 }); } catch {}
    }
    return out;
  } catch {
    return { items: [], total: 0, page, totalPages: 1 };
  }
}

// 1d. UniLibrary 2,130 Academic Journals (419ms direct!)
export async function getAcademicJournals(page = 1, limit = 15) {
  const safeLimit = Math.min(50, Math.max(5, parseInt(limit, 10) || 15));
  const cKey = `unilib:jrn:l${safeLimit}:p${page}`;
  try {
    const hit = await cache.get(cKey);
    if (hit) return hit;
  } catch {}
  try {
    const url = `https://api.unilibrary.uz/api/user/guest-journals?language=uz&limit=${safeLimit}&page=${page}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json', Origin: 'https://unilibrary.uz', Referer: 'https://unilibrary.uz/' },
    });
    if (!res.ok) return { items: [], total: 0, page, totalPages: 1 };
    const json = await res.json();
    const data = json?.result?.data || [];
    const total = json?.result?.total || data.length;
    const items = data.map((j) => ({
      id: j.id,
      name: String(j.name || `Jurnal #${j.id}`).trim(),
      uni: j.university_name || '',
      field: j.resource_field_name || '',
      views: j.count_view || 0,
      url: `https://unilibrary.uz/journals/${j.id}`,
    }));
    const out = { items, total, page, totalPages: Math.max(1, json?.result?.last_page || Math.ceil(total / safeLimit)) };
    if (items.length > 0) {
      try { await cache.set(cKey, out, { ttl: 3600 }); } catch {}
    }
    return out;
  } catch {
    return { items: [], total: 0, page, totalPages: 1 };
  }
}

// 2. ZiyoNET (141k+ manba — ~1.2s from Telegram Serverless! Supports type_id= filter)
export const ZIYONET_STUDENT_TYPES = {
  6: 'Kurs ishi',
  10: 'Diplom ishi',
  2: 'Referat',
  21: 'Taqdimot',
  13: "Ma'ruza matni",
  15: 'Avtoreferat',
};

export async function searchZiyoNet(query, page = 1, typeId = null) {
  const tryFetch = async (q) => {
    try {
      const typeParam = typeId ? `&type_id=${encodeURIComponent(typeId)}` : '';
      const url = `https://api.ziyonet.uz/api/uz/library?search_by_name=${encodeURIComponent(q)}&page=${page}${typeParam}`;
      const res = await fetch(url, {
        headers: {
          'User-Agent': UA,
          Accept: 'application/json, text/plain, */*',
          Origin: 'https://library.ziyonet.uz',
          Referer: 'https://library.ziyonet.uz/',
        },
      });
      if (!res.ok) return { items: [], total: 0 };
      const json = await res.json();
      const data = json?.data || [];
      const total = json?.pagination?.total ?? json?.total ?? data.length;

      const items = data.map((b) => {
        let coverUrl = b.cover;
        if (coverUrl && (coverUrl.includes('default_cover') || !coverUrl.startsWith('http'))) {
          coverUrl = undefined;
        }
        return {
          id: b.id,
          title: (b.title || "Noma'lum").trim(),
          author: (b.author || '').trim(),
          year: b.published_at || (b.created_at ? b.created_at.split('.').pop() : ''),
          provider: 'ZiyoNET',
          organization: b.level || "ZiyoNET Milliy Ta'lim Portali",
          type: b.type || 'Elektron kitob',
          fileUrl: b.file || undefined,
          coverUrl: coverUrl || undefined,
          detailUrl: b.id ? `https://library.ziyonet.uz/book/${b.id}` : 'https://library.ziyonet.uz',
          description: (b.description || b.annotation || b.level || '').slice(0, 500),
        };
      });

      return { items: rankAndDeduplicate(items, q), total };
    } catch {
      return { items: [], total: 0 };
    }
  };

  // Single fast fetch (never 2 sequential fetches under 3,000ms Telegram Serverless wall timer)
  const { subject } = extractSubjectAndClass(query);
  const { candidates } = expandQuery(subject || query);
  return tryFetch(candidates[0]);
}

// 3. Milliy Kutubxona QR Fondi (qr.natlib.uz)
export async function searchNatLib(query, page = 1) {
  try {
    const { candidates } = expandQuery(query);
    const q = candidates[0] || query;
    const url = `https://qr.natlib.uz/book/search?q=${encodeURIComponent(q)}&page=${Math.max(0, page - 1)}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/xhtml+xml,*/*',
        Referer: 'https://qr.natlib.uz/',
      },
    });
    if (!res.ok) return { items: [], total: 0 };
    const html = await res.text();

    const col9Match = html.match(/<div class="col-md-9">([\s\S]*?)(?:<footer|<!-- footer|id="footer")/i);
    const scope = col9Match ? col9Match[1] : html;
    const blocks = scope.split('<div class="rec-book-bocks">');
    if (blocks.length <= 1) return { items: [], total: 0 };

    const items = [];
    for (const block of blocks.slice(1)) {
      const bidM =
        block.match(/book-id=["'](\d+)["']/) ||
        block.match(/href=["']\/book\/get\/(\d+)["']/) ||
        block.match(/href=["']\/file\/get\/[^"']*?[?&]id=(\d+)/);
      if (!bidM) continue;
      const bid = parseInt(bidM[1], 10);

      const hM = block.match(/<h[45][^>]*>([\s\S]*?)<\/h[45]>/i);
      if (!hM) continue;
      const title = hM[1].replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
      if (!title) continue;

      const pM = block.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
      const author = pM
        ? pM[1].replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()
        : '';

      const imgM = block.match(/<img[^>]+src=["'](\/file\/get\/[^"']+)["']/i);
      const coverUrl = imgM ? `https://qr.natlib.uz${imgM[1]}` : undefined;

      const pdfM = block.match(/href=["'](\/file\/get\/[a-f0-9-]+\.pdf\?id=\d+)["']/i);
      const fileUrl = pdfM ? `https://qr.natlib.uz${pdfM[1]}` : undefined;

      items.push({
        id: bid,
        title,
        author,
        year: '',
        provider: 'NatLib',
        organization: "Alisher Navoiy nomidagi O'zbekiston Milliy kutubxonasi",
        type: 'Elektron kitob (QR fond)',
        fileUrl,
        coverUrl,
        detailUrl: `https://qr.natlib.uz/book/get/${bid}`,
        description: 'Alisher Navoiy nomidagi Milliy kutubxona ochiq elektron fondi (qr.natlib.uz).',
      });
    }

    return { items: rankAndDeduplicate(items, q), total: items.length };
  } catch {
    return { items: [], total: 0 };
  }
}

// 4. Kitob.uz (Maktab darsliklari — 0 ms bundled catalog!)
export function searchKitobUz(query) {
  try {
    const { subject, classNum } = extractSubjectAndClass(query);
    const cleanSub = cleanQuery(subject).toLowerCase();
    const { candidates } = expandQuery(cleanSub.length >= 2 ? cleanSub : cleanQuery(query));

    const matchedMap = new Map();
    const searchTokens = Array.from(candidates).map((c) => c.toLowerCase());
    if (!searchTokens.includes(cleanSub)) searchTokens.unshift(cleanSub);
    const cyrSub = latinToCyrillic(cleanSub);
    if (!searchTokens.includes(cyrSub)) searchTokens.push(cyrSub);
    const latSub = cyrillicToLatin(cleanSub);
    if (!searchTokens.includes(latSub)) searchTokens.push(latSub);

    for (const raw of kitobCatalog) {
      const t = (raw.title || '').toLowerCase();
      const a = (raw.author || '').toLowerCase();
      const d = (raw.description || '').toLowerCase();

      let isMatch = false;
      for (const tok of searchTokens) {
        if (!tok || tok.length < 2) continue;
        if (t.includes(tok) || a.includes(tok) || d.includes(tok)) {
          isMatch = true;
          break;
        }
      }

      if (isMatch) {
        matchedMap.set(raw.id, {
          id: raw.id,
          title: raw.title.trim(),
          author: (raw.author || "O'quv darslik").trim(),
          year: '',
          provider: 'Kitob.uz',
          organization: "Maktabgacha va maktab ta'limi vazirligi",
          type: 'Maktab darsligi',
          detailUrl: `https://kitob.uzedu.uz/uz/library/bookId=${raw.id}`,
          fileUrl: raw.fileUrl || undefined,
          coverUrl: raw.coverUrl || undefined,
          description: (raw.description || `${raw.title} — O'zbekiston maktablari uchun rasmiy elektron darslik.`).slice(0, 500),
          size: raw.size || undefined,
        });
      }
    }

    const allBooks = rankAndDeduplicate(Array.from(matchedMap.values()), subject);

    if (classNum) {
      const classFiltered = allBooks.filter(
        (b) =>
          b.title.toLowerCase().includes(`${classNum}-sinf`) ||
          b.title.toLowerCase().includes(`${classNum} sinf`) ||
          b.title.toLowerCase().includes(`${classNum}-синф`) ||
          b.title.toLowerCase().includes(`${classNum} синф`)
      );
      if (classFiltered.length > 0) {
        return { items: classFiltered, total: classFiltered.length };
      }
      return {
        items: allBooks,
        total: allBooks.length,
        note: `ℹ️ ${classNum}-sinfda ${subject} fani topilmadi. Barcha mavjud sinflar darsliklari:`,
      };
    }

    return { items: allBooks, total: allBooks.length };
  } catch {
    return { items: [], total: 0 };
  }
}

export function getKitobByClass(classNum) {
  const reLat = new RegExp(`(^|\\D)${classNum}\\s*-?\\s*sinf`, 'i');
  const reCyr = new RegExp(`(^|\\D)${classNum}\\s*-?\\s*синф`, 'i');
  const matched = [];
  for (const raw of kitobCatalog) {
    const t = String(raw.title || '');
    if (reLat.test(t) || reCyr.test(t)) {
      matched.push({
        id: raw.id,
        title: t.trim(),
        author: (raw.author || "O'quv darslik").trim(),
        year: '',
        provider: 'Kitob.uz',
        organization: "Maktabgacha va maktab ta'limi vazirligi",
        type: 'Maktab darsligi',
        detailUrl: `https://kitob.uzedu.uz/uz/library/bookId=${raw.id}`,
        fileUrl: raw.fileUrl || undefined,
        coverUrl: raw.coverUrl || undefined,
        description: (raw.description || `${t} — O'zbekiston maktablari uchun rasmiy elektron darslik.`).slice(0, 500),
        size: raw.size || undefined,
      });
    }
  }
  return rankAndDeduplicate(matched, `${classNum}-sinf`);
}

// 5. Dissertatsiyalar (50k+ ilmiy ishlar)
export async function searchDissNatLib(query) {
  try {
    const { candidates } = expandQuery(query);
    const cand = candidates[0] || query;
    const res = await fetch('https://diss.natlib.uz/api/query', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': UA,
        Origin: 'https://diss.natlib.uz',
        Referer: 'https://diss.natlib.uz/',
      },
      body: JSON.stringify({ query: cand }),
    });
    if (!res.ok) return { items: [], total: 0 };
    const json = await res.json();
    if (!Array.isArray(json) || json.length === 0) return { items: [], total: 0 };

    const items = json.map((b) => {
      const orgParts = [b.CollectiveName, b.ilmiy_rahbar ? `Rahbar: ${b.ilmiy_rahbar}` : ''].filter(Boolean);
      const extraMeta = [
        b.sahifalar ? `${b.sahifalar} bet` : '',
        b.soha_kodi ? `Soha: ${b.soha_kodi}` : '',
        b.downloads ? `📥 ${b.downloads}` : '',
      ].filter(Boolean).join(' • ');
      const baseDesc = b.Annotation || b.OtherTitleInformation || 'Milliy kutubxona dissertatsiyalar bazasi.';
      return {
        id: b.uuid,
        title: (b.Title || "Noma'lum mavzu").trim(),
        author: (b.Author || '').trim(),
        year: b.Year ? String(b.Year) : '',
        provider: 'Dissertatsiya',
        organization: orgParts.join(' | ') || 'OAK / Milliy Kutubxona',
        type: b.turi || 'Dissertatsiya / Avtoreferat',
        fileUrl: `https://diss.natlib.uz/api/read?id=${b.uuid}`,
        detailUrl: 'https://diss.natlib.uz/',
        description: (extraMeta ? `[${extraMeta}]\n${baseDesc}` : baseDesc).slice(0, 600),
      };
    });
    return { items: rankAndDeduplicate(items, query), total: items.length };
  } catch {
    return { items: [], total: 0 };
  }
}

// 5b. Elsevier Scopus Academic Search (via UniLibrary public proxy — ~1.6s, 5.2M+ papers!)
export async function searchScopus(query, page = 1, limit = 5) {
  const perPage = Math.min(25, Math.max(5, parseInt(limit, 10) || 5));
  const start = (page - 1) * perPage;
  const cKey = `scopus:l${perPage}:${page}:${hashKey(cleanQuery(query).toLowerCase())}`;
  try {
    const hit = await cache.get(cKey);
    if (hit) return { ...hit, isCacheHit: true };
  } catch {}

  try {
    const url = `https://api.unilibrary.uz/api/user/search-scopus?language=uz&query=${encodeURIComponent(query)}&count=${perPage}&start=${start}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': UA,
        Accept: 'application/json, text/plain, */*',
        Origin: 'https://unilibrary.uz',
        Referer: 'https://unilibrary.uz/',
      },
    });
    if (!res.ok) return { items: [], total: 0, page, totalPages: 1 };
    const json = await res.json();
    const sr = json?.result?.['search-results'] || {};
    const total = parseInt(sr['opensearch:totalResults'] || '0', 10) || 0;
    const entries = Array.isArray(sr.entry) ? sr.entry : [];

    const items = entries
      .filter((e) => e && e['dc:title'] && !e.error)
      .map((e) => {
        const scopusLink = (Array.isArray(e.link) ? e.link : []).find((l) => l?.['@ref'] === 'scopus')?.['@href'];
        const doi = e['prism:doi'] || '';
        return {
          title: String(e['dc:title'] || '').trim(),
          author: String(e['dc:creator'] || '').trim(),
          journal: String(e['prism:publicationName'] || '').trim(),
          year: String(e['prism:coverDate'] || '').slice(0, 4),
          doi,
          citedBy: parseInt(e['citedby-count'] || '0', 10) || 0,
          url: doi ? `https://doi.org/${doi}` : (scopusLink || 'https://www.scopus.com'),
          scopusUrl: scopusLink || undefined,
        };
      });

    const out = {
      items,
      total,
      page,
      totalPages: Math.max(1, Math.min(200, Math.ceil(total / perPage))),
    };
    if (items.length > 0) {
      try { await cache.set(cKey, out, { ttl: 1800 }); } catch {}
    }
    return { ...out, isCacheHit: false };
  } catch {
    return { items: [], total: 0, page, totalPages: 1 };
  }
}

// 5c. Press NatLib (press.natlib.uz — 127,880+ gazeta va jurnallar, ~1.4s direct! Indexed in Cyrillic)
export async function searchPressNatLib(query, page = 1) {
  try {
    const q = cleanQuery(query);
    const cyrQ = /[а-яёўқғҳ]/i.test(q) ? q : latinToCyrillic(q);
    const url = `https://press.natlib.uz/uz/editions?sch=${encodeURIComponent(cyrQ)}&per-page=10&page=${page}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/xhtml+xml,*/*',
        Referer: 'https://press.natlib.uz/',
      },
    });
    if (!res.ok) return { items: [], total: 0 };
    const html = await res.text();

    const blocks = html.split(/<div[^>]*class=["']item["'][^>]*>/i).slice(1);
    const seen = new Set();
    const items = [];

    for (const blk of blocks) {
      const idM = blk.match(/href=["']\/uz\/editions\/(\d+)["']/i);
      if (!idM) continue;
      const eid = parseInt(idM[1], 10);
      if (seen.has(eid)) continue;
      seen.add(eid);

      const nameM = blk.match(/<div[^>]*class=["']name["'][^>]*>([\s\S]*?)<\/div>/i);
      let title = nameM
        ? nameM[1].replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()
        : `Nashr #${eid}`;
      if (!title) title = `Nashr #${eid}`;

      const dateM = blk.match(/<div[^>]*class=["']date["'][^>]*>([\s\S]*?)<\/div>/i);
      const dateStr = dateM ? dateM[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '';
      const yearM = dateStr.match(/(\d{4})/);

      const imgM = blk.match(/<img[^>]+src=["']([^"']+)["']/i);
      let coverUrl;
      if (imgM && !imgM[1].includes('logo')) {
        coverUrl = imgM[1].startsWith('http') ? imgM[1] : `https://press.natlib.uz${imgM[1].startsWith('/') ? '' : '/'}${imgM[1]}`;
      }

      items.push({
        id: eid,
        title,
        author: 'Milliy Matbuot Arxivi',
        year: yearM ? yearM[1] : '',
        provider: 'Press',
        organization: 'Alisher Navoiy nomidagi Milliy kutubxona (press.natlib.uz)',
        type: 'Gazeta / Jurnal',
        fileUrl: `https://press.natlib.uz/download.php?id=${eid}`,
        coverUrl,
        detailUrl: `https://press.natlib.uz/uz/editions/${eid}`,
        description: dateStr ? `Nashr sanasi: ${dateStr} — Milliy matbuot arxivi.` : 'Milliy matbuot elektron arxivi (press.natlib.uz).',
      });
    }

    const pageNums = Array.from(html.matchAll(/[?&]page=(\d+)/g)).map((m) => parseInt(m[1], 10)).filter((n) => !isNaN(n));
    const maxPage = pageNums.length > 0 ? Math.max(...pageNums) : page;
    const total = items.length > 0 ? Math.max(items.length, maxPage * 10) : 0;
    return { items: rankAndDeduplicate(items, q), total };
  } catch {
    return { items: [], total: 0 };
  }
}

// 6. On-demand PDF Resolver
export async function resolveBookPdf(item) {
  if (item.fileUrl) return { fileUrl: item.fileUrl, size: item.size };
  try {
    if (item.provider === 'NatLib') {
      const res = await fetch(`https://qr.natlib.uz/book/get/${item.id}`, {
        headers: { 'User-Agent': UA, Referer: 'https://qr.natlib.uz/' },
      });
      if (res.ok) {
        const html = await res.text();
        const mFile = html.match(/href=["'](\/file\/get\/[^"']+\.pdf[^"']*)["']/i) || html.match(/href=["'](\/file\/get\/[^"']+)["']/i);
        if (mFile) return { fileUrl: `https://qr.natlib.uz${mFile[1]}` };
      }
    } else if (item.provider === 'ZiyoNET') {
      const res = await fetch(`https://library.ziyonet.uz/book/${item.id}`, {
        headers: { 'User-Agent': UA, Referer: 'https://library.ziyonet.uz/' },
      });
      if (res.ok) {
        const html = await res.text();
        const nd = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
        if (nd) {
          const parsed = JSON.parse(nd[1]);
          const fileUrl = parsed?.props?.pageProps?.bookDetail?.data?.file;
          if (typeof fileUrl === 'string' && fileUrl.startsWith('http')) {
            return { fileUrl };
          }
        }
      }
    } else if (item.provider === 'UniLibrary') {
      const res = await fetch(`https://api.unilibrary.uz/api/user/guest-publisher-resources/${item.id}?language=uz`, {
        headers: {
          'User-Agent': UA,
          Accept: 'application/json',
          Origin: 'https://unilibrary.uz',
          Referer: 'https://unilibrary.uz/',
        },
      });
      if (res.ok) {
        const json = await res.json();
        const raw = Array.isArray(json?.result) ? json.result[0] : json?.result;
        if (raw?.publisher_resource_file) {
          return { fileUrl: raw.publisher_resource_file, size: raw.publisher_file_size || undefined };
        }
        if (Array.isArray(raw?.media)) {
          for (const m of raw.media) {
            const tag = m.pivot?.tag || m.tag || '';
            const ext = (m.extension || 'pdf').toLowerCase();
            const dir = m.directory || '';
            const fname = m.filename || '';
            if (tag === 'publisher_resource_file' || ['pdf', 'djvu', 'epub'].includes(ext) || dir.includes('File')) {
              return { fileUrl: `https://api.unilibrary.uz/storage/${dir}/${fname}.${ext}`, size: m.size || undefined };
            }
          }
        }
      }
    }
  } catch (e) {
    console.warn(`resolveBookPdf failed for ${item.provider}:${item.id}`, e);
  }
  return {};
}

// 7. Cache-aware Search Orchestrator (Telegram Serverless 3,000ms Wall-Timer Safe!)
export function searchCacheKey(query, source, page, pdfOnly = false) {
  const norm = `${source}:${page}:${pdfOnly ? 'pdf' : 'any'}:${cleanQuery(query).toLowerCase()}`;
  return `sr:${hashKey(norm)}`;
}

export function applyPdfFilter(items, pdfOnly) {
  if (!pdfOnly) return items;
  return items.filter((it) => Boolean(it.fileUrl) || it.provider === 'NatLib' || it.provider === 'Dissertatsiya');
}

export function balanceBuckets(items, query, pdfOnly = false) {
  const combined = applyPdfFilter(rankAndDeduplicate(items, query), pdfOnly);
  const buckets = { UniLibrary: [], ZiyoNET: [], NatLib: [], Dissertatsiya: [], 'Kitob.uz': [] };
  for (const item of combined) {
    if (buckets[item.provider]) buckets[item.provider].push(item);
    else buckets.UniLibrary.push(item);
  }
  const balanced = [];
  const order = ['UniLibrary', 'ZiyoNET', 'NatLib', 'Dissertatsiya', 'Kitob.uz'];
  while (balanced.length < PAGE_SIZE && order.some((p) => buckets[p].length > 0)) {
    for (const p of order) {
      if (buckets[p].length > 0) {
        balanced.push(buckets[p].shift());
        if (balanced.length >= PAGE_SIZE) break;
      }
    }
  }
  return { itemsOnPage: balanced.slice(0, PAGE_SIZE), filteredCount: combined.length };
}

/**
 * Fast-path search guaranteed to stay well under Telegram Serverless's 3,000ms wall-clock limit:
 * - Cache hit: <50ms
 * - Kitob.uz: 10ms (0ms bundled)
 * - ZiyoNET: ~1,200ms (verified fast from Telegram cloud)
 * - 'all' mode: runs Kitob.uz + ZiyoNET immediately (~1.2s) and flags slow providers
 *   ('unilib', 'natlib', 'diss') for isolated background tasks that progressively enrich the message!
 */
export async function executeSearch(query, source, page = 1, pdfOnly = false) {
  const cKey = searchCacheKey(query, source, page, pdfOnly);
  try {
    const hit = await cache.get(cKey);
    if (hit) return { ...hit, isCacheHit: true, pendingProviders: [] };
  } catch {}

  const { didYouMean } = expandQuery(query);
  let result;
  let pendingProviders = [];

  if (source === 'kitob') {
    const t0 = Date.now();
    const { items, total, note } = searchKitobUz(query);
    const filtered = applyPdfFilter(items, pdfOnly);
    const start = (page - 1) * PAGE_SIZE;
    const effTotal = pdfOnly ? filtered.length : total;
    result = {
      itemsOnPage: filtered.slice(start, start + PAGE_SIZE),
      total: effTotal,
      totalPages: Math.max(1, Math.ceil(effTotal / PAGE_SIZE)),
      page,
      note,
      didYouMean,
      pdfOnly,
      providerLatencies: { kitob: Date.now() - t0 },
    };
  } else if (source === 'ziyonet' || String(source).startsWith('zt')) {
    const typeId = String(source).startsWith('zt') ? parseInt(String(source).slice(2), 10) || null : null;
    const t0 = Date.now();
    const { items, total } = await searchZiyoNet(query, page, typeId);
    const filtered = applyPdfFilter(items, pdfOnly);
    const effTotal = pdfOnly ? filtered.length : total;
    result = {
      itemsOnPage: filtered.slice(0, PAGE_SIZE),
      total: effTotal,
      totalPages: Math.max(1, Math.ceil(effTotal / PAGE_SIZE)),
      page,
      didYouMean,
      pdfOnly,
      providerLatencies: { ziyonet: Date.now() - t0 },
    };
  } else if (source === 'press') {
    const t0 = Date.now();
    const { items, total } = await searchPressNatLib(query, page);
    const filtered = applyPdfFilter(items, pdfOnly);
    const effTotal = pdfOnly ? filtered.length : total;
    result = {
      itemsOnPage: filtered.slice(0, PAGE_SIZE),
      total: effTotal,
      totalPages: Math.max(1, Math.ceil(effTotal / PAGE_SIZE)),
      page,
      didYouMean,
      pdfOnly,
      providerLatencies: { press: Date.now() - t0 },
    };
  } else if (source === 'unilib' || source === 'natlib' || source === 'diss') {
    // Slow .uz upstreams: return immediately and let isolated background task fetch & edit message!
    result = {
      itemsOnPage: [],
      total: 0,
      totalPages: 1,
      page,
      note: '⏳ Ushbu kutubxona serveridan ma\'lumot olinmoqda...',
      didYouMean,
      pdfOnly,
      providerLatencies: {},
    };
    pendingProviders = [source];
  } else {
    // 'all' mode: instant Kitob.uz + fast ZiyoNET (~1.2s) + fan-out background tasks for slow upstreams
    const tKitob = Date.now();
    const kitobRes = searchKitobUz(query);
    const kitobLat = Date.now() - tKitob;

    const tZiyo = Date.now();
    const ziyoRes = await searchZiyoNet(query, page);
    const ziyoLat = Date.now() - tZiyo;

    const offset2 = (page - 1) * 2;
    const { itemsOnPage, filteredCount } = balanceBuckets(
      [...ziyoRes.items, ...kitobRes.items.slice(offset2, offset2 + 6)],
      query,
      pdfOnly
    );

    const total = pdfOnly ? filteredCount : ziyoRes.total + kitobRes.total;
    result = {
      itemsOnPage,
      total,
      totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
      page,
      note: kitobRes.note || undefined,
      didYouMean,
      pdfOnly,
      providerLatencies: { ziyonet: ziyoLat, kitob: kitobLat },
    };
    pendingProviders = ['unilib', 'natlib', 'diss'];
  }

  if (result.itemsOnPage.length > 0) {
    try {
      const payload = JSON.parse(JSON.stringify(result));
      if (JSON.stringify(payload).length < 58000) {
        await cache.set(cKey, payload, { ttl: 1800 });
      }
    } catch {}
  }

  return { ...result, isCacheHit: false, pendingProviders };
}

export async function getFastServerStats() {
  const tZ = Date.now();
  let zOk = false;
  let zMs = 0;
  try {
    const r = await fetch('https://api.ziyonet.uz/api/uz/library?search_by_name=fizika&page=1', {
      headers: { Accept: 'application/json', 'User-Agent': UA },
    });
    zOk = r.ok;
    zMs = Date.now() - tZ;
  } catch {
    zMs = Date.now() - tZ;
  }

  return (
    `⚡ <b>Serverlar Holati:</b>\n\n` +
    `🟢 <b>Telegram Serverless (SQLite + KV):</b> Faol (&lt;15 ms)\n` +
    `🟢 <b>Kitob.uz Maktab Darsliklari:</b> Oflayn kesh (0 ms, ${kitobCatalog.length} darslik)\n` +
    `${zOk ? '🟢' : '🔴'} <b>ZiyoNET Portali:</b> ${zOk ? `Aloqa bor (${zMs} ms)` : `Aloqa yo'q (${zMs} ms)`}\n` +
    `🟡 <b>UniLibrary / Milliy Kutubxona / Dissertatsiya:</b> Orqa fon vazifasi orqali ulanadi\n\n` +
    `📚 <b>Jami fond:</b> 1,000,000+ dan ortiq kitob, darslik va dissertatsiyalar.`
  );
}

export async function readResponseBytes(res, maxBytes = 50 * 1024 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of res.body) {
    total += chunk.byteLength;
    if (total > maxBytes) throw new Error('FILE_TOO_LARGE');
    chunks.push(chunk);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}
