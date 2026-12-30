# AGENTS.md — Library.uz Arxitekturaviy Mundarijasi va AI Agentlar Yo'riqnomasi

> Ushbu hujjat sun'iy intellekt agentlari (Antigravity, Claude, Cursor, Devin va h.k.) hamda kelgusi dasturchilar uchun loyihaning to'liq arxitektura xaritasi, fayllar mundarijasi, ichki yordamchi funksiyalar bog'liqligi va operatsion qoidalarini belgilaydi.

---

## 1. Loyiha haqida va Asosiy Qoidalar (Invariants)

- **Loyiha nomi:** `library.uz`
- **Joriy talqin (Version):** `0.0.1` *(Foydalanuvchi ruxsatisiz versiyani o'zgartirish qat'iyan taqiqlanadi)*
- **Mualliflik belgisi (Attribution):** `"Created by Antigravity & Q.S@RDOR"`
- **Asosiy vazifasi:** O'zbekistonning barcha asosiy elektron kutubxona tizimlari (1M+ kitob, maktab darsligi, ilmiy dissertatsiya va davriy matbuot) bo'yicha federativ qidiruv, avtomatik transliteratsiya (Kirill/Lotin), duplikatlarni tozalash, parallel yuklab olish, Telegram bot (@kutubxona_uz_app) hamda LLMlar uchun Code Mode CLI'ni taqdim etish.
- **Ochiq kod va Litsenziya:** Repozitoriya **PUBLIC** holatda (MIT License). Maxfiy kalitlar, shaxsiy IDlar yoki lokal yo'llar kodga kiritilishi qat'iyan taqiqlanadi.
- **Nol Tashqi Bog'liqlik (Zero-Dependency Mandate):** `library.py` faqatgina Python 3.8+ standart kutubxonasi (`urllib`, `socket`, `ssl`, `sqlite3`, `threading`, `json`, `argparse`) asosida ishlaydi. Hech qanday `pip install requests` yoki `aiohttp` qo'shilmasligi shart.
- **Uchala Platformada Barqarorlik:** Windows 10/11, Linux (Debian/Ubuntu/CentOS) va Android Termux muhitlarida bir xil ishonch bilan ishlashi shart.

---

## 2. Milliy Manbalar va Serverlar Xaritasi (Upstream Matrix)

| Manba | Xost (Host) | Asosiy Vazifasi | Texnik Xususiyati / Quirks |
|---|---|---|---|
| **UniLibrary** | `api.unilibrary.uz` | 112 ta OTM tarmog'i (689k+ kitob, 2,130 jurnal, 5.2M Scopus) | `Origin: https://unilibrary.uz` va `Referer` talab qiladi. HTTP 206 Range qo'llab-quvvatlaydi. |
| **ZiyoNET** | `api.ziyonet.uz` / `library.ziyonet.uz` | Milliy ta'lim portali (138k+ resurs) | API JSON qaytaradi (`/api/uz/library`), kitob sahifasida `__NEXT_DATA__` ichida to'liq PDF havolasi bo'ladi. |
| **Kitob.uz** | `kitob.uzedu.uz` / `kitob.uz` | 1-11 sinf maktab darsliklari (478 ta) | `kitob_catalog.json` orqali 0 ms oflayn qidiruv. |
| **Dissertatsiya** | `diss.natlib.uz` | OAK va Milliy kutubxona dissertatsiyalari (51k+) | `/api/query` (POST) qidiruv. Yuklab olish uchun `/api/download` (403 xato) EMAS, **/api/read?id=...** ochiq PDF oqimidan foydalaniladi. |
| **QR NatLib** | `qr.natlib.uz` | Milliy kutubxona ochiq elektron fondi (244 yo'nalish) | `/book/search?q=...` orqali qidiriladi, fayllar `/file/get/...pdf?id=...` orqali olinadi. |
| **Press NatLib** | `press.natlib.uz` | 127k+ davriy matbuot (gazeta/jurnallar) | `/uz/editions?sch=...` (Kirill indeks) orqali qidiriladi, fayllar `/download.php?id=...` orqali olinadi. |
| **ZiyoNET Audio** | `api.ziyonet.uz/api/uz/audio` | 8,311 ta MP3 audiokitob | `/audio?show=...` va `/audio/language/{uz\|ru\|en}`. To'g'ridan-to'g'ri HTTP 206 MP3 oqimi `HEAD /audio/stream/{id}` orqali aniqlanadi. |
| **Telegram Serverless** | `@tgcloud/bot` (`Libraryuz_app/`) | Bot Webhook + Mini App + SQLite/KV | 3 soniyalik wall-timer, 64 KB `/api/` javob limiti; og'ir operatsiyalar `tasks/` navbatida ishlaydi. |

---

## 3. Repozitoriya Fayllar Strukturasi (File Tree)

```
kutubxona.uz/
├── AGENTS.md                  # AI Agentlar va arxitektura yo'riqnomasi (USHBU HUJJAT)
├── README.md                  # Foydalanuvchilar va dasturchilar uchun bosh qo'llanma
├── LICENSE                    # MIT litsenziya
├── pyproject.toml             # PEP 621 / setuptools paketi metama'lumotlari
├── .github/workflows/ci.yml   # Avtomatik CI (stress test + CLI + wheel tekshiruvi)
├── cli/                       # YAGONA LOKAL YADRO (CLI, TUI, yuklagich, kesh, Code Mode --toon)
│   ├── library.py             # Asosiy Python CLI/TUI dvigateli (0 deps)
│   ├── unilibrary.py          # Eski nom bilan moslik forwarderi
│   ├── harvester.py           # Katalog yig'uvchi va dublikat auditori
│   └── kitob_catalog.json     # 478 ta maktab darsligining 0-ms oflayn JSON indeksi
│   ├── run.ps1 / run.sh       # 1-qatorli Windows / Linux / Termux o'rnatuvchilar
│   ├── install.sh             # Linux va Termux uchun lokal o'rnatish skripti
│   └── library.cmd / unilibrary.cmd # Windows CMD/PowerShell chaqiruvchi forwarderlari
├── docs/                      # Ko'p tilli hujjatlar va maxfiylik
│   ├── README.en.md           # Inglizcha qo'llanma
│   ├── README.ru.md           # Ruscha qo'llanma
│   └── PRIVACY.md             # Nol-telemetriya va shaxsiy ma'lumotlar xavfsizligi doktrinasi
├── tests/                     # Avtomatik stress va barqarorlik testlari
│   └── stress_test_suite.py
└── Libraryuz_app/             # Telegram Serverless Bot va Mini App (@kutubxona_uz_app)
    ├── package.json           # @tgcloud/cli
    ├── tgcloud.jsonc          # Telegram Serverless va static miniapp konfiguratsiyasi
    ├── miniapp/               # 3D kitob javoni, Oxford/Qog'oz/Telegram mavzulari, Plyr MP3, PDF.js+StPageFlip
    └── tgcloud/
        ├── schema.js          # SQLite jadval sxemasi (users, logs, query_stats)
        ├── handlers/          # message.js, callback_query.js, inline_query.js
        ├── endpoints/         # search.js, browse.js, sendToChat.js, audioUrl.js, pdfChunk.js
        ├── tasks/             # fetchProvider.js, deliverBook.js, deliverAudio.js, fetchScopus.js, refreshUsers.js
        └── lib/               # nlp.js, providers.js, audio.js, audio_catalog.js, storage.js, ui.js, kitob_catalog.js
```

---

## 4. `library.py` Ichki Anatomiyasi (Aniq Qatorlar va Yordamchilar Mundarijasi)

`library.py` (3900+ qator) 14 ta asosiy mustaqil blokdan iborat:

### 1-blok: Tizim, Platforma va Muhit Diagnostikasi (L118 - L315)
- **`detect_platform_details()` (L118):** Operatsion tizim (Windows, Termux, Linux, macOS), Python versiyasi, saqlash ruxsatlari va UTF-8/VT100 qo'llab-quvvatlashini tekshiradi.
- **`get_config_dir()` / `get_config_path()` (L235 - L250):** `~/.library/` jildini yaratadi va boshqaradi.
- **`run_doctor()` (L273):** `--doctor` buyrug'i. Tizim holati, disk ruxsatlari, kesh bazasi va Termux API holatini tekshirib, xulosa beradi.

### 2-blok: Resilient Tarmoq va SSL Xavfsizligi (L316 - L368)
- **`DEFAULT_HEADERS` (L316):** Standart brauzer User-Agent va JSON qabul qilish sarlavhalari.
- **`get_domain_headers(url, is_download)` (L323):** Har bir O'zbekiston milliy serveri uchun mos `Origin` va `Referer` yaratadi (CORS va anti-hotlink himoyasi).
- **`open_url_resilient(req, timeout)` (L349):** Milliy `.uz` sertifikatlari (Milliy sertifikatlash markazi) zanjirida uzilish bo'lsa, avtomatik `UNVERIFIED_SSL_CTX` ga tushib, so'rovni xatosiz bajaradi.

### 3-blok: Orqa Fondagi Telemetriya va Avariya Qaydnomasi (L369 - L551)
- **`TelemetryManager` & `GLOBAL_TELEMETRY` (L369):** Foydalanuvchini to'xtatib qo'ymaydigan (daemon thread) va PII-siz (anonim) nosozliklarni Cloudflare Edge shlyuziga yuboruvchi mexanizm.

### 4-blok: Matn Normalizatsiyasi, Transliteratsiya va Noaniq Qidiruv (L552 - L806)
- **`latin_to_cyrillic(text)` / `cyrillic_to_latin(text)` (L552, L575):** O'zbek tilining o'ziga xos harflarini (`o'`, `g'`, `sh`, `ch`, `ya`, `yu`, `yo`) hisobga oluvchi mukammal konvertor.
- **`extract_subject_and_class(query)` (L635):** Qidiruvdan sinf raqami va fanni ajratadi (masalan: *"fizika 9-sinf"* -> `("fizika", 9)`).
- **`expand_query(query)` (L646):** Kirill/Lotin variantlari, Levinshteyn masofasi bo'yicha imlo xatolarini tuzatuvchi nomzodlar ro'yxatini shakllantiradi.
- **`levenshtein_distance(s1, s2)` (L748):** Matnlar orasidagi tahririy masofani aniqlaydi.

### 5-blok: 4-Faktorli Duplikatlarni Tozalash Dvigateli (L807 - L915)
- **`BookDeduplicator` (L807):** Bir xil kitob bir nechta OTMlar tomonidan turli nomlar bilan yuklanganda, ularni `(normal_title_slug, author_slug, year, page_count)` xesh kodi orqali birlashtiradi va takrorlanishning oldini oladi.

### 6-blok: Fayl Butunligi va ISO Standartlari (L916 - L963)
- **`verify_file_integrity(file_path, expected_size)` (L916):** Yuklab olingan faylning buzilmaganligini tekshiradi. ISO 32000-1 bo'yicha dastlabki 1024 bayt ichidan `%PDF` signaturasini izlaydi, serverning HTML xato sahifalari (403/502) yuklanib qolishini rad etadi.

### 7-blok: Mahalliy SQLite Kesh Menejeri (L1074 - L1179)
- **`SQLiteCacheManager` (L1074):** `~/.library/cache.db` faylida API javoblari va qidiruv natijalarini TTL (amal qilish muddati) bilan saqlaydi. Eski `~/.unilibrary/` va `~/.library_cache/` bazalarini avtomatik migratsiya qiladi.

### 8-blok: Ko'p Serverli Jonli Diagnostika (L1180 - L1337)
- **`run_network_diagnostic(host, port)` (L1180):** `--ping` yoki `:ping` buyrug'i. 7 ta serverni bir vaqtning o'zida tekshirib, status jadvalini chiqaradi hamda UniLibrary uchun chuqurlashtirilgan DNS, TCP SYN-ACK, TLSv1.3 va HTTP 206 CDN testlarini bajaradi.

### 9-blok: Milliy Kutubxona API Mijozlari (L1338 - L2323)
- **`UniLibraryClient` (L1338):** 111 ta OTM bazasi bilan aloqa qiladi. `search_books`, `iterate_search_resources`, `get_resource_details`, `get_statistics`, `resolve_download_url`.
- **`NatLibClient` (L1576):** `qr.natlib.uz` ochiq fondi mijozi.
- **`ZiyoNetClient` (L1716):** `api.ziyonet.uz` va `library.ziyonet.uz` mijozi. `__NEXT_DATA__` parsing orqali to'liq ma'lumotlarni tortadi.
- **`KitobClient` (L1861):** `kitob_catalog.json` (478 darslik) orqali 0 ms oflayn qidiruv va server oqimlaridan PDF havolalarni ajratuvchi mijoz.
- **`PressNatLibClient` (L2106):** `press.natlib.uz` 134k+ gazeta va jurnallar arxivi mijozi.
- **`DissNatLibClient` (L2211):** `diss.natlib.uz` OAK dissertatsiyalari mijozi. Fayl havolasini `/api/read?id=...` ko'rinishida generatsiya qiladi.

### 10-blok: Parallel va Qayta Tiklanuvchi Yuklagich (L2324 - L2553)
- **`download_file(url, dest_path, expected_size, resume, chunks)` (L2324):**
  1. Mavjud fayl butunligini tekshiradi (`verify_file_integrity`).
  2. Serverdan 1-baytlik Range (`Range: bytes=0-0`) orqali HTTP 206 Range qo'llab-quvvatlashi va fayl hajmini aniqlaydi.
  3. Agar Range bo'lsa va hajm >= 1 MB bo'lsa: 2-8 parallel TCP oqimlari orqali pre-allocated `.part` fayliga parallel yuklaydi.
  4. Agar Range bo'lmasa: Barqaror yagona oqimda (single stream) yuklaydi.

### 11-blok: Federativ Birlashgan Qidiruv Quvuri (L2554 - L2688)
- **`iterate_unified_search(clients, query, source, ...)` (L2554):** `source="all"` bo'lganda, barcha faol mijozlar alohida oqimlarda (`threading.Thread`) parallel ishga tushadi va umumiy navbatga (`queue.Queue`) natijalarni tashlaydi. Bitta manbaning sekinligi butun tizimni to'xtatib qo'ymaydi.

### 12-blok: Interaktiv TUI va Konsol Interfeysi (L2689 - L2980)
- **`_render_results_table(items)` (L2689):** Responsive ekran kengligi boshqaruvi. Termux mobil vertikal rejimida (<80 ustun) 2 qatorli ixcham formatga o'tadi, keng ekranda esa barcha ustunlarni to'liq ochib beradi.
- **`_print_interactive_passport(clients, item)` (L2733):** Kitobning to'liq pasportini ko'rsatadi (`i <raqam>`).
- **`run_interactive_mode(clients, ...)` (L2790):** Foydalanuvchi bilan jonli muloqot qiluvchi TUI terminali (`:s`, `:dir`, `:stats`, `:ping`, `:doctor`, `:clear`, `:q`).

### 13-blok: CLI Argumentlar Tahlili, Code Mode va Entrypoint (L2985 - L3400+)
- **`main()` (L2985):** Buyruqlar qatorini tahlil qiladi (`--search`, `--download`, `--interactive`, `--doctor`, `--ping`, `--toon`, `--json`, `--stats` va h.k.).
- **Code Mode (`--toon` / `--json`):** AI Agentlar uchun 0-overhead bilan token tejamkor TOON formatida ma'lumot uzatish.

---

## 5. `Libraryuz_app/` Anatomiyasi (Telegram Serverless Bot & Mini App)

Loyiha to'liq **Telegram Serverless (`@tgcloud/bot`)** platformasida ishlaydi (`@kutubxona_uz_app`), tashqi server yoki Cloudflare ishlatilmaydi:

- **Asosiy cheklovlar va arxitektura yechimlari:**
  - **3,000 ms wall-timer:** sekin qidiruvlar, Scopus, PDF va MP3 yuborishlar `tgcloud/tasks/` fon navbatida (`fetchProvider`, `deliverBook`, `deliverAudio`, `fetchScopus`, `refreshUsers`) bajariladi.
  - **64 KB `/api/` javob limiti:** Mini App'dagi `endpoints/pdfChunk.js` kichik PDF'lar (`<= 2.2 MB`) uchun `44 KB` (~60 KB JSON) bo'laklarda oqim beradi; katta PDF'lar esa Telegram chat (`sendToChat`) yoki to'g'ridan-to'g'ri havola (`openLink`) orqali ochiladi.
- **Handlerlar (`tgcloud/handlers/`):**
  - `message.js` — `/start`, `/darslik`, `/audio`, `/top`, `/otm`, `/jurnal`, `/press`, `/scopus`, `/admin`, `/update_users` va avtomatik yangilanuvchi `MENU_VERSION = 4` ReplyKeyboard.
  - `callback_query.js` — sahifalash, manba filtrlari (`zt6`, `zt10`, `zt2` va h.k.), kitob/audio/OTM/jurnal tugmalari.
  - `inline_query.js` — istalgan chatda `@kutubxona_uz_app <so'rov>` tezkor qidiruvi.
- **Mini App (`miniapp/` + `tgcloud/endpoints/`):**
  - `index.html`, `styles.css`, `app.js` — 3D qattiq muqovali kitoblar, yog'och javon, 3 xil mavzu (`Oxford`, `Qog'oz`, `Telegram`), Steam uslubidagi `10/20/30/50` sahifa limiti, Lucide SVG ikonkalar, Plyr MP3 pleyeri va `PDF.js + StPageFlip` virtual kitob o'quvchi.
  - `endpoints/` — `search.js`, `browse.js`, `sendToChat.js`, `audioUrl.js` (to'g'ridan-to'g'ri HTTP 206 MP3 URL resolver), `pdfChunk.js`.

---

## 6. Tezkor Ma'lumotnoma: Qayerda Qaysi Yordamchi Joylashgan?

| Agent Vazifasi | Qaysi Faylga Qarash Kerak? | Qaysi Funksiya/Moduldan Foydalanish Kerak? |
|---|---|---|
| **CLI kitob qidirish oqimini o'zgartirish** | `cli/library.py` | `iterate_unified_search(...)` |
| **Yangi milliy kutubxona qo'shish (CLI)** | `cli/library.py` | Yangi `*Client` klassi (`search_books`, `resolve_download_url`) |
| **Fayl yuklab olish va PDF tekshiruvi (CLI)** | `cli/library.py` | `download_file(...)`, `get_domain_headers(...)`, `verify_file_integrity(...)` |
| **Bot va Mini App qidiruv manbalari** | `Libraryuz_app/tgcloud/lib/providers.js` | `executeSearch`, `searchUniLibrary`, `searchScopus`, `getTopUniLibraryBooks` |
| **Audiokitoblar va MP3 oqimi** | `Libraryuz_app/tgcloud/lib/audio.js` / `endpoints/audioUrl.js` | `fetchLiveAudioFeed`, `fetchLiveAudioByLang` |
| **Telegram chatga PDF/MP3 yuborish** | `Libraryuz_app/tgcloud/tasks/deliverBook.js` / `deliverAudio.js` | 3 bosqichli yuklash (`sendDocument` / `sendAudio` / URL fallback) |
| **Mini App interfeysi va mavzular** | `Libraryuz_app/miniapp/app.js` / `styles.css` | `applyLibraryTheme`, `renderBookCard`, `openAudioPlayer`, `openBookReader` |

