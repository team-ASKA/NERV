# Market and gaps: merchant navy interview edition

Research date: 2026-12-28. **Every web page cited here was seen on 2026-12-28.**

How to read the evidence labels:

| Label | Meaning |
|---|---|
| V | The vendor's own claim, read on its own page. Not independently checked. |
| 3P | Third party or secondary source, page opened. |
| S | Seen only in a search result summary. The page itself was not opened or would not load. Weak evidence. |
| Est. | My estimate. Not measured. |

Code citations are to commit `ee6982f` on `merchant-navy` (read them with `git show ee6982f:<path>`). Another agent has uncommitted changes in the tree. Where those already close a gap, this says so.

Currency: 1 USD = INR 93, rounded from about 92.9 ([rate page](https://usd.currencyrate.today/inr)). 1 EUR = INR 99.35 on 2026-12-24 ([Frankfurter](https://api.frankfurter.dev/v1/latest?base=EUR&symbols=INR,USD)). Prices exclude GST and card fees.

Not done: no live latency was measured, no avatar was trialled, no paid API was called, and the hosting and provider dashboards were not visible to me.

---

## 0. Conclusions

1. **Capacity could stop the pilot before any missing feature does.** Groq's published base limits for `gpt-oss-120b` are 10 requests a minute, 100 a day and 8,000 tokens a minute, for the whole organisation ([Groq](https://console.groq.com/docs/rate-limits.md), V). That is roughly five full three-round interviews a day (Est.). Check the account's real limits first.
2. **Answers over 30 seconds are at risk.** The app sends the whole answer to a Sarvam endpoint that accepts at most 30 seconds.
3. **Avatar for the pilot: Simli Pro**, driven by the existing Sarvam voice. About INR 17 per 20-minute interview, 10 sessions at once.
4. **Avatar for later: a client-side 3D face**, at no per-minute cost.
5. **The cheapest latency win is probably the server region.** The second is replacing the fixed 1.15 second silence rule.
6. **Training mode needs a practice loop**: speak, get feedback, retry, compare. Today it is a tutor chat with a quiz.
7. **The gap in the market is the institute**, not "AI interviewer". Student-facing maritime AI interview products already exist. I found none with an instructor view for sponsorship interviews.
8. **Remove emotion inference from this edition.** It is an education setting and many candidates are likely to be 17.

---

## 1. Who is out there

### 1.1 Practice products

| Product | Status and what it does today | Price | Evidence |
|---|---|---|---|
| Google Interview Warmup | **Gone.** The [old address](https://grow.google/interview-warmup) redirects to an interview tips article. One site dates the closure to [April 2026](https://aceround.app/blog/google-interview-warmup-review/). I found no Google announcement. | Was free | Redirect checked; date 3P |
| [Yoodli](https://yoodli.ai/pricing) | Live. Roleplay practice, now aimed at organisations: custom rubrics, dashboards, LMS, SSO | Free: 5 sessions. Pro $8/month, Advanced $20/month, billed yearly | V |
| [Final Round AI](https://www.finalroundai.com) | Live. Mock interviews, plus a "CoPilot" that feeds answers during real interviews | About $25/month yearly or $90 monthly | Features V; price S |
| [Huru](https://huru.ai) | Live. Conversational interviewer or question by question with several "takes". Scores relevance, structure, specificity, impact, articulation. Compares with the last attempt. EN, FR, DE, ES, PT | Says free; other sources conflict | V |
| [Big Interview](https://www.biginterview.com/pricing/personal) | Live. Lessons, simulator and video feedback. Also sells to career centres | $39 for 30 days, $99 for 3 months, $299 lifetime | V |
| [Interviewing.io](https://interviewing.io) | Live. Mocks with human engineers | Pricing page returned 404 | V |
| Apna | Resume-based AI mock in English, Hindi and Hinglish. Claims 7.6 lakh simulations ([report](https://globalbizoutlook.com/apna-ai-interview-tool-job-prep-simulation/)) | Not verified | S |
| [Intervue](https://www.intervue.io) | Live, employer side: AI screening and expert interviewers | Not verified | V |
| InterviewBit | Peer mocks. I found no evidence of an AI interviewer | Not verified | S |

### 1.2 Hiring-side products

| Product | Today | Price | Evidence |
|---|---|---|---|
| [HireVue](https://www.hirevue.com) | Live, sells an AI Interviewer; claims 70M interviews | Not public | V |
| [Ribbon](https://www.ribbon.ai/pricing) | Live. Voice and video, 10+ languages, white label, analytics | $499/month for 100 interviews (yearly), $4 each after | V |
| [Alex](https://www.alex.com), formerly Apriora | Live. Video, phone, SMS, WhatsApp, proctoring | Not public | V |
| [HeyMilo](https://www.heymilo.ai) | Live. 20+ languages, cheat detection, bias audit | Not public; pricing leads to a demo form | V |
| [Talently](https://talently.ai) | Live. Weighted criteria; a score links to the moment in the video | Not verified; 14-day trial | V |
| [micro1](https://www.micro1.ai) | Now presents itself mainly as an AI training data company | Not public | V |
| [Mercor](https://www.mercor.com) | Expert marketplace for AI data; AI interviews are an [intake step](https://workinsiders.com/what-is-an-ai-interview/) | Not a comparable product | V, 3P |

### 1.3 Merchant navy

The niche is not empty.

| Product | What it is | Evidence |
|---|---|---|
| [Searainly](https://searainly.com) | Claims to be India's first maritime AI mock interview platform, with captain and chief engineer characters. Waitlist open. **Closest direct competitor.** | S (site failed to load) |
| [Sail.ai](https://sail.ai) | AI captain interview for working seafarers. Plans reported at $150/year and $40/month | S (site needs JavaScript; a second search found nothing) |
| COMPETIQ | Live avatar interviewer for **recruiting** ship officers, launched mid-2026 ([Splash247](https://splash247.com/ai-avatar-platform-targets-shippings-officer-recruitment-crunch/), [Cyprus Shipping News](https://cyprusshippingnews.com/2026/07/03/new-competiq-a-live-avatar-interviewer-recruitment-platform-launched-as-merchant-shipping-faces-growing-officer-recruitment-crisis/)). Not a student coach | S |
| [MarineIQ](https://satyam1124.github.io/MARINE-AI-V1/app.html) | Study app with an oral exam mode and company test preparation. Small, for engineers | V |
| [Marine Edge](https://marineedge.in) | Large coaching brand using "AI powered" language and AI-proctored mocks. No AI interview product confirmed | S |
| [NauTutor](https://naututor.com) | Kerala coaching with mock interviews by officers. Possible customer or competitor | V |

IMU CET is a computer test with no interview. The product should be sold as **company sponsorship and pre-sea selection interview** practice.

What a panel covers, from one coaching site's account of [Anglo-Eastern](https://naututor.com/anglo-eastern-dns-sponsorship/) (3P, one source): a written test, a long psychometric test, a one-page essay, then questions on motivation, physics/chemistry/maths, geography, ship knowledge and situations. Have a practising instructor confirm this before you print it in sales material.

### 1.4 Defence and SSB equivalents

This is the best local model for how to package the product.

- [Provers](https://provers.in) (V): practice for each SSB test, quality-by-quality feedback, free plan. States that it never writes the answer for the student. Claims 1,000+ aspirants.
- [AI SSB](https://aissb.in): 10K+ downloads, 4.6 stars from 241 reviews on [Google Play](https://play.google.com/store/apps/details?id=com.newpromax.bookandpen29349), updated 25 Dec 2026 (store listing).
- [SSBCoreAI](https://ssbcoreai.in): live interviewing officer simulator plus batches by retired officers (S).
- PrepForce: still in search results, but its site was down.

**Lesson:** students buy practice organised around the real selection stages. Combining AI repetition with human officers is already the normal offer.

---

## 2. What we have versus what they have

### 2.1 Feature matrix

| Capability | Market | NERV in code | Verdict |
|---|---|---|---|
| Spoken interviewer with follow-ups | Huru, Ribbon, HireVue | Yes: `src/hooks/useInterviewSession.ts:277-418` | At par |
| Interviewer not cut off by noise | Varies | Yes: `useInterviewSession.ts:487-516` | Strength |
| Moving face | COMPETIQ, avatar vendors | Two looping videos, no lip sync: `src/components/InterviewerAvatar.tsx:76-110` | **Gap** |
| Merchant navy content | Searainly, Sail.ai | None at `ee6982f`; uncommitted `shared/tracks.ts` adds rounds, topics, answer keys, report prompt | Closing now |
| Long answers | Expected | Whole clip in one request: `voiceService.ts:171-189` | **Blocker** |
| Retry the same answer | Huru | No. `retry` at `useInterviewSession.ts:660` only repeats a failed request | **Table stakes** |
| Comparison with last attempt | Huru | No | **Table stakes** |
| Model answer | Common | No | **Table stakes** |
| Pace, fillers, pauses | Yoodli, Huru | No | **Table stakes** |
| Report tied to what was said | Talently | Yes, quotes checked against turns: `shared/report.ts:54-63` | **Differentiator** |
| Scores by criterion | Yoodli, Huru, Ribbon | Observations only, no level | Gap |
| Indian languages | Apna | No. `en-IN` fixed at `voiceService.ts:186` | Gap; engine supports it |
| Captions and transcript | Huru | Transcript yes; no caption or volume control | Small gap |
| Institute or teacher view | Yoodli, Big Interview | No role, cohort or roster anywhere | **Gap that blocks the sale** |
| Age and parental consent | Rarely visible | None | **Blocker** |
| Tab-switch warnings | Alex, HeyMilo | Yes: `InterviewRoom.tsx:257-276` | Off in practice mode |

### 2.2 Differentiators worth building

1. **An institute product**: assign, monitor, comment, export. No maritime competitor I found shows this.
2. **Checked maritime answer keys.** A generic model can wave through a wrong answer on buoyancy or fire classes. The uncommitted `shared/tracks.ts` topic keys are the right idea; an instructor must sign them off.
3. **Feedback that quotes the student.**
4. **English interview, coaching in the student's language.**

### 2.3 Not worth copying

- Live answer prompting (Final Round AI): it is cheating, and institutes would be embarrassed by it.
- Facial or personality scoring (section 9).
- Employer features: ATS links, phone screening, candidate ranking.
- "Selection probability" scores. There is no outcome data to support one.
- Hundreds of roles. Five courses done well is the product.

---

## 3. Live avatar

### 3.1 Prices

| Option | Plan basis | INR per 20 min | Sessions at once | Uses our Sarvam audio? | Notes |
|---|---|---:|---|---|---|
| **[Simli](https://www.simli.com/pricing) Pro** | $49 for 5,500 min | **17** | 10 | Yes, PCM16 16 kHz | Hobby INR 19, 2 at once. Scale $249, INR 17, 50 at once |
| [bitHuman](https://www.bithuman.ai/pricing) cloud | about $0.04/min | 74 | 3, 10 or 50 | Not confirmed | INR 37 on your own hardware |
| [LiveAvatar](https://www.liveavatar.com/pricing) LITE (HeyGen) | $99 for 1,100 credits | 167 | No stated cap | Yes, PCM16 24 kHz | **20-minute session cap** on this plan. FULL mode INR 335 |
| [Beyond Presence](https://www.beyondpresence.ai/pricing) | EUR 150 for 1,500 min | 199 | 25 | Yes | Claims a blind study win; that is its own claim |
| [Anam](https://anam.ai/pricing) Growth | $299 for 2,000 min | 278 | 5 | Yes | $49 plan caps a session at 10 min |
| [Tavus](https://www.tavus.io/pricing) Growth | $397 for 1,250 min | 591 | 10 | Yes, echo mode | Too expensive here |
| [D-ID](https://www.d-id.com/pricing/api/) | Not shown without JavaScript | Not verified | Not verified | Not verified | |
| [TalkingHead](https://github.com/met4citizen/TalkingHead) + [HeadAudio](https://github.com/met4citizen/HeadAudio) | Open source, MIT | 0 | No limit | Yes | Runs in the browser; 3D look |
| [MuseTalk](https://github.com/TMElyralab/MuseTalk) | Open source, MIT | GPU rental | Per GPU | Yes | 30+ fps on a V100; needs GPU operations |

All prices are V. INR figures are plan price divided by included minutes, assuming the plan is fully used.

**Against revenue.** For ten 20-minute interviews per student: Simli costs about INR 170, LiveAvatar LITE about INR 1,670, Tavus about INR 5,900. At INR 1,000-1,500 revenue per student, only Simli, bitHuman and client-side options leave a margin.

### 3.2 Latency and Indian look

- Simli claims about 150 ms from audio to video (V). A third party puts it nearer 300 ms (S). Neither was measured from India.
- Accent comes from the voice, not the face, so Sarvam's Indian voices carry over.
- None of Simli's [preset faces](https://docs.simli.com/api-reference/preset-faces.md) is labelled as Indian or as a ship's officer. I checked names, not every picture. Pro includes five custom avatars a month from a single photo, with about four hours of processing (V). Use a photo you have written permission for, or a generated face that resembles no real person. **Do not use a real captain's face without signed consent.**

### 3.3 Pilot recommendation: Simli Pro

Why: lowest hosted price, accepts existing audio, and the monthly cost is about INR 4,560.

- **Fit:** 40 students x 5 interviews x 20 minutes = 4,000 minutes, inside the 5,500 included.
- **Limit:** 10 at once. Book slots in groups of 8, or take Scale (about INR 23,160) for a month.
- **Integration:** a server route issues a session token; the client sends 16 kHz PCM. The tap point is `playBuffer` in `voiceService.ts:430`. Current TTS output is 22,050 Hz (`api/_routes/tts.ts:36-59`), so request 16 kHz or resample. Play the sound from the avatar stream, not both. Est. 2-3 person-days with fallback.
- **Fallback is required.** If the avatar does not connect within about 3 seconds, or drops, continue with voice and the current video. The interview must never wait for a face.
- **Close the session** at round end and between rounds, so idle time is not billed. How Simli counts a billable minute was not clear on its page.
- **Test before paying:** the free tier gives 50 minutes a month. Try it on institute Wi-Fi with a low-end laptop.

### 3.4 Later: client-side 3D

Costs nothing per minute, has no concurrency limit and suits weak connections.

- `public/model.glb` (13.5 MB, not used by the app) already has the facial blendshapes and mouth shapes that TalkingHead needs. It looks like a commercial avatar export. **Its licence is unknown.**
- It is a bearded, light-skinned man in casual clothes, so it does not suit this edition. Commission or license an Indian officer in uniform instead.
- [Ready Player Me closed on 31 January 2026](https://avatarsdk.com/ready-player-me-alternative/) (3P, a competitor), so older guides that rely on it are out of date.
- HeadAudio takes any audio but was trained on English, and its author warns of limited accuracy. Hindi and Tamil mouth shapes need a visual check.
- Est. 5-8 person-days, plus the character.

Avoid bitHuman's in-browser mode on student laptops: its own [performance page](https://docs.bithuman.ai/performance) shows a Windows i7 at only 0.6-1.0x real time.

---

## 4. Latency

### 4.1 Where the time goes today

Everything runs in series: wait for silence, upload the full clip, transcribe, generate, synthesise, play.

| Stage | Time | Basis |
|---|---:|---|
| Silence before the answer counts as finished | 1,152 ms | Code: `src/lib/vad.ts:122` |
| Encode, upload, transcribe | 500-1,200 ms | Est.; grows with answer length |
| Extra distance if functions run in the US | 400-800 ms | Est.; see 4.2 |
| Model's first words | 650-800 ms | S, not measured from India |
| First sentence complete | 50-150 ms | Est. |
| Full sentence synthesised and downloaded | 600-1,000 ms | Est.; `voiceService.ts:387-428` waits for the whole clip |
| Decode and play | about 50 ms | Est. |
| **Total** | **about 3.4-5.2 s** | Est. |

Only the first row is certain. Nothing in the app records per-turn timing, so **instrument first**.

### 4.2 Three findings behind the numbers

- **Region.** `vercel.json` sets none, and Vercel's default for new projects is [Washington DC](https://vercel.com/docs/functions/configuring-functions/region). If the dashboard does not override it, speech goes India to US to Sarvam and back. That Sarvam serves from India is my assumption.
- **30-second limit.** Sarvam's REST transcription accepts [30 seconds at most](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/rest-api). `api/_routes/stt.ts:68-82` allows about 90. Longer answers depend on the Groq Whisper fallback, which is fixed to English (`stt.ts:103-105`). If that fails too, the client gets empty text (`voiceService.ts:195-198`) and simply listens again (`useInterviewSession.ts:587-591`). The student's answer disappears without a message.
- **Thinking pauses.** Any pause over 1.15 seconds submits the answer. Nervous students in a second language pause for longer.

### 4.3 State of the art

- [Independent external test](https://arxiv.org/abs/2611.19118) on Spanish phone calls: median response about 2.4 s for GPT-Live, 2.6 s for Pipecat, 3.1 s for LiveKit (3P). **Moving to a framework does not by itself give one-second replies.**
- A vendor-run test reports 1.2-2.4 s (S).
- [Pipecat Smart Turn](https://github.com/pipecat-ai/smart-turn) judges whether a speaker has finished. Open source, supports Hindi, Bengali and Marathi, but not Tamil, Malayalam or Telugu. As little as 10 ms on some CPUs (V).
- [LiveKit's turn detector](https://docs.livekit.io/agents/logic/turns/turn-detector/) covers 14 languages including Hindi (V).
- Sarvam streams both transcription and speech. Its [Bulbul v4 Flash](https://www.sarvam.ai/blogs/bulbul-v4-flash) claims first audio under 250 ms (V).
- Speech-to-speech models are fast, but make it harder to enforce checked answers and to keep a dependable transcript. Test one at 90 days.

### 4.4 Ranked changes

| # | Change | Expected saving | Effort (person-days) |
|---|---|---|---|
| 1 | Time every stage of every turn | 0; makes the rest provable | 0.5 |
| 2 | Run functions in Mumbai: `"regions": ["bom1"]` | 400-800 ms if now in the US (Est.) | 0.1 |
| 3 | Bulbul v4 Flash with streamed playback. Voice names differ, so `priya` must change | 400-700 ms (Est. from V) | 1-2 |
| 4 | Silence rule: about 700 ms after a complete answer, up to 2.5 s after an incomplete one, plus an "I'm done" button | 300-450 ms on complete answers (Est.); fewer cut-offs | 1-2 |
| 5 | Pre-recorded opening line and short acknowledgements | About 700 ms **perceived** (Est.) | 0.5-1 |
| 6 | Streaming transcription through a relay that keeps the key private. Removes the 30-second limit | 400-1,000 ms (Est.) | 4-6 |
| 7 | Start the model on a likely finish; discard if the student continues | 300-600 ms (Est.) | 2-3, after 6 |
| 8 | Move to LiveKit or Pipecat | Uncertain; helps interruptions and networks | 10-20 |

Savings overlap and must not be added up. Realistic targets (Est.): **2.3-3.2 s** after items 2-5, **1.5-2.2 s** after 6-7. The avatar adds roughly 150-300 ms.

For the relay, Vercel now supports [WebSockets in functions](https://vercel.com/docs/functions/websockets) (V). Sarvam's browser option would expose the API key, so do not use it.

### 4.5 Capacity

| Limit | Published | What it means |
|---|---|---|
| Groq `gpt-oss-120b` | 10/min, 100/day, 8K tokens/min, 200K tokens/day ([V](https://console.groq.com/docs/rate-limits.md)) | About 5 full interviews a day and 3-5 questions a minute across **all** students (Est.) |
| Sarvam pay-as-you-go | [150 requests/min](https://docs.sarvam.ai/api/getting-started/rate-limits.md) for each of STT and TTS (V) | About 20-30 students at once, with 2-3 clips per question (Est.) |
| Simli Pro | 10 sessions | 10 students at once |

Groq's page is unclear about which plan the table describes and says exact limits are in the account. The code has fallbacks (`api/_lib/llm.ts:68-75`), but they have limits too. **Get the real numbers in writing, or arrange a paid model with enough headroom, before setting a pilot date.**

---

## 5. Languages

### 5.1 Speech recognition evidence

[Voice of India](https://arxiv.org/html/2604.19151) (3P) is a benchmark of unscripted Indian phone speech. Word error rate; lower is better:

| Model | Lowest-to-highest across 15 languages | Finding |
|---|---|---|
| Sarvam Audio | 5.0-24.8 | Best in 13 of 15 languages |
| Gemini 3 Pro | 6.0-25.6 | Close second group |
| Deepgram Nova 3 | 13.0-67.8 | 67.8 on Tamil |
| GPT-4o Transcribe | 33.9-98.2 | Unsuitable for this use |

Coverage of the benchmark reports about 5-6% error for Hindi and Bengali, and [15-20% for the southern languages](https://voiceofindiablogs.ai.joshtalks.com/) (S). It tested Sarvam Audio, not the `saaras:v4` model we use, and it did not test Indian-accented English. **Keep Sarvam, and test 20 real student clips.**

### 5.2 What each language can have

| Language | Hear | Speak | Smart Turn | Suggested use |
|---|---|---|---|---|
| English (India) | Yes | Yes | Yes | Interview and scoring |
| Hindi, Hinglish | Yes, `codemix` | Yes | Yes | First coaching language |
| Bengali, Marathi | Yes | Yes | Yes | 30 days, by demand |
| Tamil, Malayalam | Yes | Yes | **No** | 30 days; silence rule plus "I'm done" button |
| Telugu, Kannada, Gujarati, Punjabi, Odia | Yes | Yes | Not all | By demand |

Sarvam's [December 2026 update](https://docs.sarvam.ai/changelog) added Malayalam, Tamil, Telugu, Kannada and Odia voices (V). Speech costs INR 0.49 a minute to transcribe and INR 2-3 per 1,000 characters to speak ([Sarvam](https://www.sarvam.ai/api-pricing), V): about INR 14-21 per 20-minute interview (Est.).

I did not compare Google, Azure or ElevenLabs voices for Indian languages in depth.

### 5.3 What stays in English

- Interview questions, answers and scoring. The panel described in 1.3 assesses communication in English.
- Ship terms: port, starboard, bridge, muster station, ballast.
- Safety phrases and the student's final practised answer.

Use the home language for instructions, hints, explaining a concept and explaining feedback. Accept a Hinglish answer in coach mode, then ask for it again in English.

### 5.4 Code changes needed

1. Pass a language setting through STT and TTS. Both server routes already accept one (`stt.ts:94`, `tts.ts:41`).
2. Split sentences on the Hindi full stop `।` (`voiceService.ts:483`, `:509`), or Hindi speech arrives in one late block.
3. Make the echo check work beyond Latin letters (`useInterviewSession.ts:129-136`).
4. Pass the language to the Whisper fallback. The in-browser fallback is English only (`src/lib/localStt.ts:12`).
5. Use Sarvam's pronunciation dictionary for ship and company names.

---

## 6. Training mode

### 6.1 Problems in the current page

- **Quizzes can be marked wrongly.** They are parsed from free text, and a missing answer line defaults to the first option (`src/pages/TrainingSession.tsx:198-234`).
- The server already has a validated quiz format (`api/_routes/tutor.ts:40-65`), but the client never requests it.
- "Weak" means mentioned fewer than twice (`TrainingSession.tsx:87`). It says nothing about quality.
- Nothing is saved. A reload loses the session, and `training_attempts` is never written.
- Prompts and skill groups are for software (`:105-108`, `:639-648`).
- There is no speaking practice loop.

### 6.2 What good products do

| Practice | Seen in |
|---|---|
| Several takes on one question | Huru |
| Change since last time | Huru |
| Short lessons, then practice | Big Interview |
| Custom rubric and team dashboard | Yoodli |
| Coach the answer, do not write it | Provers |

### 6.3 Proposed design

**One drill, 3-5 minutes**

1. Pick a drill: introduction, why merchant navy, ship knowledge, physics/chemistry/maths, geography, situations, or English.
2. Hear the question. Answer aloud for up to 90 seconds.
3. Get three things: **what worked** (with a quote), **one fix**, and a level from 1 to 4 for each criterion.
4. **Retry the same question.** Show both attempts side by side.
5. Only then show a model outline built from the student's own facts. An outline, not a script: memorised answers fail on the first follow-up.
6. Weak answers return after 1, 3 and 7 days.

**Rubric:** correct content, relevance, structure, specific example, clarity. For situations, add safety first and who you inform. Mark correctness against the stored key, not the model's memory.

**Fluency:** pace, long pauses, fillers and answer length, from Sarvam's `verbatim` mode and word timings. **Never score accent.** Do not offer pronunciation scores beyond "this ship term was not understood".

**Two modes**

| | Coach | Exam |
|---|---|---|
| Hints and retry | Yes | No |
| Home-language help | Yes | No |
| Feedback | After each answer | At the end |

**Instructor view:** who practised, assigned drills, weak topics by batch, transcript and audio, a comment box, and the ability to override a level. Overrides later become the data for checking the AI's marking.

**Build on what exists:** keep the tutor chat as "Explain this". Replace the text-parsed quiz with the server's typed one. Store attempts in the existing tables. The three-pane layout becomes a single drill card with a side list.

---

## 7. Interface

Sources: the captures in `.shots/calm` and the component code. The captures show only the device check for the interview, so comments on the live room come from code.

### 7.1 Problems and changes

| Problem | Change |
|---|---|
| Transcript takes 3/5 of the screen and the interviewer sits in the smaller column (`InterviewRoom.tsx:448-505`) | Interviewer large and central, self-view small, transcript in a drawer, current question as a caption |
| On phones the interviewer is half of a narrow strip (`:496-507`) | Full-width interviewer with controls at the bottom |
| No proof the mic hears you (`AnswerControls.tsx`) | Live level meter with "Listening", "Thinking", "Speaking" |
| In the normal hands-free mode there is no way to say you are finished or still thinking | Add both buttons |
| "Hold the floor" is unclear as the manual recording button (`AnswerControls.tsx:106`) | "Start answer" and "Finish answer" |
| Live emotion label during the interview (`InterviewRoom.tsx:532-534`) | Remove |
| "Using backup questions" shown to the student (`:536-541`) | Log it for staff only |
| The camera and face model must load before question one (`:280-286`) | Start the interview; load the camera alongside |
| One tab switch can count twice (`:257-276`) | Count once; only in exam mode |
| Device check has no speaker or network test | Add "Did you hear this?" and a connection check |
| Round ends with no result (`:353-396`) | One strength, one fix, "Retry weakest answer" |
| Dashboard starts with "Upload resume" | Short form: course, school marks, home state, hobbies, why the sea. Resume optional |
| Training opens with three empty states and two "Start session" buttons | One suggested drill |
| Low-contrast grey text and 9-11 px labels | 14 px minimum for body text; check contrast at WCAG AA |

### 7.2 Institute screens

1. **Batch**: roster upload by CSV, invitation link, last practice, consent status.
2. **Assign**: drill or full mock, deadline, time slot.
3. **Student**: attempts over time, transcript, comments.
4. **Batch report**: weakest topics, for planning the next class. Printable.
5. **Institute branding** on reports.

For the pilot, build 1 and a simple version of 3. The others can be done by hand.

---

## 8. Roadmap

Effort is in person-days for a small team. All figures are estimates.

### 8.1 Before the pilot (6-7 days)

| # | Item | Impact | Effort | Depends on |
|---|---|---|---:|---|
| 1 | Confirm Groq, Sarvam and Vercel limits; upgrade | Pilot can run | 0.5 | Account owner |
| 2 | Parental consent, privacy notice, emotion off | Pilot is defensible | 1 | Legal review, institute |
| 3 | Fix long and lost answers: split under 28 s at pauses, show an error, let the student retry | Trust | 1-1.5 | |
| 4 | Stage timing and Mumbai region | Speed | 0.5 | Dashboard access |
| 5 | Finish the merchant navy content; an instructor signs off every key | Core value | 1-2 | Instructor |
| 6 | Silence rule, "I'm done", mic meter | Fewer cut-offs | 1-1.5 | 4 |
| 7 | Bulbul v4 Flash; streaming if time allows | Speed | 1-2 | 4 |
| 8 | Interviewer-first room layout | Demo quality | 1-1.5 | |
| 9 | Simli with fallback | Demo quality | 2-3 | 8, face approval |
| 10 | Retry an answer with before and after | Learning | 1.5 | 5 |
| 11 | Roster and results list | Institute value | 1.5 | 2 |
| 12 | Rehearsal with 10 real devices at the venue | Finds failures | 0.5 | All |

That is about 13-17 person-days: feasible for three people, not for one. **If short, cut in this order: 9, 11 (use a spreadsheet), 7.** Never cut 1, 2, 3, 5 or 12.

Run the pilot in groups of 8-10, not all 40 at once.

**Measure:** interviews completed, answers lost, median and slowest-10% response time, retries per student, and instructor agreement with the feedback on 30 answers.

### 8.2 Within 30 days

| Item | Impact | Effort | Depends on |
|---|---|---:|---|
| Streaming transcription relay | Speed, no length limit | 4-6 | Timing data |
| Saved training with review schedule | Retention | 5-7 | Retry loop |
| Instructor dashboard and assignments | Renewal | 6-8 | Roster |
| Hindi/Hinglish coaching, then one southern language | Reach | 3-5 | Language setting |
| Smart Turn for supported languages | Fewer cut-offs | 2-3 | Relay |
| Compare AI and instructor marks | Credibility | 2-3 | Instructor time |

### 8.3 Within 90 days

| Item | Impact | Effort | Depends on |
|---|---|---:|---|
| Client-side 3D officer | Margin, weak networks | 5-8 plus character | Licence |
| Company-specific packs checked by ex-officers | Price | 3 per company | Experts |
| LiveKit/Pipecat and speech-to-speech trial | Speed | 10-20 | Timing data |
| Data protection readiness | Required | 5+ legal | Counsel |
| Low-bandwidth mode | Reach | 3-5 | |

**Do not build now:** native apps, a self-hosted GPU avatar, a question marketplace, 11 languages at once, or selection prediction.

---

## 9. Ethics and law

Not legal advice. Get counsel before collecting students' recordings.

**Emotion inference**

- [Article 5(1)(f) of the EU AI Act](https://artificialintelligenceact.eu/article/5/) bans AI that infers emotions in workplaces and education, except for medical or safety reasons. An India-only pilot is probably outside its reach, but this is exactly the setting it targets.
- [HireVue dropped visual analysis in January 2021](https://www.hirevue.com/blog/hiring/industry-leadership-new-audit-results-and-decision-on-visual-analysis), saying it added little predictive value. This followed an [EPIC complaint](https://epic.org/hirevue-facing-ftc-complaint-from-epic-halts-use-of-facial-recognition/) to the US regulator.
- In our code, emotion data reaches the interviewer's prompt (`shared/interview.ts:320-332`) and the report request. **Remove both for this edition.** If anything stays, make it an optional on-device "face in frame" hint that is never scored.

**Students under 18**

- India's DPDP Act treats anyone under 18 as a child. The [Rules were notified in November 2025](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2190014) with an 18-month phase-in, and require verifiable parental consent with limited exemptions. A third party puts the main date at [May 2027](https://ruleexpert.com/guides/dpdp-rules-2025/).
- There is an exemption for some educational activity. Whether a private coaching centre or its vendor qualifies looks untested. **Assume it does not.**
- The code has no age, guardian or consent handling. For the pilot: collect date of birth, get signed parental consent through the institute, and store the status before the first recording.
- Collect less: no video storage, a short audio retention period, deletion on request, no advertising, no training on student data.
- List the overseas processors in the notice (model, hosting, avatar). Sign a contract that says who is responsible, the institute or us.

**Fairness**

- Speech systems make more errors for some languages. A [2025 complaint against Intuit and HireVue](https://www.fisherphillips.com/en/news-insights/ai-screening-systems-face-fresh-scrutiny-6-key-takeaways-from-claims-filed-against-hiring-technology-company.html) alleges harm to a deaf applicant (3P).
- Show students the transcript, let them flag mistakes, and never mark an answer on a transcript the system was unsure of.
- Tell students they are speaking to an AI, and that the report is practice feedback, not a selection decision.

---

## 10. What is still uncertain

1. Real response time. Everything in section 4 except the silence setting is an estimate.
2. The account's actual Groq, Sarvam and Vercel limits and region.
3. Searainly and Sail.ai: neither site could be read. Sign up for both by hand.
4. Simli's billing rules, and its quality from India.
5. D-ID's price.
6. The licence and origin of `public/model.glb`.
7. Interview format beyond one coaching site's account of one company.
8. How the DPDP education exemption applies to coaching centres.
