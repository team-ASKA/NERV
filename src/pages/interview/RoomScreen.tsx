/** One round, while it is happening. */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import { ArrowUp, Captions, CaptionsOff, Keyboard, MessageCircle, Mic, PhoneOff, RotateCcw, Video, VideoOff } from 'lucide-react';
import { askOf, type Purpose } from '../../../shared/plannedTurn';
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

export function RoomScreen({ room, people, faces, gear, camera, watch, moods, typedOnly, localSpeech = false, onFallbackLocal, part, onOver, onLeave }: RoomScreenProps) {
  const v = useSyncExternalStore(room.subscribe, room.read);
  const ask = useConfirm();
  const [typing, setTyping] = useState(typedOnly);
  const [shown, setShown] = useState(true);
  const [draft, setDraft] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const followThread = useRef(true);
  const localEar = useRef<BrowserDrillEar | null>(null);
  const fallback = useRef(onFallbackLocal);
  fallback.current = onFallbackLocal;
  const now = useNow(v.state === 'live');
  useAwake();

  useEffect(() => {
    if (!localSpeech || typedOnly) return;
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
  }, [localSpeech, typedOnly, room]);
  useEffect(() => {
    localEar.current?.setActive(localSpeech && !typedOnly && !typing && v.state === 'live' && v.floor === 'you');
  }, [localSpeech, typedOnly, typing, v.state, v.floor]);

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
  const status = statusOf(v, typing);
  const live = v.state === 'live';
  const notice = noticed(watch, camera.on);
  const lastTurn = v.turns[v.turns.length - 1];
  const savedCurrentQuestion = Boolean(saying && lastTurn?.role === 'interviewer' && (lastTurn.remark ?? '') === remark);
  const history = savedCurrentQuestion ? v.turns.slice(0, -1) : v.turns;
  const candidateStatus = v.state === 'opening' || v.state === 'away'
    ? 'Connecting'
    : v.talking
      ? 'Speaking'
      : v.floor === 'you'
        ? typing ? 'Ready to type' : 'Your turn'
        : v.floor === 'them' ? 'Listening' : 'Waiting';
  const taken = (text: string) => {
    if (text.trim().length >= PASTE) watch.pasted();
  };

  useLayoutEffect(() => {
    const el = thread.current;
    if (el && followThread.current) el.scrollTop = el.scrollHeight;
  }, [v.turns, v.saying, v.hearing, v.floor, shown]);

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
      <header className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center gap-x-5 gap-y-1 px-4 pb-3 pt-4 text-[14px] sm:px-6">
        <h1 className="font-montserrat text-[17px] font-bold tracking-[-0.01em]">{v.title}</h1>
        <p className="text-calm">{part.of > 1 && `Round ${part.at} of ${part.of}, `}{v.questions > 0 && `question ${Math.min(v.at, v.questions)} of ${v.questions}`}</p>
        <p className={cn('tnum ml-auto font-medium', left < 60_000 && v.since !== null ? 'text-warning' : 'text-calm')}>
          <span className="sr-only">Time used </span>{clock(used)}{v.limitMs > 0 && left < 60_000 && v.since !== null && ' (nearly time)'}
        </p>
      </header>

      <main className="mx-auto grid w-full max-w-[1440px] flex-1 content-start gap-4 px-4 pb-32 sm:px-6 lg:min-h-0 lg:grid-cols-[minmax(0,1.04fr)_minmax(0,0.96fr)] lg:content-center lg:gap-6 lg:pb-5">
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

        <section className="room-words flex min-h-[25rem] min-w-0 flex-col overflow-hidden rounded-[24px] border border-border bg-surface shadow-card lg:h-full lg:min-h-0" aria-label="Interview conversation">
          <header className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-3 sm:px-5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-info/15 text-info"><MessageCircle size={19} aria-hidden /></span>
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold leading-tight">Conversation</h2>
              <p className="mt-1 truncate text-[12px] leading-tight text-calm">Messages with your interview panel</p>
            </div>
            <span className="ml-auto flex shrink-0 items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-calm">
              <span className={cn('h-1.5 w-1.5 rounded-full', live ? 'bg-success' : 'bg-warning')} />{live ? 'Live' : v.state === 'opening' ? 'Connecting' : v.state}
            </span>
          </header>

          <div
            ref={thread}
            onScroll={(e) => {
              const el = e.currentTarget;
              followThread.current = el.scrollHeight - el.scrollTop - el.clientHeight < 72;
            }}
            className="min-h-[13rem] flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-4 sm:px-5 sm:py-5"
            aria-label="Messages in this interview"
          >
            {!shown ? (
              <p className="mx-auto mt-8 max-w-[28ch] text-center text-[14px] leading-[1.5] text-calm">Captions are hidden. Listen to the panel, as you will on interview day.</p>
            ) : (
              <>
                {history.map((turn, index) => {
                  if (turn.role === 'candidate') return <MessageBubble key={turn.id} side="you" name="You" text={turn.text} />;
                  const firstQuestion = !history.slice(0, index).some((past) => past.role === 'interviewer');
                  const text = turn.remark ? askOf(turn.text, turn.remark) : turn.text;
                  return (
                    <div key={turn.id} className="space-y-2">
                      {turn.remark && <MessageBubble side="panel" name="Panel" label={firstQuestion ? 'From the panel' : 'About your last answer'} text={turn.remark} />}
                      <MessageBubble side="panel" name="Panel" label={turn.remark ? 'Next question' : undefined} text={text} />
                    </div>
                  );
                })}

                {shown && saying && (
                  <div key={`speaking-${v.at}-${saying.kind}`} className="space-y-2">
                    {remark && <MessageBubble side="panel" name={PANEL[v.by].name} label={greeting ? 'From the panel' : 'About your last answer'} text={remark} live={!saying.asking} />}
                    {!remarking && question && <MessageBubble side="panel" name={PANEL[v.by].name} label={remark ? 'Next question' : label || undefined} text={question} live />}
                  </div>
                )}

                {!typing && live && v.floor === 'you' && v.hearing && (
                  <MessageBubble side="you" name="You" label="Your answer" text={v.hearing} live />
                )}
                {!typing && live && v.floor === 'you' && !v.hearing && (
                  <p className="ml-auto w-fit rounded-full bg-[#0a84ff]/10 px-3 py-1.5 text-[12px] font-medium text-calm">Your turn · take your time</p>
                )}
                {v.state === 'opening' && v.turns.length === 0 && <p className="mx-auto mt-8 w-fit rounded-full border border-border px-3 py-2 text-[13px] text-calm">Connecting to your panel…</p>}
              </>
            )}
          </div>

          <div className="shrink-0 border-t border-border px-3 py-3 sm:px-4">
            {typing ? (
              <form onSubmit={send} className="flex items-end gap-2.5">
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
                  rows={2}
                  maxLength={6_000}
                  placeholder="Message the panel…"
                  className="max-h-[112px] min-h-[50px] min-w-0 flex-1 resize-none rounded-[22px] border border-border-strong bg-input-bg px-4 py-3 text-[15px] leading-[1.45] text-white placeholder:text-calm-faint focus:border-accent focus:outline-none"
                />
                <button type="submit" disabled={!draft.trim() || !live} aria-label="Send answer" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#0a84ff] text-[#fff] shadow-sm transition hover:bg-[#0077ed] disabled:opacity-40">
                  <ArrowUp size={19} strokeWidth={2.6} aria-hidden />
                </button>
              </form>
            ) : (
              <div className="flex items-center gap-2.5">
                <button type="button" onClick={() => setTyping(true)} aria-label="Type an answer" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-info/15 text-info transition hover:bg-info/25">
                  <Keyboard size={18} aria-hidden />
                </button>
                <div className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-full border border-border bg-input-bg px-4 text-[13px] text-calm">
                  <Mic size={15} className="shrink-0 text-calm-faint" aria-hidden />
                  <span className="truncate">Speak your answer; it appears in the chat</span>
                </div>
              </div>
            )}
            {!typedOnly && typing && (localSpeech || gear.mic === 'ready') && <button type="button" onClick={() => setTyping(false)} className="mt-2 pl-1 text-[12px] font-medium text-calm underline-offset-4 hover:text-white hover:underline">Speak instead</button>}
          </div>

          <div className="shrink-0 px-3 sm:px-4">
            <Trouble gear={gear} view={v} typing={typing} localSpeech={localSpeech} onType={() => setTyping(true)} onRetry={() => room.retry()} onLeave={onLeave} />
          </div>
          {moods && <Readout view={v} className="mx-4 mb-4 mt-3 shrink-0 rounded-2xl border border-border bg-surface-raised px-3 py-3 sm:px-4" />}
        </section>
      </main>

      <footer className="fixed inset-x-0 bottom-0 border-t border-white/10 bg-primary/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:static lg:border-0 lg:bg-transparent lg:pb-4">
        <div className="mx-auto flex max-w-[1440px] items-stretch justify-between gap-0.5 px-1 py-2 sm:justify-center sm:gap-2 sm:px-6">
          {!typedOnly && <Control label={typing ? 'Speak' : 'Type'} onClick={() => setTyping((t) => !t)} disabled={typing && !localSpeech && gear.mic !== 'ready'} icon={typing ? <Mic size={19} aria-hidden /> : <Keyboard size={19} aria-hidden />} />}
          <Control label="Say again" onClick={() => room.repeat()} disabled={!live || v.floor !== 'you'} icon={<RotateCcw size={19} aria-hidden />} />
          {!typedOnly && <MicLevel gear={gear} on={!typing && (localSpeech || gear.mic === 'ready')} />}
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

/** Incoming panel notes/questions and outgoing student replies, like a message thread. */
function MessageBubble({ side, name, label, text, live }: { side: 'panel' | 'you'; name: string; label?: string; text: string; live?: boolean }) {
  const outgoing = side === 'you';
  return (
    <div className={cn('flex', outgoing ? 'justify-end' : 'justify-start')}>
      <div className={cn(
        'max-w-[88%] rounded-[20px] px-3.5 py-2.5 shadow-sm sm:px-4 sm:py-3',
        outgoing ? 'rounded-br-[7px] bg-[#0a84ff] text-[#fff]' : 'rounded-bl-[7px] border border-border bg-surface-raised text-white',
      )}>
        <p className={cn('mb-1 text-[11px] font-semibold leading-tight', outgoing ? 'text-[#ffffffcc]' : 'text-calm')}>
          {name}{label && <> <span aria-hidden>·</span> {label}</>}{live && <span className="ml-1.5 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-current align-middle" aria-label="Live" />}
        </p>
        <p className="whitespace-pre-wrap break-words text-[14px] leading-[1.5] sm:text-[15px]">{text}</p>
      </div>
    </div>
  );
}

function Trouble({ gear, view: v, typing, localSpeech = false, onType, onRetry, onLeave }: { gear: Gear; view: RoomView; typing: boolean; localSpeech?: boolean; onType: () => void; onRetry: () => void; onLeave: () => void }) {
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
  if (!typing && !localSpeech && gear.mic === 'problem') return box(gear.problem, <><Button size="sm" onClick={() => void gear.openMic()}>Try the microphone again</Button><Button size="sm" variant="secondary" onClick={onType}>Type instead</Button></>);
  if (!typing && !localSpeech && gear.dead && v.floor === 'you') return box('Nothing is coming from your microphone. Check that it is not muted.', <Button size="sm" variant="secondary" onClick={onType}>Type instead</Button>);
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
