import { fetch, EndpointError } from 'sdk';
import { resolveBookPdf, readResponseBytes } from '../lib/providers.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64(bytes) {
  let out = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < len ? bytes[i + 1] : 0;
    const b2 = i + 2 < len ? bytes[i + 2] : 0;
    const t = (b0 << 16) | (b1 << 8) | b2;
    out += B64[(t >> 18) & 63];
    out += B64[(t >> 12) & 63];
    out += i + 1 < len ? B64[(t >> 6) & 63] : '=';
    out += i + 2 < len ? B64[t & 63] : '=';
  }
  return out;
}

function getHeaders(provider, rangeHeader) {
  const h = { 'User-Agent': UA };
  if (rangeHeader) h.Range = rangeHeader;
  if (provider === 'UniLibrary') { h.Origin = 'https://unilibrary.uz'; h.Referer = 'https://unilibrary.uz/'; }
  else if (provider === 'ZiyoNET') { h.Origin = 'https://library.ziyonet.uz'; h.Referer = 'https://library.ziyonet.uz/'; }
  else if (provider === 'Kitob.uz') { h.Origin = 'https://kitob.uzedu.uz'; h.Referer = 'https://kitob.uzedu.uz/'; }
  else if (provider === 'NatLib') { h.Origin = 'https://qr.natlib.uz'; h.Referer = 'https://qr.natlib.uz/'; }
  else if (provider === 'Dissertatsiya') { h.Origin = 'https://diss.natlib.uz'; h.Referer = 'https://diss.natlib.uz/'; }
  else if (provider === 'Press') { h.Origin = 'https://press.natlib.uz'; h.Referer = 'https://press.natlib.uz/'; }
  return h;
}

/**
 * Byte-range PDF proxy for PDF.js PDFDataRangeTransport (bypasses browser CORS
 * and streams only requested 128KB ranges well within Telegram Serverless's 3s timer).
 */
export default async function (input) {
  const mode = String(input?.mode || 'range'); // 'init' | 'range'
  let url = String(input?.url || '').trim();
  const provider = String(input?.provider || '');

  if (!url && input?.item) {
    const resolved = await resolveBookPdf(input.item);
    url = resolved.fileUrl || '';
  }

  if (!url || !/^https?:\/\//i.test(url)) {
    throw new EndpointError("Ushbu kitob uchun PDF fayl topilmadi.", { code: 'NO_PDF_URL' });
  }

  const start = Math.max(0, parseInt(input?.start || 0, 10) || 0);
  const maxChunk = 32768; // 32 KB binary -> ~43.8 KB JSON (strictly under Telegram Serverless 64 KB cap)
  const end = mode === 'init'
    ? maxChunk - 1
    : Math.min(start + maxChunk - 1, parseInt(input?.end || (start + maxChunk - 1), 10));

  try {
    const res = await fetch(url, { headers: getHeaders(provider, `bytes=${start}-${end}`) });
    if (!res.ok && res.status !== 206) {
      return {
        url,
        fallbackViewer: `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(url)}`,
      };
    }

    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) {
      return {
        url,
        fallbackViewer: `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(url)}`,
      };
    }

    // 206 Partial Content: true byte-range streaming!
    if (res.status === 206) {
      const cr = res.headers.get('content-range') || '';
      const mTotal = cr.match(/\/(\d+)$/);
      const totalLength = mTotal ? parseInt(mTotal[1], 10) : 0;
      const bytes = await readResponseBytes(res, maxChunk + 4096);
      return {
        url,
        mode: 'range',
        start,
        totalLength: totalLength || bytes.byteLength,
        base64: bytesToBase64(bytes),
      };
    }

    // 200 OK (upstream ignored Range): only return inline if <= 44 KB (~58 KB base64 JSON, under 64 KB cap)
    const cl = parseInt(res.headers.get('content-length') || '0', 10);
    if (cl > 44000) {
      throw new EndpointError("Ushbu server bo'laklab o'qishni qo'llamaydi — PDF'ni chatga yuborib o'qishingiz mumkin.", { code: 'NO_RANGE_SUPPORT' });
    }

    try {
      const bytes = await readResponseBytes(res, 44000);
      return {
        url,
        mode: 'full',
        start: 0,
        totalLength: bytes.byteLength,
        base64: bytesToBase64(bytes),
      };
    } catch {
      throw new EndpointError("PDF hajmi cheklovdan katta — chatga yuborib o'qishingiz mumkin.", { code: 'TOO_LARGE_NO_RANGE' });
    }
  } catch (err) {
    if (err instanceof EndpointError) throw err;
    throw new EndpointError(err?.message || "PDF oqimini yuklashda xatolik yuz berdi.", { code: 'PDF_FETCH_ERROR' });
  }
}
