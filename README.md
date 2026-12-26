# FitRaho

## Objective

FitRaho is a mobile-first gym companion for beginners in India. Its coach, SunoBhai, is designed to help people log sets and adapt a workout in their preferred language. Workout changes are reviewed on screen before confirmation.

## Architecture

![FitRaho architecture showing the browser, Supabase, and Sarvam voice flow, the workout demo, and planned IndexedDB and offline support](docs/images/fitraho-architecture-workflow.png)

### Voice demo

1. **Browser.** The Vercel-hosted React and Vite client records up to 10 seconds, converts the clip to 16 kHz mono PCM WAV, and sends it to `/command`.
2. **Command.** The Supabase Edge Function checks the demo code and recording. It reserves quota in Postgres before each Sarvam call, then returns the transcript and a validated intent. Clear pain reports take priority before model extraction.
3. **Reply.** In a workout, the browser shows the transcript and any proposed change. Set logs and exercise substitutions require a confirmation tap. The standalone rep-count demo calls `/speak` for WAV audio after its own access and quota checks.

| Sarvam product            | Role                                                 |
| ------------------------- | ---------------------------------------------------- |
| Saaras v4                 | Transcribes the recording                            |
| Sarvam 105B Conversations | Extracts a workout intent into a structured response |
| Bulbul v4 Flash           | Speaks the localized reply as WAV audio              |

The browser holds the demo code in memory. Supabase holds the Sarvam key and service role key on the server. Keep recordings and transcripts out of logs and commits.

## Current status

- **Task 9 passed its local command tests.** The checks used mocked Sarvam replies and command examples in English, Hindi, Gujarati, Marathi, and Tamil. Follow-up tests cover additional pain and negation wording and verify that a rep clarification keeps the original weight and effort. The browser rerun, live Sarvam smoke test, and native review of the new prompts are pending.
- **Task 8 complete for the demo.** English, Hindi, Gujarati, Marathi, and Tamil passed automated localization checks and the project owner's interface and safety review. Change the language from the welcome screen, Settings, or the workout header.
- **Task 7 complete.** IndexedDB preserves workout history and terminal pain stops across reloads. Active workouts reopen paused. After the first successful precache, plan review, manual logging, history, and pain stop work offline. App updates wait until the workout is closed and local changes are saved. The exit gate passed in Chromium and WebKit.
- **Task 6 complete.** The TypeScript workout engine handles session transitions, set logging and corrections, confirmed substitutions, and undo. A pain stop ends the session immediately, preserves confirmed sets, and cancels pending changes. All 82 state-machine tests passed with 98.64% workout branch coverage.
- **Task 5 complete for the demo.** Onboarding generates beginner plans for 20-, 30-, and 45-minute targets on one to three nonconsecutive days. The preview uses selected machines or dumbbells and shows estimates that include warm-up and rest. The catalogue is for demonstration until a qualified reviewer signs off on exercise guidance and adjustment bounds.
- **Task 4 complete.** The FitRaho preview includes onboarding, a weekly plan, manual set logging, workout adjustments, a rest timer, and a session summary. It uses sample data and simulated microphone feedback.
- **Task 3 phone checks.** Live recognition and playback passed in English, Hindi, Gujarati, Marathi, and Tamil on Android Chrome and iPhone Safari.
- **Task 3 closed.** Phone testing showed similar latency on Wi-Fi and mobile data. Checks for microphone release and tapping Record to interrupt speech on both phones carry forward to the full voice interface.
- **Planned.** Integrate live voice coaching into the workout screens.

## Try the voice demo

Open the protected preview and sign in to Vercel. Ask the maintainer for the demo code. [Open the voice test](https://sunobhai-task1-1l0al0f4d-suraj-kumars-projects-532502d9.vercel.app/voice-test)

1. Enter the code and pick your language.
2. Tap **Record**, allow microphone access, and say a rep count such as “I did eight reps” or “Maine aath reps kiye.”
3. Tap **Send**. If you reach the 10-second limit, the app sends the clip for you. Keep the tab visible through playback.
4. Tap **Record** during playback to interrupt and start a new turn. Tap **Cancel** to discard it.

In the standalone demo, say a number to get a spoken response. A phrase such as “I did push-ups” shows the transcript and asks for a single rep count. If the browser blocks autoplay, tap **Replay** to hear the reply.

### Try commands in a demo workout

On a build with Task 9 and the matching Supabase `command` function, start a sample workout and open **Voice test** from the exercise card. Enter the demo code and select a language. Say “8 reps, very heavy” and check the count and effort in the preview. **Cancel** leaves the workout unchanged. **Confirm set** saves one set. With machines and dumbbells available, “Machine busy hai” can show an approved replacement for review. Shorter schedules and load feedback are previews.

Use a sample session for safety checks. A phrase matched by the pain detector, such as “8 reps, knee pain,” should stop the session and preserve previously confirmed sets. The **Pain / Stop session** button remains available throughout the active workout.

## Run locally

Use Node.js 22.12 or later on the 22.x line.

```bash
npm ci
npm run start -- --host localhost --port 5173 --strictPort
```

Open FitRaho and select **Get started**, choose your preferences, and select **Preview plan** to generate a demo routine. Select **Explore demo → Start workout** to try the default routine. Use **Log set** or **Adjust workout**, then confirm the change. **Pain / Stop session** ends the session and stays in effect after reload once saved. [Open the local workout demo](http://localhost:5173/)

Use the development server at `http://localhost:5173` for the local voice test. The hosted service allows that exact local origin and requires a valid demo code and available provider quota. Uploads from the production preview at `http://127.0.0.1:4173` are rejected. [Open the local voice test](http://localhost:5173/voice-test)

### Try offline workouts

```bash
npm run build
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

Open the production preview and wait for **Ready for offline use.** Disconnect and reload to try manual workouts. Voice requests require a connection. Workout history is saved in the current browser profile for that site address. Open **Settings → Install FitRaho** for installation options. [Open the production preview](http://127.0.0.1:4173/)

### Use your own backend

Create a Supabase project, sign in with the Supabase CLI, and apply the quota migration before deploying the functions.

```bash
project_ref=YOUR_SUPABASE_PROJECT_REF
npx supabase@2.122.1 link --project-ref "$project_ref"
npx supabase@2.122.1 db push
npx supabase@2.122.1 functions deploy command --use-api --project-ref "$project_ref"
npx supabase@2.122.1 functions deploy speak --use-api --project-ref "$project_ref"
```

Set these Edge Function secrets in your Supabase project.

| Secret                 | Value                                                                            |
| ---------------------- | -------------------------------------------------------------------------------- |
| `DEMO_CODE`            | A private code you share with testers                                            |
| `SARVAM_API_KEY`       | Your Sarvam API key                                                              |
| `WEB_ORIGIN`           | The exact HTTPS origin of your Vercel deployment, without a trailing slash       |
| `DAILY_PROVIDER_LIMIT` | Start at `0`. Raise it for a scheduled live test and restore `0` after the test. |

Replace the Supabase project URL in [the voice client](src/voice/client.ts) and in the `connect-src` policy in [vercel.json](vercel.json) before deploying your frontend to Vercel. Set `WEB_ORIGIN` to match the URL you plan to open.

The daily limit counts upstream calls and resets at midnight UTC. A successful turn usually uses three calls. Track credit spend in Sarvam Billing because the call limit does not cap spending across days.

## Verify changes

```bash
npx playwright install --with-deps chromium webkit
npm run verify
```

`npm run verify` runs type checks, lint, formatting, unit tests, an npm audit, secret scans, a production build, and browser tests. The browser tests intercept both voice endpoints.

Run `npm test -- src/domain/session.test.ts` to check the workout state machine on its own.

Run the Edge Function tests with Deno 2.9.10. For the quota tests, install Docker and the PostgreSQL client tools (`psql`, `createdb`, and `dropdb`), then start the local Supabase database.

```bash
npm run test:backend
npx supabase@2.122.1 db start
npm run test:db
```

### Localization review

Run `npm run test:i18n` to check dictionary completeness, interpolation, units, and exercise aliases. For release, have a native reader review each of `en-IN`, `hi-IN`, `gu-IN`, `mr-IN`, and `ta-IN` in the production preview.

1. Open every screen in the selected language. Check navigation, settings, onboarding validation, exercise names and instructions, adjustment confirmations, history, and the voice-test prompts. Check the script and accessible names at phone width.
2. Start a workout and log a set. Switch languages from the workout header, then reload. Check the current exercise, recorded reps, and time units. Review the decimal weight label and exercise aliases in the locale dictionary and alias lookup.
3. Try **Pain / Stop session** during an active workout. Check that the localized warning clearly says the session cannot be resumed and previously confirmed sets remain available. Review the 18+ scope and demonstration guidance as well.
4. Record the locale, reviewer, date, and pass or requested edits for both the interface and safety copy. Run the affected review again after corrections.

Task 8 passed 37 checks covering 209 translation keys per locale. Its follow-up browser tests used synthetic recordings and mocked replies. Independent review of the new voice response error remains pending.

[Locale dictionaries](src/i18n/locales) · [Exercise alias lookup](src/i18n/input.ts)

## Troubleshoot the demo

| Symptom                        | What to check                                                                                                       |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `401`                          | Re-enter the demo code.                                                                                             |
| `403`                          | Match `WEB_ORIGIN` to the deployed frontend's origin.                                                               |
| No voice response received     | The recording finished, but the app could not get a response. Check the connection and the voice-test URL.          |
| Voice budget exhausted (`402`) | Check `DAILY_PROVIDER_LIMIT` and the calls reserved for the current UTC day. A limit of `0` pauses live voice.      |
| `429`                          | Wait for the minute rate limit to reset.                                                                            |
| Request timed out              | Try again after checking the connection. The client allows 15 seconds per request, including the response download. |
