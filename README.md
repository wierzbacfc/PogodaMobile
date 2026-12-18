# PogodaMobile (React Native + Expo)

Natywna aplikacja pogodowa na Androida (Xiaomi 12) z dwoma widżetami pulpitu zmieniającymi kolory w zależności od pogody:
- **Widżet 1×1 („Żywa ikona”):** przeszklona ikona pogody + duża temperatura, bez nazwy miasta.
- **Widżet 4×2 („Wykres”):** 10-godzinny wykres temperatury, przerywana linia temperatury odczuwalnej, opady (mm), pasma mgły (km) i wiatr (km/h).

Oba widżety korzystają z **ostatniej lokalizacji GPS zapisanej w aplikacji**.

## Budowanie pliku `.apk` (GitHub Actions)
Po wypchnięciu tego folderu do osobnego repozytorium na GitHubie (gałąź `main`) workflow `.github/workflows/build-apk.yml` automatycznie zbuduje gotowy plik `Pogoda-Android.apk` w zakładce **Actions → Build Android APK → Artifacts**.

## Instalacja na Xiaomi 12
1. Pobierz `Pogoda-Android.apk` na telefon i zainstaluj.
2. W ustawieniach baterii Xiaomi ustaw dla aplikacji **Pogoda** opcję **Bez ograniczeń**, żeby system nie wstrzymywał odświeżania widżetów w tle.
3. Na pulpicie przytrzymaj wolne miejsce → **Widżety** → **Pogoda**.
