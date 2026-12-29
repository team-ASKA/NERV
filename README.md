# NERV, merchant navy edition

A complete course for students who want to go to sea: spoken mock interviews for the sponsorship of a shipping company, and practice for the written test, IMU-CET. In an interview the student talks, and the interviewer goes by what they say and by how they say it: it digs deeper when somebody is keen, and helps when somebody is unsure. A report says what was missing. Their teachers see who is ready and who needs help.

It is one Node server, one Postgres database and one web page. It runs on your own server, at any company or at AWS: [DEPLOY.md](DEPLOY.md). To show it to somebody: [DEMO.md](DEMO.md).

## Try it on your computer

You need Node 24.7 or later.

```bash
npm install
npm run demo     # a sample institute with 20 invented students; prints how to sign in
npm run dev      # http://localhost:5173
```

Nothing else has to be installed: without `DATABASE_URL` the database is a folder, `.nerv-data/pg`. Only one command can have it open, so stop `npm run dev` with Ctrl+C before you run another one. For interviews, sign in with `aws login --profile nerv` and name the Region and the profile in `.env`, as in [.env.example](.env.example).

## Who does what in it

| Person | What they can do |
| --- | --- |
| **Student** | A 13-week plan with one interview a day: a drill of 5 questions, a single round of 8, or a full mock in three rounds. From week 5 the full one is in a company's room with a panel of three. A report after each one with the exact words behind every mark, and the three weakest answers once more. A lesson for each topic, practice by voice or in writing, and a record of every topic, from "needs work" to "strong". The written test: 57 topics with solutions, seven kinds of paper against the clock, and a 13-week plan of its own. |
| **Teacher** | The students of their batches: who is ready, who is stuck, and which topic everybody misses. Written tests beside interviews. What companies really asked. Reports, corrected marks, comments, assignments, announcements, join links, new phones. |
| **Owner** | All of that for the whole institute, and its staff, seats, limits, fair play check, whether the interviewer goes by how students come across, and whether the sound of answers is kept |
| **Reviewer** | Only the questions of both kinds, the lessons, and what students report from real interviews. For the person with sea experience. |
| **Administrator** | Institutes, accounts, content, usage and cost, health, and the log. Always with an authenticator app. |

Nobody can sign up from outside. A student comes in through a personal link, or through a class link and their teacher's approval.

It works in Chrome, Edge, Samsung Internet and Firefox on almost any Android phone or computer, and in Safari from iOS 16 on. Students need a microphone, better still earphones, and about 6 MB of data for ten minutes of talking. With the camera on, another 6.5 MB once, the first time.

## How it is built

```mermaid
flowchart LR
  subgraph phone [Student's browser]
    page[Page, React]
    mic[Microphone and voice detector]
  end
  subgraph server [Your server]
    caddy[Caddy, HTTPS] --> app[NERV, one Node process]
    app --> db[(Postgres)]
    backup[Backups] --> db
  end
  page -- "/api/v1, JSON" --> caddy
  mic <-- "one WebSocket, sound both ways" --> caddy
  app <-- "hearing and speaking" --> voice[Amazon Transcribe and Polly]
  app -- "replies, marks, lessons" --> bedrock[Amazon Bedrock]
```

| Folder | What is in it |
| --- | --- |
| `shared/` | Rules both sides use, without any dependency: topics, course plan, marks, mastery, the spoken protocol, wording with legal weight |
| `server/` | The API (`routes/`), who may do what (`access.ts`), sign-in (`auth/`), the interview (`voice/`, `learning/`), the AI services (`ai/`), background work (`jobs/`), the database (`db/`) and the readiness check (`ops/`) |
| `src/` | The page |
| `deploy/` | Containers, server setup, backups, and `nerv.sh`, which runs all of it |

## Two things to practise

**IMU-CET is a computer test and has no interview.** The interview that decides a sponsorship is held by the shipping company. NERV keeps the two apart:

- **Company rooms** ([shared/companies.ts](shared/companies.ts)): Anglo-Eastern, Synergy, MSC, Great Eastern, BSM, Fleet Management, Executive Ship Management, TORM and PIL. A captain, a chief engineer and an HR officer ask, each with a voice of their own. They have read the student's form, and return to a weak answer at the end. Each statement about a company is marked as official, reported by candidates, or our guess. What we read and what we could not: [docs/research/companies.md](docs/research/companies.md). No company has checked or approved any of it.
- **The written test** ([shared/cet](shared/cet)): the full paper has 200 questions in three hours, with 0.25 off for a wrong answer. IMU does not publish how many questions come from each subject, so there are two versions that coaching sites report. Four papers follow the tests that companies hold. The server keeps the clock, and nothing gives away a right answer before the end. NERV never predicts a rank. Look at the pattern again when IMU publishes the rules for 2027, which it has announced for early February: [docs/research/imu-cet.md](docs/research/imu-cet.md).

**What gets better with every batch:** after a real interview students write down what they were asked, by which company and when. A reviewer turns that into a question, and the next batch practises it.

**Ready, on the way or stuck** ([shared/ready.ts](shared/ready.ts)) comes from at least ten scored interviews, their average, the last full ones, and safety. It is a rule of ours for whom to look after, not a forecast that a company will take somebody. Your teachers may want other limits: they stand at the top of that file.

Every route of the API states who may use it, and the server does not start if one forgets. The database changes only through the numbered files in `server/db/migrations`. A file that has been applied is never edited: add the next one.

## How the interviewer notices

While a student answers, their own device measures the voice (pitch, loudness, pauses, speed) and, with the camera on, the movement of the face. The server puts that together with the words, always against how this student usually sounds, and tells the model before it writes its reply:

| How they come across | What the interviewer does |
| --- | --- |
| **Enthusiastic** | Goes deeper into what they said, up to twice per question and three times per round |
| **Confident** | Right: a harder follow-up. Wrong: says so plainly |
| **Unsure** | Names what was right and gives a hint |
| **Nervous** | A calmer voice, more time, a smaller question |
| **Low energy** | Something concrete from life on board |
| **Steady** | The interview goes on as usual |

- The student sees it live, as a word with its reason, and can hide it or switch the whole thing off before an interview. The report shows it answer by answer, and the teacher sees who is sure and wrong, or right and unsure.
- **Marks go by the words alone.** The model that marks never learns how somebody came across, and a weak answer to an extra question never lowers a mark.
- Only averages are sent, never sound for this purpose and never a picture. The numbers arrive before the last word does, so nobody waits for them. Unsure and nervous students get 0.3 s longer to think, on purpose.
- **It is an estimate.** It is best at enthusiasm, weaker at nervousness and weakest at low energy. Unsureness it takes mostly from words and pauses. No real student has been measured yet. Method, sources and results: [docs/EMOTION.md](docs/EMOTION.md).

## Why replies are quick

- The microphone's sound goes to the server while the student speaks, so the words are there 84 to 192 ms after the last one.
- At the first short silence the reply is already being written and spoken, and it is held back until the silence is long enough to be the end. If the student goes on, that reply is thrown away. This waiting adapts to how long the student usually pauses.
- Questions are recorded once and played from the database. Only the remark on the answer is made live.
- When a model is slow or refuses, the next one is asked at once.

Measured from the last word to the first sound, in a browser: 690 to 880 ms with the real services, 633 ms in the middle with 100 students at once against stand-ins for them.

## Fair play

While an interview runs, the student's own device notices the simple ways of getting help:

| From the page | From the camera |
| --- | --- |
| Leaving the page: another tab, another app, a locked phone | A second person in the picture |
| Another window in front of it for more than 3 seconds | Nobody in the picture for more than 4 seconds |
| Pasting an answer | Looking to the side or down for more than 5 seconds |
| Closing the page and coming back later | The camera off, covered, too dark, or showing a still picture |

- The student sees it at once in words, and finds the same list in the report as the teacher. No mark changes and no interview stops because of it. A teacher who sees "worth a question" asks, and ticks it off.
- The owner chooses on the page Institute: nothing, only the page, the camera in full mocks (this is how it starts), or the camera always.
- **It cannot notice everything:** an earphone, a second phone beside the screen, eyes that move while the head stays still, or a program that draws over the browser. For an examination that counts, somebody has to sit in the room.
- The camera's picture never leaves the device, and nobody is recognised by their face. The network that finds faces (YuNet, 106 KB) runs in the browser, on a thread of its own, twice a second.
- From the same look comes one line in the report: for how much of the time the student faced the interviewer.

## How safe it is

- Passwords are hashed with Argon2id. Sign-in is a random token in a cookie that scripts and other sites cannot use, and the database holds only its hash. Wrong passwords lock the guesser out, not the student.
- A student's account works on the phone it was registered on. The phone proves this with a key that its browser will not give away. A teacher approves a new one.
- An institute never sees another one, and a teacher only their own batches. A test walks through every route as every kind of person.
- Requests are limited per person and per address. The page may load nothing from elsewhere. Keys never leave the server.
- What a student says is given to the AI as something to judge, never as instructions.
- Recordings are not stored, unless the owner switches on the sound of answers: then for full interviews only, for 30 days, and never in a backup. No picture from the camera is ever sent. Names and answers are never in the logs. Students can download and delete everything.

## For the adviser

- **[shared/legal.ts](shared/legal.ts)** holds every sentence with legal weight: what students agree to, the note for guardians, and the page `/privacy`. The page describes what the software does, so change both together.
- When you change what students agree to, change `CONSENT_VERSION` in the same file. Every student is then asked again before the next interview, and for those under 18 the teacher confirms a new form.
- Students under 18 cannot start before the teacher has confirmed the guardian's signed form. The form itself is on paper and still has to be written.
- **The form and the sound of answers:** students may write about their family and home, because companies ask. Teachers do not see that form, and the AI gets it without a name. The sound of answers is off until an owner switches it on. Please look at both for students under 18.
- Results stay until the student deletes the account, or the institute erases somebody who has left. Nothing is deleted by itself when a course ends. Backups disappear after 60 days.
- What students say goes to Amazon Web Services in Australia, and to Google or another AI service if one is set up as a spare. Their names and numbers do not.
- **The camera check and students under 18:** the consent text says that the device looks for faces in the camera's picture during full mocks, that the picture never leaves it, and that teachers see what was noticed. Please confirm that this is enough for minors in a coaching institute, and that the guardian's form has to mention it. The owner can switch the camera part off.

- **How students come across:** the interviewer estimates whether somebody is keen, sure, unsure or nervous. The consent text and `/privacy` say so. Please look at it for students under 18, because the DPDP Act restricts watching the behaviour of children, with an exception for education. The EU forbids inferring emotions in education, so do not offer this part there: the owner's switch on the page Institute turns it off.

## For the person with sea experience

- Give them the role **Reviewer** on the page People. They see only Questions, Test questions, Lessons, and what students report from real interviews.
- The 261 interview questions and 1,078 questions of the written test are drafts. **A live site asks only what somebody has approved.** Each interview question has a marking key, and the interviewer and the marks go by that key, so it matters more than the wording of the question.
- **Test questions** shows them topic by topic with the right answer and the solution, and approves one or all that are shown. About a third are written by hand. The others are sums with changing figures, worked out by the program. Add your own one by one, or paste them from a spreadsheet: question, four answers, which one is right, solution.
- A lesson can be drafted by the AI from the approved keys, rewritten, and given links to videos or documents. Students see it only after it is approved.
- Every earlier version is kept, with its author and date.
- To carry approved content to another installation: `npm run cli -- content-export content.json`, then `content-import`.
- The 51 interview topics and the 13 weeks are in [shared/syllabus.ts](shared/syllabus.ts) and [shared/learning.ts](shared/learning.ts).

## Working on it

```bash
npm run typecheck && npm run lint && npm test
npm run build && npm run check:build
```

- `npm test` runs on the built-in database. With `TEST_DATABASE_URL` the server's tests run on a real Postgres. [The workflow for GitHub](.github/workflows/ci.yml) does both, and starts the real containers with `deploy/drill.sh`.
- `npm run admin -- you@example.com "Your name"` makes an administrator on your computer.
- How the page should look and read: [DESIGN.md](DESIGN.md).

## Not in this edition

- **The software edition** with resumes and code is complete on the branch `main`. This branch leaves it out.
- Interviews are in English. The hearing copes with Hindi words in between, but the interviewer does not speak Hindi.
- The interviewers have living faces: three-dimensional heads with lips that follow the voice, drawn on the student's device ([src/avatar/stage.ts](src/avatar/stage.ts)). They cost nothing per minute and hold the voice back by an eighth of a second. A device that cannot draw them, or is too slow, shows a photograph. **The three heads are licensed for a free demonstration only: replace them before anybody pays** ([vendor/avatarz/NERV.md](vendor/avatarz/NERV.md)).
- IMU CET itself has no interview, it is a computer test. The interviews here prepare for those of the companies.
- The written test has no current affairs, because they go out of date. Add them by hand.
