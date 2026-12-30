export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return 'PDF';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** Pure JS UTF-8 safe Base64URL encoder (no atob/btoa dependency, strictly [A-Za-z0-9_-]) */
export function encodeBase64Url(text) {
  const bytes = new TextEncoder().encode(String(text || ''));
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += B64_CHARS[(triplet >> 18) & 63];
    out += B64_CHARS[(triplet >> 12) & 63];
    if (i + 1 < bytes.length) out += B64_CHARS[(triplet >> 6) & 63];
    if (i + 2 < bytes.length) out += B64_CHARS[triplet & 63];
  }
  return out;
}

export function decodeBase64Url(token) {
  try {
    const clean = String(token || '').replace(/[^A-Za-z0-9_-]/g, '');
    if (!clean) return '';
    const out = [];
    for (let i = 0; i < clean.length; i += 4) {
      const c0 = B64_CHARS.indexOf(clean[i]);
      const c1 = B64_CHARS.indexOf(clean[i + 1]);
      const c2 = i + 2 < clean.length ? B64_CHARS.indexOf(clean[i + 2]) : -1;
      const c3 = i + 3 < clean.length ? B64_CHARS.indexOf(clean[i + 3]) : -1;
      if (c0 < 0 || c1 < 0) break;
      out.push((c0 << 2) | (c1 >> 4));
      if (c2 >= 0) out.push(((c1 & 15) << 4) | (c2 >> 2));
      if (c3 >= 0) out.push(((c2 & 3) << 6) | c3);
    }
    return new TextDecoder().decode(new Uint8Array(out));
  } catch {
    return '';
  }
}

export function normalizeApostrophes(str) {
  return String(str || '').replace(/[`‘’’ʻʼ]/g, "'");
}

export function cleanQuery(query) {
  return normalizeApostrophes(query).replace(/[,;:"']+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function hashKey(str) {
  let h1 = 0xdeadbeef ^ str.length;
  let h2 = 0x41c6ce57 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

const UZBEK_STOP_WORDS = new Set([
  'va', 'hamda', 'yoki', 'uchun', 'haqida', 'bilan', 'dagi', 'barcha', 'eng', 'kerak', 'mavjud',
]);

const LATIN_TO_CYR = [
  ['sh', 'ш'], ['ch', 'ч'], ['yo', 'ё'], ['yu', 'ю'], ['ya', 'я'], ['ye', 'е'],
  ["o'", 'ў'], ["g'", 'ғ'],
  ['a', 'а'], ['b', 'б'], ['d', 'д'], ['e', 'е'], ['f', 'ф'], ['g', 'г'],
  ['h', 'ҳ'], ['i', 'и'], ['j', 'ж'], ['k', 'к'], ['l', 'л'], ['m', 'м'],
  ['n', 'н'], ['o', 'о'], ['p', 'п'], ['q', 'қ'], ['r', 'р'], ['s', 'с'],
  ['t', 'т'], ['u', 'у'], ['v', 'в'], ['x', 'х'], ['y', 'й'], ['z', 'з'],
  ["'", 'ъ'],
];

const CYR_TO_LATIN = [
  ['ш', 'sh'], ['ч', 'ch'], ['ё', 'yo'], ['ю', 'yu'], ['я', 'ya'],
  ['ў', "o'"], ['ғ', "g'"], ['қ', 'q'], ['ҳ', 'h'], ['х', 'x'],
  ['ж', 'j'], ['ц', 'ts'], ['щ', 'sh'], ['ъ', "'"], ['ь', ''],
  ['а', 'a'], ['б', 'b'], ['в', 'v'], ['г', 'g'], ['д', 'd'], ['е', 'e'],
  ['з', 'z'], ['и', 'i'], ['й', 'y'], ['к', 'k'], ['л', 'l'], ['м', 'm'],
  ['н', 'n'], ['о', 'o'], ['п', 'p'], ['р', 'r'], ['с', 's'], ['т', 't'],
  ['у', 'u'], ['ф', 'f'], ['э', 'e'],
];

export function latinToCyrillic(text) {
  let res = normalizeApostrophes(text.toLowerCase());
  for (const [lat, cyr] of LATIN_TO_CYR) {
    res = res.split(lat).join(cyr);
  }
  return res;
}

export function cyrillicToLatin(text) {
  let res = String(text || '').toLowerCase();
  for (const [cyr, lat] of CYR_TO_LATIN) {
    res = res.split(cyr).join(lat);
  }
  return res;
}

export function isCyrillic(text) {
  return /[а-яёўқғҳ]/i.test(text);
}

const COMMON_ACADEMIC_KEYWORDS = [
  'fizika', 'matematika', 'algebra', 'geometriya', 'biologiya', 'kimyo',
  'tarix', 'adabiyot', 'ona tili', 'ingliz tili', 'rus tili', 'informatika',
  'geografiya', 'iqtisodiyot', 'falsafa', 'huquq', 'pedagogika', 'psixologiya',
  'ssenariy', 'kinossenariy', 'dramaturgiya', 'musiqa', "san'at",
  'darslik', "lug'at", 'ensiklopediya', 'monografiya', 'avtoreferat', 'dissertatsiya',
  'astronomiya', 'tibbiyot', 'anatomiya', 'farmakologiya', 'texnologiya',
];

function levenshteinDistance(s1, s2) {
  s1 = s1.toLowerCase();
  s2 = s2.toLowerCase();
  const m = s1.length;
  const n = s2.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function findFuzzyCorrection(word) {
  word = word.toLowerCase().trim();
  if (word.length <= 3) return null;
  let bestMatch = null;
  let minDistance = 3;
  for (const kw of COMMON_ACADEMIC_KEYWORDS) {
    const dist = levenshteinDistance(word, kw);
    if (dist < minDistance && dist > 0) {
      minDistance = dist;
      bestMatch = kw;
    }
  }
  return bestMatch;
}

function getUzbekStems(word) {
  word = normalizeApostrophes(word.toLowerCase().trim());
  if (word.length <= 3) return [word];
  const stems = [word];
  const stemSet = new Set(stems);
  const addStem = (s) => {
    if (s && s.length >= 3 && !stemSet.has(s)) {
      stems.push(s);
      stemSet.add(s);
    }
  };

  if (word.endsWith('kka') && word.length >= 5) addStem(word.slice(0, -2));
  if (word.endsWith('qqa') && word.length >= 5) addStem(word.slice(0, -2));

  const suffixes = [
    'lardan', 'larning', 'largacha', 'larimizga', 'larimizda', 'larimizdan',
    'lariga', 'larida', 'laridan', 'larini', 'larining', 'lar',
    'navislik', 'chilik', 'korlik', 'dorlik', 'lik', 'navis',
    'dagi', 'dosh', 'dek', 'day', 'ning', 'dan', 'ga', 'da', 'ni',
    'imiz', 'ingiz', 'si',
  ];

  let cur = word;
  for (const suf of suffixes) {
    if (cur.endsWith(suf) && cur.length - suf.length >= 4) {
      const stripped = cur.slice(0, -suf.length);
      addStem(stripped);
      cur = stripped;
    }
  }

  if (word.endsWith('viy') && word.length >= 6) {
    addStem(word.slice(0, -3));
  } else if (word.endsWith('iy') && word.length >= 5) {
    addStem(word.slice(0, -2));
  }

  return stems;
}

export function expandQuery(rawQuery) {
  const clean = cleanQuery(rawQuery);
  const words = clean.split(' ').filter((w) => w.length > 0 && !UZBEK_STOP_WORDS.has(w.toLowerCase()));
  const candidates = new Set([clean]);
  let didYouMean;

  const correctedWords = words.map((w) => {
    const corr = findFuzzyCorrection(w);
    if (corr && !didYouMean) didYouMean = corr;
    return corr || w;
  });
  if (didYouMean) {
    didYouMean = correctedWords.join(' ');
    candidates.add(didYouMean);
  }

  if (isCyrillic(clean)) {
    candidates.add(cyrillicToLatin(clean));
  } else {
    candidates.add(latinToCyrillic(clean));
  }

  if (words.length === 1) {
    for (const s of getUzbekStems(words[0])) {
      candidates.add(s);
      candidates.add(latinToCyrillic(s));
    }
  } else {
    const primaryStems = words.map((w) => getUzbekStems(w)[1] || w);
    const stemQuery = primaryStems.join(' ');
    candidates.add(stemQuery);
    candidates.add(latinToCyrillic(stemQuery));
    for (const w of words) {
      if (w.length >= 4) {
        for (const s of getUzbekStems(w)) {
          candidates.add(s);
          candidates.add(latinToCyrillic(s));
        }
      }
    }
  }

  return { candidates: Array.from(candidates), didYouMean };
}

export function extractSubjectAndClass(query) {
  const cleaned = cleanQuery(query);
  const classMatch = cleaned.match(/(\b\d{1,2}\b)\s*-?\s*sinf|sinf\s*-?\s*(\b\d{1,2}\b)/i);
  const classNum = classMatch ? (classMatch[1] || classMatch[2]) : null;
  let subject = cleaned;
  if (classMatch) {
    subject = cleaned.replace(/(\b\d{1,2}\b)\s*-?\s*sinf|sinf\s*-?\s*(\b\d{1,2}\b)/gi, '').trim();
  }
  return { subject: subject.length >= 2 ? subject : cleaned, classNum };
}

function itemRichnessScore(item) {
  let s = 0;
  if (item.fileUrl) s += 10;
  if (item.coverUrl) s += 4;
  if (item.description && item.description.length > 20) s += 2;
  if (item.size && item.size > 0) s += 1;
  return s;
}

export function deduplicateResults(items) {
  const byKey = new Map();
  for (const item of items) {
    const normTitle = cyrillicToLatin(normalizeApostrophes((item.title || '').toLowerCase()))
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const normAuthor = cyrillicToLatin(normalizeApostrophes((item.author || '').toLowerCase()))
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const key = `${normTitle}|${normAuthor}|${item.year || ''}`;

    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, item);
    } else if (itemRichnessScore(item) > itemRichnessScore(existing)) {
      byKey.set(key, {
        ...item,
        coverUrl: item.coverUrl || existing.coverUrl,
        detailUrl: item.detailUrl || existing.detailUrl,
        description:
          item.description && item.description.length > (existing.description?.length || 0)
            ? item.description
            : existing.description,
      });
    }
  }
  return Array.from(byKey.values());
}

export function scoreSearchResult(item, queryWords) {
  let score = 0;
  const titleLower = (item.title || '').toLowerCase();
  const titleLat = cyrillicToLatin(titleLower);
  const authorLower = (item.author || '').toLowerCase();
  const descLower = (item.description || '').toLowerCase();

  if (item.fileUrl) score += 20;
  if (item.coverUrl) score += 5;

  for (const q of queryWords) {
    const qLower = q.toLowerCase();
    const qLat = cyrillicToLatin(qLower);
    if (!qLower || qLower.length < 2) continue;

    if (titleLower === qLower || titleLat === qLat) score += 100;
    else if (titleLower.startsWith(qLower) || titleLat.startsWith(qLat)) score += 60;
    else if (titleLower.includes(qLower) || titleLat.includes(qLat)) score += 30;

    if (authorLower.includes(qLower)) score += 25;
    if (descLower.includes(qLower)) score += 5;
  }

  return score;
}

export function rankAndDeduplicate(items, query) {
  const deduped = deduplicateResults(items);
  const qWords = cleanQuery(query).split(' ').filter((w) => w.length > 0);
  return deduped
    .map((item) => ({ item, score: scoreSearchResult(item, qWords) }))
    .sort((a, b) => b.score - a.score)
    .map((w) => w.item);
}
