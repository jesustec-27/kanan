# Kanan architecture

Since December 19, 2026 the app lives on **Amplify Gen 3** (`amplify.jsonc`): hosting
and a managed Postgres backend with sign-in and row-level rules. What Gen 3 doesn't do
(the scheduled ingestion and the map key) lives in a separate CloudFormation stack,
`ingesta/plantilla.yaml`. Textract and Bedrock are called from the daily function.
Region: `us-east-1`. See "The move to Gen 3" below; the sections dated earlier describe
the Gen 2 version.

```
Every morning (7:00 in Mérida = 13:00 UTC), automatically:

  Official Gazette (PDF)
         │  downloads 2026-MM-DD_N.pdf (tries N = 1..5)
         ▼
  Daily function (Lambda, scheduled)
         │  reads the table of contents and looks for "SE OTORGA PLAZO PARA CONSULTA PÚBLICA"
         ▼
  Textract  ──►  text of the notice page (usually scanned)
         ▼
  Bedrock (small model)  ──►  JSON with the fields of the Aviso model
         ▼
  Amplify Gen 3 backend (Postgres, `aviso` table)
         │
         ├──────────────────────────────┐
         ▼                              ▼
  Web app (React + Vite)        Notifications (in the ingestion)
  map, cards, countdown             │
                                    ▼
         │                   Web Push (browser)
         ▼                          │
      Person  ◄─────────────────────┘
         │
         ▼
  "Share on WhatsApp" button (wa.me link) → neighborhood or ejido groups
```

## Pieces

| Piece | Service | Where it lives in the repo |
| --- | --- | --- |
| Hosting | Amplify Gen 3 (`preview` and `production` environments) | `amplify.jsonc` |
| Email sign-in (administrators only) | Gen 3 backend | `amplify.jsonc` (`backend.auth`) |
| Notices and access rules | Gen 3 backend (Postgres + Data API) | `migrations/` |
| Daily ingestion | Lambda + EventBridge rule (CloudFormation) | `ingesta/` |
| Alert if the ingestion fails | CloudWatch alarm + email through SNS | `ingesta/plantilla.yaml` |
| Shared code (ingestion and app) | — | `compartido/` |
| OCR | Amazon Textract | from the daily function |
| Extraction to JSON | Amazon Bedrock | from the daily function |
| Map | MapLibre + Amazon Location Service | `src/` |
| Email | Amazon SES | from the alerts function |

## Decisions

- **Gen 3 since Dec 19** (Gen 2 before). See "The move to Gen 3".
- **The notices do carry UTM coordinates** (zone 16N), with the table of the polygon's
  vertices: that was the case in all 11 notices of the data test. The map uses those
  coordinates, and the INEGI locality catalog stays only as a fallback for notices that
  don't carry them.
- **No S3 in the MVP.** The original plan stored each PDF in Amplify Storage. It isn't
  needed: Textract accepts the PDF as bytes and the original document is already public
  and permanent on `yucatan.gob.mx`, which is exactly the link every card has to show. A
  bucket would be a copy of something already published, with its own permissions and
  cost. It gets added if the Official Gazette starts deleting editions.
- **No page rasterizing.** Synchronous Textract accepts a single-page PDF as bytes, so
  the notice page is cut out with `pdf-lib` and sent directly: no S3, no asynchronous
  operation, no conversion to an image.
- **Bedrock models available in the account** (`us-east-1`, checked on 2026-12-16):
  `amazon.nova-micro-v1:0` and `amazon.nova-lite-v1:0` are on-demand; Claude Haiku 4.5
  only exists as an *inference profile*, so its id carries a prefix:
  `us.anthropic.claude-haiku-4-5-20251001-v1:0`. No access request is needed: in this
  account the serverless models come already enabled. We start with Nova Micro (the
  cheapest) and compare it with Haiku on the real text of a notice.
- **Nothing is published without backing.** Each notice stores `pdfUrl`, `pagina` and
  `textoOriginal`; the interface always shows "Automatically extracted; check the
  official document".

## What the data test taught (2026-12-16)

Eleven notices extracted from 9 editions of 2026, checked by hand against the OCR text.
What the daily function has to respect:

- **The table-of-contents line changes number.** `SE OTORGA PLAZO PARA CONSULTA
  PÚBLICA` with one notice, `SE OTORGAN PLAZOS PARA CONSULTAS PÚBLICAS` with several.
  Searching only for the singular silently missed 4 of 7 editions.
- **A day has several editions** (`_1`, `_2`…) and the notice is not always in the
  first one. All of them have to be checked.
- **One edition carries several notices**, up to two in the test, each two pages long.
  The range goes from the SDS line to the page before the next table-of-contents line.
- **The site responds 200 with an HTML page** when the PDF doesn't exist: check that
  the first bytes are `%PDF-`.
- **The file number format varies** (`007/2026`, `MIA-169/2025`) and its year is not
  the publication year. No validating it with a strict regular expression.
- **The page footer leaks in.** The Secretariat's address (`Calle 64 núm. 437 … Col.
  Centro`) showed up as the project's locality until the prompt explicitly forbade it.
- **The table of contents is read without OCR**: only the notice pages come scanned.
  That is 2 to 5 Textract pages per edition, not the publication's 128.

The script `scripts/prueba-datos/prueba-aviso.ts` stays as the regression test for the
11 notices: run it after every change to the prompt.

## Coordinates and OCR (2026-12-16)

The notices carry the table of the polygon's vertices in UTM zone 16N, but the OCR
mangles them in four ways, all four seen in real 2026 notices:

| Failure | Example | How it is fixed |
| --- | --- | --- |
| One extra digit | `2205434` for `225434` | The median is used, not the mean: one bad vertex moved the point 70 km |
| The thousands comma turns into a period | `221.99318` for `221,993.18` | The scale is corrected by powers of ten |
| The decimal point disappears | `23885268` for `238852.68` | Same, by scale |
| Swapped columns | the northing in X | Detected because the easting and northing bands don't overlap |

The order in which readings are tried matters: one pair sometimes allows two valid
readings, and the wrong one puts the point 56 km north. First the normal column order
is exhausted with the smallest scale adjustment, and only then are the columns
considered swapped.

If no usable vertex remains, the notice is stored **without** latitude or longitude and
with `confianza: baja` (low confidence), to be checked by hand. A point is never made
up. The raw vertices are stored exactly as the OCR read them, in `coordenadasUtm`, so
they can be checked against the PDF.

`scripts/prueba-datos/prueba-coordenadas.ts` checks the eight cases.

## The move to Gen 3 (2026-12-19)

Gen 3 is what AWS recommends today for a new web app. The app does the same as in
Gen 2; what changed is where each piece lives:

| Before (Gen 2) | Now (Gen 3) |
| --- | --- |
| `amplify/data/resource.ts` (AppSync + DynamoDB) | `migrations/*.sql` (Postgres) |
| `allow.guest().to(['read'])`, `allow.group('admin')` | row policies: `anon` reads; only those in `administrador` write |
| `amplify/auth` (Cognito, `admin` group) | Gen 3 sign-in + `administrador` table |
| `generateClient<Schema>()` and `amplify_outputs.json` | `createClient` from `@aws-amplifygen3/backend-client-js`; URL and publishable key enter the build through `vite.config.ts` |
| `defineFunction` with `schedule` | Lambda + EventBridge rule in `ingesta/plantilla.yaml` |
| `secret('GFW_API_KEY')` | Parameter Store, `/kanan/GFW_API_KEY` (SecureString) |
| `CfnAPIKey` + `custom.mapa` | `AWS::Location::APIKey` in the same template; the value enters the build as `VITE_MAPA_LLAVE` (`aws amplifygen3 var set`) |
| `amplify.yml` + `ampx pipeline-deploy` | `aws amplifygen3 deploy` |

- **Why the ingestion is not inside Amplify.** Gen 3 has no scheduled tasks and its
  server code is cut off at 60 seconds; the ingestion takes minutes (PDFs, OCR,
  Bedrock, satellite). It runs in its own Lambda that writes to the Gen 3 backend as
  `service_role`: it signs with SigV4 using its role, which only has
  `amplifygen3:Connect` on the production branch. There is no secret key to store.
- **The columns keep their Gen 2 names** (`"tipoProyecto"`, quoted), so the app and the
  ingestion read and write the same fields without translating.
- **JSON fields are now real `jsonb`**: the ingestion stores objects, not serialized
  text (the `AWSJSON` note below no longer applies). `src/leeJson.ts` accepts both,
  because of the copy stored on phones.
- **The 35 notices were copied** from DynamoDB with `scripts/importar-de-gen2.ts`.
- **`Suscripcion` was not moved**: nothing used it and the alert channel is still to be
  decided (week 3). It gets added as a new migration once decided.
- `compartido/basedatos.ts` is generated by `aws amplifygen3 local gen-types`; it has to
  be regenerated after every migration.

## The daily function

`ingesta/handler.ts` (formerly `amplify/functions/ingesta-diaria`) runs with
`cron(0 13 * * ? *)` in UTC, which is 7:00 in Mérida (Yucatán doesn't observe daylight
saving time). It uses the same module as the regression test,
`compartido/diario-oficial.ts`: a single implementation of the prompt and the cleanup,
so that what is tested is what runs.

- It can be invoked by hand with `{"detail":{"fecha":"2026-06-01"}}` to reload a day.
  Since the notice is identified by its file number, repeating updates instead of
  duplicating.
- Write permission comes from `allow.resource(ingestaDiaria)` **at the schema level**.
  At the model level it doesn't inject the data client's variables and the deployment
  fails with `AMPLIFY_DATA_DEFAULT_NAME is missing`.
- Textract and Bedrock are not Amplify resources: their permission is added by hand in
  `backend.ts`, limited to `textract:DetectDocumentText` and to `bedrock:InvokeModel`
  on the model in use.
- The `a.json()` field is `AWSJSON` in AppSync: it travels serialized with
  `JSON.stringify`, not as an array, or the mutation fails with
  `Variable 'coordenadasUtm' has an invalid value`.
- Each run: 11 s, 199 MB of memory, 2 to 5 Textract pages and one Bedrock call. The
  schedule lives in EventBridge Scheduler, not in EventBridge Rules.

## The deadline (2026-12-16)

The window is five business days, and everything the app promises depends on it. The
rules come from the **Law of Administrative Acts and Procedures of the State of
Yucatán** (Ley de Actos y Procedimientos Administrativos del Estado de Yucatán):

- **Article 55:** non-working days are Saturdays, Sundays, January 1, the first Monday
  of February, Carnival Tuesday, the third Monday of March, May 1, September 16, the
  third Monday of November, December 1 every six years when the Federal Executive is
  handed over, and December 25; "así como aquellos en que se suspendan labores por
  acuerdo del titular de la dependencia correspondiente, publicado en el Diario
  Oficial" (as well as those on which work is suspended by agreement of the head of the
  agency, published in the Official Gazette).
- **Article 58:** time limits are counted in business days and start running on the
  next business day.
- **Article 57:** if the last day falls on a non-working day, the deadline moves to the
  next business day.

That "agreement of the head" is what rules in practice: every December, the
Secretariat of Administration and Finance publishes the next year's calendar for all
state government offices, and **adds days the law doesn't mention**. 2026's (official
letter SAF/1301/2025, Official Gazette 2025-12-05, p. 6) adds Good Friday, May 5,
November 2 and December 18.

That's why `compartido/dias-inhabiles.ts` has two paths:

| Case | What it uses | `fechaLimiteAproximada` |
| --- | --- | --- |
| Year with a published calendar (2026) | the official list, as is | `false` |
| Year without a calendar (2027, as of December 16, 2026) | only the days in article 55 | `true` |

Without a calendar, the calculation **falls short, never long**: non-working days are
missing, so the date comes out earlier than the real one. Saying "due on the 8th" when
it is due on the 9th makes people hurry; the other way round would leave them out of
the window.

The 2026 calendar was found with the app's own pipeline: the notice is in the table of
contents as "DÍAS CONSIDERADOS INHÁBILES PARA EL AÑO 2026" and the page comes scanned,
so Textract read it.

`scripts/prueba-datos/prueba-dias-inhabiles.ts` checks 13 cases, including three
windows that cross a non-working day and 2027's Carnival derived from the date of
Easter.

## The map and the cards (2026-12-17)

- **The backend deploys with the `main` branch.** Until week 1, Amplify Hosting only
  built the frontend, and the data lived in the sandbox. Now `amplify.yml` runs
  `npx ampx pipeline-deploy`, with the role `AmplifyBackendRole-d1u13qwtnbl9gt`, and
  the published app has its own Cognito, AppSync, DynamoDB and daily function. The 11
  notices were reloaded by invoking that function with each date.
- **Only production runs the ingestion on its own.** The sandbox had its own schedule
  and the ingestion was paid for twice every morning. Now `schedule` is only defined
  when `AWS_BRANCH` exists, which Amplify Hosting sets in its build; the sandbox
  function is still there to invoke by hand with a date.
- **Base map: Amazon Location, Maps API v2.** No map resource is needed, only a key
  (`CfnAPIKey` in `backend.ts`) limited to `geo-maps:GetTile` and to the Amplify URL and
  `localhost:5173`. From any other site, the tiles respond 403. CloudFormation doesn't
  return the key's value: an `AwsCustomResource` reads it with `DescribeKey` and
  publishes it in `amplify_outputs.json` as `custom.mapa`. `Monochrome` style, so the
  colored points stand out.
- **MapLibre 6 and Vite: the worker is imported by hand.** MapLibre builds the path to
  `maplibre-gl-worker.mjs` at runtime, Vite doesn't see it and doesn't copy it. Without
  the `import ...?url` + `setWorkerUrl` the map comes out gray, with no visible error
  except "Worker failed to load" in the console.
- **All notices are shown**, including `pendiente_revision` ones, with a line saying a
  person hasn't reviewed them yet. Waiting for an admin's approval would eat days of a
  five-day window. This changes the original "published only" rule.
- **Days left:** `src/plazo.ts` counts the business days from today (in Mérida) to the
  deadline, with the same calendar as `compartido/dias-inhabiles.ts`. Checked in
  `scripts/prueba-datos/prueba-plazo.ts`.
- **Urgency colors** (contrast ≥4.5:1 on white): cenote `#0b6e78` (3 days or more),
  henequén `#8f5c00` (2 left), kankab `#9c2d17` (last day), stone `#69726c` (closed).

## Design review (2026-12-17)

Review with the `impeccable` skill (26/40) and fixes:

- **"Back" closes the card.** Opening a card adds a history entry (`pushState`) and
  `popstate` closes it. If the card was opened from a shared link there is nowhere to
  go back to, so closing only clears the URL.
- **The map says when it fails.** An error before the first render shows "No se pudo
  cargar el mapa. La lista tiene la misma información." (The map couldn't load. The
  list has the same information.), and if the map code doesn't arrive, the app doesn't
  crash.
- **Copy on the phone.** The last list is stored in `localStorage`, without
  `textoOriginal`. It appears instantly while the new one arrives (the first response
  takes 2–3 s) and works offline, with the date it was saved.
- **Long names.** The Samahil notice quotes the title of the application ("Manifiesto
  de Impacto Ambiental por la Operación de una Granja Avícola en el Municipio de
  Samahil"). Bedrock copied it correctly, so the prompt is left alone: if the name is
  over 45 characters or repeats the type, the title uses the type, and the full name
  appears on the card as "Nombre en el aviso" (Name in the notice).
- **Search** by name, file number, company or place, accent-insensitive.
- **The font is served from the same domain** (`@fontsource`, Latin only, 37 KB)
  instead of Google Fonts.
- No colored side border in the list: the urgency color goes on the number, which now
  says "días" (days). For closed notices, the main button is the original notice.

## The browser translator (2026-12-20)

So the judges can use the app with Chrome's translator. With a translator simulator
(it replaces each text with `<font>`, like Chrome) the app was walked through with and
without translation and the texts were compared:

- **It crashed**: opening a nearby project from a card left a blank screen
  (`NotFoundError: removeChild`, facebook/react#11538).
- **Frozen texts**: counters and changing texts went stale, because React updates the
  original text, which the translator has already taken out.
- **The filter and "Avisarme" (Notify me) used the translated name**: the `<option>`
  elements had no `value`, so "Progreso" became "Progress" and the subscription would
  never have matched the notices.

Fix: `src/traductor.ts` (loaded before React) records which `<font>` replaced each
text; if React changes, removes or inserts next to a replaced text, it uses or returns
the original. Municipalities carry `value` and `translate="no"`, like the app's name and
the letters (they are submitted in Spanish). `font { display: contents }` keeps the
translated text from splitting into boxes inside buttons. After the fix, the
walkthrough shows zero differences with both ways the translator replaces texts.
