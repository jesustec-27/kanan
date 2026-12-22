# `aws-amplify` skill log

A record of every work session: what was done and whether the Agent Toolkit for AWS
skill was used. It is the proof the competition asks for.

| Date | Task | Was the `aws-amplify` skill used? | Evidence |
| --- | --- | --- | --- |
| 2026-12-16 | Install AWS CLI 2.44.1 and the `aws-amplify` skill (v3) in Claude Code | Installation | `01-add-skill-aws-amplify.txt`, `02-herramientas-y-skills.txt` |
| 2026-12-16 | Create the Amplify Gen 2 project with React + Vite + TypeScript, repo structure, linter and formatter | Yes: the skill decided Gen 2 vs Gen 3 and set the scaffolding order (`npm create vite` → `npm create amplify@latest -y` → `ampx sandbox --once`) and the `.gitignore` rules | this log, `docs/arquitectura.md` |
| 2026-12-16 | Deploy the "coming soon" page on Amplify Hosting connected to `main` | Yes: the skill set the sequence `create-app` → IAM service role (with confused deputy protection) → `create-branch` → `start-job`, and Vite's `baseDirectory: dist` | `03-amplify-hosting-app.json`, <https://main.d1u13qwtnbl9gt.amplifyapp.com> |

## Session notes

**2026-12-16.** The first build failed: `npm ci` doesn't sync with `package-lock.json`
because of the Amplify CLI's dev dependency tree (`Missing @aws-cdk/toolkit-lib@1.19.0
from lock file`), not even regenerating the lock from scratch. `amplify.yml` was changed
to `npm install`. Second build: SUCCEED.

**2026-12-16 (second task).** Script `scripts/prueba-datos/prueba-aviso.ts`: Official
Gazette → table of contents → Textract → Bedrock (Nova Micro) → JSON. The `aws-amplify`
skill was not used here: the task doesn't touch Amplify resources, only AWS SDKs.
Result: 2 of 2 notices with correct municipality, file number and dates.

**2026-12-16 (extended to 9 editions).** The remaining 7 editions of 2026 were run. Four
script failures showed up, all fixed and checked against the OCR text: the
table-of-contents line also comes in the plural ("SE OTORGAN PLAZOS PARA CONSULTAS
PÚBLICAS"), the site responds 200 with HTML when the PDF doesn't exist, the same day can
have several editions, and one edition can carry several notices. Final result: 11
notices from 7 editions, 11 of 11 with correct municipality and file number.

**2026-12-16 (data model).** Amplify Data schema with the `Aviso` and `Suscripcion`
models, and the `admin` group in Auth. The `aws-amplify` skill was used: it provided the
authorization rules (`allow.guest().to(['read'])` instead of `allow.publicApiKey()`,
which expires and would have taken the app down mid-judging), the default
`identityPool` mode and the warning that guest access is on out of the box. Deployed
with `npx ampx sandbox --once` after the CDK bootstrap, and checked with
`scripts/prueba-datos/prueba-permisos.ts`: 3 of 3 rules behave as expected against the
real backend.

**2026-12-16 (daily function).** `ingesta-diaria`: scheduled function that reads the
Official Gazette and stores the notices in Amplify Data. The `aws-amplify` skill was
used: it provided the shape of `defineFunction` (the `runtime` goes as a number, the
schedule as cron in the same property), the `getAmplifyDataClientConfig` pattern for
writing from the Lambda, and the hint that data permission goes with `allow.resource()`.
Checked end to end: 11 notices from 7 editions of 2026 stored, with correct coordinates,
and four reloads without duplicates.

**2026-12-16 (non-working days).** Official calendar of non-working days to compute the
deadline, with its legal basis. The `aws-amplify` skill was not used here: the task was
legal research and date logic, without touching Amplify resources. The app's pipeline
was used to read the agreement, which comes scanned in the Official Gazette of December
5, 2025.

**2026-12-17 (map and cards, week 2).** Map with MapLibre and Amazon Location, list with
a municipality filter, card with a countdown in business days and a share-on-WhatsApp
button. The `aws-amplify` skill was used. It provided the backend deployment from the
branch (`ampx pipeline-deploy` in `amplify.yml` and the service role with
`AmplifyBackendDeployFullAccess`, limited to this app's branches) and the geo pattern in
Gen 2: there is no `defineGeo()`, it goes with `backend.createStack()` and
`backend.addOutput()`. Checked at the public URL: 11 notices loaded by the production
function, map with tiles and cards with no errors in the console.

**2026-12-17 (the plot on the card).** Satellite image with the notice's polygon and a
list of other projects within 10 km. The `aws-amplify` skill was not used: the change is
frontend-only and uses the map key that already existed (it already allowed
`geo-maps:GetStaticMap`); the backend wasn't touched.

**2026-12-17 (what is on the plot).** The daily function measures with ESA WorldCover
the hectares of trees and other land cover inside each notice's polygon; new `terreno`
field in `Aviso`. The `aws-amplify` skill was used (Gen 2 functions reference:
dependencies the build bundles, timeout and memory). Tested first in the sandbox
(`ampx sandbox --once` and recomputing the 11 notices) before pushing to `main`.

**2026-12-18 (plot in 3D).** The daily function also stores where the trees are
(`terrenoCeldas` field, 10 m squares in run-length rows) and the app raises them in 3D
on desktop: satellite map, a dry-stone wall (albarrada) along the edge of the plot and
the scenario labeled «Si se desmonta» (If it is cleared). The `aws-amplify` skill was
used (Gen 2: new field in Amplify Data). Tested first in the sandbox
(`ampx sandbox --once` and recomputing the 11 notices) before pushing to `main`.

**2026-12-18 (forest at stake and widget redesign).** The daily function also measures a
100 m strip around each plot (edge effect) and stores where those trees are; the app
adds up «monte en juego» (forest at stake: inside + strip) as a labeled estimate.
Redesign: map as a large card with glass controls and the information in widgets. The
`aws-amplify` skill was used (Gen 2, sandbox first; the SSO session had to be renewed)
before pushing to `main`.

**2026-12-18 (how serious and what to ask in the MIA).** Each card shows an impact level
(low to very high) computed with fixed rules and its reasons (project type, size,
measured trees, mangrove or wetland), and a plain-language explanation plus 4 to 6
questions for the MIA, written by Bedrock (Nova Lite) with hand-written facts per project
type. The `aws-amplify` skill was used (Gen 2: `impacto` field in Amplify Data and
Bedrock permission for a second model). Tested in the sandbox (11 of 11 notices
explained) before pushing to `main`.

## 2026-12-18 · Nearby cenotes and federal projects (`cenotes-y-semarnat` branch)

Known cenotes (Cenote Atlas, ODbL) inside or within 1 km of each plot, on the card, the
3D map and the impact level. Second source: Semarnat's Gaceta Ecológica, with the
Yucatán projects entering federal assessment, read from the PDF and turned into JSON
with Bedrock (Nova Lite, one line at a time). The `aws-amplify` skill was used (Gen 2:
optional `cenotes`, `fuente` and `modalidad` fields in Amplify Data, and the daily
function also checks the gazette). Tested in the sandbox with gazettes 55 to 62 of 2026;
not yet merged into `main`.

## 2026-12-18 · Federal projects: approximate area and forest at stake

Federal projects are placed at the locality the gazette names (INEGI catalog of 9,785
localities) or at the municipal seat. A 2 km (or 5 km) circle around it is measured with
WorldCover, the clearing the gazette declares is read and, if it doesn't say, it is
estimated from the property's surface, marked as an estimate. The map flies to the
dotted area when one is selected. The `aws-amplify` skill was used (Gen 2: optional
`entorno` field in Amplify Data). Tested in the sandbox with gazettes 55 to 62; not yet
merged into `main`.

## 2026-12-18 · Cenotes and federal projects in production

Merge of `cenotes-y-semarnat` into `main` with `--no-ff` (c1d3db6; undone with
`git revert -m 1 c1d3db6`). Amplify Hosting deployment (job 29) successful. In
production: plot and cenotes recomputed (8 of 11 notices with a plot), Semarnat gazettes
55 to 62 loaded (24 projects) and impact explained for 35 of 35. The `aws-amplify` skill
was used (Gen 2).

## 2026-12-18 · Clearing alerts and complaint (`desmonte-y-denuncia` branch)

Every morning the daily function checks Global Forest Watch's vegetation loss alerts
(UMD GLAD DIST-ALERT, high confidence, from half a hectare) inside each notice's
polygon, from one year before to one year after publication. The card shows «Posible
desmonte» (Possible clearing) and a citizen complaint to Profepa already written (art.
190 LGEEPA), which the person reviews and sends. The `aws-amplify` skill was used (Gen 2:
`GFW_API_KEY` secret with `secret()` in the function and optional `alertas` field in
Amplify Data). Tested in the sandbox: 8 plots checked, 2 with alerts. Not yet merged into
`main`.

## 2026-12-18 · Clearing alerts and complaint in production

Merge of `desmonte-y-denuncia` into `main` with `--no-ff` (9be0570; undone with
`git revert -m 1 9be0570`). Amplify Hosting deployment (job 31) successful. `GFW_API_KEY`
secret for the main branch in Parameter Store (SecureString). The correct path is given
by the function's `AMPLIFY_SSM_ENV_CONFIG` (`…/main-branch-<hash>/…`). Check in
production: 8 plots, 2 with alerts (030/2026 and 220/2025). The `aws-amplify` skill was
used (Gen 2).

## 2026-12-19 · Move from Gen 2 to Gen 3 (`gen3` branch)

The `aws-amplify` skill was used (Gen 3). `aws amplifygen3 local init --type fullstack`,
migration with the `aviso` table, the `administrador` table and their row rules (`anon`
reads; only administrators write), `@aws-amplifygen3/backend-client-js` client in the
app and in the ingestion. The daily ingestion moved to a Lambda with an EventBridge rule
(`ingesta/plantilla.yaml`), because Gen 3 has no scheduled tasks. Tested locally: the
2026-06-01 ingestion (Textract + Bedrock) stored 007/2026; `prueba-permisos.ts`, 4 of 4
rules correct. `aws amplifygen3 create` and `deploy` to `preview`
(https://preview-bqoy--kanan-luum.amplify.app): migration applied, 35 notices copied
from DynamoDB, rules correct against the cloud backend.

## 2026-12-19 · Gen 3 in production; Gen 2 turned off

The `aws-amplify` skill was used (Gen 3). `aws amplifygen3 deploy -e production`:
<https://kanan-luum.amplify.app>, migration applied, 35 notices copied from DynamoDB,
`prueba-permisos.ts` 4 of 4 against production. `kanan-ingesta` stack (CloudFormation):
the Lambda wrote 007/2026 to production (13 s) and checked clearing alerts (8 plots, 2
with alerts, same as in Gen 2). Map key `kanan-mapa-gen3`: 200 from the site, 403 from
elsewhere; its value enters the build as `VITE_MAPA_LLAVE`. Gen 2: ingestion schedule
disabled and automatic deployment of `main` turned off; nothing was deleted. `gen3`
merged into `main` (fd3d469).

## 2026-12-19 · Gen 3 connected to GitHub

AWS Amplify app installed on GitHub, only for `jesustec-27/kanan`.
`aws amplifygen3 app edit --git . --git-branch main`: production deploys every push to
`main`; preview, every push to another branch. The `aws-amplify` skill was used (Gen 3).

## 2026-12-19 · Gen 2 deleted

Deleted: the Gen 2 app `d1u13qwtnbl9gt`, the stacks of its `main` branch and of the
sandbox (DynamoDB, AppSync, Cognito with no users, daily function), its two map keys
(`delete-key --force-delete`: Location requires 90 days unused to delete a key with no
expiration), the copies of `GFW_API_KEY` in Parameter Store and the role
`AmplifyBackendRole-d1u13qwtnbl9gt`. `CDKToolkit` remains (the account's CDK bootstrap).
Full daily run of the Lambda in the cloud: Saturday with no Official Gazette edition,
gazette 63-2026 not out yet, alerts on 8 plots (2 with alerts). 26 s.

## 2026-12-19 · Email alarm if the ingestion fails

`ingesta/plantilla.yaml`: SNS topic with an email subscription and CloudWatch alarm
`kanan-ingesta-fallo` (Lambda errors ≥ 1 in 5 minutes, including timeouts). It also
notifies when things are back to normal. The email address is a parameter
(`CORREO_ALERTAS`) and is not stored in the repo.

## 2026-12-20 · Comment generator; WhatsApp Business dropped

State notice card: "Escribe tus observaciones" (Write your comments) assembles the letter
to the SDS from what the person writes and the MIA questions they check
(`src/observaciones.ts`). The `aws-amplify` skill was consulted (Gen 3, Bedrock
integration): a Vite app with no server code would have to expose a public service to
call Bedrock, so the generator reuses the questions Bedrock already writes during
ingestion. Alerts go by email only; WhatsApp Business was removed from the plan.

## 2026-12-20 · Card: a single block for taking part

"Cómo pedir la consulta pública" (How to request the public consultation), "Cómo opinar"
(How to comment), "Qué preguntar al revisar la MIA" (What to ask when reviewing the MIA)
and the complaint were merged into one "Participa" (Take part) block right after the
deadline: one line on what to submit, where and by when; main button in the deadline's
color for the letter and a secondary button to file a complaint. The reasons for the
impact level are collapsed. `impeccable` skill (`aws-amplify` was not used: it didn't
touch Amplify).

## 2026-12-20 · Browser notifications by municipality

The `aws-amplify` skill was used (Gen 3): `aws amplifygen3 local migration create` for
the `suscripcion_push` table (the public can only insert; nobody reads; only addresses of
notification services), and deployment of the `notificaciones` branch to the `preview`
environment. `prueba-permisos.ts` against preview: 8 of 8. Finding: with `insert` only,
the public can't upsert (`ON CONFLICT` needs to read the table): the app does a plain
insert and takes the 409 as "already there". End-to-end test in headless Chrome on
preview: subscription to Ucú, send with `prueba-notificacion.ts` → FCM 201; after
"Dejar de recibir" (Stop receiving) → 410. VAPID private key in Parameter Store
(`/kanan/VAPID_PRIVADA`). Custom icon (dry-stone wall with a tree) instead of the Vite
logo.

## 2026-12-20 · README for the judges

`README.md` rewritten in English: problem, features, architecture, AWS services, trust
and privacy, access rules, error handling, methodology, how it was built (`aws-amplify`
skill and evidence), how to run it, tests, data sources, cost and limits. Screenshots
taken from the production site (`docs/capturas/`). Didn't touch Amplify; the skill was
not used.

## 2026-12-20 · The app survives the browser translator

For judges who don't speak Spanish: fixes so Chrome's translator doesn't crash the app or
freeze texts, and so the filter and notifications use the municipality's real name.
Details in `docs/arquitectura.md`. Didn't touch Amplify; the skill was not used.

## 2026-12-21 · English interface for the judges

All app texts (`src/`), the title, the manifest, the impact level reasons and the
notification text move to English. Letters to the SDS, Semarnat and Profepa stay in
Spanish. The AI's explanation and questions are translated into English with Bedrock
(Nova Lite) during ingestion and stored in `impacto.en`, in the same JSON column (no
migration); `{"traducirImpacto":true}` mode for the existing notices. README updated with
new screenshots. Didn't touch the Amplify configuration; the skill was not used.

## 2026-12-21 · Rules review: Amplify plan

The `aws-amplify` skill was used (Gen 3): the rule asks for "built on the Amplify free
tier"; according to the skill, Basic is Amplify Gen 3's free plan. `aws amplifygen3 app
get`: backend `READY`, 2.62 BCU-hours in December, 1 BCU max, firewall "Secured by
default"; `https://kanan-luum.amplify.app` responds 200.

## 2026-12-21 · Documentation in English

`docs/PLAN.md`, `docs/arquitectura.md`, `docs/investigacion-impacto.md` and this log
translated into English for the judges. File names unchanged so existing links keep
working. Didn't touch Amplify; the skill was not used.

## 2026-12-22 · The daily run hung: 60 s limit per download

On Dec 21 the State server didn't answer at 7:00 and the Lambda waited out its 10 minutes
three times (the run plus Lambda's two automatic retries); the alarm emailed and returned
to OK. Every external download (Official Gazette, Semarnat gazette, Global Forest Watch)
now gives up after 60 s and is retried. Deployed with `sh ingesta/desplegar.sh` and Dec 21
reprocessed: no SDS notice that day, so nothing was lost. The `aws-amplify` skill was used
(Gen 3) to check the production environment and its git connection before pushing to
`main`. `docs/PLAN.md` and `CLAUDE.md` brought up to date with Gen 3.
