# Deployment plan: NERV on a VPS

> **Out of date.** This was the plan before the backend was rebuilt. How it is really done is in [DEPLOY.md](../../DEPLOY.md).

Written 2026-12-28 from the code on the `merchant-navy` branch. Nothing here has been deployed. Server sizes, limits and costs are in [load-and-costs.md](load-and-costs.md).

## Branches

| Branch | State | Use |
|---|---|---|
| `main`, `local-demo-pipeline` | Identical (`ee6982f`) | The real product. Build on this |
| `merchant-navy` | `main` plus the maritime track and interviewer fixes, uncommitted | Pilot branch |
| `gemini-approach` | April 2025 prototype, unrelated history | Archive |
| `master` | March 2025 prototype, unrelated history | Archive |
| `rag_approach` | October 2025 prototype, unrelated history | Archive. `src/lib/firebase.ts` contains a key-shaped string, probably the Firebase web key, which is public by design. Check that it is nothing else |

The three old branches share no commits with `main` and cannot be merged. They hold no feature worth porting.

## What already exists

Less is missing than it looks. The queue system, job retries, durable sessions, database migrations and login checks are written; the queued report writer is not. What is missing is a server to run them on, and everything to do with institutes.

| Need | Today | For the pilot |
|---|---|---|
| Backend | 31 handlers behind one router, `api/router.ts`. They use Vercel's types only, not its services | A small Node server that calls the same router. `dev/apiPlugin.ts` already does this in development |
| Queue | BullMQ worker, not deployed. Resume jobs are complete; the report job is a stub | Run it. Write the real report job |
| Login | Firebase email and password, tokens verified on the server | Keep. Add invitations, roles and email verification |
| Database | Supabase, with 9 migrations | Keep managed Supabase in Mumbai |
| Files | Supabase Storage | Keep |
| Rate limits | Redis | Redis on the VPS |
| Institutes, batches, teachers, seats | Nothing | Build |
| Consent for under-18s | Nothing | Build |

**Keep the database off the VPS for now.** A lost VPS then costs an hour, not the students' records. Self-hosting it later is possible, but the API talks to it through `supabase-js`, so that also means running PostgREST and storage.

## Target layout

```
Students -> Cloudflare (DNS, TLS, static files)
              -> VPS, Mumbai region
                   Caddy    TLS, compression, /api with streaming left unbuffered
                   api      Node 22, 2 processes
                   worker   resumes, reports
                   redis    queue and rate limits, append-only file on, no public port
              -> Supabase (Mumbai): Postgres, storage
              -> Firebase: login
              -> Groq / Gemini, Sarvam
```

One Docker Compose file. Four containers.

## Work items

### Must be done before students use it

1. **Paid model quota.** In a live test, one quick interview exhausted the current Groq allowance: it dropped to the smaller model, then to scripted questions. No server fixes this. Get the paid tier confirmed first.
2. **Node server entry** (`server/index.ts`). Reuse the request adapter from `dev/apiPlugin.ts`: body limit, query parsing, `res.json`. Add `/healthz`, `/readyz` and a graceful stop that lets open answers finish.
3. **Dockerfiles, Compose and Caddy.** Caddy must not buffer `/api/interview/next`, or questions arrive in one lump.
4. **`NODE_ENV=production` everywhere.** The code used to recognise production only on Vercel. On a VPS with no Firebase project ID set, it would have accepted unsigned local logins, letting anyone sign in as anyone. Fixed on this branch and tested; startup should also refuse to run without the Firebase ID.
5. **Reports on the queue.** Today the student's browser requests the report and saves it, so closing the tab loses it, and a student can alter their own result. Have the server write it from the stored turns. The worker's report job runs, but `generateReport` in `worker/src/jobs/report.ts` is a stub: it saves placeholder text and never calls a model. Port the prompt from `api/_routes/summary.ts`, including the maritime rubric.
6. **Provider throttle shared by all students.** Today limits are per user. Add one Redis limiter per provider that queues for a second or two instead of failing.
7. **Institute tables:** `institutes`, `memberships` (owner, teacher, student), `batches`, `invites` (code, expiry, seat limit). A teacher may read only their own institute's students. Test that rule directly.
8. **Consent.** Date of birth, a guardian consent record for under-18s, and a plain privacy notice. Get a lawyer to check the wording.
9. **Usage counter and cap** per student and per institute. This protects the margin.
10. **Backups and alerts.** Daily database dump to separate storage, one practised restore, uptime check, error alerts.

### Can wait

Payments and invoices (invoice the first institute by hand), a second server, single sign-on, white label, self-hosted database.

## Seven days

This assumes two or three developers. With one, drop the avatar and the teacher comments, and use a spreadsheet for the roster.

| Day | Outcome |
|---|---|
| 1 | Quotas and region confirmed. Server entry, Docker and Caddy running on a staging domain |
| 2 | Worker and Redis live. Server-written reports. Per-turn timing logged |
| 3 | Institute tables, invite links, roles, access tests |
| 4 | Teacher list and student results. Consent step |
| 5 | Usage caps, provider throttle, backups, alerts. Load test with fake providers, then a small real one |
| 6 | Ex-officer reviews every answer key. "I'm done" button and room layout |
| 7 | Rehearsal on 10 real devices on the institute's Wi-Fi. Freeze |

**Run the pilot in groups of 8 to 10**, not 40 at once, until the load test says otherwise.

## Go or no-go

All of these, or postpone:

- 10 simultaneous interviews, none falling back to scripted questions
- Nobody can open another student's report, and a teacher sees only their own institute
- A database backup has been restored once
- An ex-officer has signed off the answer keys
- Consent is recorded for every student under 18
