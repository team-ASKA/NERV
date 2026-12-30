/**
 * The page's side of the sound: one audio context with the interviewer's voice
 * going out and, when asked for, the microphone coming in.
 *
 * Must be opened from a tap or a click. Browsers keep sound switched off until
 * the person has touched the page.
 */

import { decodeAdpcm } from '../../shared/adpcm';
import type { Tone } from '../../shared/mood';
import { PANEL, type Panelist } from '../../shared/panel';
import workletUrl from './audio.worklet.js?url&no-inline';
import type { FromListener, ToListener } from './listener.worker';
import { hush, readAloud, unlockVoice } from './ownVoice';
import weightsUrl from './silero-v5.f16.bin?url';

export interface MouthEvents {
  /** The first sound of an utterance is coming out, at this `performance.now()` time. */
  first(id: number, at: number): void;
  played(id: number): void;
  /** From here on this person speaks. */
  by?(id: number, by: Panelist, opens: boolean): void;
}

export interface EarEvents {
  start(): void;
  sound(packet: Uint8Array): void;
  stop(silence: number): void;
  /** How their voice sounded in the last second or two of speaking. */
  tone?(tone: Tone): void;
  /** How loud it is, 0 to 1. Often: do not render from it. */
  level?(loud: number, speech: boolean): void;
  /** The microphone was unplugged or taken by another app. */
  lost?(): void;
}

/** Why the microphone did not open, in words for the student. */
export class MicProblem extends Error {
  constructor(
    readonly reason: 'blocked' | 'missing' | 'busy' | 'unsupported',
    message: string,
  ) {
    super(message);
  }
}

let weights: Promise<ArrayBuffer> | null = null;
/** Fetches what the listener needs. Call it early: it is half a megabyte. */
export function warmUp(): Promise<ArrayBuffer> {
  return (weights ??= fetch(weightsUrl)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`speech detector: ${r.status}`))))
    .catch((err: Error) => {
      weights = null;
      throw err;
    }));
}

/** On a bad connection a file can hang for minutes. Then it is better to say so, and to let them try again. */
const FILE_MS = 20_000;
/** A sound output answers within a moment, a Bluetooth headset too. In Firefox on a computer without one it never does. */
const OUTPUT_MS = 6_000;
/** Half a megabyte takes this long on a slow phone network. It goes on loading after that, for the next try. */
const DETECTOR_MS = 40_000;
function within<T>(ms: number, work: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const limit = setTimeout(() => reject(new Error('It took too long to load.')), ms);
    void work.then(resolve, reject).finally(() => clearTimeout(limit));
  });
}

/** Nothing to play sound on: no speaker, no headphones, or a phone call has them. */
export class NoOutput extends Error {}

export class Sound {
  /** Set by whoever is using the voice at the moment. */
  on: MouthEvents = { first: () => undefined, played: () => undefined };
  /** The browser stopped or restarted all sound: a phone call, usually. */
  onPaused: (paused: boolean) => void = () => undefined;
  /** Milliseconds that the voice is held back so that lips can keep up with it (src/avatar/stage.ts). */
  held = 0;
  private readonly mouth: AudioWorkletNode;
  private readonly volume: GainNode;
  private aloud = new Map<number, { text: string; pace?: number; by?: Panelist }>();
  private readonly marks = new Map<number, { by: Panelist; opens: boolean }>();
  private keys = 0;
  private last = -1;
  private closed = false;

  private constructor(readonly ctx: AudioContext) {
    this.mouth = new AudioWorkletNode(ctx, 'nerv-mouth', { numberOfInputs: 0, outputChannelCount: [1] });
    this.volume = ctx.createGain();
    this.mouth.connect(this.volume).connect(ctx.destination);
    this.mouth.port.onmessage = (e: MessageEvent<{ t: 'first' | 'played' | 'dry' | 'aloud' | 'mark'; id: number; key?: number }>) => {
      const m = e.data;
      if (m.t === 'first') this.on.first(m.id, performance.now() + this.delay);
      else if (m.t === 'played') this.on.played(m.id);
      else if (m.t === 'aloud') this.read(m.id, m.key!);
      else if (m.t === 'mark') this.on.by?.(m.id, this.marks.get(m.key!)?.by ?? 'hr', this.marks.get(m.key!)?.opens ?? false);
    };
    ctx.onstatechange = () => {
      if (!this.closed) this.onPaused(ctx.state !== 'running');
    };
  }

  static async open(): Promise<Sound> {
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) {
      // Without this an iPhone sends the voice to the earpiece once the microphone is on.
      session.type = 'play-and-record';
      unlockVoice();
    }
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    try {
      await Promise.all([
        within(FILE_MS, ctx.audioWorklet.addModule(workletUrl)),
        within(OUTPUT_MS, ctx.resume()).catch(() => Promise.reject(new NoOutput())),
      ]);
      return new Sound(ctx);
    } catch (err) {
      void ctx.close().catch(() => undefined);
      throw err;
    }
  }

  get paused(): boolean {
    return this.ctx.state !== 'running';
  }
  /** After an interruption. Needs a tap on some phones. */
  resume(): Promise<void> {
    return this.ctx.resume();
  }
  mute(on: boolean): void {
    this.volume.gain.value = on ? 0 : 1;
  }
  /** Where the interviewer's voice can be listened to. */
  get voice(): AudioNode {
    return this.volume;
  }
  /** Milliseconds between making a sound and hearing it. */
  private get delay(): number {
    return (this.ctx.outputLatency || this.ctx.baseLatency || 0) * 1000 + this.held;
  }

  /** Two notes, to find out whether sound comes out at all. */
  async chime(): Promise<void> {
    await this.resume();
    [523.25, 783.99].forEach((hz, i) => {
      const at = this.ctx.currentTime + 0.05 + i * 0.28;
      const note = this.ctx.createOscillator();
      const loud = this.ctx.createGain();
      note.frequency.value = hz;
      loud.gain.setValueAtTime(0, at);
      loud.gain.linearRampToValueAtTime(0.25, at + 0.02);
      loud.gain.exponentialRampToValueAtTime(0.001, at + 0.5);
      note.connect(loud).connect(this.ctx.destination);
      note.start(at);
      note.stop(at + 0.55);
    });
  }

  // The interviewer's voice --------------------------------------------------

  private tell(m: object, transfer: Transferable[] = []): void {
    this.mouth.port.postMessage(m, transfer);
  }
  begin(id: number, held: boolean): void {
    this.last = id;
    this.tell({ t: 'begin', id, held });
  }
  /** One binary message as it came from the server. */
  play(message: Uint8Array): void {
    // Its first byte names the utterance. Anything but the newest is left over from one that was dropped.
    if (message[0] !== (this.last & 255)) return;
    const pcm = decodeAdpcm(message.subarray(1));
    if (pcm?.length) this.tell({ t: 'pcm', id: this.last, pcm }, [pcm.buffer as ArrayBuffer]);
  }
  /** Words without a recording: the browser reads them out when their turn comes. */
  say(id: number, text: string, pace?: number, by?: Panelist): void {
    const key = ++this.keys;
    this.aloud.set(key, { text, pace, by });
    this.tell({ t: 'aloud', id, key });
  }
  /** What follows is said by this person. */
  mark(id: number, by: Panelist, opens = false): void {
    const key = ++this.keys;
    this.marks.set(key, { by, opens });
    this.tell({ t: 'mark', id, key });
  }
  end(id: number): void {
    this.tell({ t: 'end', id });
  }
  hold(id: number): void {
    this.tell({ t: 'hold', id });
    hush();
  }
  carryOn(id: number): void {
    this.tell({ t: 'resume', id });
  }
  drop(id: number): void {
    this.tell({ t: 'drop', id });
    hush();
  }
  /** Forget everything that was going to be said. */
  clear(): void {
    this.tell({ t: 'clear' });
    this.aloud.clear();
    this.marks.clear();
    hush();
  }

  private read(id: number, key: number): void {
    const { text, pace, by } = this.aloud.get(key) ?? { text: '' };
    readAloud(
      text,
      () => this.on.first(id, performance.now()),
      () => this.tell({ t: 'said', id, key }),
      pace,
      by && PANEL[by].pitch,
    );
  }

  // The microphone ------------------------------------------------------------

  async listen(on: EarEvents): Promise<Ears> {
    return Ears.open(this.ctx, on);
  }

  close(): void {
    this.closed = true;
    hush();
    this.tell({ t: 'close' });
    void this.ctx.close().catch(() => undefined);
  }
}

export class Ears {
  /** Who is told. Can be changed while it runs. */
  on: EarEvents;
  private closed = false;

  private constructor(
    private readonly stream: MediaStream,
    private readonly source: MediaStreamAudioSourceNode,
    private readonly node: AudioWorkletNode,
    private readonly sink: GainNode,
    private readonly worker: Worker,
    on: EarEvents,
  ) {
    this.on = on;
    worker.onmessage = (e: MessageEvent<FromListener>) => {
      const m = e.data;
      if (m.t === 'sound') this.on.sound(m.packet);
      else if (m.t === 'tone') this.on.tone?.(m.tone);
      else if (m.t === 'level') this.on.level?.(m.loud, m.speech);
      else if (m.t === 'start') this.on.start();
      else if (m.t === 'stop') this.on.stop(m.silence);
    };
    for (const t of stream.getAudioTracks()) {
      t.onended = () => {
        if (!this.closed) this.on.lost?.();
      };
    }
  }

  static async open(ctx: AudioContext, on: EarEvents): Promise<Ears> {
    const data = warmUp();
    data.catch(() => undefined);
    const stream = await microphone();
    let worker: Worker | null = null;
    try {
      const raw = (await within(DETECTOR_MS, data)).slice(0);
      worker = new Worker(new URL('./listener.worker.ts', import.meta.url), { type: 'module' });
      const w = worker;
      const source = ctx.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(ctx, 'nerv-ears', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
      // Silent, and connected only because some browsers skip whatever leads nowhere.
      const sink = ctx.createGain();
      sink.gain.value = 0;
      source.connect(node).connect(sink).connect(ctx.destination);
      const ready = new Promise<void>((resolve, reject) => {
        w.onmessage = (e: MessageEvent<FromListener>) => {
          if (e.data.t === 'ready') resolve();
        };
        w.onerror = (e) => reject(new Error(e.message || 'The listener did not start.'));
      });
      w.postMessage({ t: 'open', weights: raw } satisfies ToListener, [raw]);
      await within(FILE_MS, ready);
      const ears = new Ears(stream, source, node, sink, w, on);
      // Past the page would be shorter, but some versions of Safari cannot give the audio thread a line to
      // another one. It costs nothing that counts: what the listener finds comes through the page as well.
      node.port.onmessage = (e: MessageEvent<Float32Array>) => w.postMessage({ t: 'frame', samples: e.data } satisfies ToListener, [e.data.buffer as ArrayBuffer]);
      return ears;
    } catch (err) {
      worker?.terminate();
      for (const t of stream.getTracks()) t.stop();
      throw err;
    }
  }

  /** Harder to set off while the interviewer is talking. */
  strict(on: boolean): void {
    this.worker.postMessage({ t: 'strict', on } satisfies ToListener);
  }
  mute(on: boolean): void {
    this.worker.postMessage({ t: 'mute', on } satisfies ToListener);
    for (const t of this.stream.getAudioTracks()) t.enabled = !on;
  }
  close(): void {
    this.closed = true;
    this.worker.terminate();
    this.node.port.postMessage({ close: true });
    this.source.disconnect();
    this.node.disconnect();
    this.sink.disconnect();
    for (const t of this.stream.getTracks()) t.stop();
  }
}

async function microphone(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new MicProblem('unsupported', 'This browser cannot use a microphone here. Try the newest Chrome or Safari, or type your answers.');
  }
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  } catch (err) {
    const name = (err as DOMException).name;
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      throw new MicProblem('blocked', 'The microphone is blocked for this site. Allow it from the icon beside the web address, then try again.');
    }
    if (name === 'NotFoundError' || name === 'OverconstrainedError') throw new MicProblem('missing', 'No microphone was found. Plug one in, or type your answers.');
    throw new MicProblem('busy', 'The microphone did not start. Another app may be using it: close that app and try again.');
  }
}
