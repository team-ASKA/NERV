# The quiet rehearsal room

How NERV looks and reads. It is for students practising on a phone, often tired and a little nervous, and for teachers who look after many of them. Each page answers one question: what now?

The picture behind it: a studio after hours, with the stage lamp on and the house dim. One surface is lit, and everything else is matte.

## Rules

1. **One lit thing on a page.** The class `.stage` carries the single next step, or the answer to the page's question. Everything else is ruled rows on the plain ground. Never a grid of equal cards.
2. **White is the only signal.** It marks the main action and what is active. Colour appears only as status: green, amber and red, always with a word beside it.
3. **Weight and space do the work.** No glow, no gradients apart from the light on the stage, no decoration.
4. **It settles once and then stays still.** Nothing moves for its own sake, and with reduced motion everything simply appears.

## Values

They live in `tailwind.config.js` and `src/index.css`.

| | |
| --- | --- |
| Ground, stage, card, dialog | `#080808`, `#121218`, `#101013`, `#1D1D23` |
| Text, second text, small notes | `#F5F5F6`, `#A9ABB4`, `#878A94` (small notes from 12px up) |
| Lines | White at 8 to 16% |
| Status | Green `#22C55E`, amber `#F59E0B`, red `#F87171` for words and `#DC2626` behind white words |
| Corners | 14px for surfaces, 10px for controls |
| Movement | `cubic-bezier(0.22, 0.61, 0.21, 1)`, 180ms for small things, 320ms for panels |

**Type:** Montserrat 700 for page titles and the title of the stage, tight. Inter for everything else, 14 to 15px, lines of at most about 60 characters. Caveat only for something personal: the name in the greeting, a teacher's note. Digits in tables and clocks have one width.

## The front page is different

It is one ride through a city at night, driven by the scroll bar. Everything behind the sign-in stays the quiet room above.

- **One thing leads to the next.** Over the roofs and in at the lit window, where the panel sits. The edge of their table is a line of light: it becomes the student's voice, then the ground of a street. The one tower with its lights on is the module that is open, and going up it is the course, a floor a week. From its roof the camera goes back, the tower takes its place in the city, and the sun comes up behind the name.
- **Turns pass over, they do not switch.** From one of the panel to the next, and from mood to mood, one number with weight (`glide`) moves everything. The voice is one wave that changes its pace. The city is in place from the first moment, and the panel's window is lit glass until we come up to it.
- **How it moves:** `src/pages/landing/journey.ts` works everything out from one number, how many screens were scrolled. No library. The timetable is at the top of the file. Add a scene there, never as a separate effect.
- **The city is one canvas**, painted whole every frame. Do not go back to sheets scaled by the browser: it dropped parts of them when somebody scrolled back up. An upright phone gets its own arrangement, `towers-tall` and `near-tall`.
- **The light at the end** is worked out in `src/pages/landing/sunrise.ts`: the sun, minus the letters and the houses, smeared outwards. Move the sun or the name and it follows. Yellow and purple, like an old poster: the name in gold, the sun in bands.
- **The panel** are photographs of made-up people in `src/assets/panel` (`manager`, `lead`, `officer`, cut out, .webp). Never real ones. Without them the drawn ones in `public/art` are shown.
- **The mark** is `public/favicon.svg`. The app icons are made from it on the ground colour.
- **Standing still:** with reduced motion, or on a screen lower than 540px, nothing is pinned and the same scenes stand one below the other. Check both.
- **Colours:** sky `#0A1152` to `#7A2F8E`, ground `#120F55`, walls `#5B2CB6` to `#2A1470`, light `#FFB0C4` and `#FFC9C0`. Light means something is on: a room, a voice, a week that is done.
- **Type:** Instrument Serif only, in its one weight, large and set tight, in sentence case. Italic for the part of a title that matters and for what people say. It is narrow, so nothing under 16px. The NERV in the sunrise is the same letters. Few words: a title and at most one short line.
- **Pictures:** ours, made by `scripts/art/city.mjs` and kept in `public/art`. No company's logo, ever. A tower has its lights on only when a student can really open that kind of interview (`KINDS` in `src/pages/Landing.tsx`).
- **Truth:** no ratings, no praise and no number of users until there are real ones. Whatever is made up says that it is an example.

## Shape of the pages

- **Student:** greeting, the stage with today's plan (the next step is the lit one; on the first day three first steps instead), then rows: work from the teacher, what is worth another look, the course, recent reports. A bar with five places at the bottom of a phone (Home, Interviews, Training, Written test, More), a row of links on a laptop.
- **Light and dark:** light is the usual look inside, and the sun or moon at the top right changes it (also in Settings). The front page is always dark. Every colour is a variable in `src/index.css` (`:root` dark, `:root.light` light): `white` means ink and `black` means paper, so never write a hex colour in a page. What lies on a video or a photograph goes in `.on-dark`.
- **Interview room:** what is said about the last answer stands alone first, in a quiet box named "About your last answer". Then the question comes, large, with its own label. The two are never shown as one text.
- **Training ground:** a sea chart. Three islands are the three parts of the course, a dot is a topic, the small lights around it are single ideas, and the dashed line is today's route. The panel beside it (below it on a phone) holds the route, then a topic, then the coach. Colour on the map is status only, with its words below. Everything in the picture is also in the list and the panel, and the arrow keys go from topic to topic.
- **Interview:** the interviewer fills the screen, the question stands at the bottom, and the student's own words appear as they are heard. No score and no hint of one while talking. Near the question stands how the student comes across: a word, why, and three thin bars, because the interviewer goes by it. All of it is white like everything else, never red or green, and it can be hidden.
- **A company's room:** three people, the one who speaks has a white border, and the one who asked keeps a soft one while the student answers.
- **Written test:** one question at a time, the clock, and a sheet of all numbers. No right or wrong before the end, except in practice.
- **Report:** one sentence of verdict first, then answer by answer: asked, said, missing, better. The words a mark was given for stand beside it.
- **Teacher and owner:** the people who need somebody come first, each with the reason. Then tables.
- **Administrator:** what needs a person now, then tables.

Charts use one colour, name the last value at its point, and have a table for screen readers.

## Words

- Sentence case. Buttons say what happens: "Start interview", "Erase it".
- No em or en dashes in visible text. No exclamation marks.
- Simple English that a Class 12 student understands. "You have practised 3 days in a row", never "3-day streak!"
- When something fails, say what to do next. Never blame the person, and never show a code.
- Numbers only when they are true and mean something. An interview with fewer than half its questions answered has no score.
- Never say that a student will be selected, or is fit or unfit.

## Before it is done

Look at it on a phone 390 wide and on a laptop. Go through it with the keyboard alone. Make sure that nothing widens the page, that a menu opened in the header lies above the next card, and that the empty page, the loading page and the page after an error each say something useful.
