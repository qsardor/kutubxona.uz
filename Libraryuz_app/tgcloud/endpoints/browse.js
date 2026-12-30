import { EndpointError } from 'sdk';
import {
  PAGE_SIZE,
  getKitobByClass,
  getTopUniLibraryBooks,
  getUniversities,
  getUniversityBooks,
  getAcademicJournals,
  searchScopus,
} from '../lib/providers.js';
import {
  AUDIO_PAGE_SIZE,
  AUDIO_CATEGORIES,
  fetchLiveAudioFeed,
  fetchLiveAudioByLang,
  getAudioByCategory,
  searchAudioBooks,
} from '../lib/audio.js';

function slimBook(b) {
  return {
    id: b.id,
    title: String(b.title || '').slice(0, 140),
    author: String(b.author || '').slice(0, 80),
    year: b.year || '',
    provider: b.provider || '',
    fileUrl: b.fileUrl || '',
    coverUrl: b.coverUrl || '',
    size: b.size || 0,
    views: b.views || 0,
  };
}

export default async function (input) {
  const section = String(input?.section || 'top');
  const mode = String(input?.mode || 'downloads');
  const key = input?.key;
  const page = Math.max(1, parseInt(input?.page || 1, 10) || 1);
  const limit = [10, 20, 30, 50].includes(Number(input?.limit)) ? Number(input.limit) : 10;

  if (section === 'school') {
    const grade = parseInt(key || 9, 10) || 9;
    const all = getKitobByClass(grade);
    const start = (page - 1) * limit;
    return {
      kind: 'books',
      grade,
      items: all.slice(start, start + limit).map(slimBook),
      total: all.length,
      page,
      totalPages: Math.max(1, Math.ceil(all.length / limit)),
    };
  }

  if (section === 'top') {
    const res = await getTopUniLibraryBooks(mode, page, limit);
    return { kind: 'books', ...res, items: (res.items || []).map(slimBook) };
  }

  if (section === 'audio') {
    if (mode === 'search' && String(key || '').trim().length >= 2) {
      const all = searchAudioBooks(String(key));
      const start = (page - 1) * limit;
      return {
        kind: 'audio',
        items: all.slice(start, start + limit),
        total: all.length,
        page,
        totalPages: Math.max(1, Math.ceil(all.length / limit)),
        categories: AUDIO_CATEGORIES,
      };
    }
    if (mode === 'cat') {
      const { label, items: all } = getAudioByCategory(parseInt(key || 0, 10));
      const start = (page - 1) * limit;
      return {
        kind: 'audio',
        label,
        items: all.slice(start, start + limit),
        total: all.length,
        page,
        totalPages: Math.max(1, Math.ceil(all.length / limit)),
        categories: AUDIO_CATEGORIES,
      };
    }
    if (mode === 'lang') {
      const res = await fetchLiveAudioByLang(String(key || 'uz'), page, limit);
      return { kind: 'audio', ...res, categories: AUDIO_CATEGORIES };
    }
    const res = await fetchLiveAudioFeed(mode || 'popular', page, limit);
    return { kind: 'audio', ...res, categories: AUDIO_CATEGORIES };
  }

  if (section === 'otm') {
    if (key) {
      const res = await getUniversityBooks(parseInt(key, 10), page, limit);
      return { kind: 'books', uniId: parseInt(key, 10), ...res, items: (res.items || []).map(slimBook) };
    }
    const res = await getUniversities(page, limit);
    return { kind: 'otm', ...res };
  }

  if (section === 'jurnal') {
    const res = await getAcademicJournals(page, limit);
    return { kind: 'jurnal', ...res };
  }

  if (section === 'scopus') {
    const q = String(key || 'machine learning').trim();
    const res = await searchScopus(q, page, Math.min(limit, 25));
    return { kind: 'scopus', query: q, ...res };
  }

  throw new EndpointError("Noma'lum bo'lim.", { code: 'INVALID_SECTION' });
}
