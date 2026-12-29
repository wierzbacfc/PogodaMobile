# Audyt aplikacji PogodaMobile i parytetu z PWA

**Data pierwotnego audytu:** 2026-12-26  
**Ostatnia aktualizacja:** 2026-12-29  
**Zakres:** parytet 1:1 `Pogoda` (PWA) vs `PogodaMobile` (Expo / React Native Android, baza `v0.3.8` + poprawki robocze po testach użytkownika), audyt stabilności aktualizacji prognozy, gestów przewijania, realizmu animacji tła/kafelków oraz jakości technicznej.

---

## 1. Podsumowanie wykonawcze

- **Parytet z PWA:** osiągnięty we wszystkich kluczowych funkcjach pogodowych, w tym w nasłonecznieniu na wykresie poziomym, 7-dniowym horyzoncie, kapsule przewijania miast (`CityScrubberHUD`), zapamiętywaniu 14 dni i stanach lokalizacji/cache.
- **Status pierwotnego audytu (A01–A12):** **12 / 12 wdrożono** (wydane w `v0.3.8`, a A01/A08 dodatkowo wzmocnione 2026-12-29).
- **Status błędów zgłoszonych 2026-12-29 (B01–B06):** **6 / 6 naprawiono lokalnie**, w tym:
  1. **Przewijanie poziome kafelków prognozy godzinowej (B01)** — naprawiony konflikt gestów z zewnętrznym pagerem miast oraz wyeliminowane przerysowywanie paska podczas przesuwania.
  2. **Zawieszanie aplikacji podczas aktualizacji prognozy (B02)** — usunięte 4 przyczyny zacięć (blokujący zapis ciężkich SVG widżetów, jednoczesny `Promise.all` wszystkich miast, brak timeoutu na odczyt ciała JSON oraz zbędna kaskada odświeżeń GPS i ukrytego wykresu 7d).
  3. **Realistyczne animacje tła i deszcz spływający po kafelkach (B03, B04)** — przebudowane niebo, ciągły dryf wolumetrycznych chmur i mgły, dwugałęziowe błyskawice z poświatą w chmurach, realistyczne słońce/noc/śnieg oraz nowy komponent `CardRainOverlay` (krople uderzające w górną krawędź kart, rozbryzgi, spływanie po szkle ze smugą i kapanie z dolnej krawędzi).
  4. **Domknięcie timeoutów sieciowych i dostępności w pozostałych modułach (B06)** — naprawiono błąd nieskończonego ładowania po timeoutcie w `SolarHorizonModal`, objęto twardym timeoutem (nagłówki + ciało odpowiedzi) także Radar, Zachmurzenie, Nasłonecznienie i OTA oraz dodano brakujące role `accessibilityRole="button"` w `HourlyStrip` i `DayDetailChart`.
- **Stan kompilacji i testów (2026-12-29):** `npx tsc --noEmit` (**0 błędów**), `npx expo lint` (**0 błędów, 0 ostrzeżeń**), `npm test` (**9/9 PASS**, w tym testy timeoutów zawieszonego `res.json()` i `res.text()` dla API, Nasłonecznienia i Radaru/Chmur), `npx expo export --platform web` (**PASS**, 0 błędów konsoli na czystym odświeżeniu).

---

## 2. Re-audyt 2026-12-29: błędy z testów i nowe wdrożenia (B01–B06)

### P1 — Krytyczne błędy funkcjonalne i stabilnościowe

#### B01 · Zablokowane przewijanie poziome kafelków prognozy godzinowej (`HourlyStrip`) — **NAPRAWIONO**
- **Pliki:** `src/components/HourlyStrip.tsx`, `src/components/DayDetailChart.tsx`, `src/components/CitySlide.tsx`, `src/screens/HomeScreen.tsx`
- **Przyczyna źródłowa:**
  1. Wewnętrzny poziomy `ScrollView` w `HourlyStrip` był zagnieżdżony wewnątrz zewnętrznego poziomego `ScrollView` (`pagingEnabled`, przełączanie miast w `HomeScreen`) i **nie miał nawet `nestedScrollEnabled`**. Na Androidzie (`ReactHorizontalScrollView`) zewnętrzny pager przechwytywał poziomy ruch palca w `onInterceptTouchEvent`, blokując przesuwanie godzin w bok.
  2. Dodatkowo handler `onScroll` wywoływał `setScrollX(...)` w stanie Reacta co 32 ms, przerysowując cały 36-godzinny pasek (w tym 36 ikon 3D i wykres opadów) w trakcie samego ruchu palca.
- **Wdrożona naprawa:**
  - Dodano `nestedScrollEnabled` i `directionalLockEnabled` na `HourlyStrip`, `DayDetailChart` oraz pionowym `ScrollView` w `CitySlide`.
  - Dodano mechanizm czasowego oddania gestu `onHorizontalLock(locked)` w `HomeScreen`: przy dotyku/przeciąganiu w `HourlyStrip` lub `DayDetailChart` zewnętrzny pager czasowo blokuje `scrollEnabled` (zarówno synchronicznie przez `setNativeProps`, jak i przez stan Reacta zgodny z Fabric), a przy puszczeniu palca, zakończeniu przewijania, starcie przewijania pionowego albo po bezpieczniku `4 s` natychmiast wraca do normalnej pracy.
  - Przeniesiono wskaźnik paska przewijania w `HourlyStrip` z `useState` na `Animated.Value` (`scrollXAnim.interpolate`) oraz owinięto komponent w `React.memo` — przewijanie godzinowe wykonuje teraz **0 re-renderów Reacta**.

#### B02 · Zawieszanie aplikacji podczas aktualizacji prognozy — **NAPRAWIONO**
- **Pliki:** `src/screens/HomeScreen.tsx`, `src/lib/api.ts`, `src/widgets/widget-task-handler.tsx`, `src/components/HeroCard.tsx`, `src/components/DailyForecastList.tsx`, `src/components/DetailsGrid.tsx`, `tests/core.test.mjs`
- **Przyczyny źródłowe (4 nakładające się blokady):**
  1. **Synchroniczna serializacja ciężkich widżetów na ścieżce krytycznej:** `fetchForCity` wykonywał `await syncAndroidWidgets(snap)`, a moduł `widget-icons-3d.ts` waży **606 KB** (osadzone PNG 3D jako data-URI w SVG). Przy każdym odświeżeniu GPS oba widżety (1×1 i 4×2) serializowały i renderowały duże SVG równolegle (`Promise.allSettled`), blokując wątek UI i wstrzymując zakończenie pull-to-refresh.
  2. **Lawina jednoczesnych re-renderów (`Promise.all`):** pociągnięcie w dół (`handlePullRefresh`) aktualizowało wszystkie miasta naraz, wywołując serię równoczesnych `setStates`, zapisów `AsyncStorage`, re-renderów wszystkich zamontowanych slajdów oraz odbudowy ukrytego 168-godzinnego wykresu SVG (`LandscapeChartScreen`).
  3. **Brak limitu czasu przy czytaniu treści odpowiedzi JSON:** `fetchWithTimeout` kasował timer w `finally` zaraz po nadejściu nagłówków HTTP, więc zawieszone `await res.json()` przy niestabilnym zasięgu mogło wisieć bez końca.
  4. **Powtórna kaskada po starcie GPS:** `citiesSignature` używało surowych niezaokrąglonych współrzędnych, przez co nawet minimalny dryf GPS tuż po uruchomieniu uruchamiał drugą pełną rundę odświeżania wszystkich miast; dodatkowo każdy zamontowany `HeroCard` utrzymywał własny `setInterval`.
- **Wdrożona naprawa:**
  - `syncAndroidWidgets` usunięty z `await` w `fetchForCity`; uruchamiany asynchronicznie z opóźnieniem `900 ms` po klatce animacji (`requestAnimationFrame`), z deduplikacją identycznych snapshotów, sekwencyjnie (1×1 → `250 ms` przerwy → 4×2) i z twardym timeoutem `5 s` na widżet.
  - `handlePullRefresh` odświeża **najpierw aktywne miasto** i zdejmuje wskaźnik `RefreshControl` (wyświetlany teraz tylko na aktywnym slajdzie, z bezpiecznikiem `16 s`), a pozostałe miasta kolejkuje pojedynczo w tle z przerwą `350 ms`. Także „Odśwież wszystkie dane” w Ustawieniach odświeża miasta po kolei (z przerwą `80 ms`) zamiast `Promise.all`.
  - Dodano `fetchJsonWithTimeout` w `api.ts`, obejmujący wspólnym timeoutem zarówno `fetch()`, jak i `res.json()`, oraz nowy test jednostkowy w `tests/core.test.mjs` symulujący zawieszony strumień JSON.
  - Zaokrąglono współrzędne w `citiesSignature` (`makeLocationKey`), odroczono ukrytą odbudowę 7-dniowego wykresu (`2 s` po zakończeniu odświeżania i gestów), zmemoizowano `HeroCard`, `HourlyStrip`, `DailyForecastList` i `DetailsGrid` oraz zastąpiono wewnętrzny `setInterval` w `HeroCard` wspólnym zegarem `now`.

---

### P2 — Realizm animacji, fizyka kropel na kafelkach i wydajność GPU

#### B03 · Zbędne pętle animacji i sztuczny ruch tła — **NAPRAWIONO I ROZBUDOWANO**
- **Plik:** `src/components/WeatherBackground.tsx`
- **Przyczyna:** `ParallaxSheet` uruchamiał `Animated.loop` kołysania nawet przy `swayPx === 0` (5 zbędnych pętli dla deszczu i mżawki); chmury i mgła kołysały się tam i z powrotem zamiast przesuwać się z wiatrem; warstwy SVG nie były cache'owane sprzętowo na GPU Androida.
- **Wdrożenie:**
  - Usunięto zbędne pętle przy `swayPx === 0` i dodano `renderToHardwareTextureAndroid` na animowanych warstwach tła.
  - **Chmury i mgła:** płynny, bezszwowy ruch w jednym kierunku (`HorizontalParallaxSheet`) z wielopłatowymi chmurami wolumetrycznymi (jasny wierzch, ciemniejsza podstawa — inne palety dla słońca, pochmurnego dnia, nocy, deszczu i burzy).
  - **Deszcz, mżawka i burza:** 3 warstwy ukośnego deszczu z końcówkami kropel i subtelną mgiełką przy dolnej krawędzi; w burzy dwie różne rozgałęzione błyskawice na przemian z podświetleniem spodu chmur (sheet lightning).
  - **Słońce, noc i śnieg:** rozbudowana korona słoneczna, promienie wolumetryczne i subtelne kręgi flary + złote drobiny; nocny półksiężyc z poświatą, pas Drogi Mlecznej, kolorowe gwiazdy i meteory; 3-warstwowy śnieg (drobny puch, 6-ramienne kryształy i duży bokeh).

#### B04 · Fizyka deszczu na kafelkach (opadanie, rozbryzg, spływanie i kapanie) — **WDROŻONO**
- **Pliki:** `src/components/CardRainOverlay.tsx`, `src/components/HeroCard.tsx`, `src/components/HourlyStrip.tsx`, `src/components/DailyForecastList.tsx`, `src/components/DetailsGrid.tsx`, `src/components/CitySlide.tsx`
- **Zakres:** podczas mżawki, deszczu i burzy (`getRainIntensity`) kafelki zyskują mokrą, połyskującą górną krawędź z drobnymi kroplami, a nadlatujące strugi deszczu uderzają w górny rant karty z subtelnym rozbryzgiem, formują przezroczystą szklaną kroplę, spływają w dół karty ruchem z lekkim przyhamowaniem (stick-slip) i smugą wody, po czym odrywają się i skapują z dolnej krawędzi.
- **Koszt i bezpieczeństwo:** maksymalnie 3 współdzielone natywne pętle na kartę (`useNativeDriver`), `pointerEvents="none"` (brak blokowania dotyku), automatyczna pauza pod modalami/wykresem, w tle aplikacji, w trybie `Reduce Motion` oraz na nieaktywnych slajdach miast.

#### B05 · Higiena reguł React Compiler / ESLint — **NAPRAWIONO**
- **Pliki:** `src/components/HeroCard.tsx`, `src/components/HourlyStrip.tsx`
- Usunięto wywołanie `Date.now()` bezpośrednio w renderze (`HeroCard`) oraz przeniesiono `Animated.Value` z `useRef` do `useState` (`HourlyStrip`), przywracając **0 błędów i 0 ostrzeżeń** w `npx expo lint`.

#### B06 · Domknięcie timeoutów sieciowych (Nasłonecznienie, Radar, OTA) i ról dostępności — **NAPRAWIONO**
- **Pliki:** `src/lib/api.ts`, `src/lib/solar-ray.ts`, `src/components/SolarHorizonModal.tsx`, `src/lib/radar.ts`, `src/lib/app-update.ts`, `src/components/HourlyStrip.tsx`, `src/components/DayDetailChart.tsx`, `tests/core.test.mjs`
- **Przyczyna źródłowa:**
  1. W `SolarHorizonModal` timer 10 s przerywał ten sam `AbortController`, co zamknięcie okna — warunek `if (!request.signal.aborted)` w `.catch()` blokował więc wyłączenie stanu ładowania i przy timeoutcie spinner kręcił się w nieskończoność.
  2. `solar-ray.ts`, `radar.ts` oraz `app-update.ts` nie chroniły jeszcze odczytu ciała odpowiedzi (`res.json()` / `res.text()`) wspólnym limitem czasu.
  3. Interaktywne kafelki godzinowe w `HourlyStrip` i `DayDetailChart` nie miały zadeklarowanego `accessibilityRole="button"`.
- **Wdrożona naprawa:**
  - Dodano `fetchTextWithTimeout` w `api.ts` i przełączono `getTwoHourSunshineNowcast`, `fetchRadarTimeline`, `fetchCloudTimeline`, `fetchAvailableUpdate` oraz `resolveExpectedSha256` na wspólny timeout obejmujący nagłówki i odczyt ciała odpowiedzi.
  - Rozdzielono anulowanie okna w `SolarHorizonModal` od timeoutu sieciowego — po przekroczeniu 10 s spinner zatrzymuje się i wyświetla komunikat błędu z przyciskiem ponowienia.
  - Dodano `accessibilityRole="button"` do przycisków i kafelków godzinowych w `HourlyStrip` i `DayDetailChart` oraz rozszerzono `tests/core.test.mjs` do **9 testów jednostkowych** (w tym testy parsowania i timeoutu ciała dla Radaru, Zachmurzenia i Nasłonecznienia).

---

## 3. Tabela statusu pozycji z pierwotnego audytu (2026-12-26)

| ID | Priorytet | Temat | Status | Wersja / Data |
|---|---|---|---|---|
| **A01** | P1 | Timeouty zapytań sieciowych API | **✓ Wdrożono + rozszerzono o timeout ciała JSON/Text we wszystkich modułach (API, Słońce, Radar, OTA)** | v0.3.8 + 2026-12-29 |
| **A02** | P1 | Timeout GPS + fallback `getLastKnownPositionAsync` | **✓ Wdrożono** | v0.3.8 |
| **A03** | P2 | Szybkie zaznaczanie godzin na wykresie 7d bez przebudowy SVG | **✓ Wdrożono** | v0.3.8 |
| **A04** | P2 | Dopasowanie paska „Rower” na 320 i 360 px | **✓ Wdrożono** | v0.3.8 |
| **A05** | P2 | Role dostępności (`button`) na wykresie poziomym | **✓ Wdrożono + uzupełniono w `HourlyStrip` i `DayDetailChart`** | v0.3.8 + 2026-12-29 |
| **A06** | P2 | Układ dwukolumnowy Radaru w orientacji poziomej | **✓ Wdrożono** | v0.3.8 |
| **A07** | P2 | Oznaczenie nieaktualnych danych (>3 h) na widżetach 1×1 i 4×2 | **✓ Wdrożono** *(weryfikacja na fizycznym telefonie nadal otwarta)* | v0.3.8 |
| **A08** | P2 | Optymalizacja kosztu energetycznego tła pogodowego | **✓ Wdrożono + hardware texture cache i usunięcie pustych pętli** | v0.3.8 + 2026-12-29 |
| **A09** | P3 | Testy jednostkowe (`npm test`) i `expo lint` w CI | **✓ Wdrożono + rozszerzono do 9 testów (API, Słońce, Radar, Chmury, OTA, Widżety)** | v0.3.8 + 2026-12-29 |
| **A10** | P3 | Weryfikacja sumy kontrolnej SHA-256 przy aktualizacji OTA | **✓ Wdrożono** | v0.3.8 |
| **A11** | P3 | Zawężenie źródeł WebView Radaru i pochodzenia `postMessage` | **✓ Wdrożono** | v0.3.8 |
| **A12** | P3 | Synchronizacja `version` w `package.json` i `app.json` | **✓ Wdrożono** | v0.3.8 |

---

## 4. Parytet z PWA (zrealizowany 2026-12-26)

| Obszar | Stan w `PogodaMobile` |
|---|---|
| **Nasłonecznienie na wykresie poziomym** | Pełny model `computeHourlySunPercent` (warstwy chmur + `is_day`), złote kopuły słońca, % słońca/chmur w HUD i rzeczywisty znacznik postępu dnia |
| **Horyzont i detale wykresu 7d** | 7 dni (168 h), pigułki min/max, cieniowanie odczuwalnej, rozdzielenie śnieg/deszcz, obsługa przerw `null` |
| **Przesuwana kapsuła miast (`CityScrubberHUD`)** | Aktywna na dolnym pasku z haptyką na Androidzie |
| **Zapamiętywanie 14 dni, 3 stany lokalizacji, zegar minutowy** | Zsynchronizowane z `AsyncStorage`, rozróżnienie `Pozycja GPS` / `Ostatnia pozycja` / `Lokalizacja domyślna` |
| **Przewaga Androida nad PWA** | Natywne widżety Grafit 3D (1×1 i 4×2), automatyczny wykres po przechyleniu, aktualizacje OTA z kontrolą SHA-256, krople deszczu na kafelkach |

---

## 5. Zakres weryfikacji (2026-12-29)

### Zweryfikowano lokalnie
- `npx tsc --noEmit` — **PASS** (0 błędów).
- `npx expo lint` — **PASS** (0 błędów, 0 ostrzeżeń).
- `npm test` — **PASS** (9/9 testów jednostkowych, w tym testy przerywania zawieszonego `res.json()` / `res.text()` w API, Nasłonecznieniu oraz Radarze/Zachmurzeniu).
- `npx expo export --platform web --output-dir dist-web` — **PASS** (zbudowany aktualny bundle webowy).
- **Podgląd 360 px (Poznań, bieżący przelotny deszcz):** zweryfikowano żywe animacje tła i krople deszczu uderzające i spływające po kartach `HeroCard`, `HourlyStrip` i `DailyForecastList`; potwierdzono płynne przewijanie poziome `HourlyStrip` (`scrollLeft` 0 → 240 px przy `pagerScrollLeft = 0`) oraz bezproblemowe ręczne odświeżenie prognozy z pigułki w `HeroCard` bez zawieszenia.
- **Podgląd 320 px (Poznań, przewinięty pasek godzinowy):** potwierdzono brak poziomego overflow strony, poprawną hierarchię i czytelność wszystkich kart, dopasowany pasek „Rower” (`14–17 | Trudne warunki`), działający wskaźnik przewijania `HourlyStrip` i brak ucięć.

### Niezweryfikowane (brak fizycznego urządzenia przez ADB)
- **Fizyczny Xiaomi 12 (Android):** dotykowe przewijanie `HourlyStrip` i `DayDetailChart` wewnątrz natywnego `ReactHorizontalScrollView` (potwierdzenie braku konfliktu gestów na ekranie dotykowym), brak zawieszeń przy wielokrotnym pull-to-refresh na danych komórkowych z przypiętymi widżetami Grafit 3D, płynność nowych animacji tła i `CardRainOverlay` przy 120 Hz oraz instalacja kolejnego wydania APK przez aktualizator OTA.
