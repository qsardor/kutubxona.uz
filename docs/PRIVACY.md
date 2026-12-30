# Maxfiylik eslatmasi (Privacy)

**kutubxona.uz** — O'zbekistonning ochiq elektron kutubxona portallaridan kitob va audiokitob topish uchun yaratilgan bepul ochiq loyiha.

## 1. Lokal CLI (`cli/library.py`)
- Tashqi serverga hech qanday ma'lumot yubormaydi.
- Qidiruv keshi (`~/.library/cache.db`) va yuklangan kitoblar faqat o'zingizning qurilmangizda saqlanadi.
- To'g'ridan-to'g'ri ochiq kutubxona portallariga ulanadi.

## 2. Telegram Bot va Mini App (`@kutubxona_uz_app`)
- Bot **Telegram Serverless (`@tgcloud/bot`)** da ishlaydi.
- Xizmat ishlashi va spamni cheklash uchun faqat asosiy texnik ma'lumotlar (Telegram User ID, qidiruv so'rovi, tanlangan manba) saqlanadi.
- Telefon raqami, joylashuv, karta yoki boshqa shaxsiy ma'lumotlar **so'ralmaydi va yig'ilmaydi**.
- Ma'lumotlar hech kimga sotilmaydi yoki uchinchi tomonga uzatilmaydi.

## 3. Fayllar va mualliflik
- Loyiha PDF yoki MP3 fayllarni o'zida saqlamaydi — barcha havolalar ochiq kutubxona portallaridan olinadi.
- Portal egalari [GitHub Issues](https://github.com/qsardor/kutubxona.uz/issues) orqali murojaat qilsa, manba darhol olib tashlanadi.
