# How shipping companies select cadets: what we read

Read on 29 December 2026, for the company rooms in [shared/companies.ts](../../shared/companies.ts) and the company papers in [shared/cet/papers.ts](../../shared/cet/papers.ts).

NERV has nothing to do with these companies, and none of them has checked this. Intakes change every season. **Before a class practises for a company, read that company's current notice.**

## What the labels mean

| In the code | Meaning |
| --- | --- |
| official | On the company's own page, on the day we read it |
| reported | Written by candidates or coaching sites. Nobody has checked it, and part of it may be old, wrong or copied from elsewhere |
| ours | A guess, so that the room works. Replace it when students report what was really asked |

## What holds for all of them

1. IMU-CET has no interview. The company's interview decides the sponsorship. See [imu-cet.md](imu-cet.md).
2. The usual way is: application, test, sometimes a psychometric questionnaire, interview, medical examination.
3. The richest list we found has 146 questions and was collected for one company, BSM, through a partner institute. Sorted by us: personal and motive 51, general knowledge 45, physics 25, ship and bridge 16, quick sums 9. **About a third is personal.** That is why students fill in a form, and why the panel asks about it. It is one list for one company, not a measurement of the whole industry.
4. We did not copy lists of questions. The questions in the bank are written in our own words, on themes that were reported. A tag with a company means that the theme was reported for it, not that the company asks this question.
5. A reported list has a question about the family's income. NERV never asks it.

## Company by company

| Company | Read | How much is known about the interview |
| --- | --- | --- |
| Anglo-Eastern | [About us](https://www.angloeastern.com/about-us/) and the pages of its academy AEMA. Reports by candidates as extracts in search results | Some: panel, essay, themes |
| Synergy Marine | [Entrance exam](https://www.synergymarinegroup.com/synergy-maritime-entrance-exam/), [a coaching guide](https://sailorsfactory.com/synergy-dns-sponsorship-guide/) | Little. The test is official: 200 questions, 180 minutes, 0.25 off |
| MSC Crewing Services | [Cadet career](https://mscshipmanagement.com/crewing-services/msccs-india/msccs-india-cadet-career) | Some. The steps are official |
| Great Eastern | [About us](https://www.greatship.com/about-us.html), [a coaching page](https://imumate.in/great-eastern-dns-sponsorship/) | Some. The parts of the test are reported |
| BSM | [About us](https://www.bs-shipmanagement.com/about-us/), [146 questions](https://sailorsfactory.com/bsm-himt-interview-questions-deck-cadet/), [83 questions](https://sailorsfactory.com/bsm-and-himt-interview-questions-83-questions/) | Most of all, but reported by candidates and not checked |
| Fleet Management | [Company page](https://www.fleetship.com/), [a coaching page](https://imumate.in/fleet-management-dns-sponsorship/) | Some. The test is reported: 50 questions, 30 minutes, 0.5 off |
| Executive Ship Management | [Company page](https://www.executiveship.com/), [its institute SIMS](https://www.samundra.com/) | The steps are official. No report by a candidate |
| TORM | [About](https://torm.com/about) | Little |
| PIL | [About](https://www.pilship.com/about-pil/) | Nothing. The whole mix is ours |

General lists, used for themes only: [Marine Guruji](https://www.marineguruji.com/important-questions-for-dns-btech-interview/), [IMUCETPrep](https://imucetprep.com/merchant-navy-interview-questions-with-answers/). On the IMU-CET paper of 2026: [Marine Edge](https://blog.marineedge.in/imu-cet-2026-exam-analysis-slot-1-slot-2-review), [One Ocean Academy](https://oneoceanacademy.in/imu-cet-exam-pattern-2026/).

## What we could not read

Glassdoor's own pages, Careers360, AglaSem, MSC's list of questions and answers as a PDF, msc.com and a few others did not let us in. What stands in the rooms from Glassdoor comes from the short extracts that a search engine shows. Of lists on Scribd we saw only the description.

## Conflicts

- Fleet Management speaks of more than 600 ships on one page and more than 650 on another. The room says both.
- The split of IMU-CET by subject differs between coaching sites, and IMU does not publish one. That is why there are two versions of the paper.
- Reports about the manner of interviews at the same company go from relaxed to rude.

## How to keep it right

1. After every selection, ask students to fill in **What were you asked?** on the day itself. It takes the company, the date and the questions.
2. The reviewer sees new reports on the page **Reported questions**, without names, and takes good questions into the bank with company and date.
3. When about twenty reports for one company are there, change its mix and topics in `shared/companies.ts`, and turn "ours" into "reported".
4. Read the companies' pages again before each season, and change `COMPANIES_CHECKED`.
