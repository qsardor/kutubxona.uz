import { EndpointError } from 'sdk';
import {
  PAGE_SIZE,
  executeSearch,
  searchUniLibrary,
  searchNatLib,
  searchDissNatLib,
  searchScopus,
  applyPdfFilter,
} from '../lib/providers.js';
import { trackUserActivity } from '../lib/storage.js';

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

export default async function (input, ctx) {
  const query = String(input?.query || '').trim();
  const source = String(input?.source || 'all');
  const page = Math.max(1, parseInt(input?.page || 1, 10) || 1);
  const limit = [10, 20, 30, 50].includes(Number(input?.limit)) ? Number(input.limit) : 10;
  const pdfOnly = Boolean(input?.pdfOnly);

  if (query.length < 2) {
    throw new EndpointError("Kamida 2 ta harf kiriting.", { code: 'QUERY_TOO_SHORT' });
  }

  const user = ctx?.initData?.user;
  if (user?.id) {
    trackUserActivity(user, query).catch(() => {});
  }

  if (source === 'scopus') {
    const res = await searchScopus(query, page, Math.min(limit, 25));
    return { kind: 'scopus', ...res };
  }

  // Direct fast execution for UniLibrary (supports native limit=10..50!)
  if (source === 'unilib') {
    const { items, total } = await searchUniLibrary(query, page, false, limit);
    const filtered = applyPdfFilter(items, pdfOnly);
    const effTotal = pdfOnly ? filtered.length : total;
    return {
      kind: 'books',
      itemsOnPage: filtered.slice(0, limit).map(slimBook),
      total: effTotal,
      totalPages: Math.max(1, Math.ceil(effTotal / limit)),
      page,
    };
  }

  if (source === 'natlib') {
    const { items, total } = await searchNatLib(query, page);
    const filtered = applyPdfFilter(items, pdfOnly);
    return {
      kind: 'books',
      itemsOnPage: filtered.slice(0, limit).map(slimBook),
      total: pdfOnly ? filtered.length : total,
      totalPages: Math.max(1, Math.ceil((pdfOnly ? filtered.length : total) / limit)),
      page,
    };
  }

  if (source === 'diss') {
    const { items, total } = await searchDissNatLib(query);
    const filtered = applyPdfFilter(items, pdfOnly);
    const start = (page - 1) * limit;
    return {
      kind: 'books',
      itemsOnPage: filtered.slice(start, start + limit).map(slimBook),
      total: pdfOnly ? filtered.length : total,
      totalPages: Math.max(1, Math.ceil((pdfOnly ? filtered.length : total) / limit)),
      page,
    };
  }

  const res = await executeSearch(query, source, page, pdfOnly);
  return {
    kind: 'books',
    itemsOnPage: (res.itemsOnPage || []).map(slimBook),
    total: res.total || 0,
    totalPages: res.totalPages || 1,
    page: res.page || page,
    note: res.note,
    didYouMean: res.didYouMean,
  };
}
