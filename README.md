# Kanan Lu'um

> _Kanan Lu'um_ means "take care of the land" in Yucatec Maya.

**Kanan Lu'um tells neighbors, ejidos and community groups in Yucatán, Mexico, when a
project near them enters a public environmental impact consultation, before the
deadline runs out.**

**Live app:** <https://kanan-luum.amplify.app> · **Category:** `#social-good` ·
Built for the _Amplify Your Ideas_ competition (AWS Builder Center).

The interface is in English for the competition demo, so the judges can follow
everything on screen. A Spanish version, the language of the people it serves, is planned
next. The letters the app drafts for the authorities are already in Spanish, because that
is what the authorities accept. Spanish terms are explained the first time they appear.

![Kanan Lu'um on desktop: satellite map of Yucatán with every project under consultation, colored by days left](docs/capturas/mapa.webp)

---

## The problem

When someone asks for an environmental permit in Yucatán (a housing development, a pig
farm, a quarry, a shopping center), the state's Environment Secretariat (_Secretaría de
Desarrollo Sustentable_, SDS) publishes a short notice in the state's official gazette,
the _Diario Oficial del Gobierno del Estado_.

From that day, the public has **5 business days** to review the project's Environmental
Impact Statement (_Manifestación de Impacto Ambiental_, MIA) and submit written
comments. The MIA can only be read **in person**, at the SDS office in downtown Mérida.

Almost nobody finds out in time:

- The notice is one page inside a PDF of 100+ pages, usually a **scanned image**, so it
  can't even be searched.
- It has no map: only a file number, a municipality and a table of UTM coordinates.
- Five business days is barely enough to hear about it, travel to Mérida and write
  something.

Federal projects (published weekly by Semarnat, the federal environment ministry, in its
_Gaceta Ecológica_) have a different trap: there is **no public consultation at all
unless someone from the community asks for one in writing within 10 business days**.

The people most affected (residents of small towns, _comisarías_ and _ejidos_ around
Mérida, where most of the land clearing happens) are the least likely to read the
official gazette.

## What Kanan Lu'um does

Every morning at 7:00 (Mérida time) Kanan Lu'um reads the official gazette and Semarnat's
gazette, extracts every consultation notice with AI, and puts each project on a map with
a business-day countdown. Then it helps people act.

|                            |                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **See it**                 | A map and list of every project under consultation, colored by days left (3+ days, 2 days, last day, closed). Search by name, file number, company or place; filter by municipality.                                                                                                                                                                                                                |
| **Understand it**          | Each project's page (_ficha_) shows the deadline, the land the project covers and **how many hectares of trees are on it today**, measured from satellite data, plus nearby cenotes (the sinkholes that connect to Yucatán's only source of drinking water).                                                                                                                                        |
| **See what could be lost** | On desktop, the project's land is drawn in 3D with the trees standing inside. The **"If it is cleared"** toggle removes them and shows the bare land plus the forest edge that would be affected. It is labeled as a scenario, not a prediction.                                                                                                                                                    |
| **Know how serious it is** | An impact level (low, medium, high, very high) computed with **fixed, visible rules** (project type, size, trees, mangroves and wetlands, cenotes), and a plain-language explanation and questions to ask about the MIA, written by Amazon Bedrock.                                                                                                                                                 |
| **Act**                    | One block at the top of each project page: what to submit, where and by when. **"Write my comments"** builds the written comments for the SDS; for federal projects, **"Write my request"** builds the formal request for a public consultation to Semarnat. The person adds their own words, ticks the AI-suggested questions they want, copies the letter (in Spanish), signs it and delivers it. |
| **Report clearing**        | If satellite deforestation alerts show the land is already being cleared, the page says so, and **"Report it"** opens a ready-to-send complaint to Profepa (the federal environmental enforcement agency), with an option to ask for the reporter's identity to be kept confidential.                                                                                                               |
| **Share it**               | "Share on WhatsApp" sends a ready-made message with a direct link to the project page, for the town's or ejido's WhatsApp groups.                                                                                                                                                                                                                                                                   |
| **Get notified**           | "Notify me of new projects": pick any of Yucatán's 106 municipalities and receive a **browser notification** when a new project there enters consultation. No account, no email, no personal data.                                                                                                                                                                                                  |
| **Works offline**          | The last list is kept on the phone and shown, with its date, when there is no connection.                                                                                                                                                                                                                                                                                                           |

| Today                                                                                                             | If it is cleared                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| ![The project's land in 3D, with the trees measured by satellite standing inside](docs/capturas/terreno-hoy.webp) | ![The same land with the trees removed: cleared land in red and the forest edge within 100 m in amber](docs/capturas/terreno-si-se-desmonta.webp) |

<img src="docs/capturas/ficha-celular.webp" alt="A project page on a phone: 10 business days left to request a federal consultation, and the block to write the request or report clearing" width="300" align="right">

### Who it is for

The main user is someone from a _comisaría_, neighborhood or _ejido_ near a project,
using a phone, often with limited data and limited experience with government
paperwork, who lives on WhatsApp. That is why:

- Nobody has to sign up or log in to anything.
- Everything fits a phone first; buttons are big; contrast meets WCAG AA; motion
  respects `prefers-reduced-motion`; everything on the map is also in the list as text.
- The language is plain, with legal terms explained. It is English for the demo; the
  Spanish version comes next.
- The most important action, writing the comment or the consultation request, is done
  for them, and they only add what they know about their land.

<br clear="right">

---

## How it works

```
Every morning, 7:00 in Mérida (13:00 UTC), on its own:

  Diario Oficial (state, PDF)              Gaceta Ecológica (federal, PDF)
          │ try editions _1 … _5                     │ next weekly issues
          ▼                                          ▼
  ┌───────────────────── Daily Lambda (EventBridge schedule) ─────────────────────┐
  │ 1. Read the table of contents, find "SE OTORGA(N) PLAZO(S) PARA CONSULTA(S)"   │
  │ 2. Cut those pages out of the PDF (pdf-lib) → Amazon Textract (OCR)            │
  │ 3. Amazon Bedrock (Nova Micro) → JSON: type, municipality, file number, UTM…   │
  │ 4. Repair OCR'd coordinates, compute the business-day deadline                 │
  │ 5. Measure the land: ESA WorldCover (trees), Cenote Atlas, GFW clearing alerts │
  │ 6. Impact level (fixed rules) + plain explanation, ES and EN (Nova Lite)       │
  │ 7. Save to Amplify Gen 3 (Postgres)  →  browser notification if it is new      │
  └────────────────────────────────────────────────────────────────────────────────┘
                                     │
          ┌──────────────────────────┴──────────────────────────┐
          ▼                                                     ▼
  Web app (Amplify Hosting)                         Web Push to followers
  map, countdown, 3D land, letters                  of that municipality
          │                                                     │
          ▼                                                     ▼
        Person  ◄───────────────────────────────────────────────┘
          │
          ▼
  "Share on WhatsApp" → the town's groups
```

### The daily ingestion, step by step

1. **Find the edition.** The gazette is published as
   `yucatan.gob.mx/docs/diario_oficial/diarios/YYYY/YYYY-MM-DD_N.pdf`, where `N` is the
   edition of the day. Some days have several, and the notice is not always in the first,
   so the function tries `_1` to `_5`. The site answers `200` with an HTML page for files
   that don't exist, so it checks the first bytes are `%PDF-`.
2. **Find the notice.** The table of contents is real text (no OCR needed). The SDS line
   can be singular or plural ("SE OTORGA PLAZO PARA CONSULTA PÚBLICA" / "SE OTORGAN PLAZOS
   PARA CONSULTAS PÚBLICAS"): searching only the singular silently lost 4 of 7 editions
   in testing.
3. **OCR only what matters.** The notice pages are scanned images. They are cut out of
   the PDF with `pdf-lib` and sent to **Amazon Textract** as bytes: 2 to 5 pages per
   edition instead of 128, and no S3 bucket needed.
4. **Text to data.** **Amazon Bedrock** (`amazon.nova-micro-v1:0`, the smallest and
   cheapest model enabled in the account) turns the text into JSON with the fields of the
   `aviso` table. The response is validated; empty fields become `null`, never guesses.
5. **Repair the coordinates.** Notices include the land's corner points in UTM zone 16N,
   but OCR breaks them in four ways seen in real 2026 notices (an extra digit, thousands
   separators read as decimals, lost decimal points, swapped columns). The code fixes
   them by scale and uses the median, not the mean (one bad point moved a project 70 km).
   If no point is usable, the project is saved **without** a location and flagged as low
   confidence. A point is never invented.
6. **Compute the deadline.** Five business days, starting the next business day, skipping
   weekends and the official non-working days. The 2026 calendar was itself found by the
   same pipeline (it is a scanned notice in the gazette, SAF/1301/2025). For 2027, still
   unpublished, deadlines use only the days fixed by law and are marked "approximate".
   Without the full calendar the date can only come out _earlier_ than the real one,
   never later, so nobody is told they have more time than they do.
7. **Measure the land** (see [Methodology](#methodology-of-the-measurements)).
8. **Save and notify.** Each notice is identified by its file number (_expediente_), so
   re-running a day updates instead of duplicating. If the notice is new and its deadline
   is still open, everyone following that municipality gets a browser notification.

Federal projects follow the same path from Semarnat's weekly _Gaceta Ecológica_ (text PDF,
no OCR). It has no coordinates, so the project is placed at the center of the town it
mentions (INEGI catalog) and drawn as a circle with the project's area, labeled as an
approximate location.

### AWS services

| Service                                 | What it does in Kanan Lu'um                                                                                                                                                    |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **AWS Amplify Gen 3**                   | Hosting (`production` and `preview` environments, deploy on every push to `main`), managed **Postgres** backend with row-level security, Data API. Free Basic plan.            |
| **AWS Lambda + Amazon EventBridge**     | The daily ingestion (7:00 Mérida). Lives outside Amplify because Gen 3 has no scheduled jobs and cuts server code at 60 s; the ingestion takes minutes.                        |
| **Amazon Textract**                     | OCR of the scanned notice pages (`DetectDocumentText`, synchronous, PDF bytes).                                                                                                |
| **Amazon Bedrock**                      | Nova Micro: notice text → structured JSON. Nova Lite: plain-language impact explanation and questions for the MIA, in Spanish, then translated to English for the interface.   |
| **Amazon Location Service**             | Map tiles (Maps API v2): satellite with labels on desktop, monochrome on phones, plus a static satellite image of the land on phones. API key restricted to the app's domains. |
| **AWS Systems Manager Parameter Store** | Encrypted keys: Global Forest Watch API key and the private VAPID key for browser notifications.                                                                               |
| **Amazon CloudWatch + Amazon SNS**      | Alarm and email if a daily run fails or times out.                                                                                                                             |
| **AWS CloudFormation**                  | The ingestion stack (`ingesta/plantilla.yaml`): Lambda, schedule, IAM role, map key, alarm.                                                                                    |
| **AWS Open Data**                       | ESA WorldCover 2021, read directly from the public bucket (only the bytes of each project's window).                                                                           |

The Lambda writes to the Amplify Gen 3 backend by signing with its IAM role (SigV4):
there is no database password or secret key to store. Its role can only connect to the
production backend branch, call Textract, call the two Bedrock models, and read its two
parameters.

---

## Trust, safety and privacy

Kanan Lu'um puts AI between an official document and a person who may act on it, so it is
built to never claim more than it knows.

- **Every project links to the original PDF and page**, and every page says
  "Automatically extracted; check the official document." The full OCR text is stored
  for verification.
- **No human review step.** Waiting for an administrator would eat days of a five-day
  window, so notices are published as extracted. When the extraction is unsure, the page
  says so.
- **Numbers come from public data, with source and year in view.** The impact level is
  computed by fixed rules in code, not by the AI. The AI only writes the plain-language
  explanation and suggested questions, with a hand-written list of facts per project
  type, and is told not to invent numbers or places. They are written in Spanish and
  translated to English for the interface; the letters always use the Spanish questions.
- **"If it is cleared" is a labeled scenario**, never a prediction: the notice does not
  say how much will be cleared; the MIA does.
- **Only public information.** Kanan Lu'um only republishes what is already public in the
  official gazettes. No personal data is collected.
- **The letters are never sent by Kanan Lu'um.** The person reviews, signs and delivers
  them, or sends the complaint from their own email.
- **Notifications without an account.** The database stores only the browser's push
  endpoint and the municipality. Which municipalities a person follows is kept on their
  own phone.

### Access rules (row-level security, `migrations/`)

| Table                              | Public (no login)                          | The daily Lambda                 |
| ---------------------------------- | ------------------------------------------ | -------------------------------- |
| `aviso` (projects)                 | read                                       | read and write                   |
| `suscripcion_push` (notifications) | insert only; can't read or change anything | read; deletes dead subscriptions |
| `administrador`                    | can't read                                 | —                                |

`suscripcion_push` only accepts endpoints from real push services (Google, Mozilla,
Apple, Microsoft), because the Lambda sends requests to them. These rules are tested
against the deployed backend by `scripts/prueba-datos/prueba-permisos.ts` (8 checks).

### Error handling

| What can go wrong                             | What happens                                                                          |
| --------------------------------------------- | ------------------------------------------------------------------------------------- |
| No gazette that day, or the PDF doesn't exist | The run logs it and moves on; HTML-instead-of-PDF is detected.                        |
| Network, Textract or Bedrock fails            | Retried up to 3 times; one source failing doesn't stop the other.                     |
| A server hangs without answering              | Each download gives up after 60 s and is retried, so a run never waits out its limit. |
| Bedrock returns invalid JSON or finds nothing | The run fails loudly.                                                                 |
| Any run fails or exceeds 10 minutes           | CloudWatch alarm → email.                                                             |
| A notice has no file number or municipality   | Not saved, logged for manual review.                                                  |
| Coordinates can't be read                     | Saved without a map point, low confidence; still in the list.                         |
| Satellite service doesn't answer              | The notice is saved anyway, without the measurement.                                  |
| A notification can't be delivered             | Logged; dead subscriptions (404/410) are deleted. Never stops the ingestion.          |
| The English translation of the AI text fails  | The page shows the Spanish text; the notice is saved anyway.                          |
| The phone has no connection                   | The last list saved on the phone is shown, with its date.                             |
| The map fails to load                         | "The map couldn't load. The list has the same information." The list keeps working.   |

---

## Methodology of the measurements

- **Trees on the land.** The land polygon is drawn from the notice's coordinates (only if
  it passes area and self-intersection checks), and the 10 m pixels classified as trees
  by **ESA WorldCover 2021** (v200) are counted. The same is done in a 100 m band around
  it: up to that distance, forest next to a clearing loses large trees and moisture (edge
  effect; Laurance et al. 2002, _Conservation Biology_ 16: 605-618). "Trees" includes
  regrown forest: the satellite can't tell mature forest from young vegetation.
- **Impact level.** Fixed rules in [`compartido/impacto.ts`](compartido/impacto.ts),
  adding points for:
  - project type (0-2: a pig farm or a quarry weighs more than a shopping center);
  - size (1 from 10 ha, 2 from 50 ha);
  - trees at stake (1 from 5 ha, 2 from 30 ha), or, for federal projects, the clearing the
    gazette declares (same thresholds);
  - mangrove or wetland on the land (2), or near a federal project's point (1);
  - a known cenote on the land (2) or within 1 km (1).

  0-1 is low, 2-3 medium, 4-5 high, 6+ very high. These are the project's own criteria,
  not an official standard, and every point's reason is shown under "Why this level".

- **Cenotes nearby.** From the _Cenote Atlas_ (2026, Zenodo 10.5281/zenodo.19715058,
  ODbL), which records 1,369 of Yucatán's thousands of cenotes. The app never says
  "there are none", only "none known".
- **Clearing alerts.** Global Forest Watch (UMD GLAD DIST-ALERT, Landsat and Sentinel-2,
  30 m, weekly), checked every morning for projects with a polygon. Under half a hectare
  is ignored (usually clouds or shadows). An alert is a signal, not proof, so the page
  says "possible clearing" and points to checking on the ground.
- **Federal projects.** The gazette has no coordinates: the point goes to the center of
  the town it names (or of the municipality). The clearing it declares (change of forest
  land use) is shown first; if it doesn't say, it is estimated from WorldCover in a 2 km
  circle (5 km if only the municipality is known), and that estimate does not raise the
  impact level.

---

## How it was built

- **Coding assistant:** Claude Code.
- **Agent Toolkit for AWS, skill `aws-amplify`** (v3), installed with
  `aws agent-toolkit add-skill --skill-name aws-amplify --agent claude-code` and loaded
  for every Amplify task: the project started on Amplify Gen 2 and was moved to Gen 3 on
  December 19, 2026, with the same skill (configuration in `amplify.jsonc`, SQL
  migrations with their access rules, the backend client, deployments to `preview` and
  `production`, rollbacks, backend branches). The browser-notification table and its
  rules were also designed with it: the skill's guidance on grants and row-level security
  is why the public can insert but never read.
- **Evidence** in [`docs/evidencia/`](docs/evidencia/): the output of
  `aws agent-toolkit list-installed-skills` showing `aws-amplify`
  (`02-herramientas-y-skills.txt`), the installation log, and a dated work log
  (`BITACORA.md`) of every task and whether the skill was used.
- **Data first.** Before writing the app, the riskiest part was tested: can AI read these
  scanned notices? Eleven real 2026 notices from 9 editions were extracted and checked by
  hand; that set is now the regression test (`scripts/prueba-datos/prueba-aviso.ts`).
- The design and architecture decisions, and what each test taught, are in
  [`docs/arquitectura.md`](docs/arquitectura.md) and [`docs/PLAN.md`](docs/PLAN.md).

---

## Running it

You need Node 22.12+, Git, Docker, the latest AWS CLI (it includes `aws amplifygen3`) and
AWS credentials for `us-east-1`.

```bash
npm install
aws amplifygen3 local run   # local backend in Docker (Postgres + login) and the Vite dev server
```

`local run` applies the migrations in `migrations/` and passes the local backend's URL and
publishable key to the dev server. The local backend starts empty: to get projects, run
one day of the ingestion against it (see `ingesta/handler.ts`).

Deploying:

```bash
aws amplifygen3 deploy                  # preview environment
aws amplifygen3 deploy -e production    # production (also on every push to main)
sh ingesta/desplegar.sh                 # daily ingestion stack and map key (CloudFormation)
```

Before the first `desplegar.sh`, two encrypted parameters must exist in Parameter Store:
`/kanan/GFW_API_KEY` (Global Forest Watch, see `scripts/gfw-llave.sh`) and
`/kanan/VAPID_PRIVADA` (browser notifications; the public key is in
`compartido/notificaciones.ts`). `.secrets/`, `amplify.local.json`, `.env*` and `.salida/`
are never committed.

| Script                            | What it does                    |
| --------------------------------- | ------------------------------- |
| `npm run dev`                     | Vite dev server                 |
| `npm run build`                   | Type-check and build to `dist/` |
| `npm run lint` / `lint:fix`       | Linter (oxlint)                 |
| `npm run format` / `format:check` | Formatter (Prettier)            |

### Tests (`scripts/prueba-datos/`, run with `npx tsx <file>`)

| Test                       | Checks                                                                    |
| -------------------------- | ------------------------------------------------------------------------- |
| `prueba-aviso.ts`          | Extraction regression: real gazette editions vs. hand-verified notices.   |
| `prueba-coordenadas.ts`    | The OCR coordinate failures seen in real notices land in the right place. |
| `prueba-dias-inhabiles.ts` | Deadlines vs. the official 2026 calendar and the law, including holidays. |
| `prueba-plazo.ts`          | The business-day countdown shown on each page.                            |
| `prueba-gaceta.ts`         | The Semarnat gazette reader, on real 2026 issues.                         |
| `prueba-terreno.ts`        | Land-cover measurement on two real projects.                              |
| `prueba-impacto.ts`        | Impact level rules and the Bedrock explanation.                           |
| `prueba-desmonte.ts`       | Clearing alerts and the complaint text.                                   |
| `prueba-permisos.ts`       | Row-level security as an anonymous visitor (8 checks).                    |
| `prueba-notificacion.ts`   | Sends a test notification to a municipality's followers.                  |

### Repository layout

```
src/            Web app (React + Vite + TypeScript, MapLibre)
compartido/     Code shared by the app and the ingestion: gazette readers, deadlines,
                coordinates, land measurement, impact, notifications, DB types
ingesta/        Daily Lambda, its CloudFormation template and deploy script
migrations/     Postgres schema and access rules (Amplify Gen 3)
public/         Service worker (notifications), web manifest, icons
scripts/        Tests and data-loading scripts
docs/           Plan, architecture, research, screenshots, skill evidence
```

---

## Data sources

| Source                                            | Used for                       | License / terms                           |
| ------------------------------------------------- | ------------------------------ | ----------------------------------------- |
| Diario Oficial del Gobierno del Estado de Yucatán | State consultation notices     | Public official publication               |
| Semarnat, Gaceta Ecológica                        | Federal projects               | Public official publication               |
| ESA WorldCover 2021 v200 (AWS Open Data)          | Trees and land cover, 10 m     | CC BY 4.0                                 |
| Global Forest Watch, UMD GLAD DIST-ALERT          | Clearing alerts, 30 m          | CC BY 4.0                                 |
| Cenote Atlas (2026, Zenodo)                       | Cenotes nearby                 | ODbL                                      |
| INEGI, Catálogo Único de Claves Geoestadísticas   | Municipalities and towns       | Public data, INEGI terms                  |
| Amazon Location Service (HERE, Maxar)             | Base map and satellite imagery | AWS service terms, attribution on the map |

## Cost

Everything runs in `us-east-1`. Amplify Gen 3 (hosting and backend), Lambda, EventBridge,
Parameter Store (standard), CloudWatch and SNS run within the free tier and plans; browser
notifications are free. Textract and Bedrock are pay-per-use: only the 2 to 5 notice pages
per edition go through OCR, and the smallest Nova models are used, so a day costs cents.
An AWS Budgets alert is set at 10 USD.

## Known limitations and next steps

- Extraction is automatic and can be wrong; that is why every page links to the official
  PDF and page.
- 2027 deadlines are approximate until the state publishes its 2027 calendar of
  non-working days (expected in late December); it will be added as soon as it appears.
- Federal projects have an approximate location (the gazette has no coordinates).
- On iPhone, notifications only work after adding Kanan Lu'um to the home screen (an iOS
  rule); the app explains how.
- The legal text of the letters was written for the project and has not yet been
  reviewed by a lawyer.
- The interface is English-only for the demo. The Spanish version (with a language
  switch) is the first thing after the competition; until then, Chrome's built-in
  translator works on the page.
- Next: a public impact counter (projects detected, people following, notifications
  sent), user testing with residents and community groups, and an S3 archive of the
  gazettes if the state ever removes old editions.

## License

[MIT](LICENSE). The data sources keep their own licenses (see [Data sources](#data-sources)).
