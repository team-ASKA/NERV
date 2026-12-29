# The 13-week interview course, as it is built

Written on 28 December 2026, after the first plan of the same day. Everything here is in the software unless it says otherwise. The money comes from [course-model.mjs](course-model.mjs): run `node docs/research/course-model.mjs`, change its inputs, and all tables follow. Facts about the interviews are in [imu-cet.md](imu-cet.md). Since 30 December thinking, voice and hearing come from Amazon: prices in the first table and the model are the new ones, tables of earnings further down are printed fresh by the model.

**Name it correctly.** IMU CET has no interview. Sell this as "sponsorship interview preparation for IMU CET students". The fundamentals rounds go over the same Class 12 subjects as the test, so they help with both.

## 1. Sessions

One session a day, 7 a week, 13 weeks: **91 sessions with 637 planned questions, about 9 hours of talking.**

| Session | A week | In all | Questions | Takes | Services |
|---|---:|---:|---:|---:|---:|
| Daily drill, one round | 4 | 52 | 5 | 3.6 min | ₹3.12 |
| Single round | 2 | 26 | 8 | 7.5 min | ₹6.72 |
| Full mock, all three rounds | 1 | 13 | 5 + 4 + 4 | 12.4 min | ₹10.77 |

Every session ends with a written report. The interviewer's own follow-up questions come on top. The times and prices are measured with invented students who answer in one or two sentences. Real ones will talk longer: the pilot will tell.

Say "91 interview practice sessions, including 13 full mock interviews". Do not say "91 full interviews". If all 91 were full mocks, the services would cost ₹998 for each student instead of ₹494.

## 2. The weeks

| Week | Theme | Panel in the full mock |
|---|---|---|
| 1 | Introducing yourself and speaking clearly | Friendly, **progress test 1** |
| 2 | Why the merchant navy, and why this course | Friendly |
| 3 | Floating, density and pressure | Standard |
| 4 | Ranks, departments and ship types | Standard |
| 5 | Forces, moments, speed and distance | Standard |
| 6 | Fire, enclosed spaces and man overboard | Standard |
| 7 | Electricity and magnetism | Standard, **progress test 2** |
| 8 | Discipline, unsafe orders and owning mistakes | Strict |
| 9 | Heat, corrosion and your department | Standard |
| 10 | Life at sea, family and pressure | Standard |
| 11 | Conventions, pollution and knowing the company | Strict |
| 12 | Your weakest areas | Strict |
| 13 | Final practice | Strict, **progress test 3** |

- The three progress tests ask the same topics at the same level, so they are the ones to compare.
- No company publishes its format or its marking. Say "strict panel", never "the interview of this or that company".
- **Timing.** Late January to late April 2027 fits. In 2026 companies took applications from about March to the end of April, and the test was on 24 May. There are no dates for 2027 yet. IMU says early February.

## 3. How a session is put together

1. **The kind** follows the week: drill, round, drill, drill, round, drill, mock. A progress test comes first in its week.
2. **The topics:** about half from the theme of the week, the rest from weak topics and from topics that are due again. A topic of the student's own department counts only for that course: deck, engine, ETO.
3. **The questions:** the same one does not come back within two weeks, unless there is nothing else. The level follows the student: recall, explain, apply on a ship.
4. **The follow-ups** come from the interviewer, from what the student just said and from the marking key.

### How many questions that needs

A student hears 49 planned questions a week. Counted with the real planner over 13 weeks:

| Approved questions | Come back within two weeks |
|---:|---:|
| 138, as they are now | 9% |
| 276 | 2% |
| 414 | none |

**The 138 questions carry the pilot week.** For 13 weeks that feel different, have about 300 approved before the course starts and 400 by the middle of it. At five minutes for each, 160 more are about two working days for the person with sea experience. The page Questions can draft new ones from a topic. Nothing is asked before a person has approved it.

## 4. How it learns about each student

The AI model itself is not trained. The server keeps a record for each student and each topic, and plain code reads it, so a teacher can be told why something was asked.

- **Every answer gets 0 to 4 marks** against its approved key, with a reason and a better answer.
- **A topic comes back** after 2 days when the answer was weak, after 3 when it was half right, after 7 when it was good, and after 21 when it was good twice. A wrong answer about safety comes back in the next session.
- **No judgement before three answers.** Until then the topic says "Too early to say".
- **A teacher's mark wins.** The record is counted again from the beginning.
- **The interviewer is told** up to three topics the student struggled with and two that went well. That is two lines, and it does not get longer, so week 13 costs the same as week 1.
- It never says whether a company will take somebody.

Before you sell the marks as fair, let the person with sea experience mark 50 real answers without seeing the AI's marks, and compare.

## 5. One student, one device

- The first phone that signs in becomes the student's device. It holds a key that the browser does not give away, and has to prove this at every sign-in. Interviews start only there, so a password alone is of no use to a friend.
- A new phone waits until the teacher approves it. The old one then stops. The institute can allow two or three.
- One interview at a time, 2 a day, 100 in all. The administrator can change these numbers for each institute.
- Handing over the unlocked phone cannot be prevented, only noticed: the name is on every page and report, and the full mocks look for a second person in the picture.
- **iPhones:** Safari may delete what a site has stored when nobody opened the site for seven days. One session a day avoids that. After a long pause the teacher approves the phone again. Not tried on a real iPhone.
- **Students under 18** cannot start before the teacher has confirmed the guardian's signed form. Whether the exemption for education in India's data protection rules covers the supplier of a coaching institute is a question for the adviser. Commentators expect those duties from May 2027.

## 6. Price and profit

Services for each student: **₹418 if everything is done, ₹251 at 60%, ₹125 at 30%.** How much students really do is a guess until the pilot.

Left over for a whole course, after the services, the server, 15% for surprises, the fees of the payment company and your own hours of support. Not taken off: building it, selling it, the fee of the person with sea experience, income tax.

**Price plus GST, students do 60% (expected)**

| Students | ₹2,000 | ₹2,500 | ₹3,000 |
|---|---:|---:|---:|
| 40 | 34,584 (43%) | 54,027 (54%) | 73,470 (61%) |
| 100 | 1,21,924 (61%) | 1,70,532 (68%) | 2,19,139 (73%) |
| 200 | 2,67,491 (67%) | 3,64,706 (73%) | 4,61,922 (77%) |
| 300 | 4,13,058 (69%) | 5,58,881 (75%) | 7,04,704 (78%) |

**Price plus GST, everybody does everything (worst case)**

| Students | ₹2,000 | ₹2,500 | ₹3,000 |
|---|---:|---:|---:|
| 40 | 26,887 (34%) | 46,330 (46%) | 65,773 (55%) |
| 100 | 1,02,682 (51%) | 1,51,290 (61%) | 1,99,897 (67%) |
| 200 | 2,29,007 (57%) | 3,26,222 (65%) | 4,23,437 (71%) |
| 300 | 3,55,331 (59%) | 5,01,154 (67%) | 6,46,977 (72%) |

**Price with GST inside, everybody does everything**

| Students | ₹2,000 | ₹2,500 | ₹3,000 |
|---|---:|---:|---:|
| 100 | 73,023 (43%) | 1,14,216 (54%) | 1,55,409 (61%) |
| 200 | 1,69,689 (50%) | 2,52,075 (59%) | 3,34,460 (66%) |
| 300 | 2,66,355 (52%) | 3,89,933 (61%) | 5,13,512 (67%) |

- **Students needed to cover the cost,** price plus GST: 19 at ₹2,000, 14 at ₹2,500, 11 at ₹3,000 when everybody finishes.
- **All three prices work.** Quote ₹3,000 plus GST, and accept ₹2,500 for 200 students or more, or for payment in advance. Even ₹2,000 leaves more than half from 100 students on.
- **A talking face** (Simli, about ₹0.85 a minute) adds about ₹135 to 145 for each student if it is used in the 13 full mocks only, and about ₹450 if it is used everywhere. It is not built.

## 7. The pilot

30 students, one week, 7 sessions each: 210 sessions, about 21 hours of talking.

| | |
|---|---|
| Sarvam | about ₹660 to 680 |
| Language model | about ₹260 at Groq, under a dollar at Amazon Bedrock |
| Server | about ₹520 for the week at AWS before tax, or nothing extra on a server you have |
| **In all** | **about ₹1,500, that is ₹50 a student** |

The pilot should tell you five things: how many sessions students really do, how long they talk, how the marks compare with those of a person, how often a phone has to be changed, and what fair play notices when nobody is cheating.

## Sources

- [Fourth Schedule, DPDP Rules](https://www.dpdpa.com/schedule/schedule4.html) and [SS Rana on coaching centres](https://ssrana.in/articles/schools-coaching-centres-platforms-processing-childrens-data-are-you-compliant/). Commentary read as search extracts. The gazette text was not checked.
- [WebKit on the seven-day limit](https://webkit.org/?p=10218) and [on apps on the home screen](https://webkit.org/blog/11338/cname-cloaking-and-web-privacy/), also read as extracts.
- [Simli's prices](https://www.simli.com/pricing), [Amazon Bedrock's models](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-openai-gpt-oss-120b.html), read on 28 December 2026.
