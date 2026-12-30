<div align="center">
  <img src="assets/banner-minecraft.svg" alt="Kutubxona — O'zbekiston Milliy Elektron Kutubxonasi" width="100%" />

  <p>
    <strong>O'zbekistonning 6 ta milliy elektron kutubxonasi, 8,311 ta MP3 audiokitob, 112 ta OTM fondi va 5.2M Scopus maqolalarini birlashtiruvchi Telegram Bot, Mini App va lokal CLI.</strong>
  </p>

  <p>
    <a href="https://t.me/kutubxona_uz_app"><img src="https://img.shields.io/badge/Telegram_Bot-@kutubxona__uz__app-2C5E44?style=flat-square&logo=telegram&logoColor=white" alt="Telegram Bot" /></a>
    <a href="https://pypi.org/project/kutubxona-uz/"><img src="https://img.shields.io/badge/PyPI-kutubxona--uz-5B4A3F?style=flat-square&logo=pypi&logoColor=white" alt="PyPI" /></a>
    <img src="https://img.shields.io/badge/Python_3.8+-Zero_Deps-8F6236?style=flat-square&logo=python&logoColor=white" alt="Python 3.8+" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-3B2514?style=flat-square" alt="MIT License" /></a>
  </p>

  <p>
    <b>O'zbekcha</b> · <a href="docs/README.en.md">English</a> · <a href="docs/README.ru.md">Русский</a>
  </p>
</div>

---

## Telegram Bot va Mini App

Hech narsa o'rnatmasdan ishlatish: **[@kutubxona_uz_app](https://t.me/kutubxona_uz_app)**

- **Buyruqlar:** `/start`, `/darslik`, `/audio`, `/top`, `/otm`, `/jurnal`, `/press`, `/scopus`
- **Inline rejim:** istalgan chatda `@kutubxona_uz_app Fizika` deb yozib kitob ulashish
- **Aqlli qidiruv:** Kirill ↔ Lotin transliteratsiya, imlo xatolarini tuzatish (`fizka` → `fizika`) va so'z qo'shimchalarini ajratish
- **Mini App:** 3D kitob javoni interfeysi, 3 xil mavzu (**Oxford**, **Qog'oz**, **Telegram**), `10 / 20 / 30 / 50` sahifa limiti, 8,311 MP3 audiokitob pleyeri va kichik darsliklar uchun ichki PDF o'quvchi
- **Arxitektura:** to'liq **Telegram Serverless (`@tgcloud/bot`)** asosida (`Libraryuz_app`), tashqi server talab qilmaydi

---

## Kutubxona fondi

| Manba | Portal | Qamrovi |
|---|---|---|
| `unilib` | **[UniLibrary.uz](https://unilibrary.uz)** | 689,796+ kitob va darslik · 112 OTM · 2,130 jurnal · 5.2M Scopus |
| `ziyonet` | **[ZiyoNET.uz](https://library.ziyonet.uz)** | 138,391+ resurs (kurs ishi, diplom ishi, referat, ma'ruza matni) |
| `audio` | **[ZiyoNET Audio](https://audio.ziyonet.uz)** | 8,311 MP3 audiokitob (o'zbek, rus, ingliz) |
| `press` | **[Press NatLib](https://press.natlib.uz)** | 127,880+ gazeta va jurnal sonlari |
| `diss` | **[Diss.natlib.uz](https://diss.natlib.uz)** | 51,010+ dissertatsiya va ochiq avtoreferatlar |
| `kitob` | **[Kitob.uz](https://kitob.uzedu.uz)** | 1–11 sinf rasmiy maktab darsliklari |
| `natlib` | **[QR NatLib](https://qr.natlib.uz)** | Milliy kutubxona 244 yo'nalishdagi ochiq fondi |

---

## Lokal CLI va AI Code Mode

Pure Python 3.8+ (tashqi kutubxonasiz) — Windows, Linux, macOS va Android Termux'da ishlaydi.

```bash
pip install kutubxona-uz
kutubxona
```

### Asosiy buyruqlar

```bash
kutubxona -s "Alisher Navoiy"                     # Barcha bazalardan qidirish
kutubxona -s "Fizika 9-sinf" --source kitob       # Maktab darsliklaridan qidirish
kutubxona --scopus "machine learning"             # Elsevier Scopus qidiruvi
kutubxona --id 288 --source kitob --chunks 4      # 4 oqimda tezkor PDF yuklash
kutubxona -q "algoritmlar" --toon                 # AI agentlar uchun ixcham TOON formati
kutubxona -q "iqtisodiyot" --limit 5 --json       # Skriptlar uchun JSON formati
```

<details>
<summary><strong>Barcha CLI parametrlari</strong></summary>

| Flag | Qisqa | Tavsif |
|---|---|---|
| `--interactive` | `-i` | Interaktiv TUI rejimi |
| `--source <nomi>` | | `all`, `unilib`, `ziyonet`, `kitob`, `diss`, `natlib`, `press` |
| `--search <so'z>` | `-s` | Kitob nomi bo'yicha qidirish |
| `--author <ism>` | `-a` | Muallif bo'yicha qidirish |
| `--scopus <mavzu>` | | Scopus ilmiy maqolalar qidiruvi |
| `--list-unis` / `--uni <id>` | `-l` / `-u` | 112 ta OTM ro'yxati va universitet katalogi |
| `--id <id>` / `--info <id>` | | Faylni yuklash yoki pasportini ko'rish |
| `--toon` / `--json` | | AI agentlar va skriptlar uchun tuzilmali chiqish |
| `--chunks <son>` | | Parallel yuklash oqimlari (default: `4`) |
| `--cache-stats` / `--clear-cache` | | Lokal SQLite keshni boshqarish |
| `--doctor` / `--ping` | | Tizim va serverlar diagnostikasi |

</details>

---

## Botni o'zingizda joylashtirish

```bash
git clone https://github.com/qsardor/kutubxona.uz.git
cd kutubxona.uz/Libraryuz_app
npm install
npx tgcloud login
npx tgcloud push
```

---

## Eslatma va hujjatlar

**Kutubxona** ta'lim va ilmiy izlanishlar uchun ochiq elektron kutubxona manbalarini birlashtiradi va fayllarni o'zida saqlamaydi. Portal egalari [GitHub Issues](https://github.com/qsardor/kutubxona.uz/issues) orqali murojaat qilsa, manba darhol chiqarib tashlanadi yoki yangisi qo'shiladi.

- Texnik arxitektura: **[AGENTS.md](AGENTS.md)**
- Maxfiylik siyosati: **[docs/PRIVACY.md](docs/PRIVACY.md)**
- Litsenziya: **[LICENSE](LICENSE)** (MIT)
