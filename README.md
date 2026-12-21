# Żar: strona pizzerii z zamówieniami online

**Demo:** https://pv-webdev.github.io/pizzeria-zar/

![Strona pizzerii Żar](docs/preview.jpg)

Strona lokalu, przez którą klient sam składa zamówienie, a obsługa dostaje je na WhatsApp. Bez aplikacji, bez serwera i bez prowizji dla pośrednika.

## Co potrafi

- Menu z filtrami (klasyczne, wegetariańskie, ostre) i koszyk zapamiętywany między wizytami
- Odbiór albo dowóz: opłata za dowóz, darmowy dowóz od progu, minimalna kwota zamówienia
- Godziny odbioru liczone z grafiku otwarcia; status „otwarte do…” aktualizowany na żywo
- Walidacja formularza z czytelnymi komunikatami; zamówienie wysyłane jako gotowa wiadomość WhatsApp
- Kreator własnej pizzy w 3D (Three.js), wersja mobilna, obsługa z klawiatury
- Strona nie łączy się z obcymi serwerami: fonty, zdjęcia i biblioteki są w repozytorium, zasady pilnuje CSP

## Uruchomienie

Strona statyczna: `python -m http.server`, potem http://localhost:8000. Test koszyka i godzin: `node test.js`. Numer WhatsApp lokalu ustawia się w stałej `WHATSAPP_NUMBER`, godziny w `HOURS`.

Projekt demonstracyjny: pizzeria, adres i telefon są fikcyjne. Zdjęcia: Unsplash. Fonty w `fonts/` mają własne licencje (OFL, Fontshare FFL).

---

**EN.** A restaurant website with online ordering: filterable menu, persistent cart, pickup or delivery, time slots computed from opening hours, the order is sent to the restaurant's WhatsApp. 3D pizza builder, no backend, no third-party requests. Demo project with fictional data.
