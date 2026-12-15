# Żar: strona pizzerii z zamówieniami online

**Demo:** https://pv-webdev.github.io/pizzeria-zar/

![Strona pizzerii Żar](docs/preview.jpg)

Strona lokalu, przez którą klient sam składa zamówienie, a obsługa dostaje je na WhatsApp. Bez aplikacji, bez serwera i bez prowizji dla pośrednika.

## Co potrafi

- Menu z filtrami (klasyczne, wegetariańskie, ostre) i koszyk zapamiętywany między wizytami
- Odbiór albo dowóz: opłata za dowóz, darmowy dowóz od progu, minimalna kwota zamówienia
- Godziny odbioru liczone z grafiku otwarcia; status „otwarte do…” aktualizowany na żywo
- Walidacja formularza z czytelnymi komunikatami; zamówienie wysyłane jako gotowa wiadomość WhatsApp
- 4 języki (PL, EN, UA, RU) wybierane automatycznie po języku przeglądarki; wiadomość do lokalu zawsze po polsku
- Tryb jasny i ciemny, wersja mobilna, obsługa z klawiatury, `prefers-reduced-motion`

## Uruchomienie

To jedna strona statyczna: otwórz `index.html` albo uruchom `python -m http.server`. Numer WhatsApp lokalu ustawia się w stałej `WHATSAPP_NUMBER`, godziny w `HOURS`.

Projekt demonstracyjny: pizzeria, adres i telefon są fikcyjne. Zdjęcia: Unsplash.

---

**EN.** A restaurant website with online ordering: filterable menu, persistent cart, pickup or delivery, time slots computed from opening hours, the order is sent to the restaurant's WhatsApp. Four languages, light and dark mode, no backend. Demo project with fictional data.
