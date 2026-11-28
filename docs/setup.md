# Setup and optional providers

## Run the free local demonstration

Requirements: Node.js 24 LTS and npm. No API key, external account, or Docker is required.

1. Run `npm ci` in the repository root.
2. Run `npm run dev`.
3. Open http://127.0.0.1:3000 and select **Enter demo workspace**.

The default configuration makes no speech or AI API requests. It uses fictional patients, prepared sample transcripts, a deterministic sample form, and a local JSON file at `data/clinicscribe.json`. The file is ignored by Git. Use one API server process with this demo file; it is not a distributed database.

## Where keys go later

Copy the root `.env.example` to a new root `.env`. The file belongs beside `package.json`, not inside `apps/web`. Restart `npm run dev` after changing it. `.env` is ignored by both Git and Docker's build context. Never put secret values in a `NEXT_PUBLIC_` variable or commit them.

Leave `APP_MODE=demo` while testing with fictional data. Speech, extraction, and storage choices are independent.

### Speech: optional Sarvam

Set these values only when ready to use your account:

```dotenv
SPEECH_PROVIDER=sarvam
SARVAM_API_KEY=your_key_here
```

The live microphone option and correction microphone then become available. Audio travels from the browser to the server and then to Sarvam; the API key remains server-side. Speech uses the documented Saaras v4 realtime endpoint and PCM format. Real service compatibility, medical vocabulary, accents, and code mixing still need credentialed testing.

Sarvam currently documents signup credits, not unlimited free transcription. Check your available credits and usage dashboard. Do not enable billing or buy credits just to run the sample demonstration.

### Extraction: free local Ollama option

Install Ollama from its official site and download a model supported by your hardware, for example `ollama pull qwen3:8b`. Model downloads require disk space; inference uses your computer's memory and CPU/GPU. There is no hosted API usage charge for local inference, but speed and extraction quality depend on the model and machine.

```dotenv
EXTRACTION_PROVIDER=ollama
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen3:8b
```

Keep Ollama bound to your own machine. This adapter uses `/api/chat` with a JSON schema, validates source quotes, and refuses invalid output. It does not silently send failed requests to Gemini. Paste a fictional transcript through **Paste a transcript**, or use Wispr Flow to dictate into that input. Sample consultations continue to use their labelled prepared output so the demonstration remains predictable.

### Extraction: optional OpenAI

```dotenv
EXTRACTION_PROVIDER=openai
OPENAI_API_KEY=your_key_here
OPENAI_MODEL=gpt-6-luna
```

Uses Chat Completions with a strict JSON schema; the response is then validated and every value must quote the transcript. `gpt-4*` models run at temperature 0; other models use their default. Hosted usage is billed to your OpenAI account, so set a spending limit before sharing a live link.

### Extraction: optional Gemini

```dotenv
EXTRACTION_PROVIDER=gemini
GEMINI_API_KEY=your_key_here
GEMINI_MODEL=gemini-2.5-flash
```

The model value is configurable. Select a currently available, structured-output-capable model in your API account; availability and free quotas can change. The example model is not a guarantee of ongoing access or free usage. A Gemini app subscription does not establish an API allowance.

Gemini's free API tier has limited model access and different data-use terms from its paid tier. Keep all evaluation data fictional. Switching to a paid API account or model requires no change to the consultation interface.

### Records: optional Supabase

```dotenv
APP_MODE=clinic
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your_publishable_anon_key
```

The anon/publishable key is intentionally public; do not use a service-role key. The server authenticates the doctor and accesses records using their user token and database RLS.

1. Apply `supabase/migrations/001_clinic_records.sql`, then `002_normalised_records.sql`, then `003_access_log.sql`, in your project's SQL editor (in that order). Without 003, record access fails in clinic mode because every access must be logged.
2. Create a test doctor through Supabase Auth. Do not use real patient data.
3. As the project administrator, create a clinic and assign the test user's Auth UUID:

```sql
insert into public.clinics(name) values ('Fictional Clinic') returning id;
-- Replace both UUID placeholders with the IDs from your project.
insert into public.clinic_members(user_id,clinic_id)
values ('TEST_AUTH_USER_UUID','CLINIC_UUID');
```

4. Restart the app and sign in with the test doctor's email and password. Demo session creation is disabled in clinic mode.

Sessions end after 30 minutes without activity, or 12 hours at most. The server refreshes the Supabase access token shortly before it expires. In clinic mode sessions are kept in memory unless `SESSION_FILE` is set. That file holds Supabase refresh tokens, so keep it on a protected disk.

Migration 002 stores one row per patient, draft and visit (`clinic_patients`, `clinic_drafts`, `clinic_visits`). Each row has its own RLS policy, and drafts are visible only to their author. Writes go through `save_clinic_changes`, which sends only changed rows and checks a clinic-level version (compare-and-swap). Approved visits are insert-only, and each can be amended once. Existing `clinic_records` data is copied across, and the old aggregate is made read-only. Reads still load the whole clinic each request, so the next step is per-query reads. This is still a prototype schema, not a production hospital schema. Supabase setup and RLS must be verified with two independent test accounts before using that mode. The migration has not been executed because no Supabase project is configured.

## Build, tests, and packaging

```sh
npm test
npm run lint
npm run typecheck
npm run test:e2e
npm run build
```

The Windows browser tests use installed Google Chrome. On Linux run `npx playwright install --with-deps chromium` first. Browser tests should use synthetic demo records and an isolated data file; see `playwright.config.ts`.

Development output is `.next`; production output is `.next-production`, so production builds do not overwrite a running development preview. Run `npm start` after building.

If Docker is available, `docker compose up --build` serves the app on local port 3000 and retains demo records in a named volume. The API listens only inside the container. Verified on 29 Nov 2026: `docker build` and `docker run -p 127.0.0.1:3100:3000 -e WEB_ORIGIN=http://127.0.0.1:3100 ...` served the page, demo sign-in and patient list through port 3100 alone, as the `node` user. On Docker Desktop, the local Ollama service uses `host.docker.internal`; Linux needs an equivalent host-network route. 

## Deploying on one port

With `NEXT_PUBLIC_API_URL` empty (the default), the browser calls `/api/*` on the page's own origin and Next.js forwards it to the API on `127.0.0.1:4000`. A host only needs to expose port 3000 (or the `PORT` it assigns), and session cookies stay first-party. The Docker image is built this way.

Set these on the host:

| Variable | Value |
| --- | --- |
| `WEB_ORIGIN` | The exact public origin, for example `https://clinicscribe.example.com`. Writes from any other origin are refused. |
| `TRUST_PROXY` | Proxies in front of the API: `1` for Next.js alone, `2` behind a platform load balancer (Render, Railway, Fly, Cloud Run). Rate limits then apply per visitor, not to everyone at once. |
| `DEMO_RESET_HOURS` | For a public demo, for example `6`: the fictional starting records are restored at start-up and every 6 hours, so visitors do not see each other's entries. |
| `EXTRACTION_PROVIDER`, `OPENAI_API_KEY`, `OPENAI_MODEL` | As secrets. Set a monthly spending limit in your OpenAI account first; anyone with the link can use it. |

Use HTTPS so the session cookie is marked `Secure`. The `/api` forwarding does not carry WebSockets, so live Sarvam speech needs the API reachable directly: set `NEXT_PUBLIC_API_URL` to its public address at build time and keep it on the same site as the frontend. Hands-free capture with Wispr Flow needs no WebSocket. Do not run the API in a short-lived serverless function.

## Provider references

- Speech API: https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/realtime-streaming
- Sarvam credits/pricing: https://docs.sarvam.ai/api/getting-started/pricing
- OpenAI structured outputs: https://platform.openai.com/docs/guides/structured-outputs
- OpenAI pricing: https://openai.com/api/pricing
- Local structured output: https://docs.ollama.com/capabilities/structured-outputs
- Gemini API pricing and data-use tiers: https://ai.google.dev/gemini-api/docs/pricing
- Supabase plans: https://supabase.com/pricing

Checked during implementation on 27 November 2026. Account-specific availability must still be checked before enabling a provider.
