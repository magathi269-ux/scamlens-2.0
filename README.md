# ScamLens 2.0 — Everyday Digital Safety Guide

Team AMNEX · **Financial inclusion & multilingual digital safety**

ScamLens helps people understand suspicious messages, harmful conversations and potentially misleading claims. The new LLM-powered intent-to-action guide combines a possible sender intent with the recipient’s situation to offer source-linked safety steps. This is an educational prototype, not an automated moderation, fraud or truth verdict.

**Unleash LLM Innovation Challenge:** [Architecture, local LLM setup, and demo guide](docs/CHALLENGE.md).

The original [ScamLens](https://github.com/divakar-raj/ScamLens) project inspired the explainable scam categories, multilingual guidance, link inspection and React/Capacitor + FastAPI architecture. Version 2.0 adds social safety, claim checking, optional audio, and a new privacy-first interface. The original repository is untouched.

## What works

| Feature | Status |
| --- | --- |
| Scam inspection | On-device and backend rules: credential requests, urgency, payment, reward, account warnings, suspicious URL structures |
| Social inspection | On-device and backend rules: possible harassment, identity-based abuse and intimidation; contextual review notices |
| Multilingual guidance | English, Tamil, Hindi, Tanglish, Hinglish (limited hand-authored patterns; not a validated multilingual classifier) |
| Semantic intent | Local Qwen2.5 via Ollama or optional hosted Groq; model intent and exact evidence validation; model setup required |
| Guided recovery | Before action / details shared / money sent; curated multilingual checklists, 1930/report portal for India, user-controlled sharing and local read aloud |
| Screenshot | Consent-based local-server OCR using optional Tesseract; review editable text before analysis |
| Online claim checker | Optional Google Fact Check Tools search; presents related published reviews, never an automatic true/false verdict |
| Audio | Optional Groq Whisper speech-to-text, then the selected text inspector; segment timestamps when matched; API key required |
| Offline | Text analysis stays on-device; production browser app shell has an offline cache after initial successful load |
| Android | Capacitor configuration and build scripts included; native build and device testing remain to be done |

Video extraction, model evaluation on expanded multilingual datasets, and native Android sharing/SMS handling are future work. Model response validation is tested with mocked responses, not live model inference or credentials. Browser Web Share and local-voice support depend on the device.

## Workflow

```mermaid
flowchart LR
  A[User pastes text or selects audio] --> B{Content type}
  B -->|Text| C[On-device rules]
  B -->|Audio + consent| D[FastAPI / Whisper]
  D --> E[Transcript]
  E --> F[Server rules]
  C --> G{Online analysis permitted?}
  G -->|No| H[Private local report]
  G -->|Yes| F
  F --> I{Selected mode}
  I -->|Scam or social| J[Optional Groq context]
  I -->|Claim| K[Optional published fact-check search]
  J --> L[Evidence and next steps]
  K --> L
```

- Scores are heuristic warning-indicator totals, not calibrated probabilities or confidence. A low score does not mean a message is safe.
- Submitted links are parsed but never fetched. A domain that has no suspicious formatting is still unverified.
- Text is never sent over the network by default. AI is opt-in with a preview of masked text; masking is best-effort and may miss personal information. Online fact-checks and audio use their configured external services. Screenshot OCR sends the chosen image to the configured backend with consent; extraction itself is local to the server. No message, screenshot or audio history is stored by the app. External services have their own policies.
- Quoted, reported, multilingual and sarcastic content can be misunderstood. Human review is necessary. Neither blocking nor reporting is automatic.

## Run locally — Windows / VS Code

Install Git, Python 3.12 and Node.js 22 or newer. Open a terminal:

```powershell
git clone https://github.com/magathi269-ux/scamlens-2.0.git
cd scamlens-2.0
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
.venv\Scripts\python.exe -m uvicorn backend.main:app --reload --port 8000
```

Keep this terminal open. Open a second terminal in the same repository:

```powershell
cd frontend
npm ci
npm run dev
```

Open **http://localhost:5173** in your browser. API documentation is at **http://localhost:8000/docs**. Offline text rules work without any API key. The frontend development server proxies API requests to port 8000.

### Turn on local LLM intent detection (recommended for the challenge)

Install Ollama on the backend computer, then run:

```powershell
ollama pull qwen2.5:7b
```

Copy `backend/.env.example` to `backend/.env` and set:

```dotenv
SCAMLENS_LOCAL_LLM=1
OLLAMA_MODEL=qwen2.5:7b
```

Restart FastAPI, then enable the AI checkbox in the application. The model is Apache-2.0 licensed ([model card](https://huggingface.co/Qwen/Qwen2.5-7B-Instruct)); the application invokes the local Ollama chat API over loopback. The model integration is implemented, but you must run the model and perform live evaluation before presenting AI results.

### Optional screenshot OCR

Install the Tesseract OCR executable separately and ensure it is available on PATH. English text needs the `eng` language data; install `tam` and `hin` language packs to improve Tamil and Hindi screenshot extraction. The Photo tab uploads the selected screenshot only with consent, extracts text on the server, and returns it for editing. No third-party OCR service receives the screenshot. Without Tesseract, paste messages as text instead.

### Turn on the optional hosted features

From the repository root, copy the example configuration:

```powershell
Copy-Item backend\.env.example backend\.env
```

Open `backend/.env` in VS Code. Set only the keys you have:

```dotenv
SCAMLENS_LOCAL_LLM=0
GROQ_API_KEY=your_groq_key
GROQ_MODEL=llama-3.3-70b-versatile
GROQ_AUDIO_MODEL=whisper-large-v3-turbo
FACTCHECK_API_KEY=your_google_factcheck_key
```

Restart the backend. Never put these values in the frontend or commit your `.env`. Online AI/audio requires a Groq key; claim search requires a Google API key with the Fact Check Tools API enabled. Provider fees, model availability, account eligibility and limits may apply. Use authorized credentials and avoid sending private content.

### Production web build

```powershell
cd frontend
npm ci
npm run build
cd ..
.venv\Scripts\python.exe -m uvicorn backend.main:app --port 8000
```

Open http://localhost:8000. FastAPI serves the built frontend. The browser service worker caches only the app shell and static assets, not API results. Visit once online before using text mode offline.

### Android development

With Android Studio, Android SDK 36, JDK 21 and Node 22+ installed, you can run the on-device text inspector without an API key. To enable optional online features, set `VITE_API_BASE_URL` in `frontend/.env` to your own HTTPS-deployed FastAPI backend. Then run:

```powershell
cd frontend
npm ci
npm run android:add
npm run android:sync
npm run android:open
```

Run from Android Studio on an emulator or device, or select Build > Build APK(s) to create a debug APK. The Android debug APK GitHub Actions workflow also attempts a build on pushes to main; a successful run provides an APK artifact in its summary. The server must allow the actual Capacitor origin. Do not put API keys in Vite variables. Android is not yet device-tested, and automatic SMS scanning is intentionally not enabled.

## Project structure

```text
backend/
  main.py          FastAPI routes, validation, online orchestration
  detector.py      Shared-rule scoring and timestamp association
  providers.py     Groq chat/audio and Google fact-check integrations
  tests/           API and detector unit tests
frontend/
  src/App.jsx      React inspection experience
  src/engine.js    On-device detection
  src/styles.css   Responsive UI
  vite.config.js   API proxy and offline shell
shared/
  rules.json       Multilingual rules and guidance
```

## API

| Endpoint | Purpose |
| --- | --- |
| GET /api/health | Report enabled services (no secrets) |
| POST /api/analyze | JSON: text, mode (scam/social/claim), language, allow_online |
| POST /api/audio | Multipart: file, mode, language, consent |

Audio input is limited to 10 MB and transcript analysis to 5,000 characters. Text is limited to 5,000 characters. No submitted URLs are visited. Deployment to a public server requires further hardening: authentication, per-user quotas and rate limiting, reverse-proxy body limits, provider monitoring, consent notices, and broader multilingual validation. Do not advertise this prototype as a production-grade safety detector.

## Tests
```powershell
python -m unittest discover -s backend/tests -v
cd frontend
npm test
npm run build
```

Mocked provider tests cover fallback, exact evidence, claim review status and transcript timestamps. GitHub Actions also runs these checks on each push. 

## Technical references

- [Groq speech-to-text](https://console.groq.com/docs/speech-to-text)
- [Groq API reference](https://console.groq.com/docs/api-reference)
- [Google Fact Check Tools claims search](https://developers.google.com/fact-check/tools/api/reference/rest/v1alpha1/claims/search)
- [National Cyber Crime Reporting Portal (India)](https://cybercrime.gov.in/)
