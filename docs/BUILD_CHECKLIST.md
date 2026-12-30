# Build checklist: own backend, merchant navy edition

What was built, what was tried and how it went, and what is still open. Written while building, on 28 and 29 December 2026.
If work is picked up again: read this first, then `git status`, then the open items at the end.

## What was asked for

A complete learning platform with proper student management, very low latency voice, our own
authentication and our own hosted Postgres. No Supabase, no Firebase, no Vercel architecture: a real
API server. Deployable, secure, access-controlled and fast. Expert content (someone with sea
experience) and legal advice are handled by the owner and slotted in later: leave clear places for
both, do not chase them.

**Asked on 28 December in the evening** (the owner's words): "after you are done with this, tell me the updated
numbers around interviews and complete platform, i have 100$ on my aws platform, is that going to be enough for a demo
run to the institute with 30 students? make it compatible for that as well. tell me the updated numbers and all, and
which avatar service we should use, and is the emotion tracking mechanism is working fine or not? and i want cheat
detection as well, like user going out of frame, multiple user coming on frame, tab switeches etc etc. work on all
these"

**Asked on 28 December, late in the evening** (the owner's words, about my report that the old emotion tracking did not work
and was left out): "emotion tracking is very crucial part of nerv and how it operates, the whole thing that makes nerv
different from others is that, the emotions captured are feeded back to the LLM so the LLM can adjust itself. build it and
test it. i want live emotion tracking and feeding to the model so the model can adjust its tune and behaviour, something like
if someone is enthuastic about answering something, it will dive deep into it. if some is unsure it will give them hints etc.
build this"

Rules: do not commit, push or deploy without being asked. Do not delete `.env`. Never approve questions for the owner.
A copy of the tree from before this work is in `.nerv-data/tree-before-own-backend-2026-12-28.tgz`. It contains keys and
is not in git: never publish it.

## Decisions

- **Server:** one Node process (`server/`), Fastify 5, WebSocket for voice, typed routes, one error shape.
  Jobs run in the same process by default (`ROLE=all|web|jobs`). Node 24.7 or later: `.nvmrc` names it, and
  `npm install` refuses an older one.
- **Database:** Postgres 17 through `pg` when `DATABASE_URL` is set. PGlite (real Postgres in process,
  `.nerv-data/pg`) for local development and tests. Plain SQL, one `Db` interface. Migrations in
  `server/db/migrations`, applied under an advisory lock. An applied file is never edited: add the next one. Only one
  process can have the PGlite folder open, and a second one is refused: two would destroy it.
- **Sign-in:** email or phone plus password. Argon2id (19 MB, 2 passes, 40 ms), always outside a database
  transaction. Opaque session token in a `__Host-` cookie, only its hash in the database, SameSite=Strict + Origin
  check + JSON only, lockout, TOTP for administrators. No open registration: accounts come from an invitation, a class
  link, or the command line.
- **Students:** a roster entry exists before the account does. Personal link or class link/QR. One device each unless
  the institute allows more, and a teacher approves a new one.
- **Voice:** one WebSocket. Microphone audio is streamed while the student speaks (Amazon Transcribe, first built with Sarvam),
  the reply is prepared during the pause, question audio is recorded once and cached, only reactions are
  synthesised live (Bulbul v4 flash).
- **Expert content:** `reviewer` platform role; questions and lessons have draft/approved states and history.
- **Results** stay until the student deletes the account or the institute erases somebody who has left.
- **One document for deployment,** `DEPLOY.md`, and one script, `deploy/nerv.sh`. The code reaches the server through git.
- **The software edition** (resumes and code) is not carried over on this branch. It stays complete on `main`,
  and so does its 3D front page.
- **How a student comes across** steers the interviewer: voice, face, words and pauses, against the student's own usual, told to
  the model before each reply. `docs/EMOTION.md` has the method and honest results. Built new: the mechanism on `main` called
  284 of 300 photographed people "Disengaged" and the rest "Neutral", and the service it could use (Hume) closed on 14 June 2026.
  It never touches a mark, the marking model never learns of it, no picture is sent, and the student and the owner can each
  switch it off. The EU forbids it in education: not to be offered there.
- **Fair play** notices and tells, and never judges: no mark changes, no interview stops, the word "cheated" is nowhere.
  The student sees the same list as the teacher. The camera part runs on the device only (YuNet, 106 KB, in our own
  code, in a worker). Default: the page always, the camera in full mocks. The owner chooses.
- **A talking face:** Simli is the one to take (about 1 cent a minute, takes our own voice). Not built: it needs a key to
  be tried, and the film is the way back when it fails.
- **AWS:** one server from `deploy/aws.yaml`, with the same script as anywhere else. No RDS, no load balancer: they would
  cost more than the server and carry no student more.
- **Language model:** Amazon Bedrock, then any service that speaks the OpenAI way (`LLM_URL`), then Gemini. Until 29 December it was Groq.

## Latency measured from the development machine

| Step | Before | Now |
|---|---|---|
| Silence before anything happens | 1,152 ms | about 250 ms. The answer stays open until 450 to 1,400 ms after a finished sentence, longer after an unfinished one |
| Transcription | 260 to 360 ms, whole clip uploaded after speech | 84 to 192 ms after the last word, any length |
| First words from the model | 380 ms (gpt-oss-120b, 280 ms of it queueing) | 180 to 240 ms (qwen3.8-27b), 180 to 750 ms (gpt-oss-20b) |
| First sound | 480 to 1,335 ms (Bulbul v3, whole clip) | 86 to 134 ms (v4 flash WebSocket), 0 for recorded questions |
| **Last word to first sound, in a browser** | 2.3 to 3.2 s, added up from the steps above | **690 to 880 ms** with the real services |

## Limits of the accounts (measured, not from their web pages)

- **Sarvam has no credits left.** They ran out on 28 December at about 13:30, during these tests ("Credits exhausted",
  HTTP 402). Until some are added, recorded questions keep the interviewer's voice, the browser reads out the rest, and
  hearing goes through Groq. It also allows 150 requests or new connections a minute.
- **The Groq key allows 100 requests a day for each model,** and 8,000 tokens a minute. A daily drill takes about 10, a
  single round 25, a full mock 30. That is about 10 drills a day for everybody together, so a class needs the paid tier,
  or Amazon Bedrock in its place. One student who is talking uses 2,500 tokens a minute on average, 3,500 at most.
- There is no Gemini key. When Groq is down, interviews stop until it is back. `gemini-2.5-flash`, the old default, was
  switched off by Google on 1 December 2026. The default is now `gemini-3.5-flash-lite`.

## Done and seen working

- [x] Config, database interface (pg and PGlite), migrations, schema
- [x] API: error shape, request ids, security headers, limits, health checks, static files
- [x] Sign-in, sessions, password change, reset links, authenticator, recovery codes, throttling
- [x] Institutes, staff, batches, roster, CSV, bulk actions, notes, personal and class links, devices
- [x] Question bank and lessons with review states and history, reviewer role
- [x] Plans, turns, reports, marks, corrections, mastery, practice, course, assignments, announcements, comments
- [x] Voice: streamed transcription, early reply, recorded questions, worklet capture, typed fallback, timings
- [x] Administration: institutes, people, content review, health, cost, audit, "Is it ready for a class?"
- [x] Every page in a real browser, on a laptop and a phone size: a new student from link to report, forgotten password,
      spoken drill, full mock with its pauses, practice by voice, settings, a second phone, a second tab, consent again,
      deleting an account, authenticator, staff and administrator pages and their menus
- [x] The student's side, speaking included, in Firefox, in the engine of Safari from 2022 and from today (WebKit 16.0 and
      27.2, in the containers of Playwright), and in Chromium 107, where old Android phones have stopped
- [x] Accessibility: axe finds nothing (WCAG 2.2 A and AA) on 122 pages and dialogs and in the interview room, in both sizes.
      By keyboard alone every stop is visible, and dialogs keep the focus and give it back
- [x] The laptop demo as in `DEMO.md`, from `npm run demo` to three people signed in. Two sample students are ready for a new
      browser, with both of today's interviews left
- [x] Bad connections: a dead line, 12 seconds without network, a server restart in the middle of an interview. No words lost
- [x] Phones 360 and 320 pixels wide: every page, dialog and menu, and every state of an interview. Nothing is outside the
      screen, also not in the bars that are fixed to its edges, which the width of the page does not show
- [x] Copy: no em or en dashes in visible text, sentence case, plain English

### Fair play check

- [x] Chromium with a film as its camera: a person who leaves, gets company, turns away and sits in the dark. Every part was
      noticed, with the right length to within two seconds, and nothing else was
- [x] Another tab (even for half a second), another window in front, the window minimised, the page closed and opened again,
      a pasted answer. In a browser without test helpers, because those pretend that a page always has the focus
- [x] Firefox 157, WebKit 27.2 and 16.0, Chromium 107
- [x] Finds the same faces as the original network to within 0.02 pixels, and 300 of 300 different people at a webcam's
      distance in normal light. At a quarter of the light 95%, and darker pictures are called "too dark", not "nobody"
- [x] Knows where a head is turned: on 300 people it agrees with MediaPipe's angle to 2.3 degrees in half of the cases and
      to 7 degrees in 95%. Nobody of the 262 who look within 20 degrees of the camera is called "looking away"
- [x] Costs the page 2 ms twice a second, and 14 ms on a phone six times slower. The rest is on a thread of its own

### How a student comes across

- [x] Real model (`qwen3.8-27b`), 40 requests: right and enthusiastic brought a deeper question ("What happens to that upthrust if a hole opens in
      the hull?"), unsure a hint that begins with what was right, blank and nervous "No hurry", confident and unsafe "extremely
      dangerous". It never mentioned a feeling. First words after 140 to 490 ms
- [x] The spare model (`gpt-oss-20b`), 11 cases: ten did what the mood asks for. It left out the tag once, and in two or three
      hints it says more of the answer than it should, in one of them the whole safe procedure. First words after 290 to 500 ms
- [x] Voice and face of actors: 94% of the enthusiastic, 90% of the steady, 39% of the nervous and 14% of the low ones read right.
      Voice alone is weaker, see `docs/EMOTION.md`. 231 turns of 10 people in ordinary meetings: 64% steady
- [x] A whole filmed drill in a browser, laptop and phone size: mood shown live, the reply changes with it, the report shows it
- [x] A cough is not an answer, the student's and the owner's switches, no mood in anything the marking model gets, deletion and
      download include it, a browser that cannot read faces goes on without
- [x] Nothing goes to Google: the face reader's usage figures are blocked twice, watched for 135 s

### Tests

- [x] 410 tests: 406 on PGlite, and the 224 of the server on Postgres 17. Types, lint, build, `check:build`, 0 known vulnerabilities
- [x] The same the way the workflow on GitHub does it: Linux, UTC, two processors, only the files that a commit would hold
- [x] One test walks through every route as every kind of person

### Load, on one processor core, with stand-ins for Groq and Sarvam

- [x] 100 students talking at once: none failed, 633 ms in the middle, 95% under 800 ms, worst 1,184 ms. 57% of the core, 240 MB
- [x] 100 students joining in the same second: all in after 2.0 to 3.5 s, none failed. Every later step within 1.5 s for all of them,
      signing in again within 1.8 to 2.5 s
- [x] The end of a course, with 300 students and 91 interviews each (248,000 marks, 470 MB): every page within 0.2 s, and the
      home page within 1.0 s for 100 students at once
- [x] Memory does not creep up: 82 MB in use after 40 spoken interviews and after 160. The container stays at about 340 MB

### Things that go wrong during a class, with 40 students talking

- [x] The server is restarted: everyone is away for 3 s at most and goes on where they were. All 200 answers kept, and every page
      shows exactly what is stored
- [x] The database is restarted, or gone for 12 s: nobody notices
- [x] An update that brings a new server and new database settings, with 10 students talking: away for 3.2 s at most, all answers kept
- [x] A report that is being written when the server stops is handed on, and written 4 s after the start

### Deployment, on a fresh Ubuntu 24.04 (a stand-in on this computer), following `DEPLOY.md`

- [x] `server-setup.sh`, firewall, fail2ban, `init` with typed answers, `up` (64 s the first time), `admin`, `check`, `logs`,
      `psql`, `content-export`, `content-import`
- [x] Only ports 80 and 443 can be reached. Back by itself 3 s after a restart of the machine
- [x] Two updates through git with requests all the time: none of 1,017 failed, the slowest waited 2.4 s. A broken update goes back by itself
- [x] Backup, damaged backup, restore, undo, encrypted copy to S3 storage, and everything lost and brought back from it
- [x] A database hosted elsewhere, with six kinds of TLS settings
- [x] `deploy/drill.sh`: 21 of 21 steps, and nothing left behind
- [x] The build fits in 4 GB of memory (it uses 1.4 GB at most). Debian 12 and 13 work too
- [x] The same server with 2 GB, like a `t3.small`: an update with a build in 60 s, without touching the swap
- [x] `deploy/aws.yaml`: Amazon's linter finds nothing, all parts are made in an imitation of AWS, a later change keeps the
      same server, and its start script works on Ubuntu 24.04
- [x] Copies to S3 with the server's own role, against a stand-in that checks the signature, the pass and the checksum

## What a second reading of all the code found

Everything here is fixed and has a test, or was tried in a browser. Nothing had been deployed.

- **The access check could be walked around** by writing the address of the API differently (`/%61pi/v1/…`). It now belongs
  to the API's own routes, so no spelling of an address avoids it.
- **A class joining at the same moment broke the site:** 35 of 100 got an error, because passwords were hashed inside
  database transactions.
- **A cut database connection could stop the whole server,** in the middle of everybody's interviews. Now it is one failed
  request at most, and usually not even that: what may be asked or saved twice is.
- **An answer could be lost** when saving it failed at that very moment, or when a student pressed End round while the connection was away.
- **Stopping the server took up to 28 s:** it waited for connections nobody used, for pages without a network and for reports.
  An update that also brought a new database took 35 s. Now both take about 3 s.
- **A join link could have gone to a stranger:** for a new teacher or owner whose number was typed without +91, the WhatsApp
  button used the digits as typed.
- Somebody turned down by a teacher left their phone number behind. The account made for the request is now erased with it.
- Two teachers or two owners deciding about the same person at the same moment: the second now sees what the first did.
- One person could open any number of voice lines. Now 8.
- Wrong passwords were counted at sign-in but not where one is asked for again. Now both.
- Input that no column can hold (a zero byte, a huge number) was reported as our error 500. Now it is a normal refusal.
- Recordings were counted several times in memory, so the memory slowly looked full.
- Escape closed two dialogs at once and could leave a page that did not scroll. A dead connection showed "Loading" for minutes.
  The lesson editor kept the old text after the AI wrote a new one. All three are mended.
- `npm run demo` while `npm run dev` was running opened the same database folder twice. The second one is now refused.
- On a phone that refuses to use its own voice, the interview stood still for up to 14 s per question, without the words. Now the
  words appear and it goes on. The microphone no longer needs something that some versions of Safari cannot do.
- `.nvmrc` still named Node 22, which cannot check passwords.
- On a computer without a speaker, Firefox kept a student waiting for 20 s before each interview. Now 6 s, and it says why.
- On a phone 360 pixels wide, the most common one in India, the button "End round" was partly outside the screen, and at 320
  pixels all of it. The "More" menu of a student opened 76 pixels outside too.
- The sample institute did not always hold what `DEMO.md` promises. A test now looks for all of it.
- When a file for the sound did not arrive, the page blamed the browser, and when one hung, it waited for ever. Now it says so
  after 20 to 40 s, and trying again works.
- A proxy that somebody switches on in front of the site (Cloudflare) would make a whole class look like one or two visitors.
  `DEPLOY.md` says to leave it off, and the readiness check notices it.
- Browsers from before Chrome 108 do not know the height that long dialogs and the interview room were given. Now they get an
  older one. Everything else the pages use exists since Safari 15.4, Chrome 100 and Firefox 115, or has a stand-in.

## Not tested

- A real rented server, a real domain and its certificate. HTTP/3
- The workflow on GitHub itself: its jobs pass in containers here, but it has never run there
- A real iPhone in the hand: its loudspeaker, its microphone, and a call coming in. The engine of Safari itself was tried
- A full spoken mock with the real Sarvam voice from beginning to end: the credits ran out halfway
- Gemini and Amazon Bedrock: only with stand-ins, there is no key for either
- An AWS account: the template and the role were tried against imitations
- How well feelings are read on real students, on a real iPhone, and on a cheap phone in the hand. The newest wording for seven
  of the cases with the live model (the spare one passed them), and the speaking styles with the real Sarvam voice: both accounts were used up
- The fair play check on a real webcam, with a real person and a real phone in the hand
- A class with the real services at once: the accounts do not allow it yet

## Open, for the owner

- [x] Not needed any more: Sarvam credits and a paid Groq account. Everything runs at Amazon since 30 December
- [ ] Read and approve the questions (138 drafts)
- [ ] The adviser's wording in `shared/legal.ts`, the camera check and the reading of feelings for students under 18, and the paper form for guardians
- [x] A server (AWS, Sydney, because that is the only Region the account may use)
- [ ] A domain. Optional: an SMTP account, S3 storage for the second copy of the backups

## Overnight plan, 29 December

**Asked** (29 December, 00:50, shortened): account for the research slides (IMU-CET is a 200-question test without an interview;
companies interview for sponsorship; a third of the reported questions are personal; rivals; five features that would set NERV
apart), "make it a complete IMU-CET platform, search for company wise questions etc and prepare the curriculum and everything
end to end, so when i wake up i will just have to plug in real API keys and have it deployed, do all of this over night".

Work top to bottom. Tick what is built **and** tested. Never commit, push, deploy or approve content for the owner.

- [x] A. Content: new topics (personal form, seas and ports, bridge equipment, laws of motion, quick maths), bank with company tags
- [x] B. `shared/companies.ts`: company rooms with stages, mix, tone, sources, and what is official, reported or our guess
- [x] C. Student's form (marks, town, hobbies, family at sea ...): approved questions with blanks filled from it, and follow-ups
- [x] D. Panel: captain, chief engineer, HR officer, each with a voice. They return to weak answers at the end
- [x] E. Report: the exact words behind each mark, checked by code. The sound of the answer when the owner switches it on
- [x] F. Redo the three weakest answers, before and after side by side
- [x] G. After a real interview: which company asked what. Reviewed, then into the bank with company and date
- [x] H. IMU-CET written test: topics, notes, 13-week plan, question bank, practice, subject test, full 200-question mock with
      0.25 off, results with solutions. Company test patterns on the same engine
- [x] I. Teacher: who is ready, who is stuck, what the whole batch misses, written test beside interviews
- [x] J. Sample institute, front page, README, DEMO, DEPLOY, privacy text, all tests, browser check, final report

## Everything at Amazon, 30 December

**Asked:** models from Bedrock ("a low chatgpt model like gpt6 luna"), voice and hearing from AWS as well, Groq and Sarvam gone,
then everything on GitHub with automatic deployment.

- **GPT-6 Luna:** AWS answers "not available for this account". The request for it is open. Until then OpenAI's gpt-oss-120b on
  Bedrock talks and marks. One setting changes it: `BEDROCK_LIVE_MODEL=global.openai.gpt-6-luna`.
- **Why 120b and not the smaller 20b:** in 12 real cases 20b twice forgot the mark that tells the app what kind of reply it is.
  120b did not, and begins just as quickly from the server. In 29 cases about feelings, 26 replies were of the kind we want, 2 gave
  a hint where a plain "correct" was enough, and one came too late while the spare model was switched off for the test.
- **Hearing:** Bedrock's own listener, Voxtral, is not used. Asked to write down "What is ballast?" it answered the question, and it
  wrote words for silence. Amazon Transcribe did neither.
- **Voice:** Amazon Polly. It speaks slower or faster for a student who is tense or keen, but not livelier or calmer.
- **Spending:** `AI_DAILY_LIMIT` stops new interviews, and at a quarter more everything that costs money.
- **Automatic deployment:** see "New versions by themselves" in DEPLOY.md.

## Living faces, 30 December (night)

**Asked:** avatarz, as it is, with the three faces from the front page; the looping film gone; everything working and on the live site by
morning. The licence is known and accepted for the free demonstration. For paid plans Simli is planned.

- [x] avatarz in `vendor/avatarz`, one voice for up to three heads in `src/avatar`. What was left out or changed: `vendor/avatarz/NERV.md`
- [x] Heads are made while the student checks the microphone. Each one stops the page for up to a second, which would tear the voice
- [x] The one who speaks has lips that follow the voice, the others look on and blink. The face also answers how the student comes across
- [x] A photograph of the same head where the device cannot draw, is too slow, or asks for less movement or less data
- [x] The chief engineer is now Mrs Kurian, with a woman's Indian voice (Kiara), because the third face is a woman
- [x] The repository is private: GitHub hands the code to the server through a closed bucket (`deploy/aws-github.yaml`)
- [x] Reports: the model on Bedrock often opened its JSON twice, and about half of its answers were thrown away. Now they are read
- [ ] Real phones: only a phone-sized window was tried
- [ ] **Before anybody pays:** other heads. LAM and FLAME are for non-commercial use

## The student's way through, and the learning agent, 30 December (evening)

**Asked:** "reimagine and think it through as a student, when he enters and how he can navigate, make it accessible"; a knowledge graph as
in the first NERV, kept by a LangGraph agent that learns across interviews, inside the training ground; everything ready for a demo.

- [x] First day: three first steps. After that a plan for today, with the next step lit. Interviews, More and Help are pages of their own
- [x] Larger text (Settings), a test for microphone, sound and camera (Help), a chime when it is the student's turn
- [x] The learning agent, `server/learning/mind.ts`: gather, observe, check, again if most was made up, merge, reflect, save. It runs after
      every report and after three practice answers. Code checks every quote, the mark limits what may be said, private things are refused
- [x] It decides with the marks: the plan of the next interview, what the interviewer presses on, what practice asks. Benchmarks never use it
- [x] The training ground: the map, the ideas with the student's own words, the coach, "Not right?". The teacher sees it on the student's page
- [x] In the download of one's data, gone with the account, and in the consent text (version 2027-01.5: everybody is asked again)
- [x] `approve-all` records an approval given outside NERV, `prepare` writes the lessons and records the questions
- [ ] A teacher has not checked the lessons. They say so

## 30 December 2026, evening

- [x] Light look inside, dark on a switch
- [x] Training ground drawn as a sea chart, and a coach (LangGraph) that teaches and tests one idea at a time
- [x] The teacher is asked on every page when a student signs in on another device
- [x] The remark about the last answer and the next question are shown and spoken apart
- [x] Interviewers with a character of their own: they react to the person, and never list what was missing
- [x] The mouth closes between words and follows the sound; one slow answer of the speech service no longer changes a voice
- [ ] Tried on a real phone by a person
