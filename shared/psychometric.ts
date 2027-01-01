/**
 * Maritime Psychometric Prep: 16PF-style Maritime Personality Profile & Situational Judgement Test (SJT).
 * Built for sponsorship screening patterns used by SIMS/ESM (16PF), Anglo-Eastern, GEIMS, MSC, and Fleet Management.
 * Coaching tool only — gives honest trait profiles, consistency & impression-management checks rather than fake pass/fail gates.
 */

export type TraitId =
  | 'stability'
  | 'rule'
  | 'team'
  | 'safety'
  | 'resilience'
  | 'discipline'
  | 'self_reliance'
  | 'adaptability';

export interface TraitMeta {
  id: TraitId;
  name: string;
  short: string;
  shipboard: string;
  highTip: string;
  lowTip: string;
}

export const MARITIME_TRAITS: readonly TraitMeta[] = [
  {
    id: 'stability',
    name: 'Emotional Stability',
    short: 'Composure',
    shipboard: 'Staying calm under heavy weather, alarm drills, and long months away from family.',
    highTip: 'Steady under pressure. Make sure calm composure never looks like indifference during emergencies.',
    lowTip: 'Work on structured breathing and separating personal frustration from watchkeeping duties.',
  },
  {
    id: 'rule',
    name: 'Rule-Consciousness',
    short: 'SOP Discipline',
    shipboard: 'Following SOLAS, MARPOL, COLREGs, and checklists even when tired or rushed.',
    highTip: 'Strong procedural reliability — the #1 signal shipping companies check in 16PF profiles.',
    lowTip: 'Maritime safety relies on zero shortcuts. Practice valuing checklists even on routine jobs.',
  },
  {
    id: 'team',
    name: 'Crew Cohesion',
    short: 'Teamwork',
    shipboard: 'Living and working closely with a 20-person multicultural crew for 6–9 months.',
    highTip: 'Builds trust quickly on board. Keep healthy personal boundaries when off watch.',
    lowTip: 'Practice active listening and patience; isolated lone-wolf habits strain shipboard life.',
  },
  {
    id: 'safety',
    name: 'Safety Vigilance',
    short: 'Speak-Up',
    shipboard: 'Stopping unsafe acts, checking permits, and reporting near-misses without hiding errors.',
    highTip: 'Strong safety culture mindset — exactly what Anglo-Eastern, MSC, and SIMS screen for.',
    lowTip: 'On a ship, staying silent to avoid awkwardness can cost lives. Practice respectful stop-work habits.',
  },
  {
    id: 'resilience',
    name: 'Stress & Fatigue Resilience',
    short: 'Grit',
    shipboard: 'Handling 4-on/8-off watches, port turnarounds, rolling seas, and limited internet.',
    highTip: 'Well-suited to the rhythm of sea service. Still guard sleep hygiene and ask for relief when fatigued.',
    lowTip: 'Build daily stamina routines now — sleep discipline, physical fitness, and coping without constant connectivity.',
  },
  {
    id: 'discipline',
    name: 'Hierarchy & Respect',
    short: 'Command',
    shipboard: 'Respecting the Master and senior officers while communicating facts clearly.',
    highTip: 'Fits shipboard command structure smoothly while keeping communication professional.',
    lowTip: 'Ships run on clear authority. Practice accepting corrective feedback without taking it personally.',
  },
  {
    id: 'self_reliance',
    name: 'Self-Reliance & Ownership',
    short: 'Ownership',
    shipboard: 'Owning mistakes immediately and completing cadet tasks without constant chasing.',
    highTip: 'Takes initiative and owns outcomes — officers trust self-driven cadets on bridge and engine watches.',
    lowTip: 'Focus on double-checking your own work and owning errors upfront instead of making excuses.',
  },
  {
    id: 'adaptability',
    name: 'Openness & Adaptability',
    short: 'Adaptability',
    shipboard: 'Adjusting to changing port schedules, different ship types, and new nationalities.',
    highTip: 'Flexible across vessels and crews. Pair adaptability with steady routine for rest hours.',
    lowTip: 'Sea schedules change constantly. Practice staying constructive when shore leave or plans shift.',
  },
];

export interface PfQuestion {
  id: string;
  text: string;
  trait?: TraitId;
  /** True when Strongly Agree indicates LOWER trait score (reverse-scored). */
  reverse?: boolean;
  /** Paired item id to measure answer consistency (same direction if pairSame=true, opposite if false). */
  pairWith?: string;
  pairSame?: boolean;
  /** Social-desirability ("faking-good") item — extreme agreement across several flags over-polishing. */
  desirability?: boolean;
}

/** 48 statements: 5 per trait (40) + 4 consistency cross-checks + 4 social-desirability items. */
export const PF_QUESTIONS: readonly PfQuestion[] = [
  // Emotional Stability (5)
  { id: 'pf01', trait: 'stability', text: 'When a sudden problem occurs under time pressure, I stay calm and focus on the next step.' },
  { id: 'pf02', trait: 'stability', reverse: true, text: 'Harsh criticism from a senior usually upsets me for the rest of the day.' },
  { id: 'pf03', trait: 'stability', text: 'I can separate a bad personal mood from the quality of work I deliver.' },
  { id: 'pf04', trait: 'stability', reverse: true, text: 'When several tasks pile up at once, I feel overwhelmed and freeze.' },
  { id: 'pf05', trait: 'stability', text: 'Being away from home and close friends for long stretches does not shake my focus.' },

  // Rule-Consciousness (5)
  { id: 'pf06', trait: 'rule', text: 'I prefer following a written checklist step by step even when I have done the task many times.' },
  { id: 'pf07', trait: 'rule', reverse: true, text: 'If a shortcut saves twenty minutes and seems safe enough, I usually take it.' },
  { id: 'pf08', trait: 'rule', text: 'Recording accurate measurements in a logbook matters even if nobody checks it that day.' },
  { id: 'pf09', trait: 'rule', reverse: true, text: 'Strict standard operating procedures slow down people who already know what they are doing.' },
  { id: 'pf10', trait: 'rule', text: 'When I spot a missing sign-off or incomplete paperwork, I pause to get it corrected first.' },

  // Crew Cohesion / Teamwork (5)
  { id: 'pf11', trait: 'team', text: 'I adjust easily to living and eating alongside people from very different backgrounds.' },
  { id: 'pf12', trait: 'team', reverse: true, text: 'Small annoying habits of roommates quickly push me into arguments.' },
  { id: 'pf13', trait: 'team', text: 'If a teammate is falling behind on a shared job, I step in without waiting to be asked.' },
  { id: 'pf14', trait: 'team', reverse: true, text: 'I work much better alone and feel drained whenever I have to coordinate with a team.' },
  { id: 'pf15', trait: 'team', text: 'During disagreements, I listen to the other side before defending my own view.' },

  // Safety Vigilance (5)
  { id: 'pf16', trait: 'safety', text: 'I would respectfully speak up if I saw someone skip a safety harness or helmet, even if they were senior.' },
  { id: 'pf17', trait: 'safety', reverse: true, text: 'Reporting a minor near-miss where nobody got hurt only creates unnecessary trouble.' },
  { id: 'pf18', trait: 'safety', text: 'Before starting unfamiliar equipment work, I verify hazards and protective gear myself.' },
  { id: 'pf19', trait: 'safety', reverse: true, text: 'When everyone else seems fine with a risky procedure, I prefer not to be the only one questioning it.' },
  { id: 'pf20', trait: 'safety', text: 'I treat every routine safety drill with the same seriousness as a real incident.' },

  // Stress & Fatigue Resilience (5)
  { id: 'pf21', trait: 'resilience', text: 'I can maintain concentration during repetitive night duties without drifting off.' },
  { id: 'pf22', trait: 'resilience', reverse: true, text: 'Going several days without fast internet or social media makes me restless and irritable.' },
  { id: 'pf23', trait: 'resilience', text: 'Physical fatigue rarely stops me from finishing an assigned responsibility properly.' },
  { id: 'pf24', trait: 'resilience', reverse: true, text: 'Unexpected extra hours of work make me lose motivation quickly.' },
  { id: 'pf25', trait: 'resilience', text: 'I bounce back quickly after a tiring week by keeping a steady sleep and fitness routine.' },

  // Hierarchy & Discipline (5)
  { id: 'pf26', trait: 'discipline', text: 'I respect clear chain-of-command authority even when I personally would have chosen another method.' },
  { id: 'pf27', trait: 'discipline', reverse: true, text: 'I dislike being told exactly how to wear my uniform, keep my cabin, or schedule my day.' },
  { id: 'pf28', trait: 'discipline', text: 'When an officer corrects me, I listen first and ask clarifying questions respectfully.' },
  { id: 'pf29', trait: 'discipline', reverse: true, text: 'If I think an instruction is minor or tedious, I sometimes postpone it without informing my supervisor.' },
  { id: 'pf30', trait: 'discipline', text: 'Being punctual for every muster, handover, and class is a personal standard for me.' },

  // Self-Reliance & Ownership (5)
  { id: 'pf31', trait: 'self_reliance', text: 'If I make a mistake on a task, I inform my supervisor right away rather than hoping it goes unnoticed.' },
  { id: 'pf32', trait: 'self_reliance', reverse: true, text: 'When a group project fails, it is usually because other members did not do their share.' },
  { id: 'pf33', trait: 'self_reliance', text: 'I double-check my calculations and tools without needing someone standing over my shoulder.' },
  { id: 'pf34', trait: 'self_reliance', reverse: true, text: 'I wait for detailed reminders before starting routine maintenance or study tasks.' },
  { id: 'pf35', trait: 'self_reliance', text: 'I actively seek feedback on my weak areas so I can fix them before the next evaluation.' },

  // Openness & Adaptability (5)
  { id: 'pf36', trait: 'adaptability', text: 'When plans change at the last minute, I adapt without complaining.' },
  { id: 'pf37', trait: 'adaptability', reverse: true, text: 'I feel uncomfortable working with people whose accent, food, or customs differ from mine.' },
  { id: 'pf38', trait: 'adaptability', text: 'I enjoy learning hands-on mechanical or technical skills even if they feel difficult at first.' },
  { id: 'pf39', trait: 'adaptability', reverse: true, text: 'Once I have settled into a comfortable schedule, sudden changes throw me off for days.' },
  { id: 'pf40', trait: 'adaptability', text: 'I stay curious and take notes whenever an experienced officer explains a new operation.' },

  // Consistency cross-checks (4) — mirror earlier traits to catch contradictions or random clicking
  { id: 'pf41', trait: 'rule', pairWith: 'pf06', pairSame: true, text: 'Even on familiar procedures, using a written checklist prevents avoidable errors.' },
  { id: 'pf42', trait: 'stability', pairWith: 'pf01', pairSame: false, reverse: true, text: 'Under tight deadlines, I often panic and lose track of what to do next.' },
  { id: 'pf43', trait: 'safety', pairWith: 'pf16', pairSame: true, text: 'Speaking up politely about an unsafe act is my duty regardless of rank.' },
  { id: 'pf44', trait: 'self_reliance', pairWith: 'pf31', pairSame: false, reverse: true, text: 'If I make a small error nobody saw, I prefer fixing it quietly without telling my supervisor.' },

  // Social-Desirability / Impression Management checks (4) — realistic humans disagree with absolutes
  { id: 'pf45', desirability: true, text: 'I have never felt irritated, impatient, or frustrated with anyone in my entire life.' },
  { id: 'pf46', desirability: true, text: 'I have never made even a small mistake or arrived a single minute late to anything.' },
  { id: 'pf47', desirability: true, text: 'I always enjoy every single chore and never once feel tired or bored.' },
  { id: 'pf48', desirability: true, text: 'I have never had a moment of self-doubt or nervousness before an important exam.' },
];

export interface SjtOption {
  id: 'a' | 'b' | 'c' | 'd';
  text: string;
  points: 0 | 1 | 2 | 3;
  feedback: string;
}

export interface SjtScenario {
  id: string;
  category: string;
  title: string;
  situation: string;
  options: [SjtOption, SjtOption, SjtOption, SjtOption];
}

export const SJT_SCENARIOS: readonly SjtScenario[] = [
  {
    id: 'sjt01',
    category: 'Safety & Speak-Up',
    title: 'Enclosed Space Entry Shortcut',
    situation: 'During tank inspection prep, an experienced bosun says the ballast tank was ventilated overnight and tells you to climb down quickly with him without waiting ten minutes for the gas meter check.',
    options: [
      { id: 'a', text: 'Politely refuse to enter and remind him that the Enclosed Space Entry Permit requires an atmospheric oxygen and gas check first, informing the Chief Officer if needed.', points: 3, feedback: 'Best response. Enclosed spaces are one of the leading fatal hazards at sea; Stop Work Authority applies to every rank including cadets.' },
      { id: 'b', text: 'Ask him to go down first while you stand by the hatch and watch.', points: 0, feedback: 'Unsafe. Watching someone enter an untested enclosed space puts both of you in mortal danger.' },
      { id: 'c', text: 'Wait five minutes and then enter without disturbing the Chief Officer so you do not offend the bosun.', points: 0, feedback: 'Unsafe. Avoiding awkwardness never justifies bypassing atmospheric testing.' },
      { id: 'd', text: 'Say you forgot your flashlight and walk away without telling anyone.', points: 1, feedback: 'Protects yourself momentarily, but leaves the bosun at risk of entering an unsafe space.' },
    ],
  },
  {
    id: 'sjt02',
    category: 'Integrity & Ownership',
    title: 'Wrong Sounding Entered in Log',
    situation: 'After finishing morning tank soundings, you realize you misread the tape on Fresh Water Tank #2 by 40 cm and already wrote the wrong figure in the deck log.',
    options: [
      { id: 'a', text: 'Erase the number carefully or use correction fluid so the log looks neat.', points: 0, feedback: 'Unacceptable. Official ship logs must never be erased or tampered with.' },
      { id: 'b', text: 'Leave it as it is and enter the right sounding tomorrow morning.', points: 0, feedback: 'Unacceptable. Inaccurate tank data can affect stability and water planning.' },
      { id: 'c', text: 'Inform the Chief Officer immediately, re-verify the sounding, and strike a single neat line through the wrong entry with your initials as per logbook procedure.', points: 3, feedback: 'Best response. Transparent single-line correction and prompt reporting build officer trust.' },
      { id: 'd', text: 'Correct it yourself with a single line without mentioning it to the officer.', points: 2, feedback: 'Follows log correction format, but failing to inform the officer about a 40 cm discrepancy misses operational awareness.' },
    ],
  },
  {
    id: 'sjt03',
    category: 'Watchkeeping & Fatigue',
    title: 'Drowsiness on the 0000-0400 Bridge Watch',
    situation: 'At 0230 hours on an open-ocean bridge watch, you are lookout and feel dangerously sleepy after a heavy cargo day in port.',
    options: [
      { id: 'a', text: 'Sit in a corner of the bridge wing for five minutes hoping the breeze keeps you awake.', points: 0, feedback: 'Unsafe. Sitting down in the dark while fatigued almost guarantees falling asleep on watch.' },
      { id: 'b', text: 'Stay quiet and force yourself to keep your eyes open until 0400.', points: 1, feedback: 'Risky. Microsleeps compromise lookout safety and leave the OOW unaware.' },
      { id: 'c', text: 'Stand up, stay actively moving, splash cold water, and honestly alert the Officer of the Watch that you are fatigued so they can monitor alertness or arrange relief.', points: 3, feedback: 'Best response. Honest communication with the OOW keeps the bridge safe under STCW watchkeeping principles.' },
      { id: 'd', text: 'Go down to the mess room for coffee without telling the OOW.', points: 0, feedback: 'Unacceptable. Leaving your bridge post without permission is a serious watchkeeping breach.' },
    ],
  },
  {
    id: 'sjt04',
    category: 'Crew Cohesion',
    title: 'Homesick & Withdrawn Co-Cadet',
    situation: 'Your fellow cadet has been quiet for a week, skipping meals, and snapped angrily at a rating in the mess room today after hearing bad news from home.',
    options: [
      { id: 'a', text: 'Ignore it because everyone has to toughen up at sea on their own.', points: 0, feedback: 'Poor teamwork. Isolation at sea can quickly escalate into serious mental-health or safety risks.' },
      { id: 'b', text: 'Talk to him privately after work, listen calmly without lecturing, and encourage him to speak with the Chief Officer or Master if he needs a call home or support.', points: 3, feedback: 'Best response. Empathetic peer support plus escalating gently to senior welfare channels when needed.' },
      { id: 'c', text: 'Tell the whole crew in the recreation room so they give him space.', points: 0, feedback: 'Breaches privacy and will embarrass him further.' },
      { id: 'd', text: 'Report him formally for shouting at the rating without speaking to him first.', points: 1, feedback: 'Overly rigid first move; check on his wellbeing while also reminding him respectfully about mess-room conduct.' },
    ],
  },
  {
    id: 'sjt05',
    category: 'Environment & MARPOL',
    title: 'Hydraulic Oil Leak on Deck',
    situation: 'While greasing mooring winches near the ship side, you notice a steady hydraulic oil drip forming a small puddle near an open deck scupper while in port.',
    options: [
      { id: 'a', text: 'Wash it away quickly with a seawater hose before the Port State inspector walks past.', points: 0, feedback: 'Illegal and severe MARPOL violation. Washing oil overboard causes marine pollution and criminal penalties.' },
      { id: 'b', text: 'Immediately plug the scupper, place sawdust/absorbent pads from the SOPEP locker around the drip, stop the winch operation, and report it to the Duty Officer.', points: 3, feedback: 'Best response. Follows SOPEP containment first and alerts the officer before any oil reaches the water.' },
      { id: 'c', text: 'Finish greasing the remaining winches first and then mention it at tea break.', points: 0, feedback: 'Too slow — an open scupper in port can lead to an immediate oil sheen in the harbour.' },
      { id: 'd', text: 'Put a rag over the drip and wait to see if it stops.', points: 1, feedback: 'Insufficient containment and fails to plug the scupper or report the defect.' },
    ],
  },
  {
    id: 'sjt06',
    category: 'Chain of Command',
    title: 'Conflicting Instructions on Deck',
    situation: 'The Chief Officer assigned you to check lifeboat battery chargers before noon. Ten minutes later, the Third Officer asks you to come immediately to help sort charts on the bridge.',
    options: [
      { id: 'a', text: 'Politely inform the Third Officer about the Chief Officer’s noon deadline and ask whether he would like to coordinate priority with the Chief Officer.', points: 3, feedback: 'Best response. Respectful, transparent, and lets the officers resolve priority cleanly.' },
      { id: 'b', text: 'Drop the lifeboat check immediately without telling the Chief Officer.', points: 1, feedback: 'Leaves a safety-critical task unfinished without the Chief Officer knowing.' },
      { id: 'c', text: 'Tell the Third Officer you do not take orders from him because the Chief Officer is senior.', points: 0, feedback: 'Disrespectful and damages bridge working relationships.' },
      { id: 'd', text: 'Try rushing both tasks halfway so neither officer complains.', points: 1, feedback: 'Rushing LSA checks creates safety gaps.' },
    ],
  },
  {
    id: 'sjt07',
    category: 'Multicultural Living',
    title: 'Language Barrier During Mooring',
    situation: 'During an arriving mooring station, a rating from another nationality misunderstands your instruction to slack the spring line and begins heaving instead.',
    options: [
      { id: 'a', text: 'Shout louder and repeat the same fast English sentence.', points: 1, feedback: 'Shouting creates panic and rarely fixes a language misunderstanding.' },
      { id: 'b', text: 'Immediately signal STOP clearly using standard SMCP words and clear hand signals, stay clear of snap-back zones, and alert the officer in charge of the station.', points: 3, feedback: 'Best response. Standard Marine Communication Phrases + hand signals + snap-back awareness prevent mooring accidents.' },
      { id: 'c', text: 'Grab the moving mooring rope with your hands to stop it.', points: 0, feedback: 'Extremely dangerous — never touch a rope under tension.' },
      { id: 'd', text: 'Assume he knows better and step back without alerting the officer.', points: 0, feedback: 'Unsafe. Unintended heaving can part a line or damage deck fittings.' },
    ],
  },
  {
    id: 'sjt08',
    category: 'Discipline & Conduct',
    title: 'Peer Breaking Shore-Leave Curfew',
    situation: 'In a foreign port, another cadet invites you to stay out two hours past the ship’s posted all-aboard time, claiming sailing has been delayed anyway.',
    options: [
      { id: 'a', text: 'Agree because you heard a stevedore mention a delay.', points: 0, feedback: 'Unacceptable. Rumours are never official; missing sailing is a career-ending offence.' },
      { id: 'b', text: 'Return on board before the posted all-aboard time and encourage your colleague to return with you unless the Duty Officer officially confirms a revised time.', points: 3, feedback: 'Best response. Upholds personal discipline and only trusts official shipboard notices.' },
      { id: 'c', text: 'Stay out one extra hour as a compromise.', points: 0, feedback: 'Still violates the posted notice and risks being left behind.' },
      { id: 'd', text: 'Return on time yourself but say nothing to your colleague even though he thinks sailing is delayed.', points: 2, feedback: 'Good personal discipline, though warning a teammate once is better crew spirit.' },
    ],
  },
  {
    id: 'sjt09',
    category: 'Learning & Humility',
    title: 'Unfamiliar Task in Engine Room / Deck',
    situation: 'An officer asks you to isolate a valve line you have never operated before and walks away assuming you know the system.',
    options: [
      { id: 'a', text: 'Guess which valve looks right so you do not appear slow.', points: 0, feedback: 'Dangerous. Guessing on shipboard piping or electrical systems causes floods, burns, or blackout.' },
      { id: 'b', text: 'Stop, trace the pipeline diagram, and call the officer back or ask a qualified engineer/officer to verify before touching any valve.', points: 3, feedback: 'Best response. Checking diagrams and asking for verification shows maturity, not weakness.' },
      { id: 'c', text: 'Ask another junior cadet to guess with you.', points: 1, feedback: 'Two guesses do not equal verification.' },
      { id: 'd', text: 'Do nothing and wait until the end of the shift to say you could not find it.', points: 1, feedback: 'Delays operations unnecessarily when a quick question resolves it.' },
    ],
  },
  {
    id: 'sjt10',
    category: 'Emergency Composure',
    title: 'Fire Alarm During Rest Hours',
    situation: 'The general emergency fire alarm rings while you are half-asleep in your cabin and unsure if it is a scheduled drill or a real fire.',
    options: [
      { id: 'a', text: 'Check your phone messages first to see if anyone says it is just a drill.', points: 0, feedback: 'Unsafe delay. Every alarm is treated as real until announced otherwise.' },
      { id: 'b', text: 'Immediately put on coveralls, safety shoes, and lifejacket/helmet as per your Muster List duty, check your corridor safely, and proceed swiftly to your muster station.', points: 3, feedback: 'Best response. Muscle memory and full PPE response save lives in real emergencies.' },
      { id: 'c', text: 'Run straight to muster in flip-flops and T-shirt to be the fastest.', points: 1, feedback: 'Speed matters, but arriving without protective footwear/clothing makes you a liability.' },
      { id: 'd', text: 'Wait two minutes to hear if a PA announcement cancels it.', points: 0, feedback: 'Never wait out an emergency alarm.' },
    ],
  },
  {
    id: 'sjt11',
    category: 'Pressure & Fairness',
    title: 'Unfair Blame During Inspection Prep',
    situation: 'Before a vetting inspection, a stressed Second Officer blames you in front of others for a messy paint locker that the previous shift actually left untidy.',
    options: [
      { id: 'a', text: 'Argue back loudly in front of the ratings to clear your name immediately.', points: 0, feedback: 'Escalates tension right before an inspection and looks unprofessional.' },
      { id: 'b', text: 'Acknowledge calmly, get the locker cleaned quickly so the ship is ready for vetting, and later clarify the facts privately and respectfully if needed.', points: 3, feedback: 'Best response. Puts ship readiness first, maintains composure, and handles clarification privately.' },
      { id: 'c', text: 'Clean it slowly and mutter complaints to the ratings.', points: 1, feedback: 'Passive-aggressive behaviour erodes crew morale.' },
      { id: 'd', text: 'Refuse to touch it until the previous shift is called down.', points: 0, feedback: 'Unhelpful under time pressure; teamwork comes before ego.' },
    ],
  },
  {
    id: 'sjt12',
    category: 'Safety & Alcohol Policy',
    title: 'Suspicion of Intoxication Before Watch',
    situation: 'Ten minutes before a port watch handover, you strongly smell alcohol on a crew member about to take crane-control duty.',
    options: [
      { id: 'a', text: 'Say nothing because you do not want to ruin a colleague’s career.', points: 0, feedback: 'Unacceptable. Zero-tolerance drug and alcohol policies exist to prevent fatal cargo and navigation accidents.' },
      { id: 'b', text: 'Quietly and immediately report your concern to the Duty Officer or Master before crane operations proceed.', points: 3, feedback: 'Best response. Discreet, immediate escalation protects everyone on deck and upholds STCW / company zero-tolerance rules.' },
      { id: 'c', text: 'Offer him strong coffee and let him take over the controls.', points: 0, feedback: 'Coffee does not restore sober judgement or reaction speed.' },
      { id: 'd', text: 'Confront him aggressively on the open deck in front of stevedores.', points: 1, feedback: 'Right instinct to intervene, but escalation to the Duty Officer is safer and properly documented.' },
    ],
  },
];

export interface TraitScore {
  id: TraitId;
  name: string;
  short: string;
  percent: number;
  sten: number;
  band: 'strong' | 'balanced' | 'develop';
  tip: string;
}

export interface PfResult {
  overall: number;
  consistency: number;
  desirabilityScore: number;
  desirabilityFlag: boolean;
  traits: TraitScore[];
  strengths: string[];
  watchOuts: string[];
  summary: string;
}

export function score16pf(answers: Record<string, number>): PfResult {
  const sums = new Map<TraitId, { sum: number; count: number }>();
  for (const t of MARITIME_TRAITS) sums.set(t.id, { sum: 0, count: 0 });

  for (const q of PF_QUESTIONS) {
    if (!q.trait) continue;
    const raw = answers[q.id];
    if (typeof raw !== 'number' || raw < 1 || raw > 5) continue;
    const val = q.reverse ? 6 - raw : raw;
    const bucket = sums.get(q.trait)!;
    bucket.sum += val;
    bucket.count += 1;
  }

  const traits: TraitScore[] = MARITIME_TRAITS.map((t) => {
    const b = sums.get(t.id)!;
    const avg = b.count ? b.sum / b.count : 3;
    const percent = Math.round(((avg - 1) / 4) * 100);
    const sten = Math.max(1, Math.min(10, Math.round(1 + (percent / 100) * 9)));
    const band: TraitScore['band'] = percent >= 72 ? 'strong' : percent >= 50 ? 'balanced' : 'develop';
    return {
      id: t.id,
      name: t.name,
      short: t.short,
      percent,
      sten,
      band,
      tip: band === 'develop' ? t.lowTip : t.highTip,
    };
  });

  // Consistency check across the 4 paired items
  let pairDiffSum = 0;
  let pairCount = 0;
  for (const q of PF_QUESTIONS) {
    if (!q.pairWith) continue;
    const a = answers[q.id];
    const b = answers[q.pairWith];
    if (typeof a !== 'number' || typeof b !== 'number') continue;
    const alignedA = q.pairSame ? a : 6 - a;
    pairDiffSum += Math.abs(alignedA - b);
    pairCount += 1;
  }
  const consistency = pairCount > 0 ? Math.max(0, Math.round(100 - (pairDiffSum / (pairCount * 4)) * 100)) : 100;

  // Social-desirability check (items pf45-pf48)
  const desItems = PF_QUESTIONS.filter((q) => q.desirability);
  let desHigh = 0;
  let desSum = 0;
  let desN = 0;
  for (const q of desItems) {
    const v = answers[q.id];
    if (typeof v !== 'number') continue;
    desSum += v;
    desN += 1;
    if (v >= 4) desHigh += 1;
  }
  const desirabilityScore = desN > 0 ? Math.round(((desSum / desN - 1) / 4) * 100) : 0;
  const desirabilityFlag = desHigh >= 3 || desirabilityScore >= 75;

  const overall = Math.round(traits.reduce((acc, t) => acc + t.percent, 0) / traits.length);
  const sorted = [...traits].sort((a, b) => b.percent - a.percent);
  const strengths = sorted.slice(0, 3).map((t) => `${t.name} (${t.percent}%)`);
  const watchOuts = sorted.filter((t) => t.percent < 65).slice(-3).map((t) => `${t.name} (${t.percent}%)`);

  const notes: string[] = [];
  if (desirabilityFlag) {
    notes.push('Impression-management alert: you strongly agreed with unrealistic "never make a mistake / never feel frustrated" statements. Real 16PF tests (SIMS/ESM & Anglo-Eastern) flag this as faking-good — answer honestly rather than trying to look perfect.');
  }
  if (consistency < 70) {
    notes.push(`Answer consistency was ${consistency}%. Some paired statements contradicted each other — slow down and read reverse-worded statements carefully.`);
  }
  if (!desirabilityFlag && consistency >= 70) {
    notes.push(`Authentic, consistent profile (${consistency}% consistency). Strongest maritime alignment in ${sorted[0]!.name} and ${sorted[1]!.name}.`);
  }
  if (watchOuts.length) {
    notes.push(`Focus area before company screening: ${watchOuts.join(', ')}.`);
  }

  return {
    overall,
    consistency,
    desirabilityScore,
    desirabilityFlag,
    traits,
    strengths,
    watchOuts,
    summary: notes.join(' '),
  };
}

export interface SjtBreakdownItem {
  id: string;
  title: string;
  category: string;
  chosen: SjtOption['id'] | null;
  best: SjtOption['id'];
  points: number;
  feedback: string;
}

export interface SjtResult {
  overall: number;
  points: number;
  maxPoints: number;
  bestCount: number;
  unsafeCount: number;
  items: SjtBreakdownItem[];
  summary: string;
}

export function scoreSjt(answers: Record<string, string>): SjtResult {
  let points = 0;
  let bestCount = 0;
  let unsafeCount = 0;
  const maxPoints = SJT_SCENARIOS.length * 3;
  const items: SjtBreakdownItem[] = SJT_SCENARIOS.map((s) => {
    const chosenId = (answers[s.id] as SjtOption['id'] | undefined) ?? null;
    const chosenOpt = s.options.find((o) => o.id === chosenId) ?? null;
    const bestOpt = s.options.find((o) => o.points === 3)!;
    const pts = chosenOpt ? chosenOpt.points : 0;
    points += pts;
    if (pts === 3) bestCount += 1;
    if (chosenOpt && pts === 0) unsafeCount += 1;
    return {
      id: s.id,
      title: s.title,
      category: s.category,
      chosen: chosenId,
      best: bestOpt.id,
      points: pts,
      feedback: chosenOpt ? chosenOpt.feedback : `Best choice (${bestOpt.id.toUpperCase()}): ${bestOpt.feedback}`,
    };
  });
  const overall = Math.round((points / maxPoints) * 100);
  const summary =
    unsafeCount > 0
      ? `Scored ${overall}% (${bestCount}/${SJT_SCENARIOS.length} best judgements), with ${unsafeCount} unsafe response${unsafeCount === 1 ? '' : 's'} flagged. Review the safety and chain-of-command rationales below before your sponsorship interview.`
      : overall >= 80
        ? `Strong shipboard judgement at ${overall}% (${bestCount}/${SJT_SCENARIOS.length} best choices) with zero unsafe decisions.`
        : `Scored ${overall}% (${bestCount}/${SJT_SCENARIOS.length} best choices) with zero unsafe decisions. Review the scenarios where a stronger proactive step was available.`;
  return { overall, points, maxPoints, bestCount, unsafeCount, items, summary };
}
