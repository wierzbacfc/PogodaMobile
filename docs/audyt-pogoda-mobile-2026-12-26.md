# Audyt aplikacji PogodaMobile i parytetu z PWA

**Data:** 2026-12-26  
**Zakres:** porównanie 1:1 `Pogoda` (PWA) vs `PogodaMobile` (Expo / React Native Android, baza `v0.3.7` / `versionCode 10` + wdrożone poprawki robocze) oraz pełny audyt techniczny i UX wersji mobilnej.

---

## 1. Podsumowanie wykonawcze

- **Parytet z PWA po dzisiejszych zmianach:** osiągnięty w kluczowych funkcjach pogodowych, w tym w brakującym wcześniej **nasłonecznieniu na wykresie poziomym** (złote kopuły słońca w dzień, procent słońca w HUD i rzeczywisty znacznik postępu dnia). Oryginalna aplikacja PWA (`Pogoda`) pozostała nietknięta.
- **Stan kompilacji i jakości kodu:** `npx tsc --noEmit` (0 błędów), `npx expo lint` (0 błędów, 0 ostrzeżeń), `npx expo export --platform web` (sukces, 0 błędów konsoli w przeglądarce).
- **Główne wnioski z audytu (12 pozycji):** aplikacja jest dojrzała wizualnie i funkcjonalnie, ale ma **3 istotne obszary do wzmocnienia przed kolejnym większym wydaniem**:
  1. **Brak limitów czasu (timeoutów)** dla zapytań sieciowych prognozy/AQI/geokodowania i odczytu GPS na słabym zasięgu (P1).
  2. **Wydajność wykresu 7-dniowego przy dotykaniu godzin** — cały 168-godzinny SVG (~5 740 px) jest przebudowywany od zera przy każdym kliknięciu godziny (P2).
  3. **Zero testów automatycznych i brak `expo lint` w GitHub Actions**, plus brak weryfikacji sumy kontrolnej SHA-256 przy aktualizacji OTA oraz obcinanie godzin na pasku rowerowym na ekranach 320–360 px przy dłuższym opisie AQI (P2/P3).

---

## 2. Co przeniesiono z PWA do PogodaMobile (dzisiejsze wdrożenie)

| Obszar | Brak w `PogodaMobile` (przed) | Wdrożenie (po) | Zmienione pliki |
|---|---|---|---|
| **Nasłonecznienie na wykresie poziomym** | Panel 2 pokazywał wyłącznie zachmurzenie; brak krzywej nasłonecznienia, brak % słońca w HUD, karta `SŁOŃCE` miała na sztywno `width: '65%'` | Model `computeHourlySunPercent` (ważone warstwy `cloud_cover_low/mid/high` + `cloudcover` + `is_day`), złote kopuły słońca w dzień (`getTightSunSpline`, `sunAreaGrad`/`sunLineGrad`), kropka wybranej godziny, mikro-karta `Słońce X% / Chmury Y%` w HUD oraz realna pozycja słońca między wschodem a zachodem | `src/lib/utils.ts`, `src/screens/LandscapeChartScreen.tsx` |
| **Horyzont wykresu poziomego** | Tylko 5 dni (120 h) | Rozszerzono do pełnych **7 dni (168 h)** jak w PWA | `src/screens/LandscapeChartScreen.tsx` |
| **Detale panelu 1 wykresu poziomego** | Tylko pigułka minimum, brak cieniowania odczuwalnej, jeden kolor opadów, brak obsługi przerw (`null`) | Dodano bursztynową pigułkę maksimum (`▲ max°`), cieniowanie różnicy temp. odczuwalnej (cieplej/chłodniej), oddzielny gradient śniegu (`snowGrad`) vs deszczu (`rainGrad`), `getGappedChartPaths` oraz `— mm` przy braku pomiaru | `src/lib/utils.ts`, `src/screens/LandscapeChartScreen.tsx`, `src/components/DayDetailChart.tsx` |
| **Przesuwana kapsuła miast (`CityScrubberHUD`)** | Kropki na dolnym pasku były statyczne | Dodano szklaną kapsułę z nazwą miasta, ikoną 3D / GPS i temperaturą przy przesuwaniu palcem po strefie kropek + haptykę przy zmianie miasta | `src/components/CityScrubberHUD.tsx`, `src/components/BottomToolbar.tsx` |
| **Zapamiętywanie widoku 14 dni** | Przełącznik „Pokaż kolejne 7 dni” resetował się po restarcie | Stan zapisywany w `AsyncStorage` (`loadShowSecondWeek` / `saveShowSecondWeek`) i synchronizowany między slajdami | `src/lib/storage.ts`, `src/components/DailyForecastList.tsx`, `src/components/CitySlide.tsx`, `src/screens/HomeScreen.tsx` |
| **3 stany źródła lokalizacji** | Tylko `gps` / `default` / `manual` | Dodano stan `last` („Ostatnia pozycja”) dla zapamiętanego GPS do czasu świeżego odczytu (`gps` = „Pozycja GPS”) | `src/lib/types.ts`, `src/lib/storage.ts`, `src/components/HeroCard.tsx`, `src/components/CityModal.tsx` |
| **Wygasły zapis offline i zegar minutowy** | `getCurrentHourIndex` zwracał `0` zamiast `-1`, więc baner „Ostatni zapis” był martwy; łuk słońca i aktywna godzina nie aktualizowały się bez odświeżenia | `getCurrentHourIndex` zwraca `-1` po wygaśnięciu danych (z zabezpieczeniem w `widget-data.ts`), przekazano `isFallback` do `HeroCard`, dodano zegar co 60 s w `HomeScreen` | `src/lib/utils.ts`, `src/lib/widget-data.ts`, `src/components/CitySlide.tsx`, `src/components/CityModal.tsx`, `src/components/DetailsGrid.tsx`, `src/screens/HomeScreen.tsx` |
| **Ograniczony ruch i pauza tła** | Animacje cząsteczek w tle działały zawsze (również pod otwartym radarem/wykresem i w tle aplikacji) | Dodano obsługę systemowego `Reduce Motion` (`AccessibilityInfo` + `prefers-reduced-motion`) oraz pauzę przy `AppState !== 'active'`, otwartym radarze i wykresie poziomym | `src/components/WeatherBackground.tsx`, `src/screens/HomeScreen.tsx` |
| **Drobne poprawki z przeglądu** | Ikona odświeżania w `SolarHorizonModal` kręciła się ciągle po otwarciu okna; literówka kodowania w toaście w `HomeScreen` | Obrót ikony wyłącznie w trakcie `loading === true`; naprawiono polskie znaki w komunikacie | `src/components/SolarHorizonModal.tsx`, `src/screens/HomeScreen.tsx` |

### Świadome różnice platformowe (PWA vs Android)

- **Na plus dla Androida:** natywne widżety ekranu głównego 1×1 i 4×2 (styl Grafit 3D), automatyczne przełączanie na wykres poziomy przez akcelerometr (progi 58–122° z histerezą), aktualizacje OTA bezpośrednio z GitHub Releases oraz ekran startowy (splash) spójny z aplikacją.
- **Inny model interakcji:** w PWA `DayDetailChart` i `LandscapeChart` mają przytrzymanie 200 ms + przeciąganie palcem z auto-przewijaniem krawędzi; na Androidzie pozostawiono bezpośrednie tapnięcie kolumny + przyciski `‹` / `›`, żeby nie wchodzić w konflikt z poziomym przewijaniem `ScrollView` i gestem zmiany miast.
- **Pominięty kod archiwalny PWA:** funkcja `analyzeSolarRay` w `Pogoda/src/lib/solar-ray.ts` nie jest już używana przez samą PWA (`SolarHorizonModal` korzysta z 15-minutowej prognozy `sunshine_duration`), więc nie wymagała przenoszenia.
- **Nawigacja wstecz:** zamiast przeglądarkowego `modal-history.ts` Android używa natywnego `Modal.onRequestClose` oraz `BackHandler` w `LandscapeChartScreen`.

---

## 3. Wyniki audytu aplikacji PogodaMobile

### P1 — Wiarygodność i odporność sieciowa

#### A01 · Brak timeoutów w głównych zapytaniach API
- **Plik:** `src/lib/api.ts` (`fetchWeatherData`, `fetchAirQuality`, `reverseGeocode`)
- **Problem:** tylko `searchCity` używa `AbortController` (10 s). Pozostałe 3 zapytania (`fetchWeatherData`, `fetchAirQuality`, `reverseGeocode`) nie mają żadnego limitu czasu. W słabej sieci komórkowej lub w tunelu/windzie wiszące połączenie TCP może zablokować odświeżanie na kilkadziesiąt sekund lub do limitu systemu operacyjnego, a w `fetchFullWeather` wiszące `fetchAirQuality` wstrzymuje całe `Promise.all`, nawet gdy główna prognoza już wróciła.
- **Rekomendacja:** dodać wspólny helper `fetchWithTimeout(url, ms)` (np. 12 s dla prognozy, 6 s dla AQI i reverse-geocodingu), żeby opóźnione AQI nie blokowało pokazania temperatury.

#### A02 · Brak limitu czasu dla odczytu GPS (`getCurrentPositionAsync`)
- **Plik:** `src/screens/HomeScreen.tsx` (`refreshGpsLocation`)
- **Problem:** `Location.getCurrentPositionAsync` wewnątrz budynków na Androidzie potrafi wisieć ponad 20–30 s bez rzucenia wyjątku. Brakuje `Promise.race` z timeoutem (np. 10–12 s) oraz fallbacku do `Location.getLastKnownPositionAsync()`, co przy odświeżaniu lokalizacji z okna miast może zostawiać użytkownika w stanie oczekiwania.
- **Rekomendacja:** najpierw użyć świeżego `getLastKnownPositionAsync({ maxAge: 300_000 })`, a `getCurrentPositionAsync` opakować timeoutem 10 s z czytelnym komunikatem przy przekroczeniu czasu.

---

### P2 — Wydajność, ergonomia i UX

#### A03 · Pełna przebudowa 7-dniowego SVG przy każdym kliknięciu godziny
- **Plik:** `src/screens/LandscapeChartScreen.tsx`
- **Problem:** wykres poziomy renderuje naraz wszystkie 168 godzin (~5 740 px szerokości) jako jeden string XML dla `SvgXml`. W zależnościach `useMemo` budującego ten string znajduje się `selectedOffset` (przez `selectedX`, kropkę słońca i linię zaznaczenia). Każde tapnięcie innej godziny albo kliknięcie `‹`/`›` przelicza ścieżki Beziera i ponownie parsuje cały ogromny XML w `react-native-svg`.
- **Rekomendacja:** rozdzielić statyczne tło/krzywe (`staticChartSvg` zależne wyłącznie od danych prognozy) od lekkiej nakładki wybranej godziny (pionowa linia + 2–3 punkty renderowane jako zwykłe absolutnie pozycjonowane `View` albo mały lokalny `Svg`). Reakcja na dotyk stanie się natychmiastowa.

#### A04 · Ucinanie okna godzinowego na pasku „Rower” przy długim badge AQI (320 i 360 px)
- **Plik:** `src/components/HeroCard.tsx`
- **Zaobserwowane na zrzutach:** przy 320 px (`Rower • ...`) i 360 px (`Rower • 14:00–1...`), gdy prawy status ma dłuższą etykietę (np. `Podwyższone AQI (55)`), przedział godzin jazdy jest obcinany wielokropkiem. Przy krótszym statusie (`Chłód (0°C)`) pasek mieści się w całości.
- **Rekomendacja:** dla wąskich ekranów (`< 380 px`) skrócić format przedziału do `14–17` albo nadać prawej etykiecie `maxWidth: '48%'` i skróconą wersję komunikatu (`AQI 55`), zachowując pełny opis po rozwinięciu panelu rowerowego.

#### A05 · Brak ról dostępności (`accessibilityRole="button"`) w elementach wykresu poziomego
- **Plik:** `src/screens/LandscapeChartScreen.tsx`
- **Problem:** klikalne `Pressable` (przycisk zamknięcia, kolumny godzin `Godzina XX:00`, nagłówki dni, przycisk `Teraz`, strzałki `‹`/`›`) mają `accessibilityLabel`, ale nie deklarują `accessibilityRole="button"`. Czytniki ekranu Androida (TalkBack) i narzędzia testowe nie rozpoznają ich jako przycisków.
- **Rekomendacja:** dodać `accessibilityRole="button"` do wszystkich przycisków i interaktywnych kolumn wykresu.

#### A06 · Radar w orientacji poziomej nie wykorzystuje układu dwukolumnowego
- **Plik:** `src/components/RadarModal.tsx`
- **Problem:** modal radaru zawsze układa nagłówek, mapę i cały rozbudowany panel sterowania (przełącznik chmur, legenda chmur, segment Prognoza/Radar, suwak czasu, legenda mm/h) w jednej pionowej kolumnie (`height: '84%', maxHeight: 700`). Po obróceniu telefonu w poziom panel sterowania zajmuje większość wysokości, zostawiając bardzo wąski pasek na mapę (w PWA przy `max-height: 500px` mapa i sterowanie przechodzą obok siebie).
- **Rekomendacja:** użyć `useWindowDimensions()` i przy `width > height && height < 520` przełączać dialog w układ dwukolumnowy (mapa po lewej ~60%, sterowanie w przewijanym panelu po prawej ~40%).

#### A07 · Widżety Androida: brak sygnalizacji nieaktualnych danych i brak weryfikacji na fizycznym Xiaomi 12
- **Pliki:** `src/lib/widget-data.ts`, `src/widgets/widget-svg.ts`
- **Problem:**
  1. `refreshWidgetSnapshotFromGps()` przy braku sieci wraca do zapisanego snapshotu, ale na kafelku pokazuje samą godzinę `updatedLabel` (np. `15:01`) bez informacji, że dane są np. sprzed dnia.
  2. Nowy wariant **Grafit 3D** (osadzone ikony PNG 3D w `<symbol>`/`<use>` przez `AndroidSVG 1.4`) został zweryfikowany przez podgląd SVG i kod biblioteki, ale nie był jeszcze uruchomiony na fizycznym Xiaomi 12 (brak telefonu w zasięgu lokalnym).
- **Rekomendacja:** jeśli `Date.now() - snapshot.fetchedAt > 3 * 3600 * 1000`, oznaczać godzinę na widżecie prefiksem `stare · HH:MM` lub dniem tygodnia, a po wgraniu APK sprawdzić oba rozmiary widżetów (1×1 i 4×2) na Xiaomi 12.

#### A08 · Koszt energetyczny aktywnego tła pogodowego przy opadach/śniegu
- **Plik:** `src/components/WeatherBackground.tsx`
- **Problem:** dodana dziś pauza tła (przy wyjściu z aplikacji, otwarciu radaru/wykresu i w trybie ograniczonego ruchu) rozwiązuje największy problem, ale na aktywnym ekranie głównym tryby `rain`, `snow` i `starry` wciąż utrzymują 20–34 niezależne pętle `Animated.loop`.
- **Rekomendacja:** w przyszłej optymalizacji rozważyć obniżenie liczby cząsteczek przy niskiej baterii lub zgrupowanie warstw paralaksy w 2–3 większe pasma zamiast 34 pojedynczych `Animated.View`.

---

### P3 — Jakość, CI i bezpieczeństwo

#### A09 · Brak testów jednostkowych i brak `expo lint` w CI
- **Pliki:** `package.json`, `.github/workflows/build-apk.yml`
- **Problem:** repozytorium `PogodaMobile` nie ma żadnego zestawu testów automatycznych dla krytycznej logiki obliczeniowej (`prepareWeatherData`, `computeHourlySunPercent`, `getCurrentHourIndex`, `analyzeCyclingDay`, `buildSolarHorizon`, `buildWidgetSnapshot`, `compareVersions`). Ponadto workflow `build-apk.yml` uruchamia `tsc --noEmit`, ale pomija `npx expo lint`.
- **Rekomendacja:** dodać lekki zestaw testów na wbudowanym `node --test` (zero ciężkich zależności) oraz dopisać `npx expo lint` i krok testów do `.github/workflows/build-apk.yml` przed prebuildem Androida.

#### A10 · Aktualizacja OTA nie weryfikuje sumy kontrolnej SHA-256
- **Plik:** `src/lib/app-update.ts`
- **Problem:** po pobraniu APK sprawdzany jest wyłącznie kod HTTP 200 i rozmiar pliku (`apkSize`). System Android i tak wymusza zgodność podpisu kryptograficznego APK przy aktualizacji, więc ryzyko przejęcia aplikacji jest niskie, ale brak sumy SHA-256 nie wykryje uszkodzenia pobierania o identycznym rozmiarze przed uruchomieniem instalatora.
- **Rekomendacja:** publikować w GitHub Release plik `Pogoda-Android.apk.sha256` (lub hasz w treści release'u) i weryfikować go przed otwarciem `IntentLauncher`.

#### A11 · Konfiguracja WebView Radaru (`originWhitelist={['*']}`)
- **Plik:** `src/components/RadarMap.tsx`, `src/components/RadarMap.web.tsx`
- **Problem:** natywny WebView używa `originWhitelist={['*']}`, a wersja webowa `postMessage(..., '*')`. Choć zawartość HTML jest generowana lokalnie (offline Leaflet) i nie obsługuje żadnych danych logowania ani tokenów, ograniczenie `originWhitelist` do `['about:*', 'data:*']` (dla lokalnego HTML) i `targetOrigin` na webie poprawi higienę bezpieczeństwa.

#### A12 · Niezsynchronizowane `version` między `package.json` a `app.json`
- **Pliki:** `package.json` (`"version": "1.0.0"`), `app.json` (`"version": "0.3.7"`, `versionCode: 10`)
- **Problem:** kosmetyczna rozbieżność — aplikacja i OTA czytają poprawnie `app.json` / natywną wersję APK, więc nie powoduje to błędu w działaniu, ale utrudnia szybki odczyt wersji projektu.

---

## 4. Zakres przeprowadzonej weryfikacji

### Zweryfikowano lokalnie
- `npx tsc --noEmit` — **PASS** (0 błędów).
- `npx expo lint` — **PASS** (0 błędów, 0 ostrzeżeń).
- `npx expo export --platform web` — **PASS** (zbudowany aktualny bundle `dist-web`, 0 błędów w konsoli przeglądarki).
- **Podgląd 360 px (ekran główny, Poznań):** poprawna hierarchia, czytelne kafelki, widoczne jedyne obcięcie na pasku `Rower` przy długim AQI (odnotowane jako A04).
- **Podgląd 320 px (ekran główny, Poznań):** brak poziomego przewijania, brak nakładania elementów, czytelne karty i dolny pasek z nawigacją.
- **Podgląd 804 × 400 (Wykres poziomy 7d, Poznań i słoneczny Kraków):** zweryfikowano pigułki `▼ min°` / `▲ max°`, cieniowanie temp. odczuwalnej, złote kopuły nasłonecznienia w dzień (Kraków), kliknięcie godziny `12:00`, kartę HUD `Słońce 0% / Chmury 100%` oraz kartę `SŁOŃCE 8h 05m` z aktualną pozycją na osi wschód–zachód.
- **Okno `Nasłonecznienie` (360 px, Kraków):** poprawny wykres 15-minutowy (2 h), pionowa linia zachodu słońca, poprawiony brak ciągłego obrotu ikony odświeżania.
- **`git status` w `Pogoda` (PWA):** potwierdzono brak jakichkolwiek modyfikacji po stronie PWA.

### Niezweryfikowane (brak fizycznego urządzenia)
- Fizyczny **Xiaomi 12 (Android):** płynność dotykowego przewijania 7-dniowego wykresu, czułość przechylenia 58–122° z akcelerometru, działanie haptyki `CityScrubberHUD`, renderowanie widżetów Grafit 3D przez `AndroidSVG` oraz instalacja APK / aktualizacja OTA.
