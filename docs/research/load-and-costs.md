# Load, capacity and cost

> **Out of date.** This describes the software of branch `main` before it was rebuilt, and older prices. The measured numbers of this edition are in [course-plan.md](course-plan.md) and [BUILD_CHECKLIST.md](../BUILD_CHECKLIST.md).

Written 2026-12-28. Code analysed: commit `ee6982f`. All money is INR excluding GST unless stated. USD 1 = ₹92.95 ([open.er-api.com](https://open.er-api.com/v6/latest/USD), 27 Dec 2026).

Every table comes from [cost-model.mjs](cost-model.mjs). Change its inputs and run `node docs/research/cost-model.mjs`.

Labels: **measured** (I ran it), **calculated** (from the code or a published figure), **published** (vendor page), **assumed** (my judgement; replace it with pilot data).

## Summary

- **One full interview costs about ₹15.35** in provider fees. Speech is 93% of that; the language model is about 7%.
- **An expected student costs about ₹154** for the course: 8 interviews and 4 tutor sessions. That usage is assumed.
- **Provider limits run out before the server does.** On Sarvam pay as you go, about 58 interviews can run at once. A KVM 2 is planned at 165.
- **Buy KVM 2 for the pilot and KVM 4 for the institute.** Neither figure has been tested on a real VPS.
- **Paid Groq access is the first blocker.** The free limit allows about 5 interviews a day per model. The pilot needs about 120 in a week. A third-party page says new paid upgrades are paused; check your own Groq console.
- **Quote ₹1,500 + GST for a fixed term of 3 months with an interview allowance.** An open-ended one-off price loses its profit within a year.

## A. What one interview uses

### Turns

A full interview is three rounds. The user picks 5, 10 or 15 minutes a round, default 10 (`src/pages/MultiRoundInterview.tsx:26,52`). Question counts scale from 6 technical, 5 core and 5 HR (`src/pages/InterviewContainer.tsx:34-37`):

| Round length | Questions | Prompt tokens, all turns |
| --- | ---: | ---: |
| 5 minutes | 9 | 11,847 |
| 10 minutes (base case) | 16 | 23,161 |
| 15 minutes | 25 | 40,442 |

The clock can end a round early (`src/components/interview/InterviewRoom.tsx:241-253`). At 63 seconds a turn, the base interview takes about 19.9 minutes.

### Language model

- **Prompt: 1,123 to 1,710 tokens a call, measured.** I used the real prompt builder with a made-up resume and answers, and a general tokenizer. Groq's own count may differ slightly.
- **Growth is limited.** Only the last 16 turns are sent, at up to 1,200 characters each (`shared/interview.ts:188-201`).
- **Caching could cover up to 70% of prompt tokens, calculated.** Groq does not guarantee cache hits, so the base case assumes none.
- **Output: 138 tokens a turn, assumed.** That is 38 spoken tokens (measured on samples) and 100 hidden reasoning tokens. The cap is 320 plus 768 for reasoning (`api/_routes/interview/next.ts:171`, `api/_lib/llm.ts:47-58`).
- **Report:** 2,871 tokens in (measured), 1,400 out (assumed). The code allows 2,600, then retries at 4,000 (`api/_routes/summary.ts:101-104`).
- **Resume upload:** up to 4 chunks of 7,000 characters (`shared/resumeParse.ts:50-52`), plus 3 prepared openers and a 5% sample audit in the worker.
- **Tutor:** up to 10 past messages, with output budgets of 500 to 1,500 tokens (`api/_routes/tutor.ts:20-25`).

### Speech

- **Out:** 174 characters a question, sent as about 2.17 requests because the client splits text (`src/services/voiceService.ts:53-55,515`). Total 2,784 characters.
- **In:** 40 seconds of audio an answer, assumed. Total 10.7 minutes. Audio travels as a base64 WAV of up to 90 seconds (`api/_routes/stt.ts:39,69`).

**Probable bug:** Sarvam's REST page limits audio to [30 seconds a request](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/rest-api), but the app sends up to 90. Longer answers should be rejected and fall back to Groq Whisper (`api/_routes/stt.ts:103`). I did not test this against Sarvam. The model assumes the audio gets split, at 1.5 requests an answer.

### Traffic, storage and Redis

| Resource | Per concurrent interview | Per completed interview | Per registered user per month |
| --- | ---: | ---: | ---: |
| HTTP requests | 0.066/s | 91 | 182 |
| App CPU | 0.0022 core | 2.2 s | 4.5 s |
| App RAM | 4 MB | released | none |
| Traffic into server | 0.31 Mbps | 39 MB | 78 MB |
| Traffic out of server | 0.25 Mbps | 32 MB | 64 MB |
| Database | none | 40 KB | 80 KB |
| Redis script calls | 7.9/min | 139 | 278 |
| Model tokens | 1,500/min | 29,640 | 59,280 |

- All audio passes through the server in both directions. That makes it the largest load on the server.
- The first visit also downloads about 13 MB of compressed browser models. Serve these from a CDN.
- Transcripts are stored about twice (`src/lib/reportData.ts:392-413`) and are never deleted automatically.
- Database size and Redis counts are calculated, not measured.

### Server measurement

I ran the committed API with fake providers, database and Redis on this machine (Ryzen 7 4800H, WSL2, one Node process on two threads). No paid calls were made.

| Test | CPU per turn | Peak memory | Event loop delay, p99 | Failed requests |
| --- | ---: | ---: | ---: | ---: |
| 40 users | 69.4 ms | 202 MB | 15 ms | 0 |
| 80 users | 70.0 ms | 355 MB | 24 ms | 0 |
| 160 users | 42.8 ms | 402 MB | 21 ms | 0 |
| 300 users starting within 3 seconds | 48.0 ms | 723 MB | 69 ms | 0 |

The model uses 70 ms, then doubles it for a slower shared CPU, TLS, the proxy, Postgres and Redis.

**Not measured:** TLS, a reverse proxy, Postgres, real Redis, the worker, the checkpoint route (my fake returned errors for it), or any real VPS. The runs were short, so slow memory growth would not show.

## B. Prices and limits

All pages were seen on 2026-12-28. Vendor prices exclude GST.

### Language models

| Item | Price or limit | Source |
| --- | --- | --- |
| Groq gpt-oss-120b | $0.33 in, $0.17 cached, $0.71 out per million tokens | [Models](https://console.groq.com/docs/models) |
| Groq gpt-oss-20b | $0.17 in, $0.36 out | [Models](https://console.groq.com/docs/models) |
| Groq Developer limit | 250K tokens and 1,000 requests a minute | [Models](https://console.groq.com/docs/models) |
| Groq base limit | 10 requests and 8K tokens a minute; 100 requests and 200K tokens a day | [Rate limits](https://console.groq.com/docs/rate-limits) |
| Groq Whisper turbo | $0.04 an hour, 10 second minimum | [Speech to text](https://console.groq.com/docs/speech-to-text) |
| Gemini 3.5 Flash-Lite | $0.30 in, $2.50 out | [Pricing](https://ai.google.dev/gemini-api/docs/pricing) |
| Gemini 3.8 Flash | $0.75 in, $3.75 out; doubles after 31 Dec 2026 | [Pricing](https://ai.google.dev/gemini-api/docs/pricing) |

- **Groq's two pages disagree.** The rate-limits page labels the low limits as Developer; the models page gives much higher ones. Your console shows the real limit.
- **Groq paid upgrades are reported as unavailable** by [inferenceapis.com](https://inferenceapis.com/reference/errors/groq-developer-tier-unavailable). Groq has not confirmed this on any page I found.
- **The code's Gemini default, `gemini-2.5-flash`, is deprecated.** Google now routes it to 3.5 Flash-Lite ([deprecations](https://ai.google.dev/gemini-api/docs/deprecations)). Exact Gemini request limits appear only inside AI Studio.
- **The worker's default Groq models have been shut down** (`worker/src/config.ts:60,62`; [Groq deprecations](https://console.groq.com/docs/deprecations)). Set current models before deploying it.

### Sarvam speech

| Plan | Monthly fee, returned as credits | Bulbul v3 per 1,000 characters | v4 Flash | Speech in per minute | Requests a minute, each way |
| --- | ---: | ---: | ---: | ---: | ---: |
| Pay as you go | 0 | 3.00 | 2.00 | 0.49 | 150 |
| Pro | 9,999 | 2.85 | 1.85 | 0.45 | 200 |
| Growth | 49,999 | 2.70 | 1.70 | 0.41 | 1,000 |
| Business | 1,99,999 | 2.60 | 1.60 | 0.38 | 4,000 |

Sources: [pricing](https://docs.sarvam.ai/api/getting-started/pricing), [plans](https://www.sarvam.ai/api-pricing), [rate limits](https://docs.sarvam.ai/api/getting-started/rate-limits). Credits do not expire and are not refundable. The model uses pay-as-you-go rates throughout.

### Hostinger VPS, India

| Plan | vCPU / RAM / disk / traffic | Intro a month | Renewal a month | 24 months prepaid |
| --- | --- | ---: | ---: | ---: |
| KVM 1 | 1 / 4 GB / 50 GB / 4 TB | 599 | 999 | 14,376 |
| KVM 2 | 2 / 8 GB / 100 GB / 8 TB | 799 | 1,199 | 19,176 |
| KVM 4 | 4 / 16 GB / 200 GB / 16 TB | 1,099 | 2,399 | 26,376 |
| KVM 8 | 8 / 32 GB / 400 GB / 32 TB | 2,199 | 4,399 | 52,776 |

Source: [Hostinger India](https://www.hostinger.com/in/vps-hosting). Add 18% GST. The intro price needs 24 months paid up front. The pilot cost below uses the higher list price of ₹2,099 for one month of KVM 2.

### Everything else

| Item | Price | Source |
| --- | --- | --- |
| Supabase | Free: 500 MB, pauses after a week idle. Pro: $25 a month, 8 GB, daily backups | [Pricing](https://supabase.com/pricing) |
| Upstash Redis | $0.20 per 100K commands, or fixed from $10. Self-hosted: no fee | [Pricing](https://upstash.com/pricing) |
| Email, Resend | Free: 3,000 a month, 100 a day. $20 for 50,000 | [Pricing](https://resend.com/pricing) |
| Login, Firebase | Free to 50,000 monthly users | [Pricing](https://firebase.google.com/pricing) |
| Off-site backup, Cloudflare R2 | 10 GB free, then $0.0185 a GB from Jan 2027 | [Pricing](https://developers.cloudflare.com/r2/pricing/) |
| Domain | .in ₹899; .com ₹1,499 list, a year | [Hostinger](https://www.hostinger.com/in/domain-name-search) |
| Monitoring, UptimeRobot | Free plan; paid price not verified | [Pricing](https://uptimerobot.com/pricing) |
| Razorpay | 2% + GST. No fee on a direct bank transfer | [Pricing](https://razorpay.com/pricing) |

**Database choice:** use Supabase Pro at first. It costs more than self-hosting, but losing the VPS then does not lose student records. Self-hosting also means running PostgREST and file storage, because the API reaches the database through them.

### Avatar, optional and not in any total

| Vendor | USD per minute | Extra INR per interview | Extra INR per student, expected | Share of 1,500 |
| --- | ---: | ---: | ---: | ---: |
| Simli Pro (face only) | 0.0095 | 18 | 141 | 9% |
| LiveAvatar LITE (face only), Essential | 0.09 | 167 | 1,333 | 89% |
| LiveAvatar FULL, Business | 0.158 | 292 | 2,340 | 156% |
| Tavus Growth overage | 0.32 | 592 | 4,739 | 316% |

Sources: [Simli](https://www.simli.com/pricing), [LiveAvatar](https://www.liveavatar.com/pricing), [Tavus](https://www.tavus.io/pricing). Monthly plan fees are extra. I could not verify D-ID's API price. Simli Pro allows 10 sessions at once, too few for a class.

## C. Capacity

### Formula

```
mean concurrent = registered x interviews per month / active days x peak-day factor x peak-hour share x minutes / 60
peak concurrent = mean + 2.33 x sqrt(mean)      (99th percentile, Poisson)
```

**Assumed inputs:** 2 interviews per registered user a month (half of users active, 4 each), 25 active days, a peak day 1.5 times normal, 15% of the day's interviews in the peak hour, and 8% of users active daily.

This formula fails when a class starts together. The class figures below are assumed batch sizes, and they should decide what you buy.

### Four scales

| Registered users | 100 | 1,000 | 10,000 | 50,000 |
| --- | ---: | ---: | ---: | ---: |
| Daily active users | 8 | 80 | 800 | 4,000 |
| Interviews per month | 200 | 2,000 | 20,000 | 1,00,000 |
| Peak concurrent, normal use | 3 | 12 | 78 | 339 |
| Peak concurrent, class starts together | 100 | 300 | 1,000 | 3,000 |
| Requests/s, normal / class | 0.2 / 6.6 | 0.8 / 19.7 | 5.1 / 65.7 | 22.3 / 197.2 |
| Server Mbps in, normal / class | 0.9 / 31 | 3.7 / 92 | 24.0 / 307 | 104.2 / 922 |
| Server Mbps out, normal / class | 0.8 / 25 | 3.0 / 76 | 19.8 / 254 | 86.0 / 761 |
| App CPU cores busy, normal / class | 0.01 / 0.22 | 0.03 / 0.66 | 0.17 / 2.21 | 0.75 / 6.62 |
| App RAM for interviews, class (GB) | 0.4 | 1.2 | 3.9 | 11.7 |
| Data moved per month (GB) | 14 | 142 | 1,423 | 7,117 |
| Database after 12 months (GB) | 0.1 | 1.0 | 10.2 | 51.0 |
| Model tokens/min, normal / class | 4K / 150K | 18K / 450K | 117K / 1,500K | 508K / 4,500K |
| Speech-out requests/min, normal / class | 6 / 205 | 25 / 616 | 160 / 2,053 | 696 / 6,158 |
| Sarvam plan needed, normal / class | Pay as you go / Growth | Pay as you go / Growth | Growth / Business | Growth / Enterprise |
| Provider cost per month (INR) | 3,838 | 38,381 | 3,83,810 | 19,19,050 |
| VPS per month at renewal (INR) | 1,199 | 5,997 | 17,593 | 44,783 |
| Total per registered user per month (INR) | 50.4 | 44.4 | 40.1 | 39.3 |

These totals exclude Supabase, email, people and GST. The VPS row pays for the class case.

### What each VPS holds

|  | KVM 2 | KVM 4 | KVM 8 |
| --- | ---: | ---: | ---: |
| vCPU / RAM / disk | 2 / 8 GB / 100 GB | 4 / 16 GB / 200 GB | 8 / 32 GB / 400 GB |
| CPU limit, interviews | 339 | 747 | 1,585 |
| RAM limit, interviews | 742 | 2,380 | 5,657 |
| Network limit, interviews | 487 | 487 | 487 |
| **Safe concurrent interviews** | **165** | **240** | **240** |
| Registered users, normal use | 23,000 | 34,500 | 34,500 |
| INR per month, intro / renewal | 799 / 1,199 | 1,099 / 2,399 | 2,199 / 4,399 |

- **Safe** means half of the lowest calculated limit. Raw limits are 339 for KVM 2 and 487 for KVM 4.
- **CPU limits KVM 2. Network limits KVM 4 and KVM 8.** Hostinger states 1 Gbps; I assumed 300 Mbps usable on a shared port and planned at half. This is why KVM 8 shows no gain. Measure it before buying a KVM 8.
- **Use concurrent interviews to plan, not registered users.** If a whole class starts together, a KVM 2 serves a class of 165, not 23,000 people.
- Run one Node process per vCPU. A single process uses about one core.

### Provider limits

| Provider limit | Published | Concurrent interviews at 80% | If one speech request per question |
| --- | ---: | ---: | ---: |
| Sarvam speech out, Pay as you go | 150 req/min | 58 | 126 |
| Sarvam speech out, Pro | 200 req/min | 77 | 169 |
| Sarvam speech out, Growth | 1,000 req/min | 389 | 845 |
| Sarvam speech out, Business | 4,000 req/min | 1,558 | 3,382 |
| Sarvam speech in, Pay as you go | 150 req/min | 84 |  |
| Sarvam speech in, Pro | 200 req/min | 112 |  |
| Sarvam speech in, Growth | 1,000 req/min | 563 |  |
| Sarvam speech in, Business | 4,000 req/min | 2,255 |  |
| Groq Developer, gpt-oss-120b | 250K tokens/min | 133 |  |
| Groq free, gpt-oss-120b | 8K tokens/min | 4 |  |

A synchronised start is harder than these averages suggest. Forty students starting together send about 87 speech requests in the first few seconds. The plan limit is 150 a minute, and I do not know how Sarvam treats bursts.

### What breaks first

1. **Groq base limit:** about 5 interviews a day per model, and 4 at once.
2. **Sarvam speech out:** about 58 at once on pay as you go. After a 429 the app uses the browser's voice for up to 60 seconds (`src/services/voiceService.ts:398-404`).
3. **Sarvam speech in:** about 84 at once.
4. **Groq Developer tokens:** about 133 at once.
5. **KVM 2:** 165 planned.

The app has no shared provider queue. It limits each user, not the total (`api/_lib/rateLimit.ts:47-136`), so one busy class can use up the account for everyone.

### Recommended setup

| Registered users | Servers | Speech plan | Notes |
| --- | --- | --- | --- |
| 100 | 1 KVM 2 | Pay as you go; Growth if all 100 start together | Calculated room for groups of 40 on pay as you go. Start the pilot with 8 to 10 and increase after a load test |
| 1,000 | 2 KVM 4 for the API, 1 KVM 2 for worker and Redis | Pay as you go, or Growth for a class of 300 | Load balancer in front. Hosted Postgres |
| 10,000 | 5 KVM 4 for the API, 1 KVM 8 for Postgres, 1 KVM 2 for Redis | Growth, or Business for 1,000 at once | Model limit must be raised with the vendor |
| 50,000 | 15 KVM 4 for the API, 2 KVM 8 for Postgres and its replica | Growth, or an enterprise deal for 3,000 at once | Consider a cloud with managed scaling. Negotiate prices |

For normal use alone, one KVM 2 has enough computing capacity up to 10,000 registered users. The extra servers cover classes and failures.

### Cheapest ways to raise the limits

1. **Send one speech request a question.** Pay-as-you-go capacity rises from 58 to 126 at once. The first sound may come later unless the audio is streamed.
2. **Add one shared queue per provider** that holds a request for a second or two instead of failing it.
3. **Stagger class starts** by a few minutes.
4. **Store the audio of fixed and repeated lines.**
5. **Split answers at 30 seconds.**

### Security setting to check on the VPS

At this commit, only `VERCEL_ENV` marks a deployment as production (`api/_lib/auth.ts:162-167`, `api/_lib/supabaseAdmin.ts:58-64`). On a VPS without a Firebase project ID, the API would accept unsigned local logins. Set `AUTH_MODE=firebase`, the Firebase project ID and `DATA_BACKEND=supabase`. The deployment plan reports a fix on the working branch; I did not review it.

## D. Unit economics

### Per interview

| Line item | Quantity | INR | Share |
| --- | ---: | ---: | ---: |
| Speech out (Bulbul v3) | 2,784 characters | 8.77 | 57% |
| Speech in (Sarvam) | 10.7 min | 5.49 | 36% |
| Interviewer model | 23,161 in, 2,208 out | 0.90 | 6% |
| Written report | 2,871 in, 1,400 out | 0.19 | 1% |
| **Total, including 5% retries** | 19.9 min session | **15.35** | 100% |
| Tutor session, 10 replies | separate | 7.58 |  |
| Resume upload | separate | 0.37 |  |

### Per student

| Use over the course | Interviews | Tutor sessions | INR per student |
| --- | ---: | ---: | ---: |
| light | 3 | 1 | 54 |
| expected | 8 | 4 | 154 |
| heavy | 20 | 10 | 384 |

### Profit and loss, one course

Assumptions: expected usage, a 3-month course, one payment per student, and a KVM 4. Each cell shows **gross profit (margin) / profit after people (margin)**.

| Students | 1,000 + GST | 1,000 incl. GST | 1,500 + GST | 1,500 incl. GST |
| --- | ---: | ---: | ---: | ---: |
| 100 | 50,346 (50%) / 24,346 (24%) | 35,452 (42%) / 9,452 (11%) | 99,166 (66%) / 73,166 (49%) | 76,824 (60%) / 50,824 (40%) |
| 200 | 1,30,296 (65%) / 94,296 (47%) | 1,00,508 (59%) / 64,508 (38%) | 2,27,936 (76%) / 1,91,936 (64%) | 1,83,253 (72%) / 1,47,253 (58%) |
| 300 | 2,10,246 (70%) / 1,64,246 (55%) | 1,65,564 (65%) / 1,19,564 (47%) | 3,56,706 (79%) / 3,10,706 (69%) | 2,89,682 (76%) / 2,43,682 (64%) |

Full breakdown at price **plus GST**:

| Students | Price | Revenue ex GST | Provider | Fixed | Payment fee | Contingency | Gross profit | Gross margin | People | After people | Margin |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 1,000 | 1,00,000 | 15,382 | 25,743 | 2,360 | 6,169 | 50,346 | 50% | 26,000 | 24,346 | 24% |
| 100 | 1,500 | 1,50,000 | 15,382 | 25,743 | 3,540 | 6,169 | 99,166 | 66% | 26,000 | 73,166 | 49% |
| 200 | 1,000 | 2,00,000 | 30,765 | 25,743 | 4,720 | 8,476 | 1,30,296 | 65% | 36,000 | 94,296 | 47% |
| 200 | 1,500 | 3,00,000 | 30,765 | 25,743 | 7,080 | 8,476 | 2,27,936 | 76% | 36,000 | 1,91,936 | 64% |
| 300 | 1,000 | 3,00,000 | 46,147 | 25,743 | 7,080 | 10,784 | 2,10,246 | 70% | 46,000 | 1,64,246 | 55% |
| 300 | 1,500 | 4,50,000 | 46,147 | 25,743 | 10,620 | 10,784 | 3,56,706 | 79% | 46,000 | 3,10,706 | 69% |

Full breakdown at price **including GST**:

| Students | Price | Revenue ex GST | Provider | Fixed | Payment fee | Contingency | Gross profit | Gross margin | People | After people | Margin |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 1,000 | 84,746 | 15,382 | 25,743 | 2,000 | 6,169 | 35,452 | 42% | 26,000 | 9,452 | 11% |
| 100 | 1,500 | 1,27,119 | 15,382 | 25,743 | 3,000 | 6,169 | 76,824 | 60% | 26,000 | 50,824 | 40% |
| 200 | 1,000 | 1,69,492 | 30,765 | 25,743 | 4,000 | 8,476 | 1,00,508 | 59% | 36,000 | 64,508 | 38% |
| 200 | 1,500 | 2,54,237 | 30,765 | 25,743 | 6,000 | 8,476 | 1,83,253 | 72% | 36,000 | 1,47,253 | 58% |
| 300 | 1,000 | 2,54,237 | 46,147 | 25,743 | 6,000 | 10,784 | 1,65,564 | 65% | 46,000 | 1,19,564 | 47% |
| 300 | 1,500 | 3,81,356 | 46,147 | 25,743 | 9,000 | 10,784 | 2,89,682 | 76% | 46,000 | 2,43,682 | 64% |

- **Fixed cost is ₹8,581 a month:** KVM 4, a staging KVM 1, Supabase Pro, email, and ₹1,000 for domain, backup and monitoring.
- **Variable cost** is provider use and the payment fee.
- **Contingency** is 15% of provider and fixed cost.
- **People** means 16 hours of onboarding, 8 hours a month and 15 minutes a student, at ₹400 an hour. All assumed. Development, sales and founders' pay are not included.
- **GST:** the tables assume you are registered and can claim input credit. If not, supplier GST becomes a cost. Imports from Groq and Google may fall under reverse charge. Ask a chartered accountant.

### Break-even

| Price | Students to cover direct cost | Students to cover direct and people cost |
| --- | ---: | ---: |
| 1,000 + GST | 38 | 66 |
| 1,000 incl. GST | 46 | 83 |
| 1,500 + GST | 23 | 39 |
| 1,500 incl. GST | 28 | 48 |

### If the course runs longer

The billing period was not stated. This table shows 200 students after people cost, with usage continuing at the same monthly rate.

| Months active | One-off 1,000 + GST | One-off 1,500 + GST | 1,000 + GST each month | 1,500 + GST each month |
| --- | ---: | ---: | ---: | ---: |
| 1 | 1,43,904 (72%) | 2,41,544 (81%) | 1,43,904 (72%) | 2,41,544 (81%) |
| 3 | 94,296 (47%) | 1,91,936 (64%) | 4,84,856 (81%) | 7,77,776 (86%) |
| 6 | 19,885 (10%) | 1,17,525 (39%) | 9,96,285 (83%) | 15,82,125 (88%) |
| 12 | -1,28,939 (-64%) | -31,299 (-10%) | 20,19,141 (84%) | 31,90,821 (89%) |

### If students use more

This is the worst case, where every student reaches the number shown. It uses 200 students and excludes people.

| Every student uses | Provider INR per student | Gross margin at 1,000 + GST | Gross margin at 1,500 + GST |
| --- | ---: | ---: | ---: |
| 3 interviews | 58 | 76% | 83% |
| 8 interviews | 154 | 65% | 76% |
| 12 interviews | 230 | 56% | 70% |
| 20 interviews | 383 | 39% | 58% |
| 30 interviews | 575 | 17% | 44% |

### If prices or settings change

| Change | INR per interview | INR per student, expected | Gross margin, 200 students at 1,500 + GST |
| --- | ---: | ---: | ---: |
| Base | 15.35 | 154 | 76% |
| Bulbul v4 Flash voice | 12.42 | 122 | 78% |
| 20% of speech served from cache | 13.59 | 135 | 77% |
| Groq Whisper for speech in | 10.55 | 112 | 79% |
| v4 Flash + Whisper | 7.63 | 81 | 82% |
| Gemini 3.5 Flash-Lite as the model | 15.90 | 160 | 76% |
| Half of prompt tokens cached | 15.17 | 152 | 76% |
| Answers average 60 s | 18.09 | 176 | 74% |
| 15 minute rounds (25 questions) | 24.04 | 223 | 71% |
| 5 minute rounds (9 questions) | 8.65 | 100 | 80% |
| All provider prices up 50% | 23.02 | 231 | 70% |

Savings from cheaper speech are real but small against a ₹1,500 price. Voice quality matters more. The avatar is the only option that can remove the profit.

### If classes need a bigger speech plan

Sarvam returns the fee as credits, so only unused credit is a cost. Each cell shows unused credit and the margin after people at ₹1,500 + GST.

| Students | Speech spend over the course | Pro for 3 months, unused credit | Growth for 1 month, unused credit | Growth for 3 months, unused credit |
| --- | ---: | ---: | ---: | ---: |
| 100 | 14,269 | 15,728 (38%) | 35,730 (25%) | 1,35,728 (-42%) |
| 200 | 28,538 | 1,459 (63%) | 21,461 (57%) | 1,21,459 (23%) |
| 300 | 42,807 | 0 (69%) | 7,192 (67%) | 1,07,190 (45%) |

Buy Growth for one month only if large classes really start together. Unused credits do not expire, so later customers can use them.

### Pilot

| Pilot line, 40 students for one week | INR |
| --- | ---: |
| Provider use (3 interviews, 1 tutor session each) | 2,160 |
| KVM 2 for one month at list price | 2,099 |
| Contingency | 639 |
| **Direct cost, ex GST** | **4,897** |
| People (30 hours) | 12,000 |
| Total with people | 16,897 |

This assumes paid Groq access or Gemini, and Supabase's free plan. A Sarvam top-up may need a larger payment than the usage shown.

## E. Pricing and pitch

### Plans

These are proposals. The allowances are chosen to protect the margins above.

| Plan | Price | Includes |
| --- | --- | --- |
| Pilot | Free or a small fee, one week | Up to 40 students, 3 interviews each, a results review |
| Institute | ₹1,500 + GST a student for 3 months, minimum 100 students | 12 interviews, 6 tutor sessions, reports, teacher view when it exists |
| Institute, 300 or more | Down to ₹1,000 + GST a student for 3 months | Same allowance |
| Enterprise | Quoted | Larger simultaneous classes, own branding, longer retention, avatar |

- **Overage:** sell 5 more interviews for ₹250 + GST a student. Never bill it automatically.
- **Hard cap:** 20 interviews a student unless the institute buys more.
- **Simultaneous use:** put a number in the contract, for example 40 at once by default. Larger classes book a slot.
- **Renewal:** charge again each term. Do not sell lifetime access.

### Presenting the price

Say: "₹1,500 plus GST per student for the three-month term. That includes 12 full spoken interviews with written feedback, ₹125 each."

Quote GST separately. Selling at ₹1,500 including GST gives up ₹229 a student. Ask for a bank transfer in advance, or half at the start; this also avoids the gateway fee.

For comparison, [TalkDrill](https://www.talkdrill.com/organization/colleges/pricing/) offers colleges an annual licence per student at a quoted price, with a 30-day trial for 40 students. Expect to be asked for the same.

### What not to volunteer

- Cost per interview, margins and usage assumptions
- Supplier prices, plan levels and account limits
- Exact server size, or untested capacity figures as if they were proven

**Do disclose** that AI conducts the interviews, that audio is sent to outside processors, and what is stored. Name the processors in the contract and privacy notice. Do not claim the system predicts selection.

### Likely objections

| Objection | Answer |
| --- | --- |
| "ChatGPT is free" | This runs a timed, spoken interview from the student's resume and gives each student a report |
| "₹1,500 is too much" | It is ₹125 an interview. For 300 or more students the price can fall |
| "Will it replace our teachers?" | No. It covers practice between classes; teachers decide what to work on |
| "What if it fails during class?" | We rehearse on your network, stagger starts and agree a maximum class size |
| "Is the score reliable?" | Treat it as practice feedback, not a selection result. The pilot will compare it with your teachers |
| "What happens to student data?" | Show the consent form, retention period and deletion process |
| "Our English is mixed with Hindi" | Test this in the pilot before promising it |

### Risks

| Risk | What to do |
| --- | --- |
| Provider limits or outages | Confirm limits in writing, add a shared queue, test the second provider |
| Price rises | Fixed term, 30-day price clause, 15% contingency. A 50% rise takes the 200-student gross margin at ₹1,500 + GST from 76% to 70% |
| Longer use than planned | Fixed term, 12 included, 20 maximum |
| Untested server figures | Run the load test on the real VPS before promising class sizes |
| Student privacy | See below |

**Data protection (needs a lawyer).** The DPDP Rules were notified on 13 Nov 2025. The main duties apply from about 13 May 2027, and a proposal to shorten that was reported in January 2026. I found no confirmation that it passed.

- Under 18 counts as a child. Many of these students are 17, so plan for verifiable parental consent.
- The law restricts tracking and behavioural monitoring of children. Schools have a partial exemption; it is unclear whether a coaching institute or its software supplier qualifies.
- **Turn facial-expression reading off for under-18s.** It is the riskiest feature.
- Proposed retention: audio not stored, transcripts and reports deleted 90 days after the course. Transcripts are kept indefinitely today; an account can be deleted (`api/_routes/account.ts:30-42`).

Sources: [Juris Eagle](https://juriseagle.com/insights/dpdp-children-data-educational-institutions), [dpdprules.org](https://dpdprules.org).

## F. How sure I am

Least certain first:

1. **Interviews per student.** No real usage data exists. This moves profit the most.
2. **Your actual Groq limit**, and whether you can upgrade.
3. **VPS capacity.** Extrapolated from a laptop, then halved.
4. **Usable network speed on Hostinger.** It decides the KVM 4 figure.
5. **Answer length and hidden reasoning tokens.** At 60-second answers, an interview costs more; see the sensitivity table.
6. **People cost.**

Log these in the pilot: interviews per student, answer seconds, characters spoken, tokens per call, 429 errors, and peak simultaneous interviews. Then update the model's inputs.
