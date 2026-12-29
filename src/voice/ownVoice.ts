/**
 * The browser's own voice, for words that came without a recording.
 *
 * Browsers differ in what they tell: some never report the end, and a phone may
 * refuse to speak without a word about it. The interview goes on either way.
 */

/** An utterance that has not begun after this long is not going to. Where one stayed silent, the next ones get less. */
const BEGIN_MS = 2_500;
const AGAIN_MS = 300;
let patience = BEGIN_MS;
/** How long people take to read a character on the screen, and to hear one at the slowest. */
const READ_MS = 45;
const HEAR_MS = 110;

const voice = () => (typeof speechSynthesis === 'undefined' ? null : speechSynthesis);

/** An iPhone speaks later only if it was asked to once during a tap. */
export function unlockVoice(): void {
  const u = voice() && new SpeechSynthesisUtterance(' ');
  if (!u) return;
  u.volume = 0;
  speechSynthesis.speak(u);
}

export function hush(): void {
  voice()?.cancel();
}

/** `started` when the words are heard, or can only be read. `done` always comes, once. A `pace` or `pitch` of 1 is normal. */
export function readAloud(text: string, started: () => void, done: () => void, pace = 1, pitch = 1): void {
  let over = false;
  let limit: ReturnType<typeof setTimeout> | undefined;
  const after = (ms: number, then: () => void) => {
    clearTimeout(limit);
    limit = setTimeout(then, ms);
  };
  const finish = () => {
    if (over) return;
    over = true;
    clearTimeout(limit);
    done();
  };
  /** No voice. The words are on the screen: leave time to read them. */
  const silent = () => {
    started();
    after(text.length * READ_MS, finish);
  };
  const synth = voice();
  if (!synth || !text) return silent();

  // Anything still in line would be said first.
  if (synth.speaking || synth.pending) synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voices = synth.getVoices();
  u.lang = 'en-IN';
  u.rate = pace;
  u.pitch = pitch;
  u.voice = voices.find((v) => v.lang === 'en-IN') ?? voices.find((v) => v.lang.startsWith('en')) ?? null;
  let spoken = false;
  u.onstart = () => {
    patience = BEGIN_MS;
    // Too late: the student has the floor by now.
    if (over) return synth.cancel();
    spoken = true;
    started();
    after(3_000 + text.length * HEAR_MS, finish);
  };
  u.onend = finish;
  u.onerror = (e) => {
    if (over) return;
    if (spoken || e.error === 'canceled' || e.error === 'interrupted') finish();
    else silent();
  };
  after(patience, () => {
    patience = AGAIN_MS;
    silent();
  });
  synth.speak(u);
}
