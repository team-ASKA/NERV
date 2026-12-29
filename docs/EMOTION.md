# How the interviewer notices how a student comes across

What it reads, what it does with it, how well it does, and what it cannot do. Measured on 28 and 29 December 2026.

## The way it goes

1. **On the student's device.** While they speak, `src/voice/tone.ts` measures the pitch, how far it moves, and how bright
   the voice is. With the camera on, `src/mood/` looks at the face in a thread of its own (MediaPipe Face Landmarker) and
   keeps ten movements: smile, pressed lips, frown, worried brows and so on. Only averages go to the server, never a sound for
   this purpose and never a picture.
2. **On the server,** `MoodReader` in `shared/mood.ts` adds the words ("maybe", "I am not sure", "definitely", "love"), the time
   before the first word, the pauses and the length. It compares all of it with how **this** student usually is, which it
   learns over their answers. A cough or a noise without words does not count.
3. **To the model.** The result is one of six moods, how far to trust it, and why. It goes into the instructions for the very
   next reply (`shared/plannedTurn.ts`).
4. **To the voice.** The interviewer speaks slower and calmer to somebody nervous or unsure, livelier to somebody keen, and
   leaves an unsure or nervous student 0.3 s more before it answers.

| Mood | The model is told to |
| --- | --- |
| Enthusiastic (`keen`) | Go deeper into what they said: twice per question at most, three times per round, only while all planned questions still fit |
| Confident (`sure`) | Right: something harder. Wrong: say so plainly, before anything else when it is unsafe |
| Steady (`even`) | Go on as usual |
| Unsure (`unsure`) | Name what was right, then a hint. Never the answer itself |
| Nervous (`tense`) | Calm words first, then a smaller question |
| Low energy (`flat`) | Something concrete: a real ship, cargo or person |

It never says that it noticed a feeling, a face or a voice. The model that marks never learns about the mood, and a weak answer
to an extra question never lowers a mark.

## How well it reads

**Voice and face together, acted feelings** (CREMA-D, American actors saying fixed sentences without any helpful words). Each
line is what the actor showed, the columns are what was read. The weights were fitted on recordings from this collection.

| Shown | Enthusiastic | Steady | Nervous | Low energy |
| --- | --- | --- | --- | --- |
| Happy | **94%** | 6% | 1% | 0% |
| Neutral | 8% | **90%** | 1% | 1% |
| Afraid | 14% | 43% | **39%** | 4% |
| Sad | 8% | 71% | 6% | **14%** |

**Voice alone,** the share that was read right. All but the first also took part in the fit, so the first row says most:

| Recordings | Happy | Neutral | Afraid | Sad |
| --- | --- | --- | --- | --- |
| Indian speakers, never used for the fit (IESC) | 41% | 98% | 54% | 0% (43% of the sad ones were read as enthusiastic) |
| Indian speakers (Indian Speech Emotion Dataset) | 84% | 92% | none in it | 23% |
| CREMA-D | 44% | 95% | 10% | 3% |
| German actors (EmoDB) | 94% | 94% | 25% (56% read as enthusiastic) | 23% |
| New Zealand actors (JL) | 91% | 86% | 0% (88% read as enthusiastic) | 24% |

**People who were not acting:** 231 turns of 10 people in ordinary work meetings (AMI), 173 of them with the face. Read as steady
64%, low energy 14%, enthusiastic 9%, unsure 7%, nervous 6%, confident 1%. Nobody has written down how these people felt, so this
shows only that it does not see feelings everywhere. Of 64 turns with laughter in them, 15 were read as enthusiastic.

What follows from it:

- **Enthusiasm** is read well with the camera on, and unevenly by voice alone. **The camera helps a lot,** so ask students to turn it on.
- **Nervousness** is missed more often than it is seen, and a frightened voice can pass for an excited one.
- **Low energy** is mostly read as steady. Then the interview simply goes on as usual.
- **Unsure and confident** come mostly from the words and the pauses. No collection of recordings has labels for them, so
  they are covered by tests with written examples, but have no percentage.
- When in doubt it says "steady". A wrong reading costs a hint or a question too many, never a mark.

## What was tried, and what was not

- Tested with the real model (`qwen/qwen3.8-27b`): enthusiastic and right brings a deeper question, unsure brings a hint, confident
  and unsafe brings a clear "this is dangerous". See `docs/BUILD_CHECKLIST.md` for the cases.
- A whole filmed drill in a browser, with a real face reader and stand-ins for the paid services.
- In a browser with the camera on, a look at the face takes 20 to 50 ms, on another thread. Nothing went to any other address.
- **Not tried:** a real student, a real iPhone, a cheap phone in the hand, and the different speaking styles by ear. Amazon Polly can speak faster or slower, but not livelier or calmer.

The best way to make it better is the pilot: compare what the report says with what the teacher saw in the room. The levels
are the tables at the top of `shared/mood.ts`, and `shared/mood.test.ts` holds what must stay true.

## Who can switch it off

The student before any interview, the owner for the whole institute (page Institute). Without the camera it goes by voice and words. In
Safari before version 17 the face is not read.

## The law, for the adviser

- The European Union forbids systems that infer emotions in education, except for medical or safety reasons
  (AI Act, article 5). Do not offer this part there.
- India's DPDP Act restricts watching the behaviour of children under 18, with an exception for education. The consent
  text in `shared/legal.ts` describes what happens here and needs the adviser's eye.

## Sources

CREMA-D (Open Database License), EmoDB, Indian Speech Emotion Dataset (CC BY 4.0), JL corpus (CC0), AMI Meeting Corpus (CC BY 4.0).
IESC was used for checking only. Credits are in `public/licences.txt`. None of the recordings are in this repository.
