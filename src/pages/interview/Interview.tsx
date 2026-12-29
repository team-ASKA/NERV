/** An interview from the door to the last question: get ready, each round, the pause between them. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { ArrowRight, Check, Mic, Video } from 'lucide-react';
import type { WatchLevel } from '../../../shared/watch';
import { ROUND_COPY, type Round } from '../../../shared/rounds';
import { PANEL, type Panelist } from '../../../shared/panel';
import { companyById } from '../../../shared/companies';
import type { MeView, OpenInterview } from '../../../shared/views';
import { ApiProblem, api, words } from '../../api/client';
import { Loading, PageTitle, Problem, ROUND, Stage, Wrong, kindOf, plural } from '../../components/parts';
import { useFaces } from '../../avatar/useFaces';
import { Shell } from '../../components/Shell';
import { Button } from '../../components/ui';
import { usePageTitle } from '../../lib/usePageTitle';
import { liveUrl } from '../../voice/line';
import { Room } from '../../voice/room';
import { warmUp } from '../../voice/sound';
import { useGear } from '../../voice/useGear';
import { MicLevel, RoomScreen } from './RoomScreen';
import { useCamera, type Camera } from './useCamera';
import { useMoods, type Moods } from './useMoods';
import { useWatch, type Watch } from './useWatch';

export default function Interview() {
  const { id = '' } = useParams();
  const [opened, setOpened] = useState<OpenInterview | null>(null);
  const [problem, setProblem] = useState<ApiProblem | null>(null);
  // Always asked anew: a remembered answer could offer a round that is already done.
  const load = useCallback(async () => {
    setProblem(null);
    try {
      setOpened(await api.get<OpenInterview>(`/interviews/${id}`));
    } catch (e) {
      setProblem(e instanceof ApiProblem ? e : new ApiProblem(words(e), 'internal'));
    }
  }, [id]);
  useEffect(() => {
    void load();
    warmUp().catch(() => undefined);
  }, [load]);

  if (problem) {
    return problem.code === 'not_found'
      ? <Shell title="Interview"><PageTitle back={{ to: '/dashboard', label: 'Home' }} note="It may have been ended or removed.">This interview is not here</PageTitle></Shell>
      : <Shell title="Interview"><Problem message={problem.message} onRetry={() => void load()} /></Shell>;
  }
  if (!opened) return <Shell title="Interview"><Loading label="Opening your interview" /></Shell>;
  if (opened.interview.status !== 'active') return <Navigate to={`/reports/${id}`} replace />;
  return <Session key={id} opened={opened} />;
}

/** What is asked for between rounds and at the start, for this kind of interview. */
function Session({ opened }: { opened: OpenInterview }) {
  const { interview, turns } = opened;
  const { plan } = interview;
  const navigate = useNavigate();
  const gear = useGear();
  const camera = useCamera();
  const watch = useWatch(interview.watch, camera);
  const moods = useMoods(interview.moods, camera);
  const [done, setDone] = useState<Round[]>(() => plan.rounds.filter((r) => r.done).map((r) => r.round));
  const next = plan.rounds.find((r) => !done.includes(r.round) && r.round === interview.currentRound) ?? plan.rounds.find((r) => !done.includes(r.round)) ?? null;
  // Whoever opens the next round comes first: Aria where all three sit together.
  const faces = useFaces(plan.rounds.filter((r) => !r.done).flatMap((r) => (r.round === 'panel' ? ['hr' as const, ...r.people] : r.people)));
  const [room, setRoom] = useState<Room | null>(null);
  const [typed, setTyped] = useState(false);
  const [starting, setStarting] = useState(false);
  const current = useRef<Room | null>(null);
  const titleOf = (r: Round) => interview.titles[r] ?? ROUND_COPY[r].title;
  usePageTitle(room ? titleOf(room.round) : 'Interview');
  const here = useRef(true);
  // The line closes with the page, and only then: React may run effects twice while developing.
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      current.current?.close();
    };
  }, []);

  const begin = async (byTyping: boolean) => {
    if (!next || starting) return;
    setStarting(true);
    setTyped(byTyping);
    const sound = await gear.openSound();
    await faces.begin(sound);
    // They went back in the meantime.
    if (!here.current) return;
    const ready = new Room({
      url: liveUrl(`/voice?interview=${interview.id}`),
      round: next.round,
      title: titleOf(next.round),
      by: next.round === 'panel' ? 'hr' : next.people[0],
      voice: sound,
      typed: byTyping,
      moods: moods.on,
      turns: turns.filter((t) => t.round === next.round && !done.includes(t.round)),
      allowed: async () => {
        const { me } = await api.get<MeView>('/me').catch(() => ({ me: { block: null } }) as unknown as MeView);
        return me !== null && me.block === null;
      },
    });
    current.current?.close();
    current.current = ready;
    gear.to(ready);
    watch.begin(ready);
    if (moods.on) moods.begin(ready);
    setRoom(ready);
    setStarting(false);
    window.scrollTo(0, 0);
  };
  const over = (after: Round | null) => {
    const finished = current.current;
    if (!finished) return;
    gear.to(null);
    faces.end();
    watch.end();
    moods.end();
    finished.close();
    current.current = null;
    if (!after) return navigate(`/reports/${interview.id}`, { replace: true });
    setDone((d) => [...d, finished.round]);
    setRoom(null);
  };

  if (room) {
    const at = plan.rounds.findIndex((r) => r.round === room.round) + 1;
    return <RoomScreen key={room.round} room={room} people={plan.rounds[at - 1]!.people} faces={faces} gear={gear} camera={camera} watch={watch} moods={moods.on} typedOnly={typed} part={{ at, of: plan.rounds.length }} onOver={over} onLeave={() => navigate('/dashboard')} />;
  }
  if (!next) return <Finish id={interview.id} label="Your rounds are done." />;
  return done.length && done.length !== plan.rounds.filter((r) => r.done).length ? (
    <Between id={interview.id} finished={ROUND[plan.rounds.filter((r) => done.includes(r.round)).pop()!.round]} at={done.length + 1} of={plan.rounds.length} round={next.round} questions={next.questions} starting={starting} onStart={() => void begin(typed)} />
  ) : (
    <Lobby opened={opened} round={next.round} part={{ at: done.length + 1, of: plan.rounds.length }} gear={gear} camera={camera} watch={watch} moods={moods} starting={starting} resumed={turns.some((t) => t.round === next.round && t.role === 'candidate')} onStart={(t) => void begin(t)} />
  );
}

/** The one who asks, or all of them. */
const nameOf = (people: readonly Panelist[]) => (new Set(people).size === 1 ? PANEL[people[0]!].name : 'the panel');
const start = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const STYLE = {
  friendly: 'A friendly panel: patient, and quick to help you along.',
  standard: 'An ordinary panel: polite, and wants reasons.',
  strict: 'A strict panel: short, and hard to please. It is practice for a hard day.',
};

function Lobby({ opened: { interview }, round, part, gear, camera, watch, moods, starting, resumed, onStart }: {
  opened: OpenInterview; round: Round; part: { at: number; of: number }; gear: ReturnType<typeof useGear>; camera: Camera; watch: Watch; moods: Moods;
  starting: boolean; resumed: boolean; onStart: (typed: boolean) => void;
}) {
  const { plan } = interview;
  const questions = plan.rounds.reduce((n, r) => n + r.questions, 0);
  const copy = ROUND_COPY[round];
  const checked = watch.level === 'camera';
  const who = nameOf(plan.rounds.flatMap((r) => r.people));
  const company = companyById(plan.company);
  // Their own picture is a part of it: the interviewer goes by the face as well.
  const face = moods.on || checked;
  return (
    <Shell width="read" title={kindOf(plan.kind, plan.company)}>
      <PageTitle back={{ to: '/dashboard', label: 'Home' }} note={`${plan.rounds.length > 1 ? `${plan.rounds.length} rounds` : ROUND[round]}, ${plural(questions, 'question')}. ${STYLE[plan.style]}`}>
        {kindOf(plan.kind, plan.company)}{plan.benchmark && ', progress test'}
      </PageTitle>

      <Stage className="mt-6">
        <h2 className="font-montserrat text-[22px] font-bold tracking-[-0.02em]">{resumed ? 'Carry on where you stopped' : face ? 'First, your microphone and camera' : 'First, your microphone'}</h2>
        <MicCheck gear={gear} />
        {checked ? <CameraCheck camera={camera} watch={watch} /> : <Mirror camera={camera} moods={moods} who={who} />}
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button size="lg" rightIcon={<ArrowRight size={16} aria-hidden />} disabled={gear.mic !== 'ready'} loading={starting} onClick={() => onStart(false)}>
            {resumed ? 'Carry on' : part.of > 1 ? `Start round ${part.at}` : 'Start interview'}
          </Button>
          <Button size="lg" variant="ghost" disabled={starting} onClick={() => onStart(true)}>Type my answers instead</Button>
        </div>
        {checked && !camera.on && <p className="mt-3 text-[13px] text-calm">You can start without the camera. Your report then says that it was off.</p>}
      </Stage>

      <div className="mt-8 grid gap-8 sm:grid-cols-2">
        <section>
          <h2 className="text-[17px] font-semibold">Before you start</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-[14px] leading-[1.55] text-calm marker:text-calm-faint">
            <li>Sit somewhere quiet. Headphones or earphones work best.</li>
            <li>Speak in full sentences. Pause to think if you need to: nobody cuts you off.</li>
            <li>If you did not catch a question, say so, or press Say again.</li>
            <li>You can stop at any time. Answers are saved as you give them.</li>
            {watch.level && <li>Stay on this page until the round is over, and close other windows.</li>}
          </ul>
        </section>
        <section>
          <h2 className="text-[17px] font-semibold">{part.of > 1 ? `Round ${part.at}: ${ROUND[round]}` : ROUND[round]}</h2>
          <p className="mt-3 text-[14px] leading-[1.55] text-calm">{plan.kind === 'retake' ? 'The same questions as before, in the same words. Afterwards you see both answers side by side. A second try does not use up an interview and does not change your average.' : copy.description}</p>
          {company && plan.kind === 'panel' && <p className="mt-3 text-[14px] leading-[1.55] text-calm">This is practice in the style of {company.name}. NERV has no connection with the company, and it did not take part in this. <Link to={`/rooms/${company.id}`} className="text-white underline underline-offset-4">What we know about its interviews</Link></p>}
          {moods.offered && <Noticing moods={moods} who={who} />}
          {interview.keepSound && <p className="mt-6 text-[14px] leading-[1.55] text-calm"><span className="font-semibold text-white">The sound is kept. </span>Your spoken answers are kept for 30 days, so that you and your teacher can hear them in the report. You can remove them there at any time. No picture is kept.</p>}
          {watch.level && <Fair level={watch.level} />}
        </section>
      </div>
    </Shell>
  );
}

/** The camera where nobody checks it. With it on, the interviewer goes by the face as well. */
function Mirror({ camera, moods, who }: { camera: Camera; moods: Moods; who: string }) {
  const stays = 'The picture stays on this device and is never recorded.';
  if (!camera.on) {
    return (
      <div className="mt-5">
        <p className="max-w-[56ch] text-[15px] leading-[1.55] text-calm">{camera.problem ?? `${moods.on ? `With the camera on, ${who} goes by your face as well as your voice.` : 'If you like, see yourself while you speak.'} ${stays}`}</p>
        <Button className="mt-3" variant="secondary" leftIcon={<Video size={16} aria-hidden />} onClick={camera.toggle}>{camera.problem ? 'Try the camera again' : 'Turn on my camera'}</Button>
      </div>
    );
  }
  const reads = moods.on && moods.face === 'on';
  const says = !moods.on ? stays : { off: 'Getting ready to read your face', starting: 'Getting ready to read your face', on: `Ready. ${start(who)} goes by your face as well. Sit so that you see all of it here.`, failed: `This device cannot read a face. ${start(who)} goes by your voice and your words.` }[moods.face];
  return (
    <Picture camera={camera}>
      <p role="status" className={`flex items-start gap-2 text-[15px] leading-[1.5] ${reads ? 'text-white' : 'text-calm'}`}>{reads && <Check size={20} className="mt-0.5 shrink-0 text-success" aria-hidden />}{says}</p>
    </Picture>
  );
}

/** Their own picture, and what there is to say about it. */
const Picture = ({ camera, children }: { camera: Camera; children: ReactNode }) => (
  <div className="mt-5 flex flex-wrap items-center gap-4">
    <video ref={camera.view} autoPlay muted playsInline aria-label="Your camera, seen only by you" className="aspect-[4/3] w-[168px] -scale-x-100 rounded-[10px] bg-black object-cover" />
    <div className="min-w-0 flex-1 basis-52">
      {children}
      <button type="button" onClick={camera.toggle} className="mt-2 rounded text-[13px] text-calm underline underline-offset-4 hover:text-white">Turn the camera off</button>
    </div>
  </div>
);

/** The interviewer reacts to how they come across. Theirs to switch off. */
const Noticing = ({ moods, who }: { moods: Moods; who: string }) => (
  <>
    <h2 className="mt-6 text-[17px] font-semibold">{start(who)} notices how you come across</h2>
    <p className="mt-3 text-[14px] leading-[1.55] text-calm">
      Speak with interest and {who} goes deeper. Sound unsure and you get a hint. {start(who)} goes by your voice, your words and pauses, and your face if the camera is on, always compared with how you usually are. It is an estimate, it can be wrong, and it does not change your marks.
    </p>
    <label className="mt-3 flex w-fit cursor-pointer items-center gap-2.5 text-[14px]">
      <input type="checkbox" className="h-4 w-4 accent-white" checked={moods.on} onChange={(e) => moods.set(e.target.checked)} />Let {who} notice this
    </label>
  </>
);

/** What is noticed, said before it starts. */
const Fair = ({ level }: { level: WatchLevel }) => (
  <>
    <h2 className="mt-6 text-[17px] font-semibold">Fair play</h2>
    <p className="mt-3 text-[14px] leading-[1.55] text-calm">
      {level === 'camera'
        ? 'This interview notices when you leave the page, paste an answer, look away for long, or are not in the picture, and when someone else is. The picture itself never leaves this device.'
        : 'This interview notices when you leave the page or paste an answer.'} You and your teacher read it in the report. It does not change your marks.
    </p>
  </>
);

function CameraCheck({ camera, watch }: { camera: Camera; watch: Watch }) {
  if (!camera.on) {
    return (
      <div className="mt-5">
        <p className="max-w-[56ch] text-[15px] leading-[1.55] text-calm">{camera.problem ?? 'A full mock is held like the real one, face to face.'}</p>
        <Button className="mt-3" variant="secondary" leftIcon={<Video size={16} aria-hidden />} onClick={camera.toggle}>{camera.problem ? 'Try the camera again' : 'Turn on my camera'}</Button>
      </div>
    );
  }
  const good = watch.sees === 'you' && watch.check === 'on';
  const says = watch.check === 'failed' ? 'The camera check cannot run on this device. You can start, and your report says so.'
    : watch.check !== 'on' || watch.sees === null ? 'Looking for you'
    : { you: 'We can see you.', nobody: 'We cannot see your face. Sit in front of the camera.', several: 'There is a second face. Sit so that only you are in the picture.', dark: 'It is too dark to see you. Turn on a light, or turn away from the window.', still: 'The picture does not move. Check your camera.' }[watch.sees];
  return (
    <Picture camera={camera}>
      <p role="status" className={`flex items-start gap-2 text-[15px] leading-[1.5] ${good ? 'text-white' : 'text-calm'}`}>{good && <Check size={20} className="mt-0.5 shrink-0 text-success" aria-hidden />}{says}</p>
    </Picture>
  );
}

function MicCheck({ gear }: { gear: ReturnType<typeof useGear> }) {
  if (gear.mic === 'off' || gear.mic === 'problem') {
    return (
      <>
        <p className="mt-2 max-w-[56ch] text-[15px] leading-[1.55] text-calm">Your browser will ask for permission. Choose Allow.</p>
        <Wrong className="mt-3">{gear.problem}</Wrong>
        <Button className="mt-4" variant="secondary" leftIcon={<Mic size={16} aria-hidden />} onClick={() => void gear.openMic()}>{gear.mic === 'problem' ? 'Try again' : 'Turn on my microphone'}</Button>
      </>
    );
  }
  return (
    <div className="mt-4 flex items-center gap-3 text-[15px]" role="status">
      {gear.heard ? <Check size={20} className="shrink-0 text-success" aria-hidden /> : <MicLevel gear={gear} on={gear.mic === 'ready'} className="!min-w-0 !flex-none !px-0 [&]:text-white" />}
      <p className={gear.heard ? 'text-white' : 'text-calm'}>
        {gear.mic === 'opening' ? 'Turning on your microphone' : gear.heard ? 'We can hear you.' : gear.dead ? 'Nothing is coming through. Check that the microphone is not muted.' : 'Say your name, to check that we can hear you.'}
      </p>
    </div>
  );
}

function Between({ id, finished, at, of, round, questions, starting, onStart }: { id: string; finished: string; at: number; of: number; round: Round; questions: number; starting: boolean; onStart: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const copy = ROUND_COPY[round];
  if (leaving) return <Finish id={id} label="Ending your interview." />;
  return (
    <Shell width="narrow" title={`Round ${at}`}>
      <Stage className="mt-4 sm:mt-10">
        <p className="flex items-center gap-2 text-[14px] text-calm"><Check size={16} className="text-success" aria-hidden /> {finished} is done</p>
        <h1 className="mt-3 font-montserrat text-[28px] font-bold leading-[1.15] tracking-[-0.02em]">Round {at} of {of}: {ROUND[round]}</h1>
        <p className="mt-3 max-w-[56ch] text-[15px] leading-[1.6] text-calm">{copy.description} {plural(questions, 'question')}, about ten minutes.</p>
        <p className="mt-4 font-cursive text-[21px] text-calm">Take a breath. Have some water.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button size="lg" loading={starting} rightIcon={<ArrowRight size={16} aria-hidden />} onClick={onStart}>Start round {at}</Button>
          <Button size="lg" variant="ghost" disabled={starting} onClick={() => setLeaving(true)}>Stop here and get my report</Button>
        </div>
      </Stage>
      <p className="mt-4 text-[14px] text-calm">You can also close this page. The interview stays open for three hours.</p>
    </Shell>
  );
}

/** Closes the interview and goes to its report. */
function Finish({ id, label }: { id: string; label: string }) {
  const navigate = useNavigate();
  const [problem, setProblem] = useState<string | null>(null);
  const end = useCallback(() => {
    setProblem(null);
    api.post(`/interviews/${id}/finish`).then(() => navigate(`/reports/${id}`, { replace: true }), (e) => setProblem(words(e)));
  }, [id, navigate]);
  useEffect(end, [end]);
  return <Shell width="narrow" title="Finishing">{problem ? <Problem message={problem} onRetry={end} /> : <Loading label={label} />}</Shell>;
}
