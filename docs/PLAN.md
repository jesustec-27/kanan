# Hackathon plan: Kanan

Dec 16, 2026 @Jesús

## Summary and key dates

Kanan ("to care for" in Maya) is a web app that alerts neighbors and organizations in Yucatán when a project enters public consultation for its environmental impact assessment, before the five-business-day window closes. It is entered in [Amplify Your Ideas](https://builder.aws.com/build/hackathons/f6996585-e410-3e91-911c-cffaf779e7ae/amplify-your-ideas-competition), _social good_ category.

**The problem.** The Secretariat of Sustainable Development (Secretaría de Desarrollo Sustentable, SDS) publishes every environmental permit application in the State Official Gazette (Diario Oficial del Estado). From that day there are five business days to review the Environmental Impact Statement (Manifestación de Impacto Ambiental, MIA), and only in person, at its offices in downtown Mérida. Almost nobody finds out in time.

**What the app does:** it reads the Official Gazette every day, extracts the notices with AI, puts them on a map with a countdown, and alerts whoever follows that municipality.

| Date                            | What happens                                        |
| ------------------------------- | --------------------------------------------------- |
| Dec 16–20, 2026                 | Preparation and test with real PDFs                 |
| Dec 21 – Jan 10                 | Three weeks of building                             |
| Jan 14, 2027                    | Our own submission date (one day of margin)         |
| Jan 15, 2027, 23:59 Pacific     | Official deadline (01:59 on Jan 16 in Mérida)       |
| Week of Jan 18                  | Gate 1: top 100                                     |
| Week of Jan 25                  | Gate 2: 50 finalists                                |
| Week of Feb 1                   | One week to revise with the judges' feedback        |
| Week of Feb 22                  | Winners                                             |

**Submission requirements:**

- Web app deployed on AWS Amplify, within the free plan.
- The app must work at its public URL throughout judging.
- Proof that the Amplify skill of the Agent Toolkit for AWS was installed and used to build it.
- GitHub repository with a README.
- Video under 3 minutes showing the app working.
- Article of more than 500 words.
- `#social-good` tag, original work never published before.

**Judging:** technical innovation, execution, usefulness for a specific user, and creativity of the video and the article. Each criterion is worth 25%.

## Who does what: you, the AWS AI and Claude

The "AWS AI" the competition requires does not build the app on its own. It is an add-on for the coding assistant you drive; you decide what gets built and review what it writes.

**1. Agent Toolkit for AWS: the AI that helps you build.** It is a package of _skills_ (expert instructions) and an MCP server installed inside a coding assistant: [Kiro, Claude Code, Cursor or Codex](https://aws.amazon.com/products/developer-tools/agent-toolkit-for-aws/). The [aws-amplify](https://www.skills.sh/aws/agent-toolkit-for-aws/aws-amplify) skill teaches the assistant to use Amplify properly (Gen 3 and Gen 2): hosting, database, sign-in, migrations and deployment. You ask for something ("add subscriptions by municipality"), it writes the code, and you test and correct it.

**2. Amazon Bedrock and Textract: the AI inside your app.** This is something else. Textract reads the text of the scanned pages of the Official Gazette. Bedrock (a language model) turns that text into data: municipality, file number, project type and deadline. This runs in the cloud every day, once the app is published.

**3. Claude (this chat): your planning copilot.** I research, put the plan together and help you write the prompts for the assistant and for Bedrock. I also review code and errors you paste, and help with the video script and the article. I have no access to your AWS account or your computer, so I don't run anything there.

**4. You: the project owner.** You create the accounts, install the tools, guide the assistant, test every feature, talk to real users, record the video and submit.

**Which assistant to use.** Kiro is AWS's assistant; using it looks good to AWS judges. Claude Code is also officially supported. Pick the one you can pay for or already have, and don't switch halfway through the project.

**How to prove you used the skill.** The rules don't say in what format. Keep evidence from day one:

- Screenshot of the `aws agent-toolkit list-installed-skills` command showing `aws-amplify`.
- Screenshots of sessions where the assistant loads the skill.
- A "How it was built" section in the README and in the article.
- Ask in the competition forum or channel what format they expect.

## Architecture

Since Dec 19 everything lives in Amplify Gen 3 (hosting, database and sign-in), except the scheduled function, which is a separate Lambda because Gen 3 has no scheduled tasks (see `docs/arquitectura.md`). Textract and Bedrock are called from the daily function.

```
Every morning (7:00 in Mérida), automatically:
Official Gazette (PDF) → Daily function (Lambda) → Textract → Bedrock → Amplify Data
                                                                          │
                         ┌────────────────────────────────────────────────┤
                         ▼                                                ▼
                  Web app (map, cards)                Notifications (in the ingestion)
                         │                                                │
                         ▼                                                ▼
                      Person  ◄─────────────────────────────  Browser notification
                         │
                         ▼
             Share on WhatsApp → local groups (neighborhood, ejido)
```

The top row runs on its own every morning. The bottom row is what people see: the map, the alert and the button to forward the notice to the town's groups.

## Week-by-week plan

The order protects the riskiest part: first we check that the data can be read, and only then do we build the app. Every week ends with something working at the public URL.

### Week 0 · Dec 16–20 · Preparation and data test

Goal: know whether the idea is viable before investing three weeks.

- [x] Check in the competition's Rules tab that Mexico is eligible.
- [x] Create or review the builder.aws.com profile.
- [x] Create the AWS account and a 10 USD budget alert (AWS Budgets).
- [x] Install Node 20+, Git, AWS CLI 2.35 or newer and the coding assistant. **Done:** AWS CLI 2.44.1 via Homebrew, Claude Code as the assistant.
- [x] Run `aws configure agent-toolkit`, install `aws-amplify` and save the proof screenshot. **Done:** `aws agent-toolkit add-skill --skill-name aws-amplify --agent claude-code` (v3); output saved in `docs/evidencia/`.
- [x] Enable access to a model in Bedrock (for example, Claude Haiku or Amazon Nova) in us-east-1. **Done:** no access request was needed; in this account the serverless models were already enabled. Verified with a real call: `amazon.nova-micro-v1:0`, `amazon.nova-lite-v1:0` and `us.anthropic.claude-haiku-4-5-20251001-v1:0` (the last one exists only as an inference profile, hence the `us.` prefix).
- [x] Download 8–10 Official Gazette editions with SDS notices (list in the to-do section). **Done: 9 editions**, 7 of them with SDS notices. The script downloads them itself: `npx tsx scripts/prueba-datos/prueba-aviso.ts`.
- [x] Manual test: run 3 pages through Textract in the console and paste the text into Bedrock with an extraction prompt. **Done, but automated:** 4 pages through Textract from the script, not by hand in the console.
- [x] Decision: if 3 of 3 notices come out with the correct municipality, file number and date, we continue. If not, see plan B. **We continue:** 2 of 2 notices correct (municipality, file number and dates). Still to extend to the other 7 editions.
- [x] Create the GitHub repo and the Amplify project (React + Vite) with the assistant; first deployment to the public URL. **Done:** <https://github.com/jesustec-27/kanan> and <https://kanan-luum.amplify.app>. It started on Gen 2 and moved to **Gen 3 on Dec 19**; the Gen 2 app was deleted from the account (see `docs/arquitectura.md`).
- [ ] Watch the Official Gazette until the end of December: as soon as the Secretariat of Administration and Finance publishes the **2027 calendar of non-working days**, add it to `compartido/dias-inhabiles.ts` with its edition and page. Until then, 2027 deadlines are marked as approximate.
- [ ] ~~Start the WhatsApp Business process with Meta.~~ **Dropped on Dec 20:** too much paperwork for the timeline. Alerts go through browser notifications; the "Share on WhatsApp" button (`wa.me`) stays.

### Week 1 · Dec 21–27 · Automatic ingestion

Goal: every morning, new notices reach the database on their own. Expect Dec 24–25 to be lost to Christmas.

**Fully done on December 16, five days ahead of plan.**

- [x] Data model in the Gen 3 database (Postgres, `migrations/`): `aviso` and `suscripcion_push`. **Changes from this draft:** `resumen` was removed (`descripcion` already covers it) and `coordenadasUtm`, `lat`, `lng`, `tablajes`, `superficieM2` and `confianza` were added, because the data test showed the notices do carry that information. An `Aviso` is identified by its file number, so reloading a day updates instead of duplicating.
- [x] Daily scheduled function, 7:00 in Mérida: a Lambda with an EventBridge rule (`ingesta/plantilla.yaml`), because Gen 3 has no scheduled tasks. **No S3:** Textract accepts the PDF as bytes and the original document is already public and permanent on the State's website, so storing it again would be a copy of something already published (see `docs/arquitectura.md`).
- [x] Find in the table of contents the line "SE OTORGA PLAZO PARA CONSULTA PÚBLICA" and its page number. **Watch out:** it also comes in the plural, "SE OTORGAN PLAZOS PARA CONSULTAS PÚBLICAS", when the edition carries several notices; searching only for the singular silently missed 4 of 7 editions.
- [x] Textract on that page, and Bedrock to return JSON with the model's fields. The notice takes two pages, not one: the file number is on the second.
- [x] Compute the deadline by counting five business days (excluding weekends and official non-working days). **Done with the official calendar:** 2026's comes from official letter SAF/1301/2025 (Official Gazette 2025-12-05, p. 6) and the general rules of article 55 of the Law of Administrative Acts and Procedures. 2027's **has not been published yet**: in the meantime, 2027 notices carry the date marked as approximate and the card says so.
- [x] Load the known 2026 notices to have demo data. **No manual work needed:** the same daily function was invoked with each date. There are 11 notices in the database, from 7 editions.
- [x] Always store the link to the original PDF and the page, for verification. The full OCR text is also stored in `textoOriginal`.

### Week 2 · Dec 28 – Jan 3 · Map and cards

Goal: a person comes in and understands in 10 seconds what is under consultation near them.

**The main part, done on December 17.** It is already at the public URL, with its own backend.

- [ ] ~~Approximate location with the INEGI catalog.~~ **Not needed for now:** all 11 notices carry UTM coordinates. A notice without coordinates shows up in the list, but not on the map. The catalog gets added if one like that appears.
- [x] Map (MapLibre with Amazon Location Service) with one point per notice, colored by the business days left. Filtering by municipality fits the map to its notices.
- [x] Card for each project: what it is, where, how many business days are left, where to review the MIA and the link to the original notice with its page. **Office hours are not in the notices:** instead of making them up, the card gives the SDS phone number that does appear in the notice's footer.
- [x] "Share on WhatsApp" button with a message ready to forward (`wa.me`). The link opens the card directly (`?aviso=<file number>`).
- [x] List and filter by municipality; mobile-first design.
- [x] Visible notice: "Automatically extracted; check the official document". No human review (decision of Dec 20): the card only warns when the AI read the notice with low confidence.
- [x] Animation pass (`genjutsu` skill, `cast` mode) and final design review (`impeccable` skill). **Done:** the card slides up and down as a sheet and the map flies to the municipality. Every finding of the review was fixed: the back button, the map that failed silently, search, offline copy and long names (see `docs/arquitectura.md`).

### Week 3 · Jan 4–10 · Alerts and polish

Goal: close the full loop, from the published notice to the notification.

- [x] **Decision of Dec 18: no sign-in for the public.** Anyone can come in and read everything from their phone, with no account or password. Row policies in the Gen 3 database let anonymous visitors read; Gen 3 sign-in stays only for the `administrador` table, with no sign-in screen.
- [x] Alerts without an account: **browser notifications** (decided and built on Dec 20). The person picks their municipality and taps "Notify me"; the daily ingestion alerts them to each new project with an open window. Free, no account, no email, no domain. Email was dropped: a Gmail or Outlook sender through SES lands in spam, and a custom domain costs money. **Limit:** on iPhone it only works with Kanan added to the home screen. Test: `scripts/prueba-datos/prueba-notificacion.ts`.
- [x] Comment generator. **Done on Dec 20, without calling Bedrock from the app:** the person writes in their own words and checks the questions for the MIA that Bedrock already drafted during ingestion; the card assembles the letter to the SDS and copies it (`src/observaciones.ts`). For federal notices it assembles the public consultation request to Semarnat (LGEEPA art. 34; Regulations, art. 40). This way there is no public service anyone could use to burn Bedrock spend.
- [ ] Public impact counter: notices detected, people subscribed, alerts sent.
- [ ] Tests with 3–5 real people (neighbors, someone from a collective); note what they don't understand and fix it.
- [x] Error handling: PDF that doesn't exist, empty OCR, invalid Bedrock response, offline phone, map that won't load (table in the README). **Dec 22:** every external download now gives up after 60 s and retries; on Dec 21 the state server hung and the run waited out its 10 minutes three times.

### Week 4 · Jan 11–14 · Deliverables

Goal: submit on January 14 with a stable app.

- [ ] Feature freeze on January 11; bug fixes only.
- [x] Complete README (see the deliverables section). **Done on Dec 20, in English for the judges**, with real screenshots of the published site (`docs/capturas/`). MIT license.
- [x] **Decision of Dec 21: the interface, in English.** The judges have to understand what they see from the moment they arrive. Letters to the authorities stay in Spanish. The AI's explanation and questions are written in Spanish and Bedrock (Nova Lite) translates them into English during ingestion (`impacto.en`); existing notices were translated with `{"traducirImpacto":true}`. README screenshots retaken.
- [ ] Spanish version of the interface, with a language selector (after the competition).
- [ ] Record the video under 3 minutes.
- [ ] Write the article of more than 500 words.
- [ ] Check that the app works on phone and desktop, without being signed in.
- [ ] Submit the project in Builder Center with `#social-good` on January 14.
- [ ] Keep the app running and monitored until the winners are announced (week of Feb 22).

## To-dos only you can do

No AI can create your accounts, accept terms or talk to users for you. These are the first ones, in order.

**Accounts and paperwork**

- [x] Confirm Mexico's eligibility in the Rules tab.
- [x] AWS account with a card; MFA on the root user and work through an IAM Identity Center user (`jesus`, `Admin` role, 12-hour session; renewed with `aws sso login`).
- [x] 10 USD budget alert. Bedrock and Textract are not free, although at this scale they cost cents.
- [x] builder.aws.com profile with the competition tag.

**Installation**

- [x] Node 20+, Git, AWS CLI 2.35+ and the chosen assistant. **Done:** Node 24.14, Git 2.51, AWS CLI 2.44.1, Claude Code.
- [x] Skill installed with `aws agent-toolkit add-skill --skill-name aws-amplify --agent claude-code` (v3). `aws configure agent-toolkit` was not needed.
- [x] Output of `aws agent-toolkit list-installed-skills` saved in `docs/evidencia/02-herramientas-y-skills.txt`, with the log of every session in `docs/evidencia/BITACORA.md`.

**Test data**

These 2026 dates had SDS consultation notices. The file follows the pattern `yucatan.gob.mx/docs/diario_oficial/diarios/2026/2026-MM-DD_N.pdf`, where `N` is the day's edition number (try 1, 2, 3…):

- [x] Jan 9, Jan 19, Apr 17, Jun 1, Jun 9, Jul 3, Aug 19, Aug 28, Dec 2. **All 9 checked.** Seven carry notices (11 in total); July 3 and December 2 have no SDS entry in the table of contents of any of their editions.

**People**

- [ ] Talk to 3–5 possible users: a neighbor from a comisaría, someone from an environmental collective, someone from an ejido. Ask how they find out about projects today and how they would like to receive the alert.
- [ ] Ask permission to use a quote of theirs in the video.

## Risks and plan B

The biggest risk is the automatic reading of the notices; that is why it is tested in week 0.

| Risk                                                               | Signal                                 | Plan B                                                                                           |
| ------------------------------------------------------------------ | -------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Mexico is not eligible                                             | Not listed in Rules                    | Look for another competition with the same app; the work is not lost                             |
| OCR or Bedrock misread the notices                                 | Fewer than 3 of 3 correct in the test  | Human review: the AI proposes, an administrator confirms with one click before publishing        |
| The Official Gazette URL changes or an edition is missing          | The function can't find the PDF        | Retry with `_1` to `_5`, log the error and allow manual upload                                   |
| Costs outside the free plan                                        | Budget alert                           | Lower the frequency, use a small model and process only the SDS pages                           |
| The AI makes up a piece of data                                    | Field with no support in the text      | Always show the link to the original page and mark it "check"                                    |
| The finalist revision (Feb 1–7) clashes with your arrival in Granada | —                                    | Leave the code tidy and a list of improvements ready before traveling                            |

For ethical reasons, the app only publishes what is already public in the Official Gazette, with no additional personal data.

## Final deliverables

All three deliverables tell the same story: a five-day window nobody sees, and an app that makes it visible.

**Repository README**

1. What problem it solves, in two sentences, with the link to the app.
2. Screenshot of the map and of a card.
3. Architecture (the diagram in this document).
4. How it was built: assistant used, `aws-amplify` skill and proof screenshots.
5. How to run it locally (`aws amplifygen3 local run`).
6. Known limits (approximate location, notices that need checking) and next steps.

**Video under 3 minutes**

1. 0:00–0:25 · The problem: the notice in the Official Gazette, five business days, in-person review only.
2. 0:25–0:45 · The person: a neighbor or collective who finds out after the window has closed.
3. 0:45–2:05 · Demo: map, card with countdown, clearing and complaint, share on WhatsApp and the notification on the phone.
4. 2:05–2:35 · How it works inside: Textract, Bedrock and Amplify, and the agent with the skill.
5. 2:35–2:55 · Measured impact and next step.

**Article of more than 500 words.** It has to cover what the rules ask for:

- [ ] How it was built.
- [ ] The problem.
- [ ] An "aha" moment (for example, discovering that the notices come scanned).
- [ ] A useful tip or resource.
- [ ] What was learned.
- [ ] What it costs to run per month (with real figures from your AWS bill).
