/** One round, while it is happening. */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import { Captions, CaptionsOff, Keyboard, Mic, PhoneOff, RotateCcw, Video, VideoOff } from 'lucide-react';
import { askOf, type Purpose } from '../../../shared/plannedTurn';
import type { Round } from '../../../shared/rounds';
import type { Faces } from '../../avatar/useFaces';
import { cn } from '../../lib/cn';
import type { Room, RoomView } from '../../voice/room';
import type { Gear } from '../../voice/useGear';
import { Button, useConfirm } from '../../components/ui';
import { Readout } from '../../mood/Readout';
import { PANEL, type Panelist } from '../../../shared/panel';
import { Table } from './Table';
import type { Camera } from './useCamera';
import type { Watch } from './useWatch';

const STAYED: Record<Purpose, string> = { probe: 'Follow-up', hint: 'A hint', deeper: 'Going deeper', return: 'Back to an earlier question' };
/** Fewer characters than this pasted is a word they corrected. */
const PASTE = 20;

function statusOf(v: RoomView, typing: boolean): string {
  if (v.state === 'opening') return 'Connecting';
  if (v.state === 'away') return 'Connecting again';
  if (v.state === 'stopped') return 'Stopped';
  if (v.state === 'over') return 'Round finished';
  if (v.floor === 'them') return `${PANEL[v.by].name} is speaking`;
  if (v.talking) return 'Listening to you';
  if (v.floor === 'you') return typing ? 'Your turn. Type your answer.' : 'Your turn. Take your time.';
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
  /** Begun without a microphone. */
  typedOnly: boolean;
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

export function RoomScreen({ room, people, faces, gear, camera, watch, moods, typedOnly, part, onOver, onLeave }: RoomScreenProps) {
  const v = useSyncExternalStore(room.subscribe, room.read);
  const ask = useConfirm();
  const [typing, setTyping] = useState(typedOnly);
  const [shown, setShown] = useState(true);
  const [draft, setDraft] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const now = useNow(v.state === 'live');
  useAwake();

  const { strict, mute } = gear;
  useEffect(() => strict(v.floor === 'them'), [strict, v.floor]);
  const { typing: typingNow } = watch;
  useEffect(() => typingNow(typing), [typingNow, typing]);
  useEffect(() => {
    mute(typing);
    if (typing) field.current?.focus();
  }, [mute, typing]);
  useEffect(() => () => mute(false), [mute]);
  const over = useRef(onOver);
  over.current = onOver;
  useEffect(() => {
    if (v.state === 'over') over.current(v.next);
  }, [v.state, v.next]);

  const used = v.since === null ? 0 : Math.max(0, now - v.since);
  const left = v.limitMs - used;
  const saying = v.saying && (v.saying.kind === 'question' || v.saying.kind === 'closing') ? v.saying : null;
  const { question, remark } = saying ? { question: saying.text, remark: saying.remark } : v;
  // First what they have to say about the last answer, alone. Then the question, and that stays small above it.
  const remarking = saying !== null && !saying.asking && remark !== '';
  // The welcome is not about any answer, also once they have begun to speak.
  const greeting = v.turns.every((t) => t.role === 'interviewer') || v.turns.find((t) => t.role === 'interviewer')?.remark === remark;
  const label = saying?.kind === 'closing' ? '' : v.followUp && !saying ? STAYED[v.purpose ?? 'probe'] : saying && !saying.asking ? '' : remark && !greeting && !v.followUp ? 'Next question' : 'Question';
  const answered = [...v.turns].reverse().find((t) => t.role === 'candidate');
  // Between their last word and the next question, what they said stays in view.
  const words = v.hearing || (v.floor === 'nobody' && v.turns[v.turns.length - 1]?.role === 'candidate' ? answered?.text ?? '' : '');
  const status = statusOf(v, typing);
  const live = v.state === 'live';
  const notice = noticed(watch, camera.on);
  const taken = (text: string) => {
    if (text.trim().length >= PASTE) watch.pasted();
  };

  const send = (e?: FormEvent) => {
    e?.preventDefault();
    if (!draft.trim() || !live) return;
    room.type(draft);
    setDraft('');
  };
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
      <header className="mx-auto flex w-full max-w-[1240px] flex-wrap items-center gap-x-5 gap-y-1 px-4 pb-3 pt-4 text-[14px] sm:px-6">
        <h1 className="font-montserrat text-[17px] font-bold tracking-[-0.01em]">{v.title}</h1>
        <p className="text-calm">{part.of > 1 && `Round ${part.at} of ${part.of}, `}{v.questions > 0 && `question ${Math.min(v.at, v.questions)} of ${v.questions}`}</p>
        <p className={cn('tnum ml-auto font-medium', left < 60_000 && v.since !== null ? 'text-warning' : 'text-calm')}>
          <span className="sr-only">Time used </span>{clock(used)}{v.limitMs > 0 && left < 60_000 && v.since !== null && ' (nearly time)'}
        </p>
      </header>

      <main className="mx-auto grid w-full max-w-[1240px] flex-1 content-start gap-5 px-4 pb-32 sm:px-6 lg:min-h-0 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:content-center lg:gap-10 lg:pb-6">
        <div className="on-dark relative lg:self-center">
          <Table people={people} faces={faces} moment={v} />
          <p className="absolute bottom-3 left-3 flex items-center gap-2 rounded-lg bg-black/70 px-3 py-1.5 text-[14px] font-medium text-white" role="status">
            <span className={cn('h-2 w-2 rounded-full', v.state === 'away' || v.state === 'opening' ? 'animate-pulse bg-warning' : v.floor === 'you' ? 'bg-success' : 'bg-white/60')} aria-hidden />
            {status}
          </p>
          <p role="status" className={cn('absolute left-3 top-[3.4rem] max-w-[72%] rounded-lg bg-black/80 px-3 py-1.5 text-[14px] font-medium leading-[1.4] text-warning', !notice && 'sr-only')}>{notice}</p>
          {camera.on && (
            <video ref={camera.view} autoPlay muted playsInline aria-label="Your camera, seen only by you" className="absolute bottom-3 right-3 aspect-[4/3] w-[24%] min-w-[88px] -scale-x-100 rounded-[10px] border border-white/20 bg-black object-cover" />
          )}
        </div>

        <div className="room-words flex min-h-0 flex-col lg:max-h-full lg:self-center">
          <div aria-live="polite" className="min-h-[7.5rem]">
            {!shown && <p className="text-[15px] leading-[1.5] text-calm">Words are hidden. Listen, as you will on the day.</p>}
            {shown && remark && (
              <div className={cn('rounded-[12px] border-l-[3px] px-3.5 py-2.5 transition-colors duration-300', remarking ? 'border-white/70 bg-white/[0.08]' : 'border-white/25 bg-white/[0.04]')}>
                {!greeting && <p className="text-[12px] font-semibold text-calm">About your last answer</p>}
                <p className={cn('leading-[1.5] transition-colors duration-300', remarking ? 'text-[17px] text-white' : 'text-[14px] text-calm')}>{remark}</p>
              </div>
            )}
            {shown && !remarking && (question || v.state === 'opening') && (
              <div key={question} className={cn('room-question', remark && 'mt-4')}>
                {label && question && <p className="mb-1.5 inline-block rounded-full bg-white px-2.5 py-0.5 text-[12px] font-bold text-black">{label}</p>}
                <p className={cn('font-montserrat font-bold leading-[1.28] tracking-[-0.015em] text-white', question.length > 170 ? 'text-[19px] sm:text-[21px]' : 'text-[22px] sm:text-[26px]')}>{question || 'One moment.'}</p>
              </div>
            )}
          </div>

          {typing ? (
            <form onSubmit={send} className="mt-5">
              <label htmlFor="typed-answer" className="sr-only">Your answer</label>
              <textarea
                id="typed-answer"
                ref={field}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onPaste={(e) => taken(e.clipboardData.getData('text'))}
                onDrop={(e) => taken(e.dataTransfer.getData('text'))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia('(pointer: fine)').matches) send(e);
                }}
                rows={5}
                maxLength={6_000}
                placeholder="Write it the way you would say it"
                className="w-full resize-none rounded-lg border border-border-strong bg-input-bg px-3.5 py-3 text-[16px] leading-[1.5] text-white focus:border-accent focus:outline-none"
              />
              <div className="mt-2 flex items-center gap-3">
                <Button type="submit" disabled={!draft.trim() || !live}>Send answer</Button>
                {!typedOnly && gear.mic === 'ready' && <Button variant="ghost" onClick={() => setTyping(false)}>Speak instead</Button>}
              </div>
            </form>
          ) : (
            <div className="mt-5 max-h-[32dvh] min-h-[5rem] overflow-y-auto border-l-2 border-white/20 pl-4 lg:max-h-[34dvh]">
              <Words text={shown ? words : words && 'Your answer is being written down.'} faint={!v.hearing} empty={v.floor === 'you' && live ? 'Your words appear here as you speak.' : ''} />
            </div>
          )}

          <Trouble gear={gear} view={v} typing={typing} onType={() => setTyping(true)} onRetry={() => room.retry()} onLeave={onLeave} />

          {moods && <Readout view={v} className="mt-5" />}

          {v.turns.length > 2 && (
            <details className="mt-5 text-[14px]">
              <summary className="w-fit cursor-pointer list-none rounded text-calm underline-offset-4 hover:text-white hover:underline">Earlier in this round</summary>
              <ol className="mt-3 max-h-[26dvh] space-y-2.5 overflow-y-auto pr-2 leading-[1.5]">
                {v.turns.slice(0, -1).map((t) => <li key={t.id} className={t.role === 'interviewer' ? 'text-white' : 'border-l-2 border-white/15 pl-3 text-calm'}>{t.remark && <span className="block text-calm">{t.remark}</span>}{t.remark ? askOf(t.text, t.remark) : t.text}</li>)}
              </ol>
            </details>
          )}
        </div>
      </main>

      <footer className="fixed inset-x-0 bottom-0 border-t border-white/10 bg-primary/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:static lg:border-0 lg:bg-transparent lg:pb-4">
        <div className="mx-auto flex max-w-[1240px] items-stretch justify-between gap-0.5 px-1 py-2 sm:justify-center sm:gap-2 sm:px-6">
          {!typedOnly && <Control label={typing ? 'Speak' : 'Type'} onClick={() => setTyping((t) => !t)} disabled={typing && gear.mic !== 'ready'} icon={typing ? <Mic size={19} aria-hidden /> : <Keyboard size={19} aria-hidden />} />}
          <Control label="Say again" onClick={() => room.repeat()} disabled={!live || v.floor !== 'you'} icon={<RotateCcw size={19} aria-hidden />} />
          {!typedOnly && <MicLevel gear={gear} on={!typing && gear.mic === 'ready'} />}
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

/** Their words, kept scrolled to the newest. */
function Words({ text, faint, empty }: { text: string; faint: boolean; empty: string }) {
  const end = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const box = end.current?.parentElement?.parentElement;
    if (box) box.scrollTop = box.scrollHeight;
  }, [text]);
  return <p className={cn('text-[16px] leading-[1.6]', text ? (faint ? 'text-calm' : 'text-white') : 'text-calm-faint')}>{text || empty}<span ref={end} /></p>;
}

function Trouble({ gear, view: v, typing, onType, onRetry, onLeave }: { gear: Gear; view: RoomView; typing: boolean; onType: () => void; onRetry: () => void; onLeave: () => void }) {
  const box = (text: ReactNode, actions?: ReactNode) => (
    <div role="alert" className="mt-5 rounded-lg border border-border-strong bg-surface-raised px-4 py-3 text-[14px] leading-[1.5] text-white">
      {text}
      {actions && <div className="mt-3 flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
  if (v.state === 'stopped') {
    return box(v.notice, <>
      {v.why !== 'finished' && v.why !== 'refused' && <Button size="sm" onClick={onRetry}>{v.why === 'elsewhere' ? 'Carry on here' : 'Try again'}</Button>}
      <Button size="sm" variant="secondary" onClick={onLeave}>Leave</Button>
    </>);
  }
  if (v.notice) return box(v.notice);
  if (!typing && gear.mic === 'problem') return box(gear.problem, <><Button size="sm" onClick={() => void gear.openMic()}>Try the microphone again</Button><Button size="sm" variant="secondary" onClick={onType}>Type instead</Button></>);
  if (!typing && gear.dead && v.floor === 'you') return box('Nothing is coming from your microphone. Check that it is not muted.', <Button size="sm" variant="secondary" onClick={onType}>Type instead</Button>);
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
