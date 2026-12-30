const tg = window.Telegram?.WebApp;
const VALID_THEMES = ['oxford', 'parchment', 'telegram'];
const THEME_BG = { oxford: '#101a15', parchment: '#f5efe3' };

function getInitialTheme() {
  try {
    const saved = localStorage.getItem('lib_theme');
    if (VALID_THEMES.includes(saved)) return saved;
  } catch {}
  return tg?.colorScheme === 'light' ? 'parchment' : 'oxford';
}

let activeTheme = getInitialTheme();

function applyLibraryTheme(themeId = activeTheme, save = false) {
  activeTheme = VALID_THEMES.includes(themeId) ? themeId : 'oxford';
  document.documentElement.dataset.theme = activeTheme;
  document.documentElement.classList.toggle('light-theme', activeTheme === 'parchment');
  if (save) {
    try { localStorage.setItem('lib_theme', activeTheme); } catch {}
  }
  const bg = activeTheme === 'telegram'
    ? (tg?.themeParams?.bg_color || '#17212b')
    : (THEME_BG[activeTheme] || '#101a15');
  try {
    tg?.setHeaderColor?.(bg);
    tg?.setBackgroundColor?.(bg);
  } catch {}
  document.querySelectorAll('.theme-opt').forEach((el) => {
    el.classList.toggle('active', el.dataset.themeId === activeTheme);
  });
}

if (tg) {
  tg.ready();
  tg.expand();
  tg.onEvent?.('themeChanged', () => {
    if (activeTheme === 'telegram') applyLibraryTheme('telegram', false);
  });
}

function runMorph(kind, fn) {
  if (typeof document.startViewTransition !== 'function') {
    fn();
    return;
  }
  const cls = kind === 'theme' ? 'theme-morphing' : 'content-morphing';
  document.documentElement.classList.add(cls);
  try {
    const vt = document.startViewTransition(() => fn());
    vt.finished.finally(() => document.documentElement.classList.remove(cls));
  } catch {
    document.documentElement.classList.remove(cls);
    fn();
  }
}

const themePickerWrap = document.getElementById('themePickerWrap');
const themeBtn = document.getElementById('themeBtn');
if (themePickerWrap && themeBtn) {
  themeBtn.onclick = (e) => {
    e.stopPropagation();
    langPickerWrap?.classList.remove('open');
    langBtn?.setAttribute('aria-expanded', 'false');
    const willOpen = !themePickerWrap.classList.contains('open');
    themePickerWrap.classList.toggle('open', willOpen);
    themeBtn.setAttribute('aria-expanded', String(willOpen));
    try { tg?.HapticFeedback?.impactOccurred('light'); } catch {}
  };
  themePickerWrap.querySelectorAll('.theme-opt').forEach((opt) => {
    opt.onclick = (e) => {
      e.stopPropagation();
      const nextTheme = opt.dataset.themeId;
      themePickerWrap.classList.remove('open');
      themeBtn.setAttribute('aria-expanded', 'false');
      if (nextTheme !== activeTheme) {
        runMorph('theme', () => applyLibraryTheme(nextTheme, true));
      }
      try { tg?.HapticFeedback?.impactOccurred('medium'); } catch {}
    };
  });
}
applyLibraryTheme(activeTheme, false);

// ---------------- I18N (UZ / RU / EN) ----------------
const VALID_LANGS = ['uz', 'ru', 'en'];
const I18N = {
  uz: {
    brandSub: '1,000,000+ kitob · 8,311 audio · 5.2M Scopus',
    langHead: 'Til',
    themeHead: 'Mavzu',
    themeOxford: 'Oxford',
    themeOxfordSub: 'Zumrad kutubxona',
    themePaper: "Qog'oz",
    themePaperSub: "Yorug' kitob sahifasi",
    themeTgSub: 'Tizim rangi',
    tabSearch: 'Qidiruv',
    tabSchool: 'Darslik',
    tabAudio: 'Audio',
    tabTop: 'Top & OTM',
    searchPh: 'Kitob nomi, muallif yoki ISBN...',
    searchBtn: 'Izlash',
    searching: 'Qidirilmoqda...',
    searchEmpty: 'Kitob, darslik, dissertatsiya, gazeta yoki ISBN yozing',
    noResults: "Natija topilmadi. Boshqa manbani tanlab ko'ring.",
    minChars: 'Kamida 2 ta harf kiriting',
    found: 'Topildi:',
    itemsUnit: 'ta',
    pdfOnly: 'Faqat PDF',
    perPage: 'Sahifada:',
    toChat: 'Chatga',
    sending: 'Yuborilmoqda',
    sent: 'Yuborildi',
    sentToast: 'Chatga yuborildi!',
    read: "O'qish",
    openPdf: 'PDF ochish',
    srcAll: 'Barchasi',
    srcPress: 'Matbuot',
    srcDiss: 'Dissertatsiya',
    srcCourse: 'Kurs ishi',
    srcDiploma: 'Diplom',
    srcEssay: 'Referat',
    gradeSuffix: '-sinf',
    schoolTitle: '{g}-sinf darsliklari:',
    fastCatalog: 'Tezkor katalog',
    schoolLoading: 'Darsliklar yuklanmoqda...',
    audioPh: 'Audiokitob qidirish (masalan: Ramayana)...',
    audioLoading: 'Audiokitoblar yuklanmoqda...',
    audioTotal: 'Jami: <b>{n}</b> ta audiokitob',
    mp3Player: 'MP3 pleyer',
    listen: 'Tinglash',
    modeDownloads: "Ko'p yuklangan",
    modePopular: 'Mashhur',
    modeBest: 'Eng yaxshi',
    modeRecent: 'Yangi',
    modeUz: "O'zbekcha",
    modeRu: 'Ruscha',
    topViews: "Ko'p ko'rilgan",
    topNew: 'Yangilar',
    topOtm: '112 OTM',
    topJournals: '2,130 Jurnal',
    loading: 'Yuklanmoqda...',
    total: 'Jami:',
    pageOf: 'Sahifa {p}/{t}',
    viewBooks: "Kitoblarini ko'rish",
    openJournal: 'Jurnalni ochish',
    allOtm: 'Barcha OTMlar',
    uzbekistan: "O'zbekiston",
    scopusPh: 'Scopus mavzu (ingliz tilida)...',
    scopusLoading: 'Scopus bazasidan qidirilmoqda...',
    scopusTotal: 'Scopus: <b>{n}</b> maqola',
    citations: 'iqtibos',
    prev: 'Oldingi',
    next: 'Keyingi',
    pagesUnit: 'sahifa',
    pageLoading: '{p}-bet...',
    preparingPages: 'Sahifalar tayyorlanmoqda...',
    sendPdfToChat: "PDF'ni chatga yuborish",
    pdfErrFallback: "Ushbu PDF'ni brauzerda ochib bo'lmadi — chatga yuklab o'qishingiz mumkin.",
  },
  ru: {
    brandSub: '1,000,000+ книг · 8,311 аудио · 5.2M Scopus',
    langHead: 'Язык',
    themeHead: 'Тема',
    themeOxford: 'Oxford',
    themeOxfordSub: 'Изумрудная библиотека',
    themePaper: 'Бумага',
    themePaperSub: 'Светлая книжная бумага',
    themeTgSub: 'Цвет Telegram',
    tabSearch: 'Поиск',
    tabSchool: 'Учебники',
    tabAudio: 'Аудио',
    tabTop: 'Топ и вузы',
    searchPh: 'Название книги, автор или ISBN...',
    searchBtn: 'Найти',
    searching: 'Поиск...',
    searchEmpty: 'Введите название книги, учебника, диссертации или ISBN',
    noResults: 'Ничего не найдено. Попробуйте другой источник.',
    minChars: 'Введите минимум 2 символа',
    found: 'Найдено:',
    itemsUnit: '',
    pdfOnly: 'Только PDF',
    perPage: 'На странице:',
    toChat: 'В чат',
    sending: 'Отправка',
    sent: 'Отправлено',
    sentToast: 'Отправлено в чат!',
    read: 'Читать',
    openPdf: 'Открыть PDF',
    srcAll: 'Все',
    srcPress: 'Пресса',
    srcDiss: 'Диссертации',
    srcCourse: 'Курсовая',
    srcDiploma: 'Диплом',
    srcEssay: 'Реферат',
    gradeSuffix: ' класс',
    schoolTitle: 'Учебники {g} класса:',
    fastCatalog: 'Быстрый каталог',
    schoolLoading: 'Загрузка учебников...',
    audioPh: 'Поиск аудиокниг (например: Рамаяна)...',
    audioLoading: 'Загрузка аудиокниг...',
    audioTotal: 'Всего: <b>{n}</b> аудиокниг',
    mp3Player: 'MP3 плеер',
    listen: 'Слушать',
    modeDownloads: 'По скачиваниям',
    modePopular: 'Популярные',
    modeBest: 'Лучшие',
    modeRecent: 'Новые',
    modeUz: 'Узбекский',
    modeRu: 'Русский',
    topViews: 'По просмотрам',
    topNew: 'Новинки',
    topOtm: '112 вузов',
    topJournals: '2,130 журналов',
    loading: 'Загрузка...',
    total: 'Всего:',
    pageOf: 'Стр. {p}/{t}',
    viewBooks: 'Открыть книги',
    openJournal: 'Открыть журнал',
    allOtm: 'Все вузы',
    uzbekistan: 'Узбекистан',
    scopusPh: 'Запрос Scopus (на английском)...',
    scopusLoading: 'Поиск в базе Scopus...',
    scopusTotal: 'Scopus: <b>{n}</b> статей',
    citations: 'цитат',
    prev: 'Назад',
    next: 'Далее',
    pagesUnit: 'стр.',
    pageLoading: 'Стр. {p}...',
    preparingPages: 'Подготовка страниц...',
    sendPdfToChat: 'Отправить PDF в чат',
    pdfErrFallback: 'Не удалось открыть PDF в браузере — отправьте файл в чат.',
  },
  en: {
    brandSub: '1,000,000+ books · 8,311 audio · 5.2M Scopus',
    langHead: 'Language',
    themeHead: 'Theme',
    themeOxford: 'Oxford',
    themeOxfordSub: 'Emerald reading room',
    themePaper: 'Paper',
    themePaperSub: 'Warm book paper',
    themeTgSub: 'System theme',
    tabSearch: 'Search',
    tabSchool: 'School',
    tabAudio: 'Audio',
    tabTop: 'Top & Unis',
    searchPh: 'Book title, author, or ISBN...',
    searchBtn: 'Search',
    searching: 'Searching...',
    searchEmpty: 'Type a book title, textbook, dissertation, or ISBN',
    noResults: 'No results found. Try switching the source.',
    minChars: 'Enter at least 2 characters',
    found: 'Found:',
    itemsUnit: '',
    pdfOnly: 'PDF only',
    perPage: 'Per page:',
    toChat: 'To chat',
    sending: 'Sending',
    sent: 'Sent',
    sentToast: 'Sent to chat!',
    read: 'Read',
    openPdf: 'Open PDF',
    srcAll: 'All',
    srcPress: 'Press',
    srcDiss: 'Theses',
    srcCourse: 'Coursework',
    srcDiploma: 'Diploma',
    srcEssay: 'Essay',
    gradeSuffix: ' gr.',
    schoolTitle: 'Grade {g} textbooks:',
    fastCatalog: 'Instant catalog',
    schoolLoading: 'Loading textbooks...',
    audioPh: 'Search audiobooks (e.g. Ramayana)...',
    audioLoading: 'Loading audiobooks...',
    audioTotal: 'Total: <b>{n}</b> audiobooks',
    mp3Player: 'MP3 player',
    listen: 'Listen',
    modeDownloads: 'Most downloaded',
    modePopular: 'Popular',
    modeBest: 'Top rated',
    modeRecent: 'Recent',
    modeUz: 'Uzbek',
    modeRu: 'Russian',
    topViews: 'Most viewed',
    topNew: 'New',
    topOtm: '112 Unis',
    topJournals: '2,130 Journals',
    loading: 'Loading...',
    total: 'Total:',
    pageOf: 'Page {p}/{t}',
    viewBooks: 'Browse books',
    openJournal: 'Open journal',
    allOtm: 'All universities',
    uzbekistan: 'Uzbekistan',
    scopusPh: 'Scopus query (English)...',
    scopusLoading: 'Searching Scopus...',
    scopusTotal: 'Scopus: <b>{n}</b> papers',
    citations: 'citations',
    prev: 'Prev',
    next: 'Next',
    pagesUnit: 'pages',
    pageLoading: 'Page {p}...',
    preparingPages: 'Preparing pages...',
    sendPdfToChat: 'Send PDF to chat',
    pdfErrFallback: 'Could not render this PDF in-browser — send it to chat instead.',
  },
};

function getInitialLang() {
  try {
    const saved = localStorage.getItem('lib_lang');
    if (VALID_LANGS.includes(saved)) return saved;
  } catch {}
  const tgLang = String(tg?.initDataUnsafe?.user?.language_code || '').toLowerCase().slice(0, 2);
  if (VALID_LANGS.includes(tgLang)) return tgLang;
  return 'uz';
}

let activeLang = getInitialLang();

function tr(key, vars = null) {
  let s = (I18N[activeLang] && I18N[activeLang][key]) || I18N.uz[key] || key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
  }
  return s;
}

const langPickerWrap = document.getElementById('langPickerWrap');
const langBtn = document.getElementById('langBtn');
const langCodeEl = document.getElementById('langCode');

function applyLang(langId = activeLang, save = false, rerender = false) {
  activeLang = VALID_LANGS.includes(langId) ? langId : 'uz';
  document.documentElement.lang = activeLang;
  if (save) {
    try { localStorage.setItem('lib_lang', activeLang); } catch {}
  }
  if (langCodeEl) langCodeEl.textContent = activeLang.toUpperCase();
  document.querySelectorAll('.lang-opt').forEach((el) => {
    el.classList.toggle('active', el.dataset.langId === activeLang);
  });
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = tr(el.dataset.i18n);
  });
  if (rerender) {
    if (state.tab === 'search') renderSearch(false);
    else if (state.tab === 'school') renderSchool(false);
    else if (state.tab === 'audio') renderAudio(false);
    else if (state.tab === 'top') renderTop(false);
    else if (state.tab === 'scopus') renderScopus(false);
  }
}

if (langPickerWrap && langBtn) {
  langBtn.onclick = (e) => {
    e.stopPropagation();
    themePickerWrap?.classList.remove('open');
    themeBtn?.setAttribute('aria-expanded', 'false');
    const willOpen = !langPickerWrap.classList.contains('open');
    langPickerWrap.classList.toggle('open', willOpen);
    langBtn.setAttribute('aria-expanded', String(willOpen));
    try { tg?.HapticFeedback?.impactOccurred('light'); } catch {}
  };
  langPickerWrap.querySelectorAll('.lang-opt').forEach((opt) => {
    opt.onclick = (e) => {
      e.stopPropagation();
      const nextLang = opt.dataset.langId;
      langPickerWrap.classList.remove('open');
      langBtn.setAttribute('aria-expanded', 'false');
      if (nextLang !== activeLang) {
        runMorph('content', () => applyLang(nextLang, true, true));
      }
      try { tg?.HapticFeedback?.impactOccurred('medium'); } catch {}
    };
  });
}

const appEl = document.getElementById('app');
const toastEl = document.getElementById('toast');
const audioBar = document.getElementById('audioBar');
const audioEl = document.getElementById('audioEl');
const abTitle = document.getElementById('abTitle');
const abAuthor = document.getElementById('abAuthor');
const abCover = document.getElementById('abCover');
const abIcon = document.getElementById('abIcon');
const abSpeedBtn = document.getElementById('abSpeedBtn');
const abSendBtn = document.getElementById('abSendBtn');
const abCloseBtn = document.getElementById('abCloseBtn');

const readerModal = document.getElementById('readerModal');
const rdTitle = document.getElementById('rdTitle');
const rdPageInfo = document.getElementById('rdPageInfo');
const rdSendBtn = document.getElementById('rdSendBtn');
const rdCloseBtn = document.getElementById('rdCloseBtn');
const rdStage = document.getElementById('rdStage');
const rdLoader = document.getElementById('rdLoader');
const rdError = document.getElementById('rdError');
const rdErrorText = document.getElementById('rdErrorText');
const rdErrorSend = document.getElementById('rdErrorSend');
const flipBookEl = document.getElementById('flipBook');
const rdIframe = document.getElementById('rdIframe');
const rdControls = document.getElementById('rdControls');
const rdPrevBtn = document.getElementById('rdPrevBtn');
const rdNextBtn = document.getElementById('rdNextBtn');
const rdCounter = document.getElementById('rdCounter');

// pdf.worker.min.js is loaded directly in index.html (window.pdfjsWorker) so
// PDF.js runs cleanly in every Telegram WebView with zero cross-origin Worker errors.

const SPEEDS = [1, 1.25, 1.5, 2, 0.75];
let speedIdx = 0;
let plyrInstance = null;
let activeReaderItem = null;
let activePdfDoc = null;
let activeFlip = null;
let renderedPages = new Set();
let reqSeq = 0;

const savedLimit = Number(localStorage.getItem('lib_limit')) || 10;
const state = {
  tab: 'search',
  limit: [10, 20, 30, 50].includes(savedLimit) ? savedLimit : 10,
  search: { query: '', source: 'all', pdfOnly: false, page: 1, data: null },
  school: { grade: 9, page: 1, data: null },
  audio: { mode: 'downloads', key: '', page: 1, query: '', data: null, current: null },
  top: { view: 'top', mode: 'downloads', uniId: null, page: 1, data: null },
  scopus: { query: 'machine learning', page: 1, data: null },
};

function getSourceChips() {
  return [
    { id: 'all', icon: 'library', label: tr('srcAll') },
    { id: 'unilib', icon: 'graduation-cap', label: 'UniLibrary' },
    { id: 'ziyonet', icon: 'globe', label: 'ZiyoNET' },
    { id: 'kitob', icon: 'book-marked', label: 'Kitob.uz' },
    { id: 'natlib', icon: 'landmark', label: 'QR NatLib' },
    { id: 'diss', icon: 'scroll-text', label: tr('srcDiss') },
    { id: 'press', icon: 'newspaper', label: tr('srcPress') },
    { id: 'zt6', icon: 'file-pen', label: tr('srcCourse') },
    { id: 'zt10', icon: 'award', label: tr('srcDiploma') },
    { id: 'zt2', icon: 'file-text', label: tr('srcEssay') },
  ];
}

function refreshIcons() {
  if (window.lucide?.createIcons) window.lucide.createIcons();
}

function esc(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function fmtBytes(b) {
  if (!b || b <= 0) return '';
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

function haptic(type = 'light') {
  try { tg?.HapticFeedback?.impactOccurred(type); } catch {}
}

let toastTimer;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2800);
}

function callApi(name, input = {}) {
  return new Promise((resolve, reject) => {
    if (tg?.Serverless?.call) {
      tg.Serverless.call(name, input, (err, res) => {
        if (err) reject(new Error(err.message || 'Server xatoligi'));
        else resolve(res);
      });
    } else {
      fetch(`/api/${name}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      })
        .then((r) => r.json().then((d) => (r.ok ? resolve(d) : reject(new Error(d?.description || 'Xatolik')))))
        .catch(reject);
    }
  });
}

document.addEventListener('click', (e) => {
  if (!e.target.closest('.steam-dd')) {
    document.querySelectorAll('.steam-dd.open').forEach((el) => {
      el.classList.remove('open');
      el.querySelector('.steam-dd-btn')?.setAttribute('aria-expanded', 'false');
    });
  }
  if (!e.target.closest('#themePickerWrap') && themePickerWrap?.classList.contains('open')) {
    themePickerWrap.classList.remove('open');
    themeBtn?.setAttribute('aria-expanded', 'false');
  }
  if (!e.target.closest('#langPickerWrap') && langPickerWrap?.classList.contains('open')) {
    langPickerWrap.classList.remove('open');
    langBtn?.setAttribute('aria-expanded', 'false');
  }
});

// Desktop mouse wheel + click-drag horizontal scrolling for .chips bars
document.addEventListener(
  'wheel',
  (e) => {
    const chips = e.target.closest?.('.chips');
    if (!chips || chips.scrollWidth <= chips.clientWidth) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      chips.scrollLeft += e.deltaY;
      e.preventDefault();
    }
  },
  { passive: false }
);

let dragChips = null;
let dragStartX = 0;
let dragStartScroll = 0;
let dragMoved = false;

document.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  const chips = e.target.closest?.('.chips');
  if (!chips || chips.scrollWidth <= chips.clientWidth) return;
  dragChips = chips;
  dragStartX = e.clientX;
  dragStartScroll = chips.scrollLeft;
  dragMoved = false;
  chips.classList.add('is-dragging');
});

document.addEventListener('mousemove', (e) => {
  if (!dragChips) return;
  const dx = e.clientX - dragStartX;
  if (Math.abs(dx) > 12) dragMoved = true;
  if (dragMoved) dragChips.scrollLeft = dragStartScroll - dx;
});

document.addEventListener('mouseup', () => {
  if (!dragChips) return;
  dragChips.classList.remove('is-dragging');
  dragChips = null;
  if (dragMoved) {
    setTimeout(() => { dragMoved = false; }, 0);
  }
});

document.addEventListener(
  'click',
  (e) => {
    if (dragMoved && e.target.closest?.('.chips')) {
      e.preventDefault();
      e.stopPropagation();
      dragMoved = false;
    }
  },
  true
);

function renderPagerBar(page, totalPages, idPrefix) {
  const opts = [10, 20, 30, 50]
    .map(
      (n) =>
        `<button type="button" class="steam-dd-opt ${state.limit === n ? 'active' : ''}" data-val="${n}">${n}</button>`
    )
    .join('');
  return `
    <div class="pager-bar">
      <div class="limit-wrap">
        <span>${tr('perPage')}</span>
        <div class="steam-dd" id="${idPrefix}Dd">
          <button type="button" class="steam-dd-btn" id="${idPrefix}DdBtn" aria-expanded="false">
            <span class="steam-dd-val">${state.limit}</span>
            <i data-lucide="chevron-down" class="steam-dd-chev"></i>
          </button>
          <div class="steam-dd-menu" id="${idPrefix}DdMenu">${opts}</div>
        </div>
      </div>
      <div class="pager-nav">
        <button type="button" class="pager-btn" id="${idPrefix}Prev" ${page <= 1 ? 'disabled' : ''}><i data-lucide="chevron-left"></i></button>
        <span class="pager-page-text">${page} / ${Math.max(1, totalPages)}</span>
        <button type="button" class="pager-btn primary" id="${idPrefix}Next" ${page >= totalPages ? 'disabled' : ''}><i data-lucide="chevron-right"></i></button>
      </div>
    </div>`;
}

function bindPagerBar(idPrefix, page, onPageChange, onLimitChange) {
  const dd = document.getElementById(`${idPrefix}Dd`);
  const btn = document.getElementById(`${idPrefix}DdBtn`);
  const menu = document.getElementById(`${idPrefix}DdMenu`);
  const prev = document.getElementById(`${idPrefix}Prev`);
  const next = document.getElementById(`${idPrefix}Next`);

  if (dd && btn && menu) {
    btn.onclick = (e) => {
      e.stopPropagation();
      const willOpen = !dd.classList.contains('open');
      document.querySelectorAll('.steam-dd.open').forEach((el) => {
        el.classList.remove('open');
        el.querySelector('.steam-dd-btn')?.setAttribute('aria-expanded', 'false');
      });
      if (willOpen) {
        dd.classList.add('open');
        btn.setAttribute('aria-expanded', 'true');
        haptic('light');
      }
    };
    menu.querySelectorAll('.steam-dd-opt').forEach((opt) => {
      opt.onclick = (e) => {
        e.stopPropagation();
        const nextLimit = Number(opt.dataset.val) || 10;
        dd.classList.remove('open');
        btn.setAttribute('aria-expanded', 'false');
        if (nextLimit !== state.limit) {
          haptic('medium');
          state.limit = nextLimit;
          try { localStorage.setItem('lib_limit', String(state.limit)); } catch {}
          onLimitChange(state.limit);
        }
      };
    });
  }
  if (prev) prev.onclick = () => onPageChange(page - 1);
  if (next) next.onclick = () => onPageChange(page + 1);
}

async function sendItemToChat(kind, item, btn) {
  haptic('medium');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i data-lucide="loader-2"></i> ${tr('sending')}`;
    refreshIcons();
  }
  try {
    const res = await callApi('sendToChat', { kind, item });
    showToast(res.message || tr('sentToast'));
    if (btn) {
      btn.innerHTML = `<i data-lucide="check"></i> ${tr('sent')}`;
      refreshIcons();
    }
  } catch (e) {
    showToast(e.message);
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `<i data-lucide="send"></i> ${tr('toChat')}`;
      refreshIcons();
    }
  }
}

// ---------------- PLYR AUDIOBOOK PLAYER ----------------
function ensurePlyr() {
  if (plyrInstance || !window.Plyr) return plyrInstance;
  plyrInstance = new window.Plyr(audioEl, {
    controls: ['rewind', 'play', 'fast-forward', 'progress', 'current-time', 'duration'],
    seekTime: 15,
    invertTime: false,
  });
  return plyrInstance;
}

async function openAudioPlayer(book) {
  haptic('light');
  state.audio.current = book;
  abTitle.textContent = book.t || 'Audiokitob';
  abAuthor.textContent = `${book.a || 'ZiyoNET Audio'}${book.d ? ` · ${book.d}` : ''}`;

  if (book.img) {
    abCover.src = book.img;
    abCover.classList.remove('hidden');
    abIcon.classList.add('hidden');
  } else {
    abCover.classList.add('hidden');
    abIcon.classList.remove('hidden');
  }

  audioBar.classList.remove('hidden');
  document.body.classList.add('has-audio');
  document.querySelectorAll('[data-audio-id]').forEach((el) => {
    el.classList.toggle('is-playing', String(el.dataset.audioId) === String(book.id));
  });

  const player = ensurePlyr();
  let playUrl = `https://api.ziyonet.uz/api/uz/audio/stream/${book.id}`;

  try {
    const resolved = await callApi('audioUrl', { id: book.id, cover: book.img || '' });
    if (resolved?.url) playUrl = resolved.url;
    if (resolved?.cover && !book.img) {
      abCover.src = resolved.cover;
      abCover.classList.remove('hidden');
      abIcon.classList.add('hidden');
    }
  } catch {}

  const setSource = (url) => {
    if (player) {
      player.source = { type: 'audio', title: book.t, sources: [{ src: url, type: 'audio/mpeg' }] };
      player.speed = SPEEDS[speedIdx];
      player.play().catch(() => {});
    } else {
      audioEl.src = url;
      audioEl.playbackRate = SPEEDS[speedIdx];
      audioEl.play().catch(() => {});
    }
  };

  audioEl.onerror = () => {
    const fallback = `https://api.ziyonet.uz/api/uz/audio/stream/${book.id}`;
    if (audioEl.src !== fallback) {
      audioEl.onerror = null;
      setSource(fallback);
    }
  };

  setSource(playUrl);
}

abSpeedBtn.onclick = () => {
  haptic('light');
  speedIdx = (speedIdx + 1) % SPEEDS.length;
  const sp = SPEEDS[speedIdx];
  abSpeedBtn.textContent = `${sp}x`;
  if (plyrInstance) plyrInstance.speed = sp;
  else audioEl.playbackRate = sp;
};

abCloseBtn.onclick = () => {
  if (plyrInstance) plyrInstance.stop();
  else { audioEl.pause(); audioEl.src = ''; }
  audioBar.classList.add('hidden');
  document.body.classList.remove('has-audio');
  state.audio.current = null;
  document.querySelectorAll('.card.is-playing').forEach((el) => el.classList.remove('is-playing'));
};

abSendBtn.onclick = () => {
  if (state.audio.current) sendItemToChat('audio', state.audio.current, null);
};

// ---------------- VIRTUAL BOOK PDF READER (PDF.js + StPageFlip) ----------------
function base64ToUint8(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function closeBookReader() {
  if (activeFlip) {
    try { activeFlip.destroy(); } catch {}
    activeFlip = null;
  }
  if (activePdfDoc) {
    try { activePdfDoc.destroy(); } catch {}
    activePdfDoc = null;
  }
  renderedPages.clear();
  flipBookEl.innerHTML = '';
  rdIframe.src = 'about:blank';
  rdIframe.classList.add('hidden');
  rdError.classList.add('hidden');
  rdControls.classList.add('hidden');
  readerModal.classList.add('hidden');
}

rdCloseBtn.onclick = closeBookReader;
rdSendBtn.onclick = () => { if (activeReaderItem) sendItemToChat('book', activeReaderItem, null); };
rdErrorSend.onclick = () => { if (activeReaderItem) sendItemToChat('book', activeReaderItem, rdErrorSend); };
rdPrevBtn.onclick = () => { haptic('light'); activeFlip?.flipPrev(); };
rdNextBtn.onclick = () => { haptic('light'); activeFlip?.flipNext(); };

async function renderPageIntoSlot(pdfDoc, pageNum, targetW) {
  if (!pdfDoc || pageNum < 1 || pageNum > pdfDoc.numPages || renderedPages.has(pageNum)) return;
  const slot = flipBookEl.querySelector(`[data-page="${pageNum}"]`);
  if (!slot) return;
  renderedPages.add(pageNum);
  try {
    const page = await pdfDoc.getPage(pageNum);
    const vp0 = page.getViewport({ scale: 1 });
    const dpr = Math.min(window.devicePixelRatio || 1.5, 2);
    const scale = (targetW / vp0.width) * dpr;
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(vp.width);
    canvas.height = Math.floor(vp.height);
    const ctx = canvas.getContext('2d');
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    slot.innerHTML = '';
    slot.appendChild(canvas);
  } catch {
    renderedPages.delete(pageNum);
  }
}

async function openBookReader(item) {
  haptic('medium');
  activeReaderItem = item;
  rdTitle.textContent = item.title || 'PDF';
  rdPageInfo.textContent = `${item.provider || ''} · ${tr('loading')}`;
  flipBookEl.innerHTML = '';
  rdIframe.classList.add('hidden');
  rdError.classList.add('hidden');
  rdControls.classList.add('hidden');
  rdLoader.classList.remove('hidden');
  readerModal.classList.remove('hidden');

  try {
    const init = await callApi('pdfChunk', {
      mode: 'init',
      url: item.fileUrl || '',
      provider: item.provider || '',
      item: item.fileUrl ? undefined : { id: item.id, provider: item.provider },
    });

    if (!window.pdfjsLib) {
      throw new Error("PDF o'quvchi kutubxonasi yuklanmadi.");
    }
    if (!init?.base64) {
      throw new Error("Kitob serveri PDF oqimini ochishga ruxsat bermadi.");
    }

    const initialBytes = base64ToUint8(init.base64);
    let loadedBytes = initialBytes.length;
    let loadingTask;

    if (init.mode === 'range' && init.totalLength > initialBytes.length) {
      rdPageInfo.textContent = `${item.provider} · ${fmtBytes(init.totalLength)} · ${tr('preparingPages')}`;
      class TgRangeTransport extends window.pdfjsLib.PDFDataRangeTransport {
        requestDataRange(begin, end) {
          callApi('pdfChunk', {
            mode: 'range',
            url: init.url,
            provider: item.provider || '',
            start: begin,
            end: end - 1,
          })
            .then((chunk) => {
              if (chunk?.base64) {
                const bytes = base64ToUint8(chunk.base64);
                loadedBytes += bytes.length;
                rdPageInfo.textContent = `${item.provider} · ${fmtBytes(loadedBytes)} / ${fmtBytes(init.totalLength)}`;
                this.onDataRange(begin, bytes);
              } else {
                this.abort();
              }
            })
            .catch(() => {
              try { this.abort(); } catch {}
            });
        }
      }
      const transport = new TgRangeTransport(init.totalLength, initialBytes);
      loadingTask = window.pdfjsLib.getDocument({
        range: transport,
        length: init.totalLength,
        rangeChunkSize: 32768,
        disableAutoFetch: true,
        disableStream: true,
        disableRange: false,
      });
    } else {
      loadingTask = window.pdfjsLib.getDocument({ data: initialBytes });
    }

    const pdfDoc = await loadingTask.promise;
    activePdfDoc = pdfDoc;
    const totalPages = pdfDoc.numPages;

    const stageRect = rdStage.getBoundingClientRect();
    const bookW = Math.min(Math.floor(stageRect.width - 16), 440);
    const bookH = Math.min(Math.floor(stageRect.height - 16), Math.floor(bookW * 1.42));

    flipBookEl.innerHTML = '';
    for (let p = 1; p <= totalPages; p++) {
      const div = document.createElement('div');
      div.className = 'fb-page';
      div.dataset.page = String(p);
      div.innerHTML = `<div class="fb-page-loading">${tr('pageLoading', { p })}</div>`;
      flipBookEl.appendChild(div);
    }

    rdLoader.classList.add('hidden');
    rdControls.classList.remove('hidden');
    rdPageInfo.textContent = `${item.provider} · ${totalPages} ${tr('pagesUnit')}`;
    rdCounter.textContent = `1 / ${totalPages}`;

    if (window.St?.PageFlip) {
      activeFlip = new window.St.PageFlip(flipBookEl, {
        width: bookW,
        height: bookH,
        size: 'fixed',
        showCover: true,
        usePortrait: true,
        mobileScrollSupport: false,
        flippingTime: 460,
        maxShadowOpacity: 0.4,
      });
      activeFlip.loadFromHTML(flipBookEl.querySelectorAll('.fb-page'));
      activeFlip.on('flip', (e) => {
        const cur = (e.data || 0) + 1;
        rdCounter.textContent = `${cur} / ${totalPages}`;
        haptic('light');
        renderPageIntoSlot(pdfDoc, cur, bookW);
        renderPageIntoSlot(pdfDoc, cur + 1, bookW);
        renderPageIntoSlot(pdfDoc, cur + 2, bookW);
      });
    }

    await renderPageIntoSlot(pdfDoc, 1, bookW);
    renderPageIntoSlot(pdfDoc, 2, bookW);
    renderPageIntoSlot(pdfDoc, 3, bookW);
  } catch (e) {
    rdLoader.classList.add('hidden');
    rdPageInfo.textContent = `${item.provider || ''}`;
    rdErrorText.textContent = e?.message || tr('pdfErrFallback');
    rdErrorSend.disabled = false;
    rdErrorSend.innerHTML = `<i data-lucide="send"></i> ${tr('sendPdfToChat')}`;
    rdError.classList.remove('hidden');
    refreshIcons();
  }
}

const SMALL_PDF_MAX = 2.2 * 1024 * 1024; // <= 2.2 MB opens fast in virtual page-flip reader

function isFastInAppPdf(item) {
  return Boolean(item?.fileUrl && item.size > 0 && item.size <= SMALL_PDF_MAX);
}

function openExternalPdf(url) {
  if (!url) return;
  haptic('light');
  if (tg?.openLink) tg.openLink(url);
  else window.open(url, '_blank', 'noopener');
}

function renderBookCard(item, idx) {
  const fallbackIcon = item.provider === 'Kitob.uz' ? 'book-marked' : item.provider === 'Press' ? 'newspaper' : 'book-open';
  const clothVariant = Math.abs(String(item.title || '').split('').reduce((a, c) => a + c.charCodeAt(0), 0)) % 4;
  const coverInner = item.coverUrl
    ? `<img src="${esc(item.coverUrl)}" loading="lazy" alt="" onerror="this.parentElement.classList.add('book-cloth-${clothVariant}');this.outerHTML='<i data-lucide=${fallbackIcon}></i>';if(window.lucide)window.lucide.createIcons()" />`
    : `<i data-lucide="${fallbackIcon}"></i>`;
  const faceCls = item.coverUrl ? 'book-3d-face' : `book-3d-face book-cloth-${clothVariant}`;
  const cover = `
    <div class="book-3d-wrap">
      <div class="book-3d">
        <div class="${faceCls}">${coverInner}</div>
      </div>
    </div>`;
  const sizeStr = fmtBytes(item.size);
  const sub = [item.author, item.year].filter(Boolean).join(' · ');
  const fastRead = isFastInAppPdf(item);
  const secondBtn = fastRead
    ? `<button class="btn-sm btn-ghost" data-read-book="${idx}"><i data-lucide="book-open"></i> ${tr('read')}</button>`
    : item.fileUrl
      ? `<button class="btn-sm btn-ghost" data-ext-pdf="${idx}"><i data-lucide="external-link"></i> ${tr('openPdf')}</button>`
      : '';
  return `
    <div class="card card-clickable" data-open-book="${idx}">
      ${cover}
      <div class="card-body">
        <div class="card-title">${esc(item.title)}</div>
        ${sub ? `<div class="card-sub">${esc(sub)}</div>` : ''}
        <div class="card-tags">
          <span class="tag">${esc(item.provider)}</span>
          ${item.fileUrl ? `<span class="tag tag-muted"><i data-lucide="file-text"></i> PDF${sizeStr ? ' · ' + sizeStr : ''}</span>` : ''}
          ${item.views ? `<span class="tag tag-muted"><i data-lucide="eye"></i> ${item.views}</span>` : ''}
        </div>
        <div class="card-actions">
          <button class="btn-sm" data-send-book="${idx}"><i data-lucide="send"></i> ${tr('toChat')}</button>
          ${secondBtn}
        </div>
      </div>
    </div>`;
}

function bindBookSendButtons(items) {
  appEl.querySelectorAll('[data-open-book]').forEach((card) => {
    card.onclick = (e) => {
      if (e.target.closest('button')) return;
      const item = items[Number(card.dataset.openBook)];
      if (isFastInAppPdf(item)) openBookReader(item);
      else if (item?.fileUrl) openExternalPdf(item.fileUrl);
      else sendItemToChat('book', item, card.querySelector('[data-send-book]'));
    };
  });
  appEl.querySelectorAll('[data-read-book]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      openBookReader(items[Number(btn.dataset.readBook)]);
    };
  });
  appEl.querySelectorAll('[data-ext-pdf]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const item = items[Number(btn.dataset.extPdf)];
      openExternalPdf(item?.fileUrl);
    };
  });
  appEl.querySelectorAll('[data-send-book]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      sendItemToChat('book', items[Number(btn.dataset.sendBook)], btn);
    };
  });
}

// ---------------- TAB 1: SEARCH ----------------
async function runSearch(page = 1) {
  const q = state.search.query.trim();
  if (q.length < 2) {
    showToast(tr('minChars'));
    return;
  }
  const mySeq = ++reqSeq;
  state.search.page = page;
  renderSearch(true);
  try {
    const res = await callApi('search', {
      query: q,
      source: state.search.source,
      page,
      limit: state.limit,
      pdfOnly: state.search.pdfOnly,
    });
    if (mySeq !== reqSeq || state.tab !== 'search') return;
    state.search.data = res;
  } catch (e) {
    if (mySeq !== reqSeq || state.tab !== 'search') return;
    showToast(e.message);
    state.search.data = { itemsOnPage: [], total: 0, totalPages: 1 };
  }
  renderSearch(false);
}

function renderWithChipsScroll(html) {
  const prevScroll = appEl.querySelector('.chips')?.scrollLeft || 0;
  appEl.innerHTML = html;
  const nextChips = appEl.querySelector('.chips');
  if (nextChips && prevScroll > 0) {
    nextChips.scrollLeft = prevScroll;
  }
}

function renderSearch(loading = false) {
  const s = state.search;
  const chipsHtml = getSourceChips().map(
    (c) => `<button class="chip ${s.source === c.id ? 'active' : ''}" data-src="${c.id}"><i data-lucide="${c.icon}"></i> ${c.label}</button>`
  ).join('');

  let body = '';
  if (loading) {
    body = `<div class="loader"><div class="spinner"></div>${tr('searching')}</div>`;
  } else if (!s.data) {
    const samples = ['Fizika 9-sinf', 'Alisher Navoiy', 'Atom odatlari', 'Algoritmlar', 'Iqtisodiyot'];
    body = `
      <div class="empty">
        <div class="empty-icon"><i data-lucide="search"></i></div>
        <div>${tr('searchEmpty')}</div>
        <div class="chips" style="justify-content:center;flex-wrap:wrap;margin-top:14px">
          ${samples.map((x) => `<button class="chip" data-sample="${esc(x)}"><i data-lucide="search"></i> ${esc(x)}</button>`).join('')}
        </div>
      </div>`;
  } else {
    const items = s.data.itemsOnPage || [];
    const unit = tr('itemsUnit') ? ` ${tr('itemsUnit')}` : '';
    body = `
      <div class="section-meta">
        <span>${tr('found')} <b>${(s.data.total || 0).toLocaleString('en-US')}</b>${unit}</span>
        <button class="chip ${s.pdfOnly ? 'active' : ''}" id="pdfToggle" style="padding:4px 10px;font-size:12px"><i data-lucide="file-text"></i> ${tr('pdfOnly')}</button>
      </div>
      ${
        items.length === 0
          ? `<div class="empty">${tr('noResults')}</div>`
          : `<div class="card-list">${items.map((it, i) => renderBookCard(it, i)).join('')}</div>`
      }
      ${items.length > 0 ? renderPagerBar(s.page, s.data.totalPages || 1, 'srch') : ''}`;
  }

  renderWithChipsScroll(`
    <form class="search-box" id="searchForm">
      <input id="searchInput" class="search-input" type="search" placeholder="${esc(tr('searchPh'))}" value="${esc(s.query)}" />
      <button class="btn-primary" type="submit"><i data-lucide="search"></i> ${tr('searchBtn')}</button>
    </form>
    <div class="chips">${chipsHtml}</div>
    ${body}`);

  refreshIcons();

  document.getElementById('searchForm').onsubmit = (e) => {
    e.preventDefault();
    state.search.query = document.getElementById('searchInput').value;
    runSearch(1);
  };
  appEl.querySelectorAll('[data-src]').forEach((b) => {
    b.onclick = () => {
      haptic('light');
      state.search.source = b.dataset.src;
      if (state.search.query.trim().length >= 2) runSearch(1);
      else renderSearch(false);
    };
  });
  appEl.querySelectorAll('[data-sample]').forEach((b) => {
    b.onclick = () => {
      state.search.query = b.dataset.sample;
      runSearch(1);
    };
  });
  const pdfToggle = document.getElementById('pdfToggle');
  if (pdfToggle) {
    pdfToggle.onclick = () => {
      state.search.pdfOnly = !state.search.pdfOnly;
      runSearch(1);
    };
  }
  bindPagerBar('srch', s.page, (p) => runSearch(p), () => runSearch(1));
  if (s.data?.itemsOnPage) bindBookSendButtons(s.data.itemsOnPage);
}

// ---------------- TAB 2: SCHOOL TEXTBOOKS (1-11) ----------------
async function loadSchool(grade = state.school.grade, page = 1) {
  const mySeq = ++reqSeq;
  state.school.grade = grade;
  state.school.page = page;
  renderSchool(true);
  try {
    const res = await callApi('browse', { section: 'school', key: grade, page, limit: state.limit });
    if (mySeq !== reqSeq || state.tab !== 'school') return;
    state.school.data = res;
  } catch (e) {
    if (mySeq !== reqSeq || state.tab !== 'school') return;
    showToast(e.message);
  }
  renderSchool(false);
}

function renderSchool(loading = false) {
  const sc = state.school;
  const grades = Array.from({ length: 11 }, (_, i) => i + 1)
    .map((g) => `<button class="grade-btn ${sc.grade === g ? 'active' : ''}" data-grade="${g}">${g}${tr('gradeSuffix')}</button>`)
    .join('');

  const items = sc.data?.items || [];
  const unit = tr('itemsUnit') ? ` ${tr('itemsUnit')}` : '';
  appEl.innerHTML = `
    <div class="grade-grid">${grades}</div>
    ${
      loading
        ? `<div class="loader"><div class="spinner"></div>${tr('schoolLoading')}</div>`
        : `<div class="section-meta"><span>${tr('schoolTitle', { g: sc.grade })} <b>${sc.data?.total || 0}</b>${unit}</span><span>${tr('pageOf', { p: sc.page, t: sc.data?.totalPages || 1 })}</span></div>
           <div class="card-list">${items.map((it, i) => renderBookCard(it, i)).join('')}</div>
           ${renderPagerBar(sc.page, sc.data?.totalPages || 1, 'sch')}`
    }`;

  refreshIcons();

  appEl.querySelectorAll('[data-grade]').forEach((b) => {
    b.onclick = () => { haptic('light'); loadSchool(Number(b.dataset.grade), 1); };
  });
  bindPagerBar('sch', sc.page, (p) => loadSchool(sc.grade, p), () => loadSchool(sc.grade, 1));
  if (items.length) bindBookSendButtons(items);
}

// ---------------- TAB 3: AUDIOBOOKS (8,311 MP3) ----------------
async function loadAudio(mode = state.audio.mode, key = state.audio.key, page = 1) {
  const mySeq = ++reqSeq;
  state.audio.mode = mode;
  state.audio.key = key;
  state.audio.page = page;
  renderAudio(true);
  try {
    const res = await callApi('browse', { section: 'audio', mode, key, page, limit: state.limit });
    if (mySeq !== reqSeq || state.tab !== 'audio') return;
    state.audio.data = res;
  } catch (e) {
    if (mySeq !== reqSeq || state.tab !== 'audio') return;
    showToast(e.message);
  }
  renderAudio(false);
}

function renderAudio(loading = false) {
  const a = state.audio;
  const items = a.data?.items || [];
  const modes = [
    { m: 'downloads', k: '', i: 'download', l: tr('modeDownloads') },
    { m: 'popular', k: '', i: 'flame', l: tr('modePopular') },
    { m: 'best', k: '', i: 'star', l: tr('modeBest') },
    { m: 'recent', k: '', i: 'sparkles', l: tr('modeRecent') },
    { m: 'lang', k: 'uz', i: 'languages', l: tr('modeUz') },
    { m: 'lang', k: 'ru', i: 'languages', l: tr('modeRu') },
  ];

  renderWithChipsScroll(`
    <form class="search-box" id="audioForm">
      <input id="audioInput" class="search-input" type="search" placeholder="${esc(tr('audioPh'))}" value="${esc(a.query)}" />
      <button class="btn-primary" type="submit"><i data-lucide="search"></i> ${tr('searchBtn')}</button>
    </form>
    <div class="chips">
      ${modes
        .map(
          (x) =>
            `<button class="chip ${a.mode === x.m && String(a.key) === x.k ? 'active' : ''}" data-am="${x.m}" data-ak="${x.k}"><i data-lucide="${x.i}"></i> ${x.l}</button>`
        )
        .join('')}
    </div>
    ${
      loading
        ? `<div class="loader"><div class="spinner"></div>${tr('audioLoading')}</div>`
        : `<div class="section-meta"><span>${tr('audioTotal', { n: (a.data?.total || 0).toLocaleString('en-US') })}</span><span>${tr('pageOf', { p: a.page, t: a.data?.totalPages || 1 })}</span></div>
           <div class="card-list">
             ${items
               .map(
                 (b, i) => `
               <div class="card card-clickable ${state.audio.current && String(state.audio.current.id) === String(b.id) ? 'is-playing' : ''}" data-audio-id="${b.id}" data-open-audio="${i}">
                 <div class="cassette-wrap">
                   <div class="cassette">
                     <div class="cassette-label ${b.img ? '' : `book-cloth-${i % 4}`}">
                       ${b.img ? `<img src="${esc(b.img)}" loading="lazy" alt="" onerror="this.parentElement.classList.add('book-cloth-${i % 4}');this.remove()" />` : ''}
                       <div class="cassette-window">
                         <span class="cassette-reel"></span>
                         <span class="cassette-reel"></span>
                       </div>
                     </div>
                     <div class="cassette-bridge"></div>
                   </div>
                 </div>
                 <div class="card-body">
                   <div class="card-title">${esc(b.t)}</div>
                   <div class="card-sub">${esc([b.a, b.c, b.d].filter(Boolean).join(' · '))}</div>
                   <div class="card-actions">
                     <button class="btn-sm" data-play-audio="${i}"><i data-lucide="play"></i> ${tr('listen')}</button>
                     <button class="btn-sm btn-ghost" data-send-audio="${i}"><i data-lucide="send"></i> ${tr('toChat')}</button>
                   </div>
                 </div>
               </div>`
               )
               .join('')}
           </div>
           ${renderPagerBar(a.page, a.data?.totalPages || 1, 'aud')}`
    }`);

  refreshIcons();

  document.getElementById('audioForm').onsubmit = (e) => {
    e.preventDefault();
    const q = document.getElementById('audioInput').value.trim();
    state.audio.query = q;
    if (q.length >= 2) loadAudio('search', q, 1);
    else loadAudio('downloads', '', 1);
  };
  appEl.querySelectorAll('[data-am]').forEach((b) => {
    b.onclick = () => { haptic('light'); loadAudio(b.dataset.am, b.dataset.ak, 1); };
  });
  appEl.querySelectorAll('[data-open-audio]').forEach((card) => {
    card.onclick = (e) => {
      if (e.target.closest('button')) return;
      openAudioPlayer(items[Number(card.dataset.openAudio)]);
    };
  });
  appEl.querySelectorAll('[data-play-audio]').forEach((b) => {
    b.onclick = (e) => { e.stopPropagation(); openAudioPlayer(items[Number(b.dataset.playAudio)]); };
  });
  appEl.querySelectorAll('[data-send-audio]').forEach((b) => {
    b.onclick = (e) => { e.stopPropagation(); sendItemToChat('audio', items[Number(b.dataset.sendAudio)], b); };
  });
  bindPagerBar('aud', a.page, (p) => loadAudio(a.mode, a.key, p), () => loadAudio(a.mode, a.key, 1));
}

// ---------------- TAB 4: TOP & 112 OTM & JOURNALS ----------------
async function loadTop(view = state.top.view, mode = state.top.mode, uniId = null, page = 1) {
  const mySeq = ++reqSeq;
  state.top.view = view;
  state.top.mode = mode;
  state.top.uniId = uniId;
  state.top.page = page;
  renderTop(true);
  try {
    const res = await callApi('browse', {
      section: view,
      mode,
      key: uniId || undefined,
      page,
      limit: state.limit,
    });
    if (mySeq !== reqSeq || state.tab !== 'top') return;
    state.top.data = res;
  } catch (e) {
    if (mySeq !== reqSeq || state.tab !== 'top') return;
    showToast(e.message);
  }
  renderTop(false);
}

function renderTop(loading = false) {
  const t = state.top;
  const chips = [
    { v: 'top', m: 'downloads', i: 'flame', l: tr('modeDownloads') },
    { v: 'top', m: 'views', i: 'eye', l: tr('topViews') },
    { v: 'top', m: 'new', i: 'sparkles', l: tr('topNew') },
    { v: 'otm', m: '', i: 'building-2', l: tr('topOtm') },
    { v: 'jurnal', m: '', i: 'book-copy', l: tr('topJournals') },
  ];

  let listHtml = '';
  const items = t.data?.items || [];
  if (loading) {
    listHtml = `<div class="loader"><div class="spinner"></div>${tr('loading')}</div>`;
  } else if (t.data?.kind === 'otm') {
    listHtml = `<div class="card-list">${items
      .map(
        (u) => `
      <div class="card">
        <div class="cover"><i data-lucide="building-2"></i></div>
        <div class="card-body">
          <div class="card-title">${esc(u.fullName || u.name)}</div>
          <div class="card-sub">${esc(u.region || tr('uzbekistan'))}</div>
          <div class="card-actions"><button class="btn-sm" data-uni="${u.id}"><i data-lucide="book-open"></i> ${tr('viewBooks')}</button></div>
        </div>
      </div>`
      )
      .join('')}</div>`;
  } else if (t.data?.kind === 'jurnal') {
    listHtml = `<div class="card-list">${items
      .map(
        (j) => `
      <div class="card">
        <div class="cover"><i data-lucide="book-copy"></i></div>
        <div class="card-body">
          <div class="card-title">${esc(j.name)}</div>
          <div class="card-sub">${esc([j.uni, j.field].filter(Boolean).join(' · '))}</div>
          <div class="card-actions"><a class="btn-sm" href="${esc(j.url)}" target="_blank"><i data-lucide="external-link"></i> ${tr('openJournal')}</a></div>
        </div>
      </div>`
      )
      .join('')}</div>`;
  } else {
    listHtml = `
      ${t.uniId ? `<div style="margin-bottom:10px"><button class="chip" id="backOtm"><i data-lucide="arrow-left"></i> ${tr('allOtm')}</button></div>` : ''}
      <div class="card-list">${items.map((it, i) => renderBookCard(it, i)).join('')}</div>`;
  }

  renderWithChipsScroll(`
    <div class="chips">
      ${chips
        .map(
          (c) =>
            `<button class="chip ${t.view === c.v && (!c.m || t.mode === c.m) ? 'active' : ''}" data-tv="${c.v}" data-tm="${c.m}"><i data-lucide="${c.i}"></i> ${c.l}</button>`
        )
        .join('')}
    </div>
    ${!loading ? `<div class="section-meta"><span>${tr('total')} <b>${(t.data?.total || 0).toLocaleString('en-US')}</b></span><span>${tr('pageOf', { p: t.page, t: t.data?.totalPages || 1 })}</span></div>` : ''}
    ${listHtml}
    ${!loading ? renderPagerBar(t.page, t.data?.totalPages || 1, 'top') : ''}`);

  refreshIcons();

  appEl.querySelectorAll('[data-tv]').forEach((b) => {
    b.onclick = () => { haptic('light'); loadTop(b.dataset.tv, b.dataset.tm || 'downloads', null, 1); };
  });
  appEl.querySelectorAll('[data-uni]').forEach((b) => {
    b.onclick = () => { haptic('light'); loadTop('otm', '', Number(b.dataset.uni), 1); };
  });
  const backOtm = document.getElementById('backOtm');
  if (backOtm) backOtm.onclick = () => loadTop('otm', '', null, 1);
  bindPagerBar('top', t.page, (p) => loadTop(t.view, t.mode, t.uniId, p), () => loadTop(t.view, t.mode, t.uniId, 1));
  if (t.data?.kind === 'books') bindBookSendButtons(items);
}

// ---------------- TAB 5: ELSEVIER SCOPUS ----------------
async function loadScopus(query = state.scopus.query, page = 1) {
  const mySeq = ++reqSeq;
  state.scopus.query = query;
  state.scopus.page = page;
  renderScopus(true);
  try {
    const res = await callApi('browse', { section: 'scopus', key: query, page, limit: state.limit });
    if (mySeq !== reqSeq || state.tab !== 'scopus') return;
    state.scopus.data = res;
  } catch (e) {
    if (mySeq !== reqSeq || state.tab !== 'scopus') return;
    showToast(e.message);
  }
  renderScopus(false);
}

function renderScopus(loading = false) {
  const sc = state.scopus;
  const items = sc.data?.items || [];
  appEl.innerHTML = `
    <form class="search-box" id="scopusForm">
      <input id="scopusInput" class="search-input" type="search" placeholder="${esc(tr('scopusPh'))}" value="${esc(sc.query)}" />
      <button class="btn-primary" type="submit"><i data-lucide="search"></i> ${tr('searchBtn')}</button>
    </form>
    ${
      loading
        ? `<div class="loader"><div class="spinner"></div>${tr('scopusLoading')}</div>`
        : `<div class="section-meta"><span>${tr('scopusTotal', { n: (sc.data?.total || 0).toLocaleString('en-US') })}</span><span>${tr('pageOf', { p: sc.page, t: sc.data?.totalPages || 1 })}</span></div>
           <div class="card-list">
             ${items
               .map(
                 (it) => `
               <div class="card">
                 <div class="cover"><i data-lucide="microscope"></i></div>
                 <div class="card-body">
                   <div class="card-title">${esc(it.title)}</div>
                   <div class="card-sub">${esc([it.author, it.journal, it.year].filter(Boolean).join(' · '))}</div>
                   <div class="card-tags">
                     ${it.citedBy > 0 ? `<span class="tag"><i data-lucide="quote"></i> ${it.citedBy} ${tr('citations')}</span>` : ''}
                     ${it.doi ? `<span class="tag tag-muted">DOI</span>` : ''}
                   </div>
                   <div class="card-actions">
                     ${it.scopusUrl ? `<a class="btn-sm" href="${esc(it.scopusUrl)}" target="_blank"><i data-lucide="external-link"></i> Scopus</a>` : ''}
                     ${it.doi ? `<a class="btn-sm btn-ghost" href="https://doi.org/${esc(it.doi)}" target="_blank"><i data-lucide="link"></i> DOI</a>` : ''}
                   </div>
                 </div>
               </div>`
               )
               .join('')}
           </div>
           ${renderPagerBar(sc.page, sc.data?.totalPages || 1, 'scp')}`
    }`;

  refreshIcons();

  document.getElementById('scopusForm').onsubmit = (e) => {
    e.preventDefault();
    const q = document.getElementById('scopusInput').value.trim();
    if (q.length >= 2) loadScopus(q, 1);
  };
  bindPagerBar('scp', sc.page, (p) => loadScopus(sc.query, p), () => loadScopus(sc.query, 1));
}

// ---------------- NAVIGATION ----------------
const TAB_ORDER = ['search', 'school', 'audio', 'top', 'scopus'];
const tabMorphPill = document.getElementById('tabMorphPill');

function moveTabPill(tab) {
  const idx = Math.max(0, TAB_ORDER.indexOf(tab));
  if (tabMorphPill) tabMorphPill.style.transform = `translateX(${idx * 100}%)`;
}

function switchTab(tab) {
  if (state.tab === tab) return;
  haptic('light');
  state.tab = tab;
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  moveTabPill(tab);
  window.scrollTo({ top: 0, behavior: 'smooth' });
  runMorph('content', () => {
    if (tab === 'search') renderSearch(false);
    else if (tab === 'school') {
      if (!state.school.data) loadSchool(9, 1);
      else renderSchool(false);
    } else if (tab === 'audio') {
      if (!state.audio.data) loadAudio('downloads', '', 1);
      else renderAudio(false);
    } else if (tab === 'top') {
      if (!state.top.data) loadTop('top', 'downloads', null, 1);
      else renderTop(false);
    } else if (tab === 'scopus') {
      if (!state.scopus.data) loadScopus(state.scopus.query, 1);
      else renderScopus(false);
    }
  });
}

document.querySelectorAll('.tab').forEach((b) => {
  b.onclick = () => switchTab(b.dataset.tab);
});

applyLang(activeLang, false, false);
moveTabPill(state.tab);
refreshIcons();
renderSearch(false);
