<div align="center">
  <img src="../assets/banner-minecraft.svg" alt="Kutubxona — Uzbekistan National Digital Library" width="100%" />

  <p>
    <strong>Telegram Bot, Mini App, and local CLI unifying Uzbekistan's 6 national digital libraries, 8,311 MP3 audiobooks, 112 universities, and 5.2M Scopus papers.</strong>
  </p>

  <p>
    <a href="https://t.me/kutubxona_uz_app"><img src="https://img.shields.io/badge/Telegram_Bot-@kutubxona__uz__app-2C5E44?style=flat-square&logo=telegram&logoColor=white" alt="Telegram Bot" /></a>
    <a href="https://pypi.org/project/kutubxona-uz/"><img src="https://img.shields.io/badge/PyPI-kutubxona--uz-5B4A3F?style=flat-square&logo=pypi&logoColor=white" alt="PyPI" /></a>
    <img src="https://img.shields.io/badge/Python_3.8+-Zero_Deps-8F6236?style=flat-square&logo=python&logoColor=white" alt="Python 3.8+" />
    <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-3B2514?style=flat-square" alt="MIT License" /></a>
  </p>

  <p>
    <a href="../README.md">O'zbekcha</a> · <b>English</b> · <a href="README.ru.md">Русский</a>
  </p>
</div>

---

## Telegram Bot & Mini App

Use immediately with zero installation: **[@kutubxona_uz_app](https://t.me/kutubxona_uz_app)**

- **Commands:** `/start`, `/darslik`, `/audio`, `/top`, `/otm`, `/jurnal`, `/press`, `/scopus`
- **Inline mode:** type `@kutubxona_uz_app Fizika` in any Telegram chat to share books
- **Smart search:** Cyrillic ↔ Latin transliteration, typo tolerance (`fizka` → `fizika`), and Uzbek morphological stemming
- **Mini App:** 3D bookshelf interface, 3 live themes (**Oxford**, **Qog'oz**, **Telegram**), `10 / 20 / 30 / 50` per-page selector, 8,311 MP3 audiobook player, and built-in virtual PDF reader for compact textbooks
- **Architecture:** runs purely on **Telegram Serverless (`@tgcloud/bot`)** in `Libraryuz_app/` with zero external servers

---

## Supported Libraries

| Source | Portal | Coverage |
|---|---|---|
| `unilib` | **[UniLibrary.uz](https://unilibrary.uz)** | 689,796+ books & textbooks · 112 universities · 2,130 journals · 5.2M Scopus |
| `ziyonet` | **[ZiyoNET.uz](https://library.ziyonet.uz)** | 138,391+ student & academic resources (coursework, theses, papers) |
| `audio` | **[ZiyoNET Audio](https://audio.ziyonet.uz)** | 8,311 MP3 audiobooks (Uzbek, Russian, English) |
| `press` | **[Press NatLib](https://press.natlib.uz)** | 127,880+ newspaper & magazine issues |
| `diss` | **[Diss.natlib.uz](https://diss.natlib.uz)** | 51,010+ dissertations and public abstracts |
| `kitob` | **[Kitob.uz](https://kitob.uzedu.uz)** | Grades 1–11 official school textbooks |
| `natlib` | **[QR NatLib](https://qr.natlib.uz)** | National Library open digital collection across 244 subjects |

---

## Local CLI & AI Code Mode

Pure Python 3.8+ (zero external dependencies) for Windows, Linux, macOS, and Android Termux.

```bash
pip install kutubxona-uz
kutubxona
```

### Common Commands

```bash
kutubxona -s "Alisher Navoiy"                     # Search across all libraries
kutubxona -s "Fizika 9-sinf" --source kitob       # Search school textbooks
kutubxona --scopus "machine learning"             # Search Elsevier Scopus
kutubxona --id 288 --source kitob --chunks 4      # 4-thread parallel PDF download
kutubxona -q "algoritmlar" --toon                 # Token-efficient TOON output for AI agents
kutubxona -q "economics" --limit 5 --json         # JSON output for scripts
```

---

## Self-Hosting the Bot

```bash
git clone https://github.com/qsardor/kutubxona.uz.git
cd kutubxona.uz/Libraryuz_app
npm install
npx tgcloud login
npx tgcloud push
```

---

## Note & Documentation

**Kutubxona** aggregates public educational library portals for research and study without hosting copyrighted files. Portal owners can request removal or integration anytime via [GitHub Issues](https://github.com/qsardor/kutubxona.uz/issues).

- Architecture guide: **[AGENTS.md](../AGENTS.md)**
- Privacy policy: **[PRIVACY.md](PRIVACY.md)**
- License: **[LICENSE](../LICENSE)** (MIT)
