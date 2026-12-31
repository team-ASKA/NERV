import { connect } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from '../db/index.js';
import { TIMES } from '../voice/conversation.js';
import { LINE } from '../voice/routes.js';
import { LineClient, SITE, makeInstitute, makeWorld, uuid, wait, type Person, type World } from './harness.js';

let w: World;
let boss: Person;
let people: Array<{ person: Person; id: string; phone: string }>;
let owner: Person;
const normal = { ...TIMES };
let running: (text: string) => string;
beforeAll(async () => {
  LINE.recheck = 400;
  w = await makeWorld();
  running = w.speech.running;
  boss = await w.admin();
  ({ students: people, owner } = await makeInstitute(w, boss, { name: 'Voice Academy', students: 1, daily: 10 }));
}, 60_000);
afterAll(() => w.close());
beforeEach(async () => {
  // Each test starts a new interview; the daily limit and the request limit are tested elsewhere.
  w.s.limiter.clear();
  await w.db.run(sql`delete from interviews`);
  Object.assign(TIMES, normal);
  w.model.says = '[N] Good.';
  w.model.down = false;
  w.model.delayMs = 0;
  w.speech.down = false;
  w.speech.hearMs = 5;
  w.speech.running = running;
  w.speech.heard.length = 0;
  w.speech.spoken.length = 0;
});
let open: LineClient[] = [];
afterEach(async () => {
  for (const l of open) l.close();
  open = [];
});

const DONE = 'Because the upthrust from the water equals the weight of the ship, so it stays afloat.';

/** A new drill, with its first planned question asked and heard (after the opening introduction, unless `intro: true`). */
async function begin(o: { typed?: boolean; intro?: boolean; focusTopic?: string } = {}): Promise<{ p: Person; id: string; round: 'technical' | 'core' | 'hr'; line: LineClient; q: { turnId: string; text: string; at: number } }> {
  const p = people[0]!.person;
  const r = await p.post('/interviews', { kind: 'drill', replace: true, ...(o.focusTopic ? { focusTopic: o.focusTopic } : {}) });
  if (r.status !== 201) throw new Error(r.text);
  const { id, plan } = r.body.interview;
  const round = plan.rounds[0].round;
  const line = await p.line(id);
  open.push(line);
  line.send({ t: 'start', round, typed: o.typed });
  let q = await line.until('asked');
  await line.until('listen');
  if (!o.intro && q.at === 0) {
    const priorSays = w.model.says;
    w.model.says = '[N] Nice to meet you.';
    const from = line.got.length;
    line.send({ t: 'type', id: uuid(), text: 'My name is Asha and I am preparing for the DNS course.' });
    q = await line.until('asked', (m) => m.at === 1, from);
    await line.until('listen', undefined, from);
    w.model.says = priorSays;
    w.speech.spoken.length = 0;
    w.model.prompts.length = 0;
  }
  return { p, id, round, line, q };
}
const answers = async (id: string) => (await w.db.many<{ id: string; text: string; timing: Record<string, number> | null }>(sql`select id, text, timing from interview_turns where interview_id = ${id} and role = 'candidate' and slot is not null order by seq`));

describe('a spoken interview', () => {
  it('opens with a brief introduction before moving to question 1', async () => {
    w.model.says = '[N] Good to meet you, Rohan.';
    const { line, q } = await begin({ intro: true, focusTopic: 'technical.buoyancy-and-floating' });
    expect(line.got[0]).toMatchObject({ t: 'round', round: 'technical', questions: 5, at: 0, listening: false });
    expect(q.at).toBe(0);
    expect(q.text).toMatch(/^Hello, good to meet you\. I'm \w+\. Before we get into the questions/);
    expect(q.text.toLowerCase()).not.toContain('talk to me');
    const from = line.got.length;
    w.speech.heard.push('Good afternoon, my name is Rohan from Kochi and I completed Class 12 with PCM.');
    line.utter();
    const firstQ = await line.until('asked', (m) => m.at === 1, from);
    expect(firstQ.at).toBe(1);
    expect(firstQ.text).toMatch(/^Good to meet you, Rohan\. Let's begin\. \S/);
  });

  it('hears an answer, replies, and records how long each part took', async () => {
    const { id, line } = await begin();
    expect(line.got[0]).toMatchObject({ t: 'round', questions: 5, listening: false });
    const from = line.got.length;
    w.speech.heard.push(DONE);
    const spokeAt = Date.now();
    line.utter();
    await line.until('answer', (m) => m.text === DONE, from);
    const taken = Date.now() - spokeAt;
    // Fifteen words or more, complete: taken 650 ms after the last word, 220 of which had passed.
    expect(taken).toBeGreaterThan(380);
    expect(taken).toBeLessThan(900);
    const next = await line.until('asked', (m) => m.at === 2, from);
    expect(next.text).toMatch(/^Good\. \S/);
    // The reply was ready before the answer was taken, so sound follows at once.
    const say = await line.until('say', (m) => m.reply, from);
    expect(line.sound.get(say.id)).toBeGreaterThan(0);
    const t = await w.db.one<{ timing: Record<string, number> }>(sql`select timing from interview_turns where id = ${next.turnId}`);
    expect(Object.keys(t!.timing).sort()).toEqual(['gap', 'hear', 'silence', 'speak', 'think']);
    expect((await answers(id)).map((a) => a.text)).toEqual([DONE]);
    // Only the reaction is made live. The question comes from its recording.
    expect(w.speech.spoken.filter((x) => x === 'Good.')).toHaveLength(1);
  });

  it('begins the reply from the running transcript, and begins again when the final words differ', async () => {
    const { id, line } = await begin();
    w.speech.hearMs = 150;
    for (const [n, heard, times] of [[2, (t: string) => t.slice(0, -4), 1], [3, (t: string) => t.replace('upthrust', 'thrust'), 2]] as const) {
      const from = line.got.length;
      const asked = w.model.prompts.length;
      w.speech.running = heard;
      w.speech.heard.push(DONE);
      line.utter();
      await line.until('asked', (m) => m.at === n, from);
      await line.until('listen', undefined, from);
      expect(w.model.prompts.length - asked).toBe(times);
    }
    expect(w.model.prompts.at(-1)!.user).toContain(`Student: ${DONE}`);
    expect((await answers(id)).map((a) => a.text)).toEqual([DONE, DONE]);
  });

  it('waits when someone stops in the middle of a sentence, and joins the parts', async () => {
    const { id, line } = await begin();
    const from = line.got.length;
    w.speech.heard.push('The ship floats because', 'the water pushes up as hard as the ship pushes down.');
    line.utter();
    await wait(1_200);
    expect(line.got.slice(from).some((m) => m.t === 'answer')).toBe(false);
    line.utter();
    const a = await line.until('answer', undefined, from);
    expect(a.text).toBe('The ship floats because the water pushes up as hard as the ship pushes down.');
    await line.until('asked', (m) => m.at === 2, from);
    expect(await answers(id)).toHaveLength(1);
  });

  it('gives the floor back when it spoke too soon, and keeps one answer', async () => {
    const { id, line } = await begin();
    line.autoplay = false;
    const from = line.got.length;
    w.speech.heard.push(DONE, 'And salt water is denser, so it floats higher at sea.');
    line.utter();
    const say = await line.until('say', (m) => m.reply, from);
    line.first(say.id);
    await wait(150);
    // The browser pauses playback the moment it hears them, and says which utterance it held.
    line.utter(say.id);
    await line.until('stop', (m) => m.id === say.id, from);
    line.autoplay = true;
    const whole = await line.until('answer', (m) => m.text.endsWith('at sea.'), from);
    expect(whole.text).toBe(`${DONE} And salt water is denser, so it floats higher at sea.`);
    await line.until('asked', (m) => m.at === 2, from);
    const kept = await answers(id);
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ id: whole.id, text: whole.text });
  });

  it('carries on after a cough, or its own voice in their speakers', async () => {
    const { line } = await begin();
    line.autoplay = false;
    const from = line.got.length;
    w.speech.heard.push(DONE, '');
    line.utter();
    const say = await line.until('say', (m) => m.reply, from);
    line.first(say.id);
    line.utter(say.id);
    await line.until('resume', (m) => m.id === say.id, from);
    w.speech.heard.push('good');
    line.utter(say.id);
    const again = line.got.length;
    await line.until('resume', undefined, again - 1);
    await line.until('asked', (m) => m.at === 2, from);
    expect(line.got.slice(from).some((m) => m.t === 'stop')).toBe(false);
  });

  it('is not cut off once under way, and keeps what was said meanwhile as the start of the answer', async () => {
    const { id, line } = await begin();
    line.autoplay = false;
    const from = line.got.length;
    w.speech.heard.push(DONE, 'Yes sir', 'Steel ships float because most of the inside is air, so the average density is low.');
    line.utter();
    const say = await line.until('say', (m) => m.reply, from);
    line.first(say.id);
    await line.until('asked', (m) => m.at === 2, from);
    // Too late to take it back: a hold is answered with "carry on".
    line.utter(say.id);
    await line.until('resume', (m) => m.id === say.id, from);
    line.utter();
    await wait(300);
    expect(line.got.slice(from).some((m) => m.t === 'stop')).toBe(false);
    line.autoplay = true;
    line.send({ t: 'played', id: say.id });
    await line.until('asked', (m) => m.at === 3, from);
    expect((await answers(id)).map((a) => a.text)[1]).toBe('Yes sir Steel ships float because most of the inside is air, so the average density is low.');
  });

  it('drops a nod said over the question and goes on listening', async () => {
    const { line } = await begin();
    line.autoplay = false;
    const from = line.got.length;
    w.speech.heard.push(DONE, 'Okay sir.');
    line.utter();
    const say = await line.until('say', (m) => m.reply, from);
    line.first(say.id);
    await line.until('asked', (m) => m.at === 2, from);
    line.utter();
    await wait(100);
    const later = line.got.length;
    line.send({ t: 'played', id: say.id });
    await line.until('listen', undefined, later);
    await wait(900);
    expect(line.got.slice(later).some((m) => m.t === 'answer')).toBe(false);
  });

  it('repeats the question when asked to, in words or with the button', async () => {
    const { id, line, q } = await begin();
    const from = line.got.length;
    w.speech.heard.push('Sorry, can you repeat the question please?');
    line.utter();
    const again = await line.until('say', (m) => m.kind === 'repeat', from);
    const words = await line.until('text', (m) => m.id === again.id, from);
    expect(q.text.endsWith(words.text)).toBe(true);
    // The welcome is not said twice.
    expect(words.text).not.toContain('Good day');
    await line.until('listen', undefined, from);
    const later = line.got.length;
    line.send({ t: 'repeat' });
    await line.until('say', (m) => m.kind === 'repeat', later);
    expect(await answers(id)).toHaveLength(0);
  });

  it('encourages someone who has gone quiet, once', async () => {
    TIMES.nudge = 150;
    const { line } = await begin();
    const say = await line.until('say', (m) => m.kind === 'nudge');
    await line.until('listen', undefined, line.got.indexOf(say));
    await wait(400);
    expect(line.got.filter((m) => m.t === 'say' && m.kind === 'nudge')).toHaveLength(1);
  });

  it('does not call Polly on discarded speculative replies and reuses cached short reactions', async () => {
    const { line } = await begin();
    w.model.says = '[N] Fair enough.';
    w.speech.spoken.length = 0;
    const promptsBefore = w.model.prompts.length;

    // Pause long enough to trigger speculative LLM prep (headStart), then continue speaking before commit.
    w.speech.heard.push('Because the upthrust from the water equals the weight of the ship,', 'and therefore the vessel floats safely.');
    line.utter(undefined, 220);
    // Patience on a comma-ended phrase is > headStart; wait until speculative LLM runs, then interrupt before commit.
    await wait(450);
    const spokenDuringSpeculation = w.speech.spoken.filter((x) => x === 'Fair enough.').length;
    line.utter(undefined, 220);
    await line.until('asked', (m) => m.at === 2);
    await line.until('listen');

    expect(w.model.prompts.length).toBeGreaterThanOrEqual(promptsBefore + 1);
    expect(spokenDuringSpeculation).toBe(0);
    expect(w.speech.spoken.filter((x) => x === 'Fair enough.')).toHaveLength(1);

    // Second turn with the same short generic reaction hits voice_clips cache: zero additional Polly calls.
    const from = line.got.length;
    w.speech.heard.push(DONE);
    line.utter();
    await line.until('asked', (m) => m.at === 3, from);
    expect(w.speech.spoken.filter((x) => x === 'Fair enough.')).toHaveLength(1);
  });
});

/** The next attempt to save an answer fails, before or after it was written down. */
function failSaving(err: Error, when: 'before' | 'after' = 'before'): void {
  const real = w.db.tx;
  w.db.tx = (async (work) => {
    w.db.tx = real;
    if (when === 'after') await real(work);
    throw err;
  }) as typeof real;
}

describe('when something breaks', () => {
  it('goes on when the database is away for a moment, and saves every answer once', async () => {
    const { id, line } = await begin();
    for (const [at, when] of [[2, 'before'], [3, 'after']] as const) {
      const from = line.got.length;
      failSaving(new Error('Connection terminated unexpectedly'), when);
      w.speech.heard.push(DONE);
      line.utter();
      await line.until('asked', (m) => m.at === at, from);
      await line.until('listen', undefined, from);
    }
    expect(line.got.some((m) => m.t === 'trouble')).toBe(false);
    expect((await answers(id)).map((a) => a.text)).toEqual([DONE, DONE]);
  });

  it('keeps an answer that could not be saved for whoever comes back', async () => {
    const { p, id, round, line, q } = await begin();
    TIMES.thread = 100;
    failSaving(new Error('disk full'));
    w.speech.heard.push(DONE);
    line.utter();
    expect(await line.until('trouble')).toMatchObject({ fatal: true });
    line.ws.terminate();
    const back = await p.line(id);
    open.push(back);
    back.send({ t: 'start', round, heard: q.turnId });
    expect((await back.until('hear')).text).toBe(DONE);
    const taken = await back.until('answer');
    await back.until('asked', (m) => m.at === 2);
    expect(await answers(id)).toMatchObject([{ id: taken.id, text: DONE }]);
  });

  it('never closes a round without an answer that could not be saved', async () => {
    const { id, line } = await begin();
    failSaving(new Error('disk full'));
    w.speech.heard.push(DONE);
    line.utter();
    await line.until('trouble');
    line.send({ t: 'finish' });
    expect(await line.until('over')).toMatchObject({ next: null });
    expect((await answers(id)).map((a) => a.text)).toEqual([DONE]);
  });

  it('keeps the last words when closing the round fails', async () => {
    const { p, id, round, line, q } = await begin();
    w.speech.heard.push('Because the weight of the water');
    line.send({ t: 'voice', on: true });
    line.speak();
    failSaving(new Error('disk full'));
    line.send({ t: 'finish' });
    await line.until('trouble');
    line.ws.terminate();
    const back = await p.line(id);
    open.push(back);
    back.send({ t: 'start', round, heard: q.turnId });
    expect((await back.until('hear')).text).toBe('Because the weight of the water');
    back.send({ t: 'finish' });
    await back.until('over');
    expect((await answers(id)).map((a) => a.text)).toEqual(['Because the weight of the water']);
  });

  it('covers a slow model with a short word', async () => {
    const { line } = await begin();
    await w.s.clips.prepare(['Okay.', 'All right.', 'I see.']);
    TIMES.filler = 80;
    w.model.delayMs = 1_500;
    const from = line.got.length;
    w.speech.heard.push(DONE);
    line.utter();
    const say = await line.until('say', (m) => m.reply, from);
    await wait(250);
    expect(line.sound.get(say.id) ?? 0).toBeGreaterThan(0);
    expect(line.got.slice(from).some((m) => m.t === 'text')).toBe(false);
    await line.until('asked', (m) => m.at === 2, from);
  });

  it('asks the approved question when the model fails', async () => {
    w.model.down = true;
    const { line } = await begin();
    const from = line.got.length;
    w.speech.heard.push(DONE);
    line.utter();
    expect((await line.until('asked', (m) => m.at === 2, from)).text.length).toBeGreaterThan(10);
  });

  it('gives the browser the words when it cannot speak', async () => {
    const { line } = await begin();
    w.speech.down = true;
    w.model.says = '[N] Nicely put.';
    const from = line.got.length;
    w.speech.heard.push(DONE);
    line.utter();
    expect((await line.until('voiceless', undefined, from)).text).toBe('Nicely put.');
    await line.until('asked', (m) => m.at === 2, from);
  });

  it('keeps half an answer through a lost connection and does not repeat the question', async () => {
    const { p, id, round, line, q } = await begin();
    w.speech.heard.push('The ship floats because of', 'the upthrust, which equals the weight of water it pushes aside.');
    line.utter();
    await wait(80);
    line.ws.terminate();
    await wait(200);
    const back = await p.line(id);
    open.push(back);
    back.send({ t: 'start', round, heard: q.turnId });
    expect(await back.until('round')).toMatchObject({ listening: true });
    expect((await back.until('hear')).text).toBe('The ship floats because of');
    await back.until('listen');
    expect(back.got.some((m) => m.t === 'say')).toBe(false);
    back.utter();
    expect((await back.until('answer')).text).toBe('The ship floats because of the upthrust, which equals the weight of water it pushes aside.');
    await back.until('asked', (m) => m.at === 2);
  });

  it('waits for the last words of the old connection, however quickly the new one comes', async () => {
    const { p, id, round, line, q } = await begin();
    w.speech.hearMs = 400;
    w.speech.heard.push('The ship floats because of');
    line.send({ t: 'voice', on: true });
    line.speak();
    await line.until('hear');
    line.ws.terminate();
    const back = await p.line(id);
    open.push(back);
    back.send({ t: 'start', round, heard: q.turnId });
    expect((await back.until('hear')).text).toBe('The ship floats because of');
  });

  it('tells the page which sound arrived, and takes more words for an answer that was already taken', async () => {
    const { p, id, round, line, q } = await begin();
    line.ws.terminate();
    await wait(100);
    const tab = uuid();
    const second = await p.line(id);
    open.push(second);
    second.send({ t: 'start', round, heard: q.turnId, tab, spoken: 0 });
    // A page it has never counted for.
    expect(await second.until('round')).toMatchObject({ listening: true, got: null });
    await second.until('listen');
    second.autoplay = false;
    w.speech.heard.push(DONE);
    second.send({ t: 'voice', on: true, n: 40 });
    second.speak();
    second.send({ t: 'voice', on: false, silence: 220 });
    await second.until('answer');
    second.ws.terminate();
    // Five packets arrived. The student had gone on, and those words did not.
    const third = await p.line(id);
    open.push(third);
    third.send({ t: 'start', round, heard: q.turnId, tab, spoken: 52 });
    expect(await third.until('round')).toMatchObject({ listening: true, got: 45 });
    w.speech.heard.push('and that is Archimedes principle.');
    third.send({ t: 'voice', on: true, n: 45 });
    third.speak();
    third.send({ t: 'voice', on: false, silence: 220 });
    await third.until('answer', (m) => m.text === `${DONE} and that is Archimedes principle.`);
    await third.until('asked', (m) => m.at === 2);
    expect((await answers(id)).map((a) => a.text)).toEqual([`${DONE} and that is Archimedes principle.`]);
  });

  it('goes on to the next question when everything had arrived', async () => {
    const { p, id, round, line, q } = await begin();
    line.ws.terminate();
    const tab = uuid();
    const second = await p.line(id);
    open.push(second);
    second.send({ t: 'start', round, heard: q.turnId, tab, spoken: 0 });
    await second.until('listen');
    second.autoplay = false;
    w.speech.heard.push(DONE);
    second.send({ t: 'voice', on: true, n: 0 });
    second.speak();
    second.send({ t: 'voice', on: false, silence: 220 });
    await second.until('answer');
    second.ws.terminate();
    const third = await p.line(id);
    open.push(third);
    third.send({ t: 'start', round, heard: q.turnId, tab, spoken: 5 });
    expect(await third.until('round')).toMatchObject({ listening: false, got: 5 });
    await third.until('asked', (m) => m.at === 2);
    expect((await answers(id)).map((a) => a.text)).toEqual([DONE]);
  });

  it('does not take the silence of a dead connection for the end of an answer', async () => {
    const { p, id, round, line, q } = await begin();
    TIMES.silentLine = 600;
    w.speech.heard.push('The ship floats because of', 'the upthrust, which equals the weight of water it pushes aside.');
    line.send({ t: 'voice', on: true });
    line.speak();
    await line.until('hear');
    await wait(400);
    // The browser gave up on the old connection and made a new one. The server has not noticed yet.
    const back = await p.line(id);
    open.push(back);
    back.send({ t: 'start', round, heard: q.turnId });
    expect((await back.until('hear')).text).toBe('The ship floats because of');
    expect((await line.gone()).code).toBe(4409);
    back.utter();
    await back.until('answer', (m) => m.text === 'The ship floats because of the upthrust, which equals the weight of water it pushes aside.');
  });

  it('notices by itself that nobody is there, and keeps the answer open for them', async () => {
    LINE.dead = 500;
    try {
      const { p, id, round, line, q } = await begin();
      line.autoplay = false;
      w.speech.heard.push('The ship floats because of');
      line.send({ t: 'voice', on: true });
      line.speak();
      expect((await line.gone()).code).toBe(1006);
      await wait(50);
      expect(await answers(id)).toEqual([]);
      LINE.dead = 10_000;
      const back = await p.line(id);
      open.push(back);
      back.send({ t: 'start', round, heard: q.turnId });
      expect((await back.until('hear')).text).toBe('The ship floats because of');
    } finally {
      LINE.dead = 10_000;
    }
  });

  it('gives someone who reloaded the page in the middle of an answer time to go on', async () => {
    const { p, id, round, line } = await begin();
    TIMES.thread = 700;
    w.speech.heard.push(DONE, 'And that is why it does not sink.');
    line.send({ t: 'voice', on: true });
    line.speak();
    await line.until('hear');
    line.ws.terminate();
    const back = await p.line(id);
    open.push(back);
    // The new page has not heard the question, so it is read out again.
    back.send({ t: 'start', round, tab: uuid(), spoken: 0 });
    expect(await back.until('round')).toMatchObject({ listening: false, got: null });
    await back.until('listen');
    await wait(500);
    expect(back.got.some((m) => m.t === 'answer')).toBe(false);
    back.utter();
    await back.until('answer', (m) => m.text === `${DONE} And that is why it does not sink.`);
  });

  it('counts the last words of someone who never came back', async () => {
    const { p, id, line } = await begin();
    w.speech.heard.push(DONE);
    line.send({ t: 'voice', on: true });
    line.speak();
    await line.until('hear');
    line.ws.terminate();
    await wait(150);
    expect(await answers(id)).toEqual([]);
    await w.db.run(sql`update interviews set updated_at = now() - interval '5 hours' where id = ${id}`);
    const { closeStale } = await import('../learning/interviews.js');
    expect(await closeStale(w.db)).toBe(1);
    expect((await answers(id)).map((a) => a.text)).toEqual([DONE]);
    await w.work();
    expect((await p.get(`/reports/${id}`)).body.report.answers).toHaveLength(1);
  });

  it('says the question again to someone who had not heard it', async () => {
    const { p, id, round, line, q } = await begin();
    line.ws.terminate();
    await wait(100);
    const back = await p.line(id);
    open.push(back);
    back.send({ t: 'start', round });
    expect(await back.until('asked')).toMatchObject({ turnId: q.turnId });
    expect(await back.until('say')).toMatchObject({ kind: 'question', reply: false });
  });
});

describe('ending', () => {
  it('closes when time is up, marks what was said, and tells the browser what is next', async () => {
    const { p, id, line } = await begin();
    const from = line.got.length;
    w.speech.heard.push(DONE);
    line.utter();
    await line.until('asked', (m) => m.at === 2, from);
    line.ws.terminate();
    await wait(100);
    await w.db.run(sql`update interview_rounds set elapsed_ms = 3000000 where interview_id = ${id}`);
    TIMES.comeback = 300;
    TIMES.lastQuestion = 100;
    const back = await p.line(id);
    open.push(back);
    const round = (await w.db.one<{ round: 'technical' }>(sql`select round from interview_rounds where interview_id = ${id}`))!.round;
    back.send({ t: 'start', round });
    expect((await back.until('say', (m) => m.kind === 'closing')).id).toBeGreaterThan(0);
    expect(await back.until('over')).toMatchObject({ next: null });
    await w.work();
    expect((await p.get(`/reports/${id}`)).body.report.answers).toHaveLength(1);
  });

  it('lets the student stop early and keeps the words of the last answer', async () => {
    const { p, id, line } = await begin();
    w.speech.heard.push('Because the weight of the water');
    line.send({ t: 'voice', on: true });
    line.speak();
    line.send({ t: 'finish' });
    expect(await line.until('over')).toMatchObject({ next: null });
    expect((await answers(id)).map((a) => a.text)).toEqual(['Because the weight of the water']);
    await w.work();
    expect((await p.get(`/reports/${id}`)).body.status).toBe('ready');
    line.close();
    const late = await p.line(id);
    expect((await late.gone()).code).toBe(4410);
  });
});

describe('typing', () => {
  it('takes a typed answer before the question has been read out', async () => {
    const { line, id } = await begin({ typed: true });
    line.autoplay = false;
    const from = line.got.length;
    line.send({ t: 'type', id: uuid(), text: DONE });
    const next = await line.until('asked', (m) => m.at === 2, from);
    const second = uuid();
    line.send({ t: 'type', id: second, text: 'Typed while it was still speaking.' });
    await line.until('stop', (m) => m.id === next.id, from);
    line.autoplay = true;
    await line.until('asked', (m) => m.at === 3, from);
    // The browser did not hear back and sends it again.
    line.send({ t: 'type', id: second, text: 'Typed while it was still speaking.' });
    await wait(200);
    expect((await answers(id)).map((a) => a.text)).toEqual([DONE, 'Typed while it was still speaking.']);
  });

  it('goes on when an answer arrives a second time, and the voice is quicker than the database', async () => {
    const { p, id, round, line, q } = await begin({ typed: true });
    const answer = { t: 'type', id: uuid(), text: DONE } as const;
    w.model.delayMs = 200;
    line.send(answer);
    await line.until('answer');
    line.ws.terminate();
    const back = await p.line(id);
    open.push(back);
    back.send({ t: 'start', round, heard: q.turnId, typed: true });
    await back.until('round');
    const real = w.db.run;
    w.db.run = async (x) => (await wait(100), real(x));
    try {
      back.send(answer);
      await back.until('asked', (m) => m.at === 2);
      await back.until('listen');
    } finally {
      w.db.run = real;
    }
    expect((await answers(id)).map((a) => a.text)).toEqual([DONE]);
  });
});

describe('the line itself', () => {
  it('moves to the newest connection', async () => {
    const { p, id, line } = await begin();
    const second = await p.copy().line(id);
    open.push(second);
    expect((await line.gone()).code).toBe(4409);
    expect(second.closed).toBeNull();
  });

  it('refuses strangers and other sites, and signs out the previous device when signing in elsewhere', async () => {
    const { p, id, line } = await begin();
    const at = `ws://${await w.address()}/api/v1/voice?interview=${id}`;
    await expect(LineClient.open(at, { origin: SITE })).rejects.toThrow('refused 401');
    await expect(LineClient.open(at.replace('/api/', '/%61pi/'), { origin: SITE })).rejects.toThrow('refused 401');
    await expect(LineClient.open(at, { origin: 'https://evil.example', cookie: p.cookie })).rejects.toThrow('refused 403');
    await expect(LineClient.open(at, { cookie: p.cookie })).rejects.toThrow('refused 403');
    const other = w.person();
    await other.signIn(people[0]!.phone);
    // The active voice socket on the previous device is closed immediately.
    expect((await line.gone()).code).toBe(4403);
    // The new device can connect directly without device approval; the old session is refused.
    await expect(p.line(id)).rejects.toThrow('refused 401');
    const next = await other.line(id);
    next.close();
    await next.gone();
    // Sign the fixture person back in so later tests in this file stay authenticated.
    expect((await p.signIn(people[0]!.phone)).status).toBe(200);
  });

  it('hangs up on nonsense and on floods', async () => {
    const { p, id, line } = await begin();
    line.ws.send('{"t":"start","round":"nowhere"}');
    expect((await line.gone()).code).toBe(4400);
    const next = await p.line(id);
    open.push(next);
    for (let i = 0; i < 1_000; i++) next.ws.send(Buffer.alloc(4_000));
    expect((await next.gone()).code).toBe(4400);
    const chatty = await p.line(id);
    open.push(chatty);
    for (let i = 0; i < 400; i++) chatty.send({ t: 'ping' });
    expect((await chatty.gone()).code).toBe(4400);
  });

  it('ends the call when the student is paused', async () => {
    const { line } = await begin();
    await owner.post(`/teach/students/${people[0]!.id}/pause`);
    expect((await line.gone()).code).toBe(4403);
    await owner.post(`/teach/students/${people[0]!.id}/resume`);
  });

  it('turns speech into words for practice', async () => {
    const p = people[0]!.person;
    const line = await LineClient.open(`ws://${await w.address()}/api/v1/voice/dictate`, { cookie: p.cookie, origin: SITE });
    open.push(line);
    const got = line.got as unknown as Array<{ t: string; text?: string; done?: boolean }>;
    w.speech.heard.push('It floats because of upthrust.');
    line.utter();
    for (let i = 0; i < 100 && !got.some((m) => m.done); i++) await wait(10);
    expect(got.filter((m) => m.t === 'words' && !m.done).length).toBeGreaterThan(0);
    expect(got.at(-1)).toEqual({ t: 'words', text: 'It floats because of upthrust.', done: true });
  });

  it('lets one person hold only a few lines, and leaves the rest for the others', async () => {
    const at = `ws://${await w.address()}/api/v1/voice/dictate`;
    const dial = async (p: Person) => {
      const line = await LineClient.open(at, { cookie: p.cookie, origin: SITE });
      open.push(line);
      return line;
    };
    const more = await makeInstitute(w, boss, { name: 'Greedy Academy', students: 1 });
    const [greedy, other] = [more.students[0]!.person, people[0]!.person];
    const lines: LineClient[] = [];
    for (let i = 0; i < 9; i++) lines.push(await dial(greedy));
    for (let i = 0; i < 100 && !lines[8]!.closed; i++) await wait(10);
    expect(lines.map((l) => l.closed?.code ?? null)).toEqual([...Array<null>(8).fill(null), 4429]);
    expect((await dial(other)).closed).toBeNull();
    // Hanging up makes room again.
    lines[0]!.ws.close();
    await wait(50);
    const again = await dial(greedy);
    await wait(50);
    expect(again.closed).toBeNull();
  });
});

describe('a restart', () => {
  it.each(['a connection that nobody has used yet', 'a page that lost its network'])('does not wait for %s', async (what) => {
    const own = await makeWorld();
    const { students } = await makeInstitute(own, await own.admin(), { name: 'Quick Academy' });
    const p = students[0]!.person;
    const [host, port] = (await own.address()).split(':');
    const spare = what.startsWith('a connection') ? connect(Number(port), host) : null;
    const { id, plan } = (await p.post('/interviews', { kind: 'drill' })).body.interview;
    const line = await p.line(id);
    line.send({ t: 'start', round: plan.rounds[0].round });
    const q = await line.until('asked');
    await line.until('listen');
    own.speech.heard.push('The earth turns 360 degrees');
    line.send({ t: 'voice', on: true });
    line.speak();
    await line.until('hear');
    // It hears nothing any more, so it cannot answer a goodbye either.
    if (!spare) line.ws.pause();
    const from = Date.now();
    await own.app.close();
    expect(Date.now() - from).toBeLessThan(2_500);
    const kept = await own.db.one<{ half: object }>(sql`select half from interview_rounds where interview_id = ${id}`);
    expect(kept!.half).toMatchObject({ question: q.turnId, text: 'The earth turns 360 degrees' });
    line.ws.terminate();
    spare?.destroy();
    await own.close();
  }, 30_000);

  it('waits until the last words of everyone who is talking are saved', async () => {
    const own = await makeWorld();
    const { students } = await makeInstitute(own, await own.admin(), { name: 'Restart Academy' });
    const p = students[0]!.person;
    const { id, plan } = (await p.post('/interviews', { kind: 'drill' })).body.interview;
    const line = await p.line(id);
    line.send({ t: 'start', round: plan.rounds[0].round });
    const q = await line.until('asked');
    await line.until('listen');
    own.speech.hearMs = 300;
    own.speech.heard.push('The earth turns 360 degrees');
    line.send({ t: 'voice', on: true });
    line.speak();
    await line.until('hear');
    await own.app.close();
    const kept = await own.db.one<{ half: object }>(sql`select half from interview_rounds where interview_id = ${id}`);
    expect(kept!.half).toMatchObject({ question: q.turnId, text: 'The earth turns 360 degrees' });
    await own.close();
  }, 30_000);
});
