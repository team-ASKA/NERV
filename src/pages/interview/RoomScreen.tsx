/** One round, while it is happening. */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Captions, CaptionsOff, PhoneOff, RotateCcw, Video, VideoOff } from 'lucide-react';
import { askOf } from '../../../shared/plannedTurn';
import type { Round } from '../../../shared/rounds';
import type { Faces } from '../../avatar/useFaces';
import { cn } from '../../lib/cn';
import { BrowserDrillEar } from '../../voice/browserSpeech';
import type { Room, RoomView } from '../../voice/room';
import type { Gear } from '../../voice/useGear';
import { Button, useConfirm } from '../../components/ui';
import { Readout } from '../../mood/Readout';
import { PANEL, type Panelist } from '../../../shared/panel';
import { Table } from './Table';
import type { Camera } from './useCamera';
import type { Watch } from './useWatch';

function statusOf(v: RoomView): string {
  if (v.state === 'opening') return 'Connecting';
  if (v.state === 'away') return 'Connecting again';
  if (v.state === 'stopped') return 'Stopped';
  if (v.state === 'over') return 'Round finished';
  if (v.floor === 'them') return `${PANEL[v.by].name} is speaking`;
  if (v.talking) return 'Listening to you';
  if (v.floor === 'you') return 'Your turn. Take your time.';
  return `${PANEL[v.by].name} is thinking`;
}

const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(t);
  }, [running]);
  return now;
}

/** Phones turn the screen off while someone is only talking. */
function useAwake(): void {
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    let gone = false;
    const wake = () => {
      const w = (navigator as Navigator & { wakeLock?: { request: (kind: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock;
      if (document.visibilityState !== 'visible' || !w) return;
      w.request('screen').then((l) => (gone ? void l.release() : (lock = l)), () => undefined);
    };
    wake();
    document.addEventListener('visibilitychange', wake);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', wake);
      void lock?.release().catch(() => undefined);
    };
  }, []);
}

export interface RoomScreenProps {
  room: Room;
  /** Who sits at the table in this round. */
  people: readonly Panelist[];
  faces: Faces;
  gear: Gear;
  camera: Camera;
  watch: Watch;
  /** The interviewer notices how they come across. */
  moods: boolean;
  /** Daily drill using free browser speech recognition with Transcribe fallback. */
  localSpeech?: boolean;
  onFallbackLocal?: () => void;
  part: { at: number; of: number };
  onOver: (next: Round | null) => void;
  onLeave: () => void;
}

/** What the fair play check says to the student while it matters. A glance away, to think, is not commented on: only one of five seconds or more. */
function noticed(w: Watch, cameraOn: boolean): string | null {
  if (w.now === 'company') return 'There seems to be someone else in the picture.';
  if (w.now === 'blind') return !cameraOn ? 'Your camera is off. Your report says so.' : w.sees === 'still' ? 'Your camera picture does not move.' : 'It is too dark to see you.';
  if (w.now === 'absent') return 'We cannot see your face.';
  if (w.now === 'window') return 'Another window is in front. Click here to come back.';
  if (w.now === 'aside') return 'Look at the interviewer.';
  return w.just === 'left' ? 'You left the page. Your report says so.' : w.just === 'pasted' ? 'You pasted text. Your report says so.' : null;
}

interface PanelEntry {
  key: string;
  remark: string;
  text: string;
  live?: boolean;
}

export function RoomScreen({ room, people, faces, gear, camera, watch, moods, localSpeech = false, onFallbackLocal, part, onOver, onLeave }: RoomScreenProps) {
  const v = useSyncExternalStore(room.subscribe, room.read);
  const ask = useConfirm();
  const [shown, setShown] = useState(true);
  const thread = useRef<HTMLDivElement>(null);
  const followThread = useRef(true);
  const localEar = useRef<BrowserDrillEar | null>(null);
  const fallback = useRef(onFallbackLocal);
  fallback.current = onFallbackLocal;
  const now = useNow(v.state === 'live');
  useAwake();

  useEffect(() => {
    if (!localSpeech) return;
    const ear = new BrowserDrillEar({
      start: () => room.startLocal(),
      heard: (text, final) => room.heardLocal(text, final),
      stop: (silence) => room.stop(silence),
      fallback: () => fallback.current?.(),
    });
    localEar.current = ear;
    return () => {
      ear.close();
      if (localEar.current === ear) localEar.current = null;
    };
  }, [localSpeech, room]);
  useEffect(() => {
    localEar.current?.setActive(localSpeech && v.state === 'live' && v.floor === 'you');
  }, [localSpeech, v.state, v.floor]);

  const { strict } = gear;
  useEffect(() => strict(v.floor === 'them'), [strict, v.floor]);
  const over = useRef(onOver);
  over.current = onOver;
  useEffect(() => {
    if (v.state === 'over') over.current(v.next);
  }, [v.state, v.next]);

  const used = v.since === null ? 0 : Math.max(0, now - v.since);
  const left = v.limitMs - used;
  const saying = v.saying && (v.saying.kind === 'question' || v.saying.kind === 'closing') ? v.saying : null;
  const { question, remark } = saying ? { question: saying.text, remark: saying.remark } : v;
  // First what they have to say about the last answer, alone. Then the question.
  const remarking = saying !== null && !saying.asking && remark !== '';
  const status = statusOf(v);
  const live = v.state === 'live';
  const notice = noticed(watch, camera.on);
  const lastTurn = v.turns[v.turns.length - 1];
  const savedCurrentQuestion = Boolean(saying && lastTurn?.role === 'interviewer' && (lastTurn.remark ?? '') === remark);
  const history = (savedCurrentQuestion ? v.turns.slice(0, -1) : v.turns).filter((t) => t.role === 'interviewer');
  const entries: PanelEntry[] = history.map((turn) => ({
    key: turn.id,
    remark: turn.remark ?? '',
    text: turn.remark ? askOf(turn.text, turn.remark) : turn.text,
  }));
  if (saying && (remark || (!remarking && question))) {
    entries.push({
      key: `speaking-${v.at}-${saying.kind}`,
      remark,
      text: remarking ? '' : question,
      live: true,
    });
  }
  const candidateStatus = v.state === 'opening' || v.state === 'away'
    ? 'Connecting'
    : v.talking
      ? 'Speaking'
      : v.floor === 'you'
        ? 'Your turn'
        : v.floor === 'them' ? 'Listening' : 'Waiting';

  useLayoutEffect(() => {
    const el = thread.current;
    if (el && followThread.current) el.scrollTop = el.scrollHeight;
  }, [v.turns, v.saying, shown]);

  const end = async () => {
    const yes = await ask({
      title: 'End this round now?',
      body: v.turns.some((t) => t.role === 'candidate') ? 'What you have answered is marked. Questions you did not reach are left out.' : 'You have not answered anything yet, so there is nothing to mark.',
      action: 'End the round', cancel: 'Carry on',
    });
    if (yes) room.finish();
  };

  return (
    <div className="flex min-h-dvh flex-col bg-primary lg:h-dvh lg:overflow-hidden">
      <header className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center gap-x-5 gap-y-1 px-4 pb-3 pt-4 text-[14px] sm:px-6">
        <h1 className="font-montserrat text-[17px] font-bold tracking-[-0.01em]">{v.title}</h1>
        <p className="text-calm">{part.of > 1 && `Round ${part.at} of ${part.of}, `}{v.questions > 0 && `question ${Math.min(v.at, v.questions)} of ${v.questions}`}</p>
        <p className={cn('tnum ml-auto font-medium', left < 60_000 && v.since !== null ? 'text-warning' : 'text-calm')}>
          <span className="sr-only">Time used </span>{clock(used)}{v.limitMs > 0 && left < 60_000 && v.since !== null && ' (nearly time)'}
        </p>
      </header>

      <main className="mx-auto grid w-full max-w-[1440px] flex-1 content-start gap-6 px-4 pb-32 sm:px-6 lg:min-h-0 lg:grid-cols-[minmax(0,1.04fr)_minmax(0,0.96fr)] lg:content-center lg:gap-10 lg:pb-5">
        <section className="on-dark min-w-0 lg:self-center" aria-label="The interview room">
          <div className="mb-3 flex min-h-8 items-center justify-between gap-3 px-1">
            <p className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-calm" role="status">
              <span className={cn('h-2 w-2 shrink-0 rounded-full', v.state === 'away' || v.state === 'opening' ? 'animate-pulse bg-warning' : v.floor === 'you' ? 'bg-success' : 'bg-info')} aria-hidden />
              <span className="truncate">{status}</span>
            </p>
            <span className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.12em] text-calm-faint">{people.length > 1 ? 'Panel' : 'One to one'}</span>
          </div>
          {notice && <p role="alert" className="mb-3 rounded-xl border border-warning/30 bg-warning/10 px-3 py-2 text-[13px] leading-[1.4] text-warning">{notice}</p>}
          <Table people={people} faces={faces} moment={v} camera={camera} status={candidateStatus} />
        </section>

        <section className="room-words flex min-h-[16rem] min-w-0 flex-col lg:h-full lg:min-h-0 lg:pt-11" aria-label="Panel transcription">
          <div
            ref={thread}
            onScroll={(e) => {
              const el = e.currentTarget;
              followThread.current = el.scrollHeight - el.scrollTop - el.clientHeight < 72;
            }}
            className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain pr-1"
            aria-live="polite"
          >
            {!shown ? (
              <p className="text-[14px] leading-[1.6] text-calm-faint">Captions are hidden.</p>
            ) : entries.length === 0 ? (
              v.state === 'opening' && <p className="text-[15px] leading-[1.6] text-calm">Connecting to your panel…</p>
            ) : (
              entries.map((entry, index) => {
                const current = index === entries.length - 1;
                return (
                  <div key={entry.key} className="max-w-[54ch] space-y-2">
                    {entry.remark && (
                      <p className={cn(
                        'whitespace-pre-wrap break-words',
                        current && !entry.text
                          ? 'text-[18px] leading-[1.55] text-white sm:text-[20px]'
                          : current
                            ? 'text-[15px] leading-[1.6] text-calm sm:text-[16px]'
                            : 'text-[14.5px] leading-[1.6] text-calm-faint sm:text-[15px]',
                      )}>
                        {entry.remark}
                      </p>
                    )}
                    {entry.text && (
                      <p className={cn(
                        'whitespace-pre-wrap break-words',
                        current
                          ? cn('text-[18px] leading-[1.55] text-white sm:text-[20px]', entry.live && 'room-question')
                          : 'text-[14.5px] leading-[1.6] text-calm-faint sm:text-[15px]',
                      )}>
                        {entry.text}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <Trouble gear={gear} view={v} localSpeech={localSpeech} onRetry={() => room.retry()} onLeave={onLeave} />
          {moods && <Readout view={v} className="mt-auto max-w-[54ch] shrink-0 pt-6" />}
        </section>
      </main>

      <footer className="fixed inset-x-0 bottom-0 border-t border-white/10 bg-primary/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:static lg:border-0 lg:bg-transparent lg:pb-4">
        <div className="mx-auto flex max-w-[1440px] items-stretch justify-between gap-0.5 px-1 py-2 sm:justify-center sm:gap-2 sm:px-6">
          <Control label="Say again" onClick={() => room.repeat()} disabled={!live || v.floor !== 'you'} icon={<RotateCcw size={19} aria-hidden />} />
          <MicLevel gear={gear} on={localSpeech || gear.mic === 'ready'} />
          <Control label={shown ? 'Hide words' : 'Show words'} onClick={() => setShown((s) => !s)} icon={shown ? <Captions size={19} aria-hidden /> : <CaptionsOff size={19} aria-hidden />} />
          <Control label="Camera" pressed={camera.on} onClick={camera.toggle} icon={camera.on ? <Video size={19} aria-hidden /> : <VideoOff size={19} aria-hidden />} />
          <Control label="End round" danger onClick={() => void end()} disabled={!live} icon={<PhoneOff size={19} aria-hidden />} />
        </div>
        {camera.problem && <p role="alert" className="pb-2 text-center text-[13px] text-calm">{camera.problem}</p>}
      </footer>

      {gear.paused && (
        <button type="button" onClick={gear.resume} className="on-dark fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-6 text-center text-[19px] font-semibold text-white">Sound is paused. Tap anywhere to carry on.</button>
      )}
    </div>
  );
}

function Trouble({ gear, view: v, localSpeech = false, onRetry, onLeave }: { gear: Gear; view: RoomView; localSpeech?: boolean; onRetry: () => void; onLeave: () => void }) {
  const box = (text: ReactNode, actions?: ReactNode) => (
    <div role="alert" className="mt-4 shrink-0 text-[13.5px] leading-[1.5] text-warning">
      <p>{text}</p>
      {actions && <div className="mt-2.5 flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
  if (v.state === 'stopped') {
    return box(v.notice, <>
      {v.why !== 'finished' && v.why !== 'refused' && <Button size="sm" onClick={onRetry}>{v.why === 'elsewhere' ? 'Carry on here' : 'Try again'}</Button>}
      <Button size="sm" variant="secondary" onClick={onLeave}>Leave</Button>
    </>);
  }
  if (v.notice) return box(v.notice);
  if (!localSpeech && gear.mic === 'problem') return box(gear.problem, <Button size="sm" onClick={() => void gear.openMic()}>Try the microphone again</Button>);
  if (!localSpeech && gear.dead && v.floor === 'you') return box('Nothing is coming from your microphone. Check that it is not muted.');
  return null;
}

function Control({ label, icon, onClick, disabled, pressed, danger }: { label: string; icon: ReactNode; onClick: () => void; disabled?: boolean; pressed?: boolean; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      className={cn('flex min-w-0 flex-1 flex-col items-center gap-1 rounded-lg px-0.5 py-1.5 text-[12px] font-medium transition-colors hover:bg-white/[0.07] disabled:opacity-35 sm:flex-none sm:px-4', danger ? 'text-danger' : pressed ? 'text-white' : 'text-calm hover:text-white')}
    >
      {icon}
      {label}
    </button>
  );
}

/** Shows that the microphone hears something. Drawn straight from the sound, so the page does not render 16 times a second. */
export function MicLevel({ gear, on, className }: { gear: Gear; on: boolean; className?: string }) {
  return (
    <div className={cn('flex min-w-0 flex-1 flex-col items-center gap-1 px-0.5 py-1.5 text-[12px] font-medium sm:flex-none sm:px-4', on ? 'text-white' : 'text-calm-faint', className)} aria-hidden="true">
      <span ref={on ? gear.meter : undefined} className="flex h-[19px] items-end gap-[3px]" style={{ '--level': 0 } as React.CSSProperties}>
        {[0.45, 0.8, 1, 0.7, 0.4].map((k, i) => (
          <span key={i} className="w-[3px] rounded-full bg-current transition-[height] duration-75" style={{ height: `calc(3px + 16px * ${k} * var(--level))` }} />
        ))}
      </span>
      {on ? 'Mic on' : 'Mic off'}
    </div>
  );
}
