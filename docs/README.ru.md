<div align="center">
  <img src="../assets/banner-minecraft.svg" alt="Kutubxona — Национальная электронная библиотека Узбекистана" width="100%" />

  <p>
    <strong>Telegram-бот, Mini App и локальный CLI, объединяющие 6 национальных библиотек Узбекистана, 8,311 MP3-аудиокниг, 112 вузов и 5.2M публикаций Scopus.</strong>
  </p>

  <p>
    <a href="https://t.me/kutubxona_uz_app"><img src="https://img.shields.io/badge/Telegram_Bot-@kutubxona__uz__app-2C5E44?style=flat-square&logo=telegram&logoColor=white" alt="Telegram Bot" /></a>
    <a href="https://pypi.org/project/kutubxona-uz/"><img src="https://img.shields.io/badge/PyPI-kutubxona--uz-5B4A3F?style=flat-square&logo=pypi&logoColor=white" alt="PyPI" /></a>
    <img src="https://img.shields.io/badge/Python_3.8+-Zero_Deps-8F6236?style=flat-square&logo=python&logoColor=white" alt="Python 3.8+" />
    <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-3B2514?style=flat-square" alt="MIT License" /></a>
  </p>

  <p>
    <a href="../README.md">O'zbekcha</a> · <a href="README.en.md">English</a> · <b>Русский</b>
  </p>
</div>

---

## Telegram-бот и Mini App

Работает сразу без установки: **[@kutubxona_uz_app](https://t.me/kutubxona_uz_app)**

- **Команды:** `/start`, `/darslik`, `/audio`, `/top`, `/otm`, `/jurnal`, `/press`, `/scopus`
- **Inline-режим:** введите `@kutubxona_uz_app Физика` в любом чате Telegram, чтобы отправить книгу
- **Умный поиск:** транслитерация Кириллица ↔ Латиница, исправление опечаток (`физка` → `физика`) и морфологическая очистка
- **Mini App:** 3D-книжная полка, 3 темы оформления (**Oxford**, **Qog'oz**, **Telegram**), выбор лимита `10 / 20 / 30 / 50`, MP3-плеер на 8,311 аудиокниг и встроенная читалка для небольших PDF
- **Архитектура:** полностью на **Telegram Serverless (`@tgcloud/bot`)** в папке `Libraryuz_app/`, без внешних серверов

---

## Библиотечный фонд

| Источник | Портал | Охват |
|---|---|---|
| `unilib` | **[UniLibrary.uz](https://unilibrary.uz)** | 689,796+ книг и учебников · 112 вузов · 2,130 журналов · 5.2M Scopus |
| `ziyonet` | **[ZiyoNET.uz](https://library.ziyonet.uz)** | 138,391+ учебных материалов (курсовые, дипломные, рефераты) |
| `audio` | **[ZiyoNET Audio](https://audio.ziyonet.uz)** | 8,311 MP3-аудиокниг (узбекский, русский, английский) |
| `press` | **[Press NatLib](https://press.natlib.uz)** | 127,880+ выпусков газет и журналов |
| `diss` | **[Diss.natlib.uz](https://diss.natlib.uz)** | 51,010+ диссертаций и авторефератов |
| `kitob` | **[Kitob.uz](https://kitob.uzedu.uz)** | Официальные школьные учебники 1–11 классов |
| `natlib` | **[QR NatLib](https://qr.natlib.uz)** | Открытый электронный фонд Национальной библиотеки (244 раздела) |

---

## Локальный CLI и AI Code Mode

Pure Python 3.8+ (без внешних зависимостей) — работает на Windows, Linux, macOS и Android Termux.

```bash
pip install kutubxona-uz
kutubxona
```

### Основные команды

```bash
kutubxona -s "Алишер Навои"                       # Поиск по всем библиотекам
kutubxona -s "Физика 9 класс" --source kitob      # Поиск школьных учебников
kutubxona --scopus "machine learning"             # Поиск по Elsevier Scopus
kutubxona --id 288 --source kitob --chunks 4      # Многопоточная загрузка PDF
kutubxona -q "алгоритмы" --toon                   # Компактный формат TOON для ИИ-агентов
kutubxona -q "экономика" --limit 5 --json         # JSON-вывод для скриптов
```

---

## Самостоятельный деплой бота

```bash
git clone https://github.com/qsardor/kutubxona.uz.git
cd kutubxona.uz/Libraryuz_app
npm install
npx tgcloud login
npx tgcloud push
```

---

## Примечание и документация

**Kutubxona** объединяет открытые образовательные порталы для учёбы и исследований и не хранит файлы на своих серверах. Владельцы порталов могут в любой момент обратиться через [GitHub Issues](https://github.com/qsardor/kutubxona.uz/issues).

- Архитектура проекта: **[AGENTS.md](../AGENTS.md)**
- Политика конфиденциальности: **[PRIVACY.md](PRIVACY.md)**
- Лицензия: **[LICENSE](../LICENSE)** (MIT)
