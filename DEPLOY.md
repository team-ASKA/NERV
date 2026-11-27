# Deploying `local-demo-pipeline` as its own Vercel production

This sets up a **second Vercel project** from the same GitHub repo. Its
production branch is `local-demo-pipeline`, so it has its own URL, environment
variables and database. The existing project that deploys `main` is not touched.

On Vercel the app runs with:

- Supabase for data
- Firebase for sign-in
- Redis (Upstash) for rate limits

Resume parsing runs inside the API, so there is no worker to deploy. Local-file
mode is local-only and switches itself off on Vercel production.

Do the steps in order (about 20 minutes).

---

## 1. Supabase: a new project for this deployment

1. Go to https://supabase.com/dashboard → **New project**. Use any name, e.g.
   `nerv-demo`, and choose a region near your users (Mumbai for India).
2. When it's ready, open **SQL Editor → New query**. Paste the whole file
   [`db/supabase-setup.sql`](db/supabase-setup.sql) and click **Run**.
   - This creates every table and function, plus the private `resumes` storage bucket.
   - It is safe to run again.
3. Open **Project Settings → API** (or **API Keys**) and copy two values:
   - **Project URL**, for `SUPABASE_URL`.
   - The **service_role** key (labelled "secret"), for `SUPABASE_SECRET_KEY`.
     This key bypasses row-level security. It only ever goes into Vercel's
     server environment, never into a `VITE_` variable.

## 2. Firebase: sign-in

Use the Firebase project `main` already uses, or create a new one at
https://console.firebase.google.com.

1. **Build → Authentication → Get started → Sign-in method** → enable
   **Email/Password**.
2. **Project settings (gear) → General → Your apps** → the web app (create one
   with `</>` if there isn't one). Copy these six config values: `apiKey`,
   `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`.
3. **Authentication → Settings → Authorized domains → Add domain**. Add your
   new Vercel domain, e.g. `nerv-demo.vercel.app`. You'll know the exact domain
   after step 4.

   **Sign-in fails on the deployed site until this domain is added.**

## 3. Upstash Redis: per-user rate limits (free)

Without Redis, production refuses every request with "too many requests". This
is a deliberate safety default that stops unlimited model spend.

1. Go to https://console.upstash.com → **Create database**. Pick Redis, the
   free tier, and the same region as before.
2. Copy the **TCP** connection URL. It starts with `rediss://default:…@…upstash.io:6379`.
   Use it for `REDIS_URL`.

   For a short demo you can skip Upstash and set `RATE_LIMIT_FAIL_OPEN=true`
   instead. Then nothing limits how many model calls a signed-in user makes.

## 4. Vercel: the second project

1. Go to https://vercel.com/new → **Import** `team-ASKA/NERV` again. Give it a
   different name, e.g. `nerv-demo`. Vercel allows several projects on one repo.
2. **Framework preset:** Vite (auto-detected). Leave the build command
   (`npm run build`) and output directory (`dist`) as they are.
3. Before you deploy, open **Environment Variables** and add everything in the
   table below. Apply each one to **Production** and **Preview**.
4. Click **Deploy**. This first build uses `main`. That's expected; the next
   steps switch the branch.
5. **Settings → Git → Production Branch** → type `local-demo-pipeline` → **Save**.
6. **Deployments** → open the latest `local-demo-pipeline` deployment → **⋯ →
   Promote to Production**.

   If none is listed yet: **⋯ → Create Deployment** (or **Redeploy**) → choose
   branch `local-demo-pipeline` → Deploy.

From now on, every push to `local-demo-pipeline` deploys this project's
production. Pushes to `main` keep deploying only the original project.

### Environment variables

| Name | Value | Notes |
| --- | --- | --- |
| `DATA_BACKEND` | `supabase` | |
| `INGEST_MODE` | `inline` | Parse resumes in the API; there is no worker |
| `SUPABASE_URL` | from step 1 | |
| `SUPABASE_SECRET_KEY` | service_role key from step 1 | **Secret** |
| `REDIS_URL` | Upstash `rediss://…` from step 3 | **Secret**. Or skip it and set `RATE_LIMIT_FAIL_OPEN` = `true` |
| `GROQ_API_KEY` | your Groq key | **Secret** |
| `GROQ_MODEL` | `openai/gpt-oss-120b` | |
| `GROQ_FALLBACK_MODEL` | `openai/gpt-oss-20b` | |
| `SARVAM_API_KEY` | your Sarvam key | **Secret** |
| `SARVAM_TTS_MODEL` | `bulbul:v3` | |
| `SARVAM_TTS_SPEAKER` | `priya` | |
| `SARVAM_STT_MODEL` | `saaras:v4` | |
| `VITE_FIREBASE_API_KEY` | from step 2 | Public web config |
| `VITE_FIREBASE_AUTH_DOMAIN` | from step 2 | |
| `VITE_FIREBASE_PROJECT_ID` | from step 2 | The server also uses it to verify sign-ins |
| `VITE_FIREBASE_STORAGE_BUCKET` | from step 2 | |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | from step 2 | |
| `VITE_FIREBASE_APP_ID` | from step 2 | |
| `VITE_EMOTION_PROVIDER` | `mediapipe` | On-device expression analysis |

`VITE_` values are compiled into the page at build time. If you change one,
redeploy. Server values apply from the next deployment.

## 5. Check the live site

1. Open the production URL. Add it to Firebase's Authorized domains if you
   haven't yet (step 2.3).
2. **Sign up** with an email and password. You should land on the dashboard.
3. **Upload a resume.** The ledger should show the name and skills within a few
   seconds.
4. **Start interview.** Allow the camera and mic, answer a couple of questions
   by voice, then **Finish here and see my report**.
5. Open **History**. The report should be listed and should open.

If something fails, open Vercel → the deployment → **Logs**. Every API error is
logged there with its route. Common causes:

| Symptom | Fix |
| --- | --- |
| Sign-in error `auth/unauthorized-domain` | Add the Vercel domain in Firebase Authorized domains |
| Every action says "Too many requests" | Set `REDIS_URL` (or `RATE_LIMIT_FAIL_OPEN=true`) and redeploy |
| "Application data is not configured" | Check `SUPABASE_URL` / `SUPABASE_SECRET_KEY` |
| Upload fails or "could not be read back" | Re-run `db/supabase-setup.sql` (it creates the `resumes` bucket) |
| Questions say "Using backup questions" | Check `GROQ_API_KEY` in the logs; the key may have been rotated |

---

When you rotate the Groq or Sarvam keys, update them in Vercel
(**Settings → Environment Variables**) and in your local `.env`, then redeploy.
