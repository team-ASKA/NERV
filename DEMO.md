# Running NERV locally (demo setup)

Everything runs on one machine with one command. You don't need Supabase,
Firebase, Redis, or the worker.

```bash
npm install
npm run dev          # http://localhost:5173 — SPA + /api on one origin
```

`npm run dev` copies the on-device ML assets into `public/` first: Silero VAD,
ONNX Runtime WASM, MediaPipe WASM, and the face model. They're served from
localhost, so the interview loop doesn't depend on a CDN.

## Keys

Put them in `.env` (already created, gitignored). The running dev server picks
up key changes automatically. Then:

```bash
npm run check:keys       # direct provider calls: models exist, Sarvam voice → STT round trip
npm run check:pipeline   # the full interview pipeline through the app's own API, with timings
```

`check:pipeline` uploads a sample resume to a throwaway account and runs the
whole pipeline: ingestion, LLM structuring, the opening and follow-up question
in all three rounds (with time to first token), TTS, an STT round trip, the AI
report, save, history, and the tutor. If anything fails it says which step.

| Key | What it turns on | Without it |
| --- | --- | --- |
| `GROQ_API_KEY` | AI interviewer, resume structuring, report, tutor, and Groq Whisper speech-to-text | Scripted backup questions; heading-based resume parse |
| `GEMINI_API_KEY` | Same as Groq (used as fallback, or primary if no Groq key) | — |
| `SARVAM_API_KEY` | Natural Indian-English voice (TTS) and Sarvam STT | Browser voice; Groq Whisper, then on-device Whisper |

At least one of Groq or Gemini is needed for real AI questions.

- **Groq:** defaults to `openai/gpt-oss-120b`, because the Llama 3.x chat models were retired on 2026-08-16. If Groq rejects the model, the server switches to `GROQ_FALLBACK_MODEL` on its own. If `check:keys` reports a retired model, set `GROQ_MODEL` to one it suggests.
- **Sarvam:** defaults to `bulbul:v3` (speaker `priya`) and `saaras:v4`.
- **If a model call fails mid-interview,** the round continues on a flagged backup question instead of stalling.

## What runs where

| Piece | Local mode |
| --- | --- |
| Accounts | Local accounts: sign in with any email (Firebase is used automatically if `VITE_FIREBASE_*` is set) |
| Data | `.nerv-data/db.json` + `.nerv-data/storage/`. Delete the folder to reset the demo |
| Resume ingestion | Upload → sha256 → local signed upload → in-process pdf.js extraction → LLM structuring → polled job |
| Expression | MediaPipe FaceLandmarker (WASM/GPU, CPU fallback) on-device. Video never leaves the browser, and there is no Hume dependency |
| End-of-speech | Silero VAD (ONNX WASM) for hands-free answers and barge-in |
| Speech-to-text | Sarvam → Groq Whisper → Whisper in a Web Worker (transformers.js, WebGPU/WASM) |
| Knowledge graph | Built from the parsed resume (dashboard, Practice) and from answer evidence (report) |

## Demo path

1. **Login**: any email, any password.
2. **Dashboard → Upload resume** (text-based PDF). Progress shows; the parsed
   name and skills appear in the ledger. Open **Look at the skill map** for the
   knowledge graph. **Settings → Resume** shows everything extracted (editable).
3. **Start interview**. Allow camera and mic. Three rounds: Technical (with
   code scratchpad) → Core/Project → HR. Answer by voice, or type. Each round
   is checkpointed; a refresh resumes at the right round.
4. **Report**: overview, transcript, composure (only when a face was
   measured), skills coverage, knowledge graph, and the AI-written report.
5. **History** lists the saved report. **Practice** opens the tutor on the
   resume graph.

## Before you present

- Use Chrome or Edge. Allow camera and mic once on the device-check screen.
- With no server STT key, the first round downloads the on-device Whisper model
  (~75 MB, cached afterwards) while you read the intro. Do one dry run on the
  demo machine and network so it's cached.
- Reset demo data: stop the server, delete `.nerv-data/`, start again.
