# Showing NERV to an institute

About half an hour, with the sample institute. Everybody in it is invented, and the pages say so.

## The day before

1. **Decide where it runs.** Your own laptop is enough: `npm run demo`, then `npm run dev`, and open http://localhost:5173. To let people hold it on their own phones it has to be on the server, because a phone gives its microphone only to a site with HTTPS. There the command is `bash deploy/nerv.sh demo --live-site`.
2. **Check the services.** `npm run cli -- check` on the laptop, before `npm run dev`, and `bash deploy/nerv.sh check` on the server. Two things stop a demo most often: the AWS sign-in on the laptop has run out (`aws login --profile nerv`), and `AI_DAILY_LIMIT` is reached.
3. **On the server, approve questions,** on the pages Questions and Test questions. A live site asks only approved ones. When a teacher has approved them all outside NERV, record it once: `bash deploy/nerv.sh approve-all "who approved them"`. Then `bash deploy/nerv.sh prepare` writes every lesson and records the questions, so nobody waits.
4. **Do one whole drill** as the student, on the same device, with the same headset and in the same browser. Chrome or Edge is best. Allow the microphone and the camera when it asks.
5. **Take your own internet:** a phone with a hotspot, in case their network blocks something.

The command prints the accounts and the password. Use three separate browser profiles, or a phone and two browsers, so that you can switch without signing out:

| | |
| --- | --- |
| Student | `arjun@example.com`, in week 9 of 13 |
| First day | `imran@example.com`, who has done nothing yet |
| Teacher | `teacher@example.com` |
| Owner | `owner@example.com` |

The first browser that signs in as Arjun becomes Arjun’s device. A second one is held back until the teacher allows it: a box with **Allow** and **Refuse** stands at the top of every page of the teacher, and the student's course opens by itself a few seconds later. This is worth showing. A student can do two interviews a day. If you used up Arjun’s while practising, sign in as `sneha@example.com`: both are still left there, and no device is registered yet.

To start everything afresh, run the demo command again. On a laptop stop the site first, with Ctrl+C, and start it again afterwards.

## What to show

**1. The student talks (5 minutes).** Sign in as Arjun on a phone, or make the window narrow. Home shows the plan for today: a lesson, three practice answers, ten written questions, an interview. Start the **Daily drill**, turn on the camera, and let somebody from the institute answer. The room shows how they come across, and why, and the interviewer goes by it. This is what sets NERV apart, so take your time here:

- **Answer one with real enthusiasm,** correctly and with a lively voice. The interviewer digs deeper into what you said.
- **Answer one unsurely:** "Um, I am not sure… maybe because of the air?" It says what was right and gives a hint. Its voice becomes calmer.
- **Say something wrong with full confidence.** It tells you plainly.

It needs an answer or two to learn how a person usually sounds, so give the first one in an ordinary voice. If a reading is wrong, say so: it is an estimate. Three more moments are worth waiting for:

- **A thin answer:** "Because it is hollow." The interviewer asks why, instead of moving on.
- **"Sorry, can you repeat that?"** It repeats the question, and nothing is lost.
- **A pause in the middle of an answer.** It waits, and does not jump in.

Answer at least three of the five questions, or the report says that it was too short for a score.

**2. The report (2 minutes).** It is there a few seconds after the last answer: what was asked, what was said, what was missing, and a better answer. Below that, how sure they came across, question by question, and where that did not fit the answer. Then open Progress: every topic, from "needs work" to "strong".

Open Arjun's older reports too. Beside every mark stand **the exact words it was given for**, so a teacher can agree or disagree. One report is a second try: the three weakest answers once more, before and after side by side.

**3. The training ground (3 minutes).** Open **Training**. A learning agent has read Arjun's answers and drawn a map of what they know: green is strong, amber needs work, and the lines show what builds on what. Choose a topic: every idea has a state and Arjun's own words beside it. The numbered route says what to do next, and why. Press **Teach me**: the coach explains one idea, asks about it, and goes by what the student answers, until it is solid. Practise one: the page remembers what went wrong last time, and so does the interviewer in the next interview. An idea that is wrong goes with **Not right?**. The teacher sees the same on the student's page.

**4. A company's room (4 minutes).** Open **Interviews**, go down to the company rooms, and choose the company your visitors know best. Show the page first: what is official, what candidates report, and what is our guess. Then start it. A captain, a chief engineer and an HR officer ask in turn, and they have read Arjun's form. It is a long interview, so stop after a few answers. It uses one of the two interviews a day.

**5. The written test (2 minutes).** Open **Written test**. IMU-CET has 200 questions in three hours and takes off 0.25 for a wrong answer. Show one topic with its solutions, and a result with what the wrong answers cost.

**6. The teacher's morning (5 minutes).** Sign in as the teacher. "Who is ready" and "What the whole class misses" say what to teach tomorrow. "Needs you" says whom to talk to:

- Gurpreet gave an unsafe answer about enclosed spaces. Open it, and write a comment.
- Joseph has not practised for eight days.
- Vikram has a new phone waiting. Approve it, and the old one stops.
- Nikhil used the class link and waits to be let in.

Change a mark in a report and give a reason. The student sees that a person has looked. Then open **Real interviews**: what companies asked their students, with company and date. This grows with every batch, and nobody else has it for your institute.

**7. The owner's half hour (2 minutes).** Sign in as the owner, open Students, then **Bring in a list**, and paste a few lines from Excel. Everybody gets a link of their own to send on WhatsApp. Then Staff and Institute: who may see what, and how many places are left.

**8. Fair play (2 minutes).** Still as the teacher, open Sai Kiran. The latest full mock says "look at fair play": the page was left twice, and somebody else was in the picture. To show it live, start a **Full mock** as Arjun, turn on the camera and do three things: change to another tab and back, let somebody look over your shoulder, and look at the wall for a while. The page says each of them at once. It never stops the interview.

**9. Whose questions are these? (1 minute).** The question they will ask. Every question has a marking key, a person approves it, and nothing else is ever asked on a live site. The lessons are written by an AI and say so until a teacher has checked them.

## Say it correctly

- IMU CET has **no interview**. This is preparation for the sponsorship interviews of shipping companies, for students who take IMU CET.
- NERV has nothing to do with the companies in the rooms. Say "in the manner of", never "the questions of". The sample's real-interview reports are invented too.
- "Ready" is a rule for the teacher, not a promise that a company will take somebody.
- It never predicts a rank in IMU-CET, and the pattern for 2027 is not out yet.
- "91 interview practice sessions, 13 of them full mocks." Not "91 full interviews".
- It never tells a student that they will be selected, and neither should we.
- The marks come from an AI. The teacher can change every one of them.
- The interviewers' living faces are drawn on the student's own device too. Where it cannot, a photograph of the same person stands there. These heads are for the free demonstration: replace them before anybody pays (`vendor/avatarz/NERV.md`).
- The camera's picture is looked at on the student's own device. It is never sent or kept, and nobody is recognised by their face.
- The map in the training ground is an AI's reading of the student's words. It can be wrong, and it never changes a mark.
- How somebody comes across is **an estimate, not a fact**. It reads enthusiasm well and nerves less well, and it takes unsureness mostly from the words and the pauses. It never changes a mark, and a student can switch it off. Do not call it a lie detector, or a test of character.
- Fair play catches the simple ways of cheating. It cannot notice an earphone, or a second phone beside the screen. Say this before they ask.

## If something goes wrong

| | |
| --- | --- |
| The room is loud | Use a headset. Holding the phone close also helps. |
| No sound, or no microphone | Press **Type** and write the answer. The rest works the same. |
| The connection drops | It goes on by itself where it was. Nothing that was said is lost. |
| No internet at all | On the laptop everything except talking still works: reports, progress, the teacher's pages |

Afterwards, take the sample away from a live site: `bash deploy/nerv.sh demo --remove`.

To convince somebody technical, `bash deploy/drill.sh` shows in about three minutes that the installation survives a broken update and comes back from a backup.
