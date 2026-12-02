<div align="center">

# STFBus

**Autobuzele din Piatra Neamț, în timp real: pe hartă, pe ecranele din stații și în telefon.**

Concept de platformă pentru transportul public · Administrare · Stații inteligente · Aplicație publică · Creat de [Stefan Vasilescu](https://stefanvasilescu.com)

[![Node.js](https://img.shields.io/badge/Node.js-20+-5FA04E?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Fastify](https://img.shields.io/badge/Fastify-5-000000?style=flat-square&logo=fastify)](https://fastify.dev/)
[![Prisma](https://img.shields.io/badge/Prisma-SQLite-2D3748?style=flat-square&logo=prisma&logoColor=white)](https://www.prisma.io/)
[![MapLibre](https://img.shields.io/badge/MapLibre_GL-OpenStreetMap-396CB2?style=flat-square&logo=maplibre&logoColor=white)](https://maplibre.org/)
[![PWA](https://img.shields.io/badge/PWA-instalabil-5A0FC8?style=flat-square&logo=pwa&logoColor=white)](#aplicația-publică)
[![Licență: PolyForm Noncommercial](https://img.shields.io/badge/Licen%C8%9B%C4%83-PolyForm_Noncommercial_1.0-EF9421?style=flat-square)](#licență)

<br />

<img src="docs/screenshots/cover.webp" alt="Ecranul unei stații în modul de noapte, aplicația publică pe telefon și ecranul stației în modul de zi" width="100%" />

</div>

---

> [!IMPORTANT]
> **STFBus este un concept / demo.** Proiectul **nu este afiliat** în niciun fel cu operatorul local de transport public din Piatra Neamț sau cu Primăria Municipiului Piatra Neamț. Liniile, stațiile și orarele se introduc manual din administrare; linia `DEMO` din `npm run seed:demo` este fictivă, chiar dacă trece pe străzi reale.

## Prezentare

**STFBus** este o platformă completă, cap-coadă, pentru transportul public dintr-un oraș de mărimea Piatra Neamțului: autobuze urmărite prin GPS și stații cu ecrane touchscreen. Totul pornește de la datele introduse de administrator și ajunge, în timp real, la călători:

1. **în administrare** pui liniile, stațiile (exact unde sunt, cu sensul de mers), orarele și autobuzele;
2. **traseul se desenează singur** pe străzi, prin stațiile alese, în două culori: tur și retur;
3. **simulatorul GPS** pornește autobuzele din capăt la orele din orar și le plimbă pe traseu, la nesfârșit, cu viteza ajustată după **traficul real**;
4. **motorul ETA** calculează în cât timp ajunge fiecare autobuz în fiecare stație;
5. **ecranul din stație** și **aplicația publică** afișează sosirile live, devierile și rutele până la destinație.

Simulatorul trimite pozițiile exact ca un GPS adevărat, prin același endpoint. Când apar dispozitivele reale, ele înlocuiesc simulatorul fără nicio altă modificare.

Am construit STFBus ca să arăt cum ar putea arăta, concret și funcțional, transportul public „inteligent” într-un oraș mediu din România: fără promisiuni, cu ceva ce poți porni local într-un minut.

## Cuprins

- [Capturi de ecran](#capturi-de-ecran)
- [Funcționalități](#funcționalități)
- [Tehnologii](#tehnologii)
- [De ce aceste alegeri](#de-ce-aceste-alegeri)
- [Arhitectură](#arhitectură)
- [Structura proiectului](#structura-proiectului)
- [Instalare și pornire](#instalare-și-pornire)
- [Variabile de mediu](#variabile-de-mediu)
- [Configurarea unui ecran de stație](#configurarea-unui-ecran-de-stație)
- [Cum funcționează simulatorul și ETA-ul](#cum-funcționează-simulatorul-și-eta-ul)
- [Conectarea unui GPS real](#conectarea-unui-gps-real)
- [API](#api)
- [Limitări cunoscute](#limitări-cunoscute)
- [Planuri de viitor](#planuri-de-viitor)
- [Contact](#contact)
- [Licență](#licență)

---

## Capturi de ecran

### Administrare

<img src="docs/screenshots/admin-dispecerat.webp" alt="Dispeceratul: harta live cu autobuzele, întârzieri, semnalări recente, starea ecranelor din stații și a traficului" width="100%" />

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/admin-trasee.webp" alt="Constructorul de traseu: stațiile în ordine, traseul calculat automat pe străzi, puncte de trecere" /></td>
    <td width="50%"><img src="docs/screenshots/admin-devieri.webp" alt="Deviere: zona închisă, ruta ocolitoare comparată cu traseul normal, stația ocolită" /></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/admin-statii.webp" alt="Editorul de stații: stația pe hartă, cadranul pentru direcția de mers, partea străzii, facilități" /></td>
    <td width="50%"><img src="docs/screenshots/admin-simulator.webp" alt="Simulatorul GPS: start, pauză, stop, reset, viteza 1×/5×/10×, autobuzele și starea lor" /></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/admin-orare.webp" alt="Orare pe tip de zi și sens, cu generare rapidă la fiecare X minute" /></td>
    <td width="50%"><img src="docs/screenshots/admin-linii.webp" alt="Lista liniilor cu culorile de tur și retur" /></td>
  </tr>
</table>

### Ecranul din stație (kiosk)

<table>
  <tr>
    <td width="25%"><img src="docs/screenshots/kiosk-noapte.webp" alt="Ecranul stației noaptea: sosirile sortate, live GPS sau din orar" /></td>
    <td width="25%"><img src="docs/screenshots/kiosk-zi.webp" alt="Ecranul stației ziua, cu contrast mare pentru lumina de afară" /></td>
    <td width="25%"><img src="docs/screenshots/kiosk-planificator.webp" alt="„Unde vrei să ajungi?”: ruta pe hartă, pașii și codul QR pentru telefon" /></td>
    <td width="25%"><img src="docs/screenshots/kiosk-raport.webp" alt="„Autobuzul nu a venit”: alegerea liniei așteptate" /></td>
  </tr>
</table>

### Aplicația publică

<table>
  <tr>
    <td width="25%"><img src="docs/screenshots/public-harta.webp" alt="Harta cu autobuzele în timp real și traseele colorate" /></td>
    <td width="25%"><img src="docs/screenshots/public-statie.webp" alt="Pagina unei stații cu sosirile live" /></td>
    <td width="25%"><img src="docs/screenshots/public-linie.webp" alt="Pagina unei linii: traseul, autobuzele pe parcurs, harta și orarul" /></td>
    <td width="25%"><img src="docs/screenshots/public-planificator.webp" alt="Planificatorul de călătorie cu variantele directe și cu o schimbare" /></td>
  </tr>
</table>

## Funcționalități

### Administrare (`/admin`)

- **Dispecerat.** Hartă live cu toate autobuzele, întârzierile cele mai mari, semnalările recente, ecranele din stații online/offline, starea providerului de trafic și a simulatorului. Cât timp rețeaua e incompletă, un checklist arată pașii de pornire.
- **Linii.** Cod (M1, M2…), nume („Bl. 40 – Borzogheanu”), o culoare pentru tur și una pentru retur, cu **verificare de contrast** pe harta de zi, pe cea de noapte și pe plăcuța liniei. Culori prea asemănătoare între tur și retur sunt refuzate.
- **Stații pe hartă.** Click pe hartă ca să pui stația exact unde e, drag pentru ajustare, **cadran pentru direcția de mers** (săgeata pe hartă), partea străzii, copertină, ecran inteligent. Căutare, listă și **editare în masă**.
- **Constructor de traseu.** Pentru o linie și un sens alegi stațiile în ordine, iar programul calculează automat **cea mai bună rută pe străzi** prin ele și o desenează în culoarea sensului. Dacă ruta automată nu e cea reală, adaugi **puncte de trecere** și le tragi pe strada corectă. Returul se poate porni din turul inversat. Stațiile fără direcție o primesc automat din traseu.
- **Devieri.** Desenezi o **zonă închisă** (ex. „Centrul închis”) sau alegi un **tronson de stradă** și un interval orar. Sistemul găsește toate liniile afectate, recalculează ruta ocolind zona și îți arată **comparativ traseul normal și devierea**, plus stațiile ocolite. Devierea **nu creează stații noi**: autobuzul sare peste stațiile din zonă și oprește doar în stații existente (cele proprii rămase și, opțional, stațiile existente de pe ruta ocolitoare, pe care le bifezi). Se aplică **doar după aprobare**; la expirarea intervalului liniile **revin automat** pe traseul normal.
- **Orare.** Plecări de la capăt pe sens și tip de zi (lucrătoare, sâmbătă, duminică și sărbători legale, calculate automat, inclusiv Paștele ortodox). Generare rapidă: „la fiecare X minute între HH:MM și HH:MM”.
- **Autobuze.** Număr de parc, înmatriculare, linie, dispozitiv GPS cu **token propriu**, stare, istoricul pozițiilor pe hartă.
- **„Autobuzul nu a venit”.** Lista semnalărilor, **agregare** (3+ semnalări pentru aceeași cursă devin alertă) și **corelare cu GPS-ul**: autobuzul a trecut sau nu pe la stație în intervalul așteptat?
- **Ecrane din stații.** Dispozitivele, stația fiecăruia, ultimul semnal, revocarea token-ului.
- **Simulator GPS.** Start, pauză, stop, reset, viteză 1×, 5×, 10×, starea fiecărui autobuz.

### Ecranul din stație (`/kiosk`)

- **Configurare o singură dată** pe `/kiosk/setup`: te autentifici ca admin, alegi stația, iar dispozitivul primește un **token care nu expiră** (se poate doar revoca din admin). De atunci ecranul rămâne pe stație, inclusiv după restart, reîncărcare sau pierderea internetului.
- **Gândit pentru un ecran portret de ~1080×1920**, lizibil afară de la 1–2 metri: text mare, contrast puternic, ținte de atingere mult peste 64 px, **mod zi/noapte automat** după răsăritul și apusul soarelui în locația stației.
- **Ecran principal:** numele stației, ora, vremea, toate autobuzele care trec prin stație sortate după sosire, cu plăcuța liniei în culoarea ei, destinația, „în 3 min” sau ora, indicatorul **GPS live** sau **din orar**, întârzierea. **Banner de deviere** când o linie e deviată.
- **„Unde vrei să ajungi?”:** tastatură pe ecran cu diacritice, căutare de stații, străzi și locuri, rute **directe și cu o schimbare**, timp total, mers pe jos, unde cobori, ruta pe hartă și un **cod QR** ca să continui pe telefon.
- **„Autobuzul nu a venit”**, cu protecție la spam.
- **Mod kiosk:** fullscreen la prima atingere, fără meniuri și fără selecție de text, revine la ecranul principal după 60 s de inactivitate, **heartbeat** la fiecare minut, reconectare automată și ultimele date păstrate local când nu există internet.

### Aplicația publică

- **Hartă** cu toate autobuzele în timp real (animate lin), traseele colorate tur/retur, stațiile și filtru pe linii.
- **Căutare** de stații, linii și locuri. **Pagină de stație** cu sosirile live. **Pagină de linie** cu traseul, autobuzele aflate pe parcurs, harta și orarul.
- **Planificator de călătorie** din locația ta (geolocație) sau din orice stație până la destinație.
- **Semnalare „autobuzul nu a venit”** din pagina stației.
- **Mobil întâi**, **PWA instalabil**, **favorite** (stații și linii) salvate local, fără cont.

## Tehnologii

| Strat               | Alegere                                                                                   |
| ------------------- | ----------------------------------------------------------------------------------------- |
| Monorepo            | npm workspaces: `apps/web`, `apps/server`, `packages/shared` (tipuri și logică comună)    |
| Backend             | **Node.js** + **Fastify 5** + **TypeScript 5** (strict), rulat cu `tsx`                  |
| Timp real           | **Socket.IO** (poziții la 1 s, sosiri pe stație la 5 s, ceas, stare sistem)               |
| Bază de date        | **Prisma 6** + **SQLite** (schemă portabilă pe PostgreSQL / MySQL)                        |
| Frontend            | **React 19** + **React Router** + **Vite 8** + **Tailwind CSS 4**                         |
| Hartă               | **MapLibre GL JS** + tile-uri vectoriale **OpenStreetMap** (OpenFreeMap), rezervă raster OSM |
| Rutare pe străzi    | **OpenRouteService** (cu cheie) · **Valhalla FOSSGIS** pentru devieri fără cheie · **OSRM** public |
| Trafic              | **TomTom Traffic API** (Flow Segment Data + Incident Details), interfață `TrafficProvider` |
| Geocodare           | **Nominatim** (OpenStreetMap), limitat la Piatra Neamț, cu cache și rate-limit            |
| Vreme               | **Open-Meteo** (fără cheie), cache 15 minute                                              |
| PWA                 | **vite-plugin-pwa** (Workbox)                                                             |
| Tipografie          | **Archivo** (lățime variabilă, pentru coduri și minute) + **Atkinson Hyperlegible Next**  |
| Iconițe             | **Lucide**                                                                                |
| Capturi             | **Playwright** + **sharp** (`npm run screenshots`)                                        |

## De ce aceste alegeri

**Fastify în loc de Express.** E rapid, are validare și limitare de rată ca pluginuri oficiale, iar Socket.IO se atașează direct pe serverul HTTP. Simulatorul trimite o poziție pe secundă pentru fiecare autobuz, deci contează.

**SQLite prin Prisma.** Zero configurare pentru demo: un singur fișier, creat automat la `npm run dev`. Schema evită intenționat enum-urile și coloanele JSON native (câmpurile JSON sunt text), ca trecerea pe PostgreSQL sau MySQL să însemne doar schimbarea `provider`-ului.

**MapLibre + OpenFreeMap.** Hărți vectoriale OpenStreetMap, fără cheie și fără cont, cu stil de zi și de noapte. Dacă OpenFreeMap nu răspunde, harta trece automat pe tile-urile raster OSM.

**Trei motoare de rutare, în cascadă.** OpenRouteService e singurul care știe `avoid_polygons`, necesar pentru devieri, dar cere cheie. Fără cheie, rutarea normală merge prin **OSRM** public, iar devierile prin **Valhalla** (serverul public FOSSGIS, care are `exclude_polygons` și un profil de autobuz). Dacă niciunul nu răspunde, traseul se desenează în linii drepte, **marcat clar** în interfață.

**Trafic real, fără trafic inventat.** TomTom e providerul principal, în spatele unei interfețe `TrafficProvider` (se poate înlocui cu HERE sau Google Routes). Fără cheie sau cu API-ul căzut se folosește un **profil orar de rezervă** pe ore de vârf, iar interfața scrie peste tot **„estimare fără trafic live”**.

**Un singur ceas pentru tot sistemul.** La 5× sau 10×, orarele, ETA-urile și ecranele folosesc același ceas accelerat, ca demo-ul să rămână coerent.

**Atkinson Hyperlegible Next pentru ecranul din stație.** Fontul a fost proiectat pentru lizibilitate maximă (de către Braille Institute). Archivo, cu lățimea variabilă, dă plăcuțelor de linie și minutelor aspectul afișajelor de destinație de pe autobuze.

**Monorepo cu `packages/shared`.** Tipurile, geometria (proiecții pe traseu, poligoane), calendarul sărbătorilor legale și verificarea contrastului sunt aceleași pe server și în browser.

## Arhitectură

```mermaid
flowchart LR
  subgraph Clienti["Clienți (React + MapLibre)"]
    A["Administrare<br/>/admin"]
    K["Ecran stație<br/>/kiosk"]
    P["Aplicație publică (PWA)<br/>/"]
  end

  subgraph Server["apps/server (Fastify + Socket.IO)"]
    API["API REST"]
    WS["WebSocket<br/>poziții · sosiri · ceas"]
    ING["POST /api/gps/ingest"]
    TR["Tracker<br/>potrivire pe traseu, întârziere"]
    ETA["Motor ETA"]
    SIM["Simulator GPS<br/>(worker pe server)"]
    NET["Cache rețea<br/>varianta în vigoare"]
    DET["Devieri<br/>expirare automată"]
    TP["TrafficProvider"]
  end

  DB[("SQLite / PostgreSQL<br/>Prisma")]
  GPS["GPS real<br/>(viitor)"]

  A -- "linii, stații, trasee, orare" --> API
  API --> DB
  DB --> NET
  SIM -- "HTTP + token dispozitiv" --> ING
  GPS -. "același contract" .-> ING
  ING --> TR --> ETA
  NET --> TR
  NET --> SIM
  TP --> ETA
  TP --> SIM
  DET --> NET
  ETA --> WS
  TR --> WS
  WS --> K
  WS --> P
  WS --> A

  ORS["OpenRouteService / Valhalla / OSRM"] --> API
  TT["TomTom Traffic"] --> TP
  NOM["Nominatim"] --> API
```

**Fluxul unei poziții:** simulatorul (sau un GPS real) trimite poziția la `/api/gps/ingest` cu token-ul dispozitivului → **trackerul** o potrivește pe varianta liniei (tur, retur sau deviere), calculează progresul pe traseu, detectează începutul cursei și o potrivește cu orarul → **motorul ETA** estimează sosirile în stațiile următoare → **WebSocket-ul** le trimite ecranelor din stații și aplicației.

## Structura proiectului

```
.
├── apps/
│   ├── server/
│   │   ├── prisma/schema.prisma      # Modelul de date (linii, stații, variante, orare, vehicule…)
│   │   └── src/
│   │       ├── index.ts              # Pornirea serverului: rute, WebSocket, simulator, devieri
│   │       ├── realtime.ts           # Socket.IO: poziții, sosiri pe stație, ceas, stare
│   │       ├── clock.ts              # Ceasul sistemului (accelerat la 5×/10×)
│   │       ├── routes/               # API: linii, stații, variante, orare, vehicule, gps, kiosk,
│   │       │                         #      devieri, rapoarte, planificator, geocodare, vreme
│   │       ├── services/
│   │       │   ├── network.ts        # Cache-ul rețelei și varianta în vigoare (normală / deviere)
│   │       │   ├── routing.ts        # ORS → Valhalla → OSRM → linii drepte
│   │       │   ├── simulator.ts      # Simulatorul GPS
│   │       │   ├── tracker.ts        # Potrivirea pozițiilor pe traseu, întârzieri
│   │       │   ├── eta.ts            # Motorul ETA și sosirile pe stație
│   │       │   ├── planner.ts        # Rute directe și cu o schimbare
│   │       │   ├── detours.ts        # Analiza, aplicarea și expirarea devierilor
│   │       │   └── traffic/          # TrafficProvider, TomTom, profilul orar de rezervă
│   │       └── scripts/seedDemo.ts   # npm run seed:demo / unseed:demo
│   └── web/
│       ├── public/                   # favicon, iconițe PWA
│       └── src/
│           ├── admin/                # Dispecerat, linii, stații, trasee, devieri, orare…
│           ├── kiosk/                # Setup, ecranul stației, planificator, tastatură, raport
│           ├── public/               # Hartă, stație, linie, căutare, favorite, planificator
│           ├── components/           # Hartă (MapLibre), plăcuța de linie, UI, planificator
│           ├── lib/                  # API, WebSocket, autentificare, favorite, formatare
│           └── styles.css            # Tokeni de design (culori, fonturi), Tailwind
├── packages/shared/src/              # Tipuri, geometrie, sărbători legale RO, contrast culori
├── scripts/                          # setup (.env + Prisma), capturi de ecran, iconițe
├── docs/screenshots/                 # Imaginile din README
├── .env.example                      # Variabilele de mediu, explicate
└── LICENSE                           # PolyForm Noncommercial 1.0.0
```

## Instalare și pornire

**Cerințe:** [Node.js](https://nodejs.org/) 20 sau mai nou (recomandat 22 LTS) și npm. Fără bază de date de instalat: SQLite se creează automat.

```bash
git clone https://github.com/stefanutz02/stf-bus.git
cd stf-bus
npm install
npm run dev
```

`npm run dev`:

1. creează `.env` din `.env.example` dacă lipsește;
2. creează / actualizează baza SQLite (`prisma db push`) și generează clientul Prisma;
3. pornește **serverul** (http://localhost:4000), cu **simulatorul GPS** inclus, și **aplicația web** (http://localhost:5173).

| Adresă                              | Ce găsești                                            |
| ----------------------------------- | ----------------------------------------------------- |
| http://localhost:5173/              | Aplicația publică                                     |
| http://localhost:5173/admin         | Administrarea (cont: `admin@stfbus.local` / `stfbus-admin`, din `.env`) |
| http://localhost:5173/kiosk/setup   | Configurarea unui ecran de stație                     |
| http://localhost:5173/kiosk         | Ecranul stației (după configurare)                    |

**Baza pornește goală.** Pentru a vedea imediat simulatorul în acțiune:

```bash
npm run seed:demo      # o singură linie „DEMO”, 14 stații, orar, 3 autobuze
npm run unseed:demo    # o șterge complet, când treci la datele reale
```

### De la zero la autobuze pe hartă

1. **Linii** → *Linie nouă*: cod, nume, culoare tur, culoare retur.
2. **Stații** → *Adaugă stație* → click pe hartă exact unde oprește autobuzul; setează direcția de mers.
3. **Trasee** → alege linia și sensul → click pe stații în ordine → *Salvează și calculează traseul* → *Activează*. Repetă pentru retur.
4. **Orare** → generează plecările („la fiecare 12 minute între 05:00 și 23:00”) pentru fiecare sens și tip de zi.
5. **Autobuze** → adaugă autobuzele și asignează-le pe linie.
6. Simulatorul le preia automat (în cel mult 30 de secunde): pleacă din capăt la orele din orar.

### Build de producție

```bash
npm run build     # construiește apps/web/dist
npm start         # serverul servește API-ul, WebSocket-ul și aplicația web pe portul 4000
```

Comenzi utile: `npm run typecheck`, `npm run screenshots` (regenerează capturile din README, cu `npm run dev` pornit și date în bază), `npm run icons`.

## Variabile de mediu

Toate sunt în [`.env.example`](.env.example), cu explicații. Cele importante:

| Variabilă              | Implicit                     | Rol                                                                 |
| ---------------------- | ---------------------------- | ------------------------------------------------------------------- |
| `PORT`                 | `4000`                       | Portul serverului                                                   |
| `JWT_SECRET`           | –                            | Secretul pentru sesiunile admin. **Schimbă-l.**                     |
| `DATABASE_URL`         | `file:./data/stfbus.db`      | SQLite (relativ la `apps/server/prisma/`) sau URL PostgreSQL/MySQL  |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | `admin@stfbus.local` / `stfbus-admin` | Contul admin creat la prima pornire, dacă nu există niciunul |
| `ORS_API_KEY`          | gol                          | OpenRouteService: rutare + devieri cu `avoid_polygons`              |
| `TOMTOM_API_KEY`       | gol                          | Trafic real. Fără ea: profil orar de rezervă, afișat ca atare       |
| `TOMTOM_DAILY_BUDGET`  | `2000`                       | Câte cereri TomTom pe zi are voie să facă serverul                  |
| `NOMINATIM_URL`        | nominatim.openstreetmap.org  | Geocodare (poți folosi o instanță proprie)                          |
| `NOMINATIM_USER_AGENT` | `STFBus-demo/0.1`            | Identificarea aplicației față de Nominatim (cerută de politica lor) |
| `REF_SPEED_KMH`        | `28`                         | Viteza de referință a unui autobuz în oraș, fără trafic             |
| `DWELL_SECONDS`        | `20`                         | Staționarea medie în stație                                         |
| `LAYOVER_MINUTES`      | `4`                          | Pauza la capăt de linie                                             |
| `PUBLIC_APP_URL`       | gol                          | Adresa publică folosită în codurile QR de pe ecranele din stații    |

### Cum obții cheile (gratuit)

- **TomTom:** cont pe [developer.tomtom.com](https://developer.tomtom.com/) → *Dashboard* → *Keys* → copiază cheia implicită (are acces la Traffic API). Planul gratuit permite ~2.500 de cereri de trafic pe zi; STFBus rămâne sub `TOMTOM_DAILY_BUDGET`.
- **OpenRouteService:** cont pe [openrouteservice.org](https://openrouteservice.org/dev/#/signup) → *Dashboard* → *Tokens* → *Create token* (plan „Standard”, gratuit).

Pune cheile în `.env` și repornește `npm run dev`. Fără ele, totul funcționează în continuare: rutare prin OSRM/Valhalla, ETA-uri cu profil orar.

## Configurarea unui ecran de stație

1. Pe dispozitivul din stație (tabletă sau monitor touch în portret, cu Chrome/Edge), deschide `https://<server>/kiosk/setup`.
2. Autentifică-te cu un cont de administrator.
3. Caută stația și apasă **„Afișează … pe acest ecran”**.
4. Dispozitivul primește un **token permanent**, salvat local. Serverul păstrează doar hash-ul lui.
5. Ecranul trece pe `/kiosk` și rămâne pe acea stație, și după restart.

Recomandări: pornește browserul în modul kiosk (`chrome --kiosk https://<server>/kiosk`) și dezactivează sleep-ul ecranului. Ecranul trimite un **heartbeat** la fiecare minut; în *Administrare → Ecrane din stații* îl vezi online/offline și îi poți **revoca** token-ul. Parametrul `?tema=zi` sau `?tema=noapte` forțează un mod (util la prezentări); implicit, modul se schimbă la răsărit și la apus.

## Cum funcționează simulatorul și ETA-ul

### Simulatorul GPS

- Rulează **pe server**, independent de browser, și pornește odată cu `npm run dev`. Starea (pornit / pauză / oprit, viteza) se păstrează între reporniri.
- Folosește **doar datele din admin**: traseele active (inclusiv devierile în vigoare), orarele și autobuzele asignate.
- Fiecare autobuz **pleacă din capătul liniei la ora din orar**, merge pe geometria reală a traseului cu viteza `REF_SPEED_KMH × factorul de trafic × o mică variație proprie cursei`, accelerează și frânează, **staționează în stații** (`DWELL_SECONDS` ± variație), face **pauză la capăt** (`LAYOVER_MINUTES`), apoi pleacă pe retur la următoarea oră din orar, la nesfârșit.
- **Pornire caldă:** la start, autobuzele libere preiau cursele care, după orar, ar fi trebuit să fie deja pe drum, așa că vezi autobuze în mișcare imediat.
- Dacă o deviere se aplică în timpul unei curse, autobuzul continuă pe ruta ocolitoare din punctul cel mai apropiat.
- Pozițiile sunt trimise prin **HTTP la `POST /api/gps/ingest`**, cu token-ul fiecărui autobuz: același contract ca un GPS real.

### Traficul

- Serverul eșantionează puncte pe trasee (~la 450 m), **deduplicate** între linii, și interoghează **TomTom Flow Segment Data** pentru fiecare.
- Fiecare punct are **cache de minim 3 minute**; intervalul real de reîmprospătare se calculează din `TOMTOM_DAILY_BUDGET` și din numărul de puncte. Nu se interoghează niciodată „per autobuz per secundă”.
- Factorul de trafic = `viteza curentă / viteza în flux liber` (0,15 – 1,05). Incidentele din oraș se citesc la 10 minute.
- Fără cheie sau cu API-ul indisponibil: **profil orar de rezervă** (ore de vârf), marcat explicit „estimare fără trafic live”.

### Motorul ETA

1. **Trackerul** potrivește fiecare poziție pe varianta liniei (distanța față de traseu, direcția de mers, continuitatea), calculează progresul în metri, detectează plecarea din capăt și o potrivește cu ora din orar.
2. Timpul până la o stație = **Σ (lungimea segmentului de 100 m / viteza ajustată la trafic)** + staționarea în stațiile intermediare, corectat ușor cu viteza observată a autobuzului.
3. Estimarea e **netezită în timp** (nu sare de la o secundă la alta) și se recalculează la fiecare poziție nouă și la fiecare actualizare de trafic.
4. **Întârzierea** = sosirea estimată − (ora plecării din orar + timpul planificat până la stație).
5. Cursele din orar fără autobuz urmărit apar ca **„din orar”**; o cursă din orar care coincide cu un autobuz live nu se afișează de două ori.

## Conectarea unui GPS real

1. *Administrare → Autobuze*: fiecare autobuz are un **ID de dispozitiv** și un **token** (butonul de copiere; „Token nou” îl regenerează).
2. Configurează dispozitivul (sau gateway-ul flotei) să trimită pozițiile la:

```http
POST /api/gps/ingest
Authorization: Bearer <token-ul autobuzului>
Content-Type: application/json

{
  "deviceId": "GPS-104",
  "lat": 46.92647,
  "lng": 26.37277,
  "speedKmh": 31.5,
  "bearing": 118,
  "timestamp": "2026-12-02T10:15:00Z",
  "source": "gps"
}
```

Sau în lot (de ex. după o pierdere de semnal), toate pentru același dispozitiv:

```json
{ "source": "gps", "positions": [ { "deviceId": "GPS-104", "lat": 46.9264, "lng": 26.3727, "timestamp": "…" }, { "…": "…" } ] }
```

| Câmp        | Obligatoriu | Detalii                                              |
| ----------- | ----------- | ---------------------------------------------------- |
| `deviceId`  | da          | Trebuie să corespundă token-ului                     |
| `lat`, `lng`| da          | WGS84, grade zecimale                                |
| `speedKmh`  | nu          | Viteza instantanee                                   |
| `bearing`   | nu          | Direcția de mers, 0–360° (0 = nord)                  |
| `timestamp` | nu          | ISO 8601; lipsă = ora serverului                     |

Răspunsuri: `202 { "accepted": n }`, `401` token invalid, `403` vehicul care nu e în serviciu, `400` date invalide. Recomandat: o poziție la 1–5 secunde în mers. Opriți simulatorul (*Simulator GPS → Stop*) când trec autobuzele pe GPS real; nu e nevoie de nicio altă modificare.

## API

Serverul expune API-ul REST pe `http://localhost:4000/api` (rutele marcate 🔒 cer token de admin). Câteva rute importante:

| Metodă | Rută                                   | Ce face                                                  |
| ------ | -------------------------------------- | -------------------------------------------------------- |
| POST   | `/auth/login`                          | Autentificare admin (JWT)                                |
| GET    | `/network`                             | Liniile, stațiile și traseele în vigoare (pentru hartă)  |
| GET    | `/stops/:id/arrivals`                  | Sosirile estimate într-o stație                          |
| GET    | `/live/vehicles`                       | Pozițiile live (aceleași ca pe WebSocket)                |
| GET    | `/plan?fromStop=…&toLat=…&toLng=…`     | Planificator: rute directe și cu o schimbare             |
| GET    | `/geocode?q=…`                         | Căutare stații și locuri în Piatra Neamț                 |
| POST   | `/gps/ingest`                          | Poziții GPS (token de dispozitiv)                        |
| POST   | `/reports`                             | „Autobuzul nu a venit”                                   |
| 🔒 CRUD | `/lines`, `/stops`, `/vehicles`        | Linii, stații (și `/stops/bulk`), autobuze               |
| 🔒 PUT  | `/lines/:id/variants/:direction`       | Lista ordonată de stații a unui traseu                   |
| 🔒 POST | `/variants/:id/route`                  | Calculează traseul pe străzi                             |
| 🔒 PUT  | `/timetables`                          | Orarul unei linii, pe sens și tip de zi                  |
| 🔒 POST | `/closures` · `/closures/:id/apply`    | Închidere → propunere de deviere → aplicare              |
| 🔒 POST | `/sim/start` · `pause` · `stop` · `reset` · `speed` | Controlul simulatorului                     |
| 🔒 POST | `/kiosks` · `/kiosks/:id/revoke`       | Configurarea și revocarea ecranelor din stații           |
| 🔒 GET  | `/reports`                             | Semnalări, agregări și verdictul GPS                     |

**WebSocket (Socket.IO, `/socket.io`):** `vehicles` (la 1 s), `clock`, `system` (simulator + trafic), `network` (rețeaua s-a schimbat), `arrivals` (după `subscribe:stop <id>`).

## Limitări cunoscute

- **Demo, nu produs.** Nu există roluri multiple de utilizatori, audit log sau backup automat. Token-urile GPS ale autobuzelor sunt păstrate în clar (ca simulatorul să le poată folosi); cele de kiosk, doar ca hash.
- **Rutare fără cheie.** Serverele publice OSRM și Valhalla au limite de folosire și pot fi lente. Pentru utilizare reală: OpenRouteService cu cheie sau GraphHopper / Valhalla găzduit propriu.
- **Profilul autobuzului.** OSRM folosește profilul de mașină; străzile interzise autobuzelor sau benzile dedicate nu sunt modelate. Punctele de trecere corectează asta manual.
- **Trafic.** TomTom dă viteza pe segmente de drum, nu pe benzi; bugetul gratuit limitează frecvența actualizărilor la o rețea mare.
- **Planificatorul** caută rute directe și cu cel mult o schimbare, iar mersul pe jos e estimat în linie dreaptă × 1,3.
- **Linii cu un singur sens:** dacă o linie are doar tur, autobuzul revine fără pasageri la capătul de plecare (nu e afișat ca un traseu separat).
- **Ceasul accelerat** (5×/10×) afectează tot sistemul, inclusiv ce văd ecranele din stații. E gândit pentru prezentări.
- Capturile de ecran folosesc linia fictivă **DEMO**.

## Planuri de viitor

- [ ] Import GTFS (și export GTFS / GTFS-Realtime pentru Google Maps și alte aplicații)
- [ ] Notificări push pentru stațiile favorite („M3 ajunge în 5 minute”)
- [ ] Anunțuri audio pe ecranele din stații și mod de accesibilitate pentru nevăzători
- [ ] Gradul de ocupare al autobuzelor (numărătoare de pasageri)
- [ ] Roluri: dispecer, operator, administrator, cu audit log
- [ ] Rutare cu profil real de autobuz (Valhalla sau GraphHopper găzduit propriu)
- [ ] Istoric și statistici: punctualitate pe linii și pe intervale orare
- [ ] Integrare cu plata călătoriei (bilet în aplicație, validare prin QR)

## Contact

- **Website**: [stefanvasilescu.com](https://stefanvasilescu.com)
- **Email**: [contact@stefanvasilescu.com](mailto:contact@stefanvasilescu.com)
- **LinkedIn**: [linkedin.com/in/stefanvasilescu](https://linkedin.com/in/stefanvasilescu)
- **GitHub**: [@stefanutz02](https://github.com/stefanutz02)
- **Vesko Software**: [vesko.ro](https://vesko.ro)
- **Era Innovations**: [erainnovations.ro](https://erainnovations.ro)

## Licență

Acest proiect este licențiat sub **[PolyForm Noncommercial License 1.0.0](LICENSE)**.

### ✅ Ai voie

- să **folosești** proiectul gratuit, în scop personal, educațional sau de cercetare;
- să **studiezi** codul și să **reconstruiești** aplicația;
- să **modifici** și să **adaptezi** codul, și să creezi proiecte noi pornind de la el (de exemplu, pentru alt oraș);
- să **redistribui** codul, original sau modificat;
- școlile, ONG-urile și instituțiile publice îl pot folosi liber, indiferent de sursa de finanțare.

**Condiția:** orice copie sau versiune modificată trebuie să păstreze licența (fișierul `LICENSE` sau link-ul ei) și nota de copyright:

```
Required Notice: Copyright (c) 2026 Stefan Vasilescu (https://stefanvasilescu.com)
```

### ❌ Nu ai voie

- să folosești proiectul sau codul în **scop comercial**: să-l vinzi, să-l oferi ca serviciu plătit (SaaS), să-l incluzi într-un produs comercial sau să-l folosești într-o firmă pentru a obține profit;
- să elimini nota de copyright sau să prezinți proiectul ca fiind al tău.

### TL;DR

> ✅ **Clonează, învață, modifică și adaptează, atâta timp cât păstrezi nota de copyright și nu câștigi bani din el.**
>
> ❌ **Nu-l vinde și nu-l folosi comercial fără acordul meu.**

Pentru o licență comercială sau dacă nu ești sigur că utilizarea ta e permisă, [scrie-mi pe email](mailto:contact@stefanvasilescu.com).

---

<div align="center">

**Construit cu grijă în România, pentru Piatra Neamț.**

STFBus este un concept independent, fără legătură cu operatorul local de transport public.

Dacă proiectul ți-a plăcut, un ⭐ ar însemna mult.

</div>
