/** The front page: for institutes deciding, and for students looking for the way in. One ride through a city at night. */
import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router';
import '@fontsource/instrument-serif/latin-400.css';
import '@fontsource/instrument-serif/latin-400-italic.css';
import './landing.css';
import { ArrowRight } from 'lucide-react';
import { COURSE_WEEKS } from '../../shared/learning';
import { usePageTitle } from '../lib/usePageTitle';
import { homeOf, useSession } from '../session/SessionContext';
import { cn } from '../lib/cn';
import { startJourney, startStill } from './landing/journey';

/**
 * Photographs of the panel, where there are any: src/assets/panel/manager, lead and officer, as .png or .webp with
 * nothing behind the person. Until then the drawn ones are shown. They must be made-up people, never real ones.
 */
const PHOTOS = import.meta.glob<string>('../assets/panel/*.{png,webp}', { eager: true, query: '?url', import: 'default' });
const portrait = (name: string) => PHOTOS[`../assets/panel/${name}.webp`] ?? PHOTOS[`../assets/panel/${name}.png`] ?? `/art/${name}.svg`;
/** Small, for the circle beside a reply: a whole photograph there made the page stumble. */
const FACE = PHOTOS['../assets/panel/lead-face.webp'] ?? portrait('lead');

const PANEL = [
  { img: 'manager', place: 'left-[21%] md:left-[24%]', who: 'The manager', asks: 'Would I want you on my team?' },
  { img: 'lead', place: 'left-1/2', who: 'The technical lead', asks: 'Do you understand it, or did you learn it by heart?' },
  { img: 'officer', place: 'left-[79%] md:left-[76%]', who: 'The HR officer', asks: 'Why this work, and why here?' },
];

/** What the interviewer does with how a student comes across. The replies are examples of ours, and labelled so. */
const MOODS = [
  { mood: 'Unsure', said: 'Because of the index... I think?', does: 'It gives a hint', says: 'You are right. Now, what does an index cost you?' },
  { mood: 'Enthusiastic', said: 'I built the whole app myself!', does: 'It goes deeper', says: 'What broke first, and what did you do?' },
  { mood: 'Nervous', said: 'It is, it is because, sorry...', does: 'It slows down', says: 'Take your time. What did you work on last?' },
  { mood: 'Confident, but wrong', said: 'If it works on my laptop, it works for everyone.', does: 'It says so', says: 'I do not agree. What about somebody else’s phone?' },
];

/** The kinds of interview, in the order of the street. Only what a student can open today is `open`: change it with
    the module, not before. The open one stands last, because the ride goes on into it. */
const KINDS: Array<{ name: string; img?: string; open?: boolean }> = [
  { name: 'Campus placement', img: 'campus' },
  { name: 'Software', img: 'software' },
  { name: 'Core engineering', img: 'engineering' },
  { name: 'HR round', img: 'hr' },
  { name: 'Data and analytics', img: 'data' },
  { name: 'Banking', img: 'banking' },
  { name: 'Sales and support', img: 'sales' },
  { name: 'MBA admission', img: 'mba' },
  { name: 'Merchant navy', open: true },
];

const contactLink = (s: string) => (s.includes('@') ? `mailto:${s.trim()}` : /^[+\d][\d\s()-]{6,}$/.test(s.trim()) ? `tel:${s.replace(/[^\d+]/g, '')}` : null);
const pill = 'inline-flex items-center justify-center gap-3 rounded-full border-[1.5px] border-white/90 transition-colors duration-200 hover:bg-white hover:text-[#1C1264]';

const Go = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className={cn(pill, 'h-14 bg-[#1C1264]/75 px-8 text-[23px]')}>{children}<ArrowRight size={20} strokeWidth={1.4} aria-hidden /></Link>
);

/** Five sheets, one behind the other. The nearest are drawn last. */
function City() {
  return (
    <div className="city" aria-hidden>
      {['clouds', 'far', 'mid', 'towers', 'home', 'near', 'fore'].map((name) => (
        <div key={name} className="sheet" data-j="sheet" data-sheet={name}>
          <picture>
            {(name === 'towers' || name === 'near') && <source media="(max-aspect-ratio: 3/4)" srcSet={`/art/${name}-tall.svg`} />}
            <img src={`/art/${name}.svg`} alt="" width={name === 'home' ? 320 : 1920} height={name === 'home' ? 560 : 1080} />
          </picture>
          {name === 'home' && <span className="lamp" />}
        </div>
      ))}
    </div>
  );
}

function Journey({ inside, signedIn }: { inside: string; signedIn: boolean }) {
  return (
    <>
      <div className="stage-j" data-j="stage">
        <div className="sky" data-j="sky" aria-hidden />

        <div className="scene scene-hero" data-j="hero">
          <div className="wrap-j">
            <h1 className="big text-[clamp(44px,calc((100vw-40px)/6.6),76px)] sm:text-[clamp(56px,min(7vw,11svh),112px)]">Sit the interview <br /><em>before it counts</em></h1>
            <p className="mx-auto mt-4 max-w-[34em] text-balance text-[20px] leading-[1.3] text-[#E6DEFF] sm:text-[clamp(19px,3.2svh,24px)]">A mock panel that asks, listens and tells you what was missing.</p>
            <p className="mt-7"><Go to={signedIn ? inside : '/join'}>{signedIn ? 'Open NERV' : 'Join your class'}</Go></p>
          </div>
        </div>
        <City />
        <canvas className="city-j" aria-hidden />

        <div className="dim" data-j="dim" />
        <div className="room" data-j="room" aria-hidden>
          <div className="room-window">
            <div data-j="view">
              <img src="/art/far.svg" alt="" width={1920} height={1080} />
              <img src="/art/mid.svg" alt="" width={1920} height={1080} />
            </div>
            <i className="left-1/3" /><i className="left-2/3" />
          </div>
          <div className="people" data-j="people">
            {PANEL.map((p) => <div key={p.img} className={cn('person', p.place)} data-j="person"><img src={portrait(p.img)} alt="" width={304} height={340} /><span className="shade" data-j="shade" style={{ '--who': `url("${portrait(p.img)}")` } as CSSProperties} /></div>)}
          </div>
          <div className="table-top" />
          <canvas className="pane" data-j="pane" />
          <canvas className="glass" data-j="glass" />
          <div className="veil" data-j="veil" />
        </div>

        <div className="scene pointer-events-none">
          <div className="wrap-j h-full text-center">
            <div className="over" data-j="panel-intro"><div className="wrap-j"><h2 className="big title">Three people. <em>One of you.</em></h2></div></div>
            <ul className="asks-list">
              {PANEL.map((p) => (
                <li key={p.img} className="over" data-j="asks">
                  <div className="wrap-j">
                    <h3 className="rose text-[22px]">{p.who}</h3>
                    <p className="big title mx-auto mt-1 max-w-[17em] italic">“{p.asks}”</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="scene pointer-events-none" data-j="voice">
          <div className="wrap-j text-center">
            <h2 className="big title pt-[clamp(80px,12svh,130px)]">It hears <em>how</em> you say it</h2>
            <p className="soft mt-2 text-[17px]">Example answers</p>
            {MOODS.map((m) => (
              <div key={m.mood} className="mood">
                <div className="said" data-j="said">
                  <p className="rose text-[20px]">{m.mood}</p>
                  <p className="mx-auto mt-1 max-w-[24em] text-balance text-[clamp(22px,6.7vw,26px)] italic leading-[1.12] tracking-[-0.01em] sm:text-[clamp(28px,4.6svh,40px)]">“{m.said}”</p>
                </div>
                <div className="reply" data-j="reply">
                  <p className="rose text-[20px]">{m.does}</p>
                  <div className="mx-auto mt-3 flex w-fit max-w-[700px] items-center gap-4 rounded-[22px] bg-[#2C1880] p-4 text-left sm:p-5">
                    <span className="h-14 w-14 shrink-0 overflow-hidden rounded-full bg-[#5B2CB6]" aria-hidden><img src={FACE} alt="" width={168} height={168} className="h-full w-full object-cover object-top" /></span>
                    <p className="text-[21px] leading-[1.22] sm:text-[25px]"><span className="sr-only">The interviewer: </span>“{m.says}”</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <img src="/art/far.svg" alt="" width={1920} height={1080} className="backdrop" data-j="backdrop" />
        <div className="ground-j" data-j="ground" />
        <div className="scene pointer-events-none">
          <div className="over text-center" data-j="kinds"><div className="wrap-j"><h2 className="big title">A tower for <em>every</em> interview</h2></div></div>
          <div className="street" data-j="street" aria-hidden>
            {KINDS.map((k) => <div key={k.name} className="house" data-j="house">{k.img && <img src={`/art/street-${k.img}.svg`} alt="" width={180} height={400} />}</div>)}
          </div>
          <ul className="kinds-list text-[19px] leading-[1.15]" data-j="labels">
            {KINDS.map((k) => <li key={k.name}><span className={k.open ? undefined : 'text-[#E6DEFF]'}>{k.name}</span><span className={cn('mt-0.5 block italic', k.open ? 'text-[#FFB0C4]' : 'text-[#B7A9E6]')}>{k.open ? 'Open now' : 'Coming next'}</span></li>)}
          </ul>
        </div>

        <div className="tower-box" data-j="tower-box" aria-hidden>
          <div className="tower" data-j="tower"><img src="/art/tower.svg" alt="" width={480} height={1734} /><img src="/art/tower-lit.svg" alt="" width={480} height={1734} data-j="lit" /></div>
        </div>
        <div className="scene pointer-events-none" data-j="climb">
          <div className="wrap-j flex h-full flex-col pt-[clamp(80px,11svh,120px)] md:justify-center md:pt-0">
            <div className="climb-words md:max-w-[min(520px,41vw)]">
              <h2 className="big title">A floor <em>a week</em></h2>
              <p className="soft mt-2 max-w-[30em] text-[20px] leading-[1.3] sm:text-[24px]">{COURSE_WEEKS.length * 7} interviews in {COURSE_WEEKS.length} weeks</p>
              <ol className="weeks mt-6 md:mt-10">
                {COURSE_WEEKS.map((w) => <li key={w.week} className="week" data-j="week"><span className="week-n rose block"><span className="sr-only">Week </span>{w.week}</span><span className="week-t block">{w.title}</span></li>)}
              </ol>
            </div>
          </div>
        </div>

        <canvas className="end-j" aria-hidden />
        <canvas className="thread" aria-hidden />
      </div>
    </>
  );
}

export default function Landing() {
  const { me, site } = useSession();
  usePageTitle('Mock interviews, spoken out loud');
  const ride = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const page = document.documentElement;
    const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const before = bar?.content;
    page.classList.add('night');
    if (bar) bar.content = '#0A1152';
    return () => {
      page.classList.remove('night');
      if (bar && before) bar.content = before;
    };
  }, []);

  // Only where there is room for a scene, and for nobody who asked for less motion.
  useLayoutEffect(() => {
    const may = matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 540px)');
    let stop = () => {};
    const set = () => {
      stop();
      if (ride.current) stop = (may.matches ? startJourney : startStill)(ride.current);
    };
    set();
    may.addEventListener('change', set);
    return () => {
      may.removeEventListener('change', set);
      stop();
    };
  }, []);

  const contact = site.support ? contactLink(site.support) : null;
  const inside = me ? homeOf(me) : '/login';
  return (
    <div className="lp relative min-h-dvh">
      <header className="lp-bar fixed inset-x-0 top-0 z-30">
        <div className="wrap-j flex h-[68px] items-center justify-between">
          <a href="#top" className="flex items-center gap-2.5 text-[27px] leading-none"><img src="/favicon.svg" alt="" width={30} height={30} />NERV</a>
          <Link to={inside} className={cn(pill, 'h-11 px-6 text-[20px]')}>{me ? 'Open NERV' : 'Sign in'}</Link>
        </div>
      </header>

      <main id="top">
        <section ref={ride} className="journey relative" aria-label="A ride through NERV"><Journey inside={inside} signedIn={!!me} /></section>

      </main>

      <footer className="relative bg-[#120A40]">
        <div className="wrap-j flex flex-wrap items-center justify-between gap-x-10 gap-y-2 py-8 text-[20px] text-[#CFC4F2]">
          <span className="flex items-center gap-2.5 text-[25px] leading-none text-white"><img src="/favicon.svg" alt="" width={26} height={26} />NERV</span>
          <nav aria-label="More" className="flex flex-wrap gap-x-8">
            {site.support && (contact ? <a href={contact} className="py-2.5 hover:text-white">{site.support}</a> : <span className="py-2.5">{site.support}</span>)}
            {[['/login', 'Sign in'], ['/join', 'Join your class'], ['/privacy', 'What NERV keeps']].map(([to, t]) => <Link key={to} to={to!} className="py-2.5 hover:text-white">{t}</Link>)}
          </nav>
        </div>
      </footer>
    </div>
  );
}
