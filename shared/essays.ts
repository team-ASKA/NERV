/**
 * Anglo-Eastern / SIMS / Maritime Sponsorship 300-word Essay Prep.
 * Real sponsorship exams give ~20 minutes to write ~250-350 words clearly, honestly, and without templates.
 */

export type EssayCategory = 'motivation' | 'safety' | 'leadership' | 'life_at_sea' | 'industry';

export interface EssayPrompt {
  id: string;
  title: string;
  prompt: string;
  category: EssayCategory;
  companies: string[];
  targetMin: number;
  targetMax: number;
  minutes: number;
  hint: string;
}

export const ESSAY_PROMPTS: readonly EssayPrompt[] = [
  {
    id: 'ae-why-sea',
    title: 'Why I want to build a career in the Merchant Navy',
    prompt: 'Explain in around 300 words why you chose the Merchant Navy over shore-based engineering or corporate careers, and what you understand about the realities of life at sea.',
    category: 'motivation',
    companies: ['anglo-eastern', 'synergy', 'msc', 'fleet'],
    targetMin: 250,
    targetMax: 350,
    minutes: 20,
    hint: 'Avoid clichés like "free world travel". Mention responsibility, technical growth, structured hierarchy, and how you plan to handle months away from home.',
  },
  {
    id: 'ae-safety-vs-schedule',
    title: 'Safety vs Commercial Schedule on Board',
    prompt: 'A vessel is under pressure from charterers to finish cargo operations quickly, yet a safety checklist step is incomplete. Discuss how a responsible officer should balance commercial deadlines with safety.',
    category: 'safety',
    companies: ['anglo-eastern', 'great-eastern', 'torm', 'maersk'],
    targetMin: 250,
    targetMax: 350,
    minutes: 20,
    hint: 'Show clear priority for human life, vessel integrity, and environment (SOLAS/MARPOL), plus how transparent communication protects long-term commercial trust.',
  },
  {
    id: 'sims-multicultural-crew',
    title: 'Living and Working in a Multicultural Crew',
    prompt: 'Merchant ships bring together 20 to 25 seafarers of different nationalities, languages, and habits in a confined space for months. What personal qualities make someone a dependable shipmate?',
    category: 'life_at_sea',
    companies: ['esm', 'anglo-eastern', 'bsm', 'vgroup'],
    targetMin: 250,
    targetMax: 350,
    minutes: 20,
    hint: 'Give concrete habits: respect for shared spaces, patience across accents, avoiding cliques, and pitching in during busy port stays.',
  },
  {
    id: 'ae-homesickness',
    title: 'Coping with Isolation and Homesickness at Sea',
    prompt: 'Modern cadets often miss family milestones, festivals, and constant internet connectivity during a six-month contract. How will you stay mentally steady and productive?',
    category: 'life_at_sea',
    companies: ['anglo-eastern', 'msc', 'fleet', 'synergy'],
    targetMin: 250,
    targetMax: 350,
    minutes: 20,
    hint: 'Be honest that missing home is normal; explain practical routines (exercise, studying for CoC, shipboard hobbies, communicating with family).',
  },
  {
    id: 'ae-discipline-leadership',
    title: 'Discipline, Chain of Command, and Moral Courage',
    prompt: 'Shipping relies on strict discipline and respect for senior officers, yet modern safety culture also asks juniors to speak up. Explain how obedience and speaking up work together.',
    category: 'leadership',
    companies: ['anglo-eastern', 'esm', 'great-eastern', 'sci'],
    targetMin: 250,
    targetMax: 350,
    minutes: 20,
    hint: 'Distinguish routine execution (follow orders smartly) from immediate safety hazards (challenge respectfully with facts using Stop Work Authority).',
  },
  {
    id: 'geims-mistake-lesson',
    title: 'A Personal Failure or Mistake That Shaped Me',
    prompt: 'Describe a real mistake, setback, or failure you experienced in school, sport, or teamwork. What did you take responsibility for, and what habit did you change afterward?',
    category: 'leadership',
    companies: ['great-eastern', 'anglo-eastern', 'synergy'],
    targetMin: 250,
    targetMax: 350,
    minutes: 20,
    hint: 'Pick a real, grounded example — not a disguised brag. Evaluators look for honesty, self-awareness, and concrete change.',
  },
  {
    id: 'ind-green-shipping',
    title: 'Decarbonisation and the Future of Shipping',
    prompt: 'Global shipping carries over 80% of world trade and faces strict IMO targets to cut greenhouse gas emissions. What role do young deck and engine officers play in greener shipping?',
    category: 'industry',
    companies: ['maersk', 'mol', 'torm', 'eps', 'anglo-eastern'],
    targetMin: 250,
    targetMax: 350,
    minutes: 20,
    hint: 'Mention practical shipboard actions: voyage optimisation, hull/engine efficiency, MARPOL Annex VI compliance, and learning new fuels like LNG/methanol/ammonia.',
  },
  {
    id: 'ae-ai-automation',
    title: 'Technology and the Human Element at Sea',
    prompt: 'Bridge and engine rooms are more automated than ever with ECDIS, radar overlays, and unmanned machinery spaces. Why does seamanship and human judgement still matter?',
    category: 'industry',
    companies: ['anglo-eastern', 'synergy', 'bsm', 'scorpio'],
    targetMin: 250,
    targetMax: 350,
    minutes: 20,
    hint: 'Reference over-reliance on GPS/ECDIS, visual lookout, cross-checking instruments, and staying ready when automation fails.',
  },
  {
    id: 'safety-mental-health',
    title: 'Looking Out for Crew Wellbeing on Long Voyages',
    prompt: 'Fatigue and stress are recognised causes of maritime accidents. What can both junior cadets and senior officers do to keep morale and alertness healthy on board?',
    category: 'safety',
    companies: ['msc', 'vgroup', 'goodwood', 'anglo-eastern'],
    targetMin: 250,
    targetMax: 350,
    minutes: 20,
    hint: 'Cover STCW rest-hour honesty, recreation, checking in on quiet shipmates, and respectful communication across ranks.',
  },
  {
    id: 'mot-deck-vs-engine',
    title: 'The Role of a Cadet in the First Six Months on Board',
    prompt: 'You join your first vessel as a Deck or Engine Cadet knowing mostly classroom theory. What attitude and daily habits will help you earn the crew’s trust in your first contract?',
    category: 'motivation',
    companies: ['fleet', 'esm', 'pil', 'wallem'],
    targetMin: 250,
    targetMax: 350,
    minutes: 20,
    hint: 'Focus on humility, punctuality, carrying a notebook, respecting ratings’ hands-on knowledge, and treating safety drills seriously.',
  },
  {
    id: 'safety-zero-spill',
    title: 'Protecting the Oceans: Why MARPOL Matters Personally',
    prompt: 'Why should environmental protection be a personal ethic for every seafarer rather than just fear of Port State Control fines?',
    category: 'safety',
    companies: ['scorpio', 'torm', 'sci', 'mol'],
    targetMin: 250,
    targetMax: 350,
    minutes: 20,
    hint: 'Connect everyday shipboard choices (garbage segregation, oily water separator integrity, ballast water) to coastal communities and marine life.',
  },
  {
    id: 'lead-role-model',
    title: 'Qualities of a Good Captain or Chief Engineer',
    prompt: 'What separates a truly respected Master or Chief Engineer from someone who merely holds authority by rank?',
    category: 'leadership',
    companies: ['anglo-eastern', 'msc', 'synergy', 'maersk'],
    targetMin: 250,
    targetMax: 350,
    minutes: 20,
    hint: 'Balance technical competence, calmness in crisis, fairness in handling crew, and willingness to mentor juniors.',
  },
  {
    id: 'ind-india-maritime',
    title: 'India’s Growing Role in Global Seafaring',
    prompt: 'Indian seafarers are among the most sought-after officers worldwide. What strengths do Indian cadets bring, and what habits must we improve to stay globally competitive?',
    category: 'industry',
    companies: ['sci', 'seven-islands', 'great-eastern', 'synergy'],
    targetMin: 250,
    targetMax: 350,
    minutes: 20,
    hint: 'Be balanced: strong PCM/technical base and English fluency, alongside areas to strengthen like safety speak-up, concise communication, and physical fitness.',
  },
  {
    id: 'life-routine-discipline',
    title: 'How Daily Discipline Prepares You for Watchkeeping',
    prompt: 'Describe how your current daily routine (study, fitness, sleep, and teamwork) is preparing you for the demands of pre-sea training and shipboard watchkeeping.',
    category: 'life_at_sea',
    companies: ['esm', 'great-eastern', 'fleet', 'anglo-eastern'],
    targetMin: 250,
    targetMax: 350,
    minutes: 20,
    hint: 'Be specific and grounded rather than claiming perfection. Mention habits you already keep and one you are actively tightening.',
  },
  {
    id: 'mot-parents-decision',
    title: 'Convincing Family About a Career at Sea',
    prompt: 'Suppose a family member worries about safety, isolation, and irregular schedules in the Merchant Navy. How would you reassure them with facts and honesty?',
    category: 'motivation',
    companies: ['anglo-eastern', 'msc', 'bsm', 'imec'],
    targetMin: 250,
    targetMax: 350,
    minutes: 20,
    hint: 'Acknowledge their concerns respectfully; explain modern safety standards, structured leave rotations, satellite connectivity, and clear officer career progression.',
  },
];

export const essayPromptById = (id: string): EssayPrompt | undefined => ESSAY_PROMPTS.find((p) => p.id === id);

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export interface EssayBreakdown {
  structure: number;
  relevance: number;
  grammar: number;
  maturity: number;
}

export interface EssayFeedback {
  summary: string;
  strengths: string[];
  improvements: string[];
  rewriteTip: string;
}

const MARITIME_TERMS = /\b(ship|vessel|sea|crew|cadet|officer|captain|master|bridge|engine|watch|watchkeeping|safety|solas|marpol|colreg|stcw|checklist|drill|port|voyage|cargo|tanker|container|bulk|discipline|hierarchy|teamwork|fatigue|sponsorship|seafarer|maritime|sopep|ecdis|imo|environment|harbour|harbor)\b/gi;
const CLICHES = /\b(free world travel|high salary only|tax free money|dream since childhood|easy money|luxury life)\b/gi;

/** Deterministic rubric grader — used as fast fallback when LLM is unavailable and in offline tests. */
export function rubricGradeEssay(prompt: EssayPrompt, body: string, durationSec: number, pasted: boolean): {
  score: number;
  wordCount: number;
  breakdown: EssayBreakdown;
  feedback: EssayFeedback;
} {
  const wordCount = countWords(body);
  const paragraphs = body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const sentences = body.split(/[.!?]+/).map((s) => s.trim()).filter((s) => s.length > 4);
  const avgSentLen = sentences.length ? wordCount / sentences.length : wordCount;
  const maritimeHits = new Set((body.match(MARITIME_TERMS) ?? []).map((m) => m.toLowerCase())).size;
  const clicheHits = (body.match(CLICHES) ?? []).length;

  // Structure (1-10): paragraphs, intro/body/conclusion, word target
  let structure = 5;
  if (paragraphs.length >= 3 && paragraphs.length <= 5) structure += 2.5;
  else if (paragraphs.length === 2) structure += 1;
  if (wordCount >= prompt.targetMin && wordCount <= prompt.targetMax) structure += 2;
  else if (wordCount >= prompt.targetMin - 50 && wordCount <= prompt.targetMax + 60) structure += 1;
  else if (wordCount < 120) structure -= 2.5;
  structure = Math.max(1, Math.min(10, Math.round(structure)));

  // Maritime relevance (1-10)
  let relevance = 4 + Math.min(5, Math.round(maritimeHits * 0.7));
  const promptWords = prompt.title.toLowerCase().split(/\W+/).filter((w) => w.length > 4);
  const topicMatches = promptWords.filter((w) => body.toLowerCase().includes(w)).length;
  if (topicMatches >= 2) relevance += 1;
  if (wordCount < 100) relevance = Math.min(relevance, 4);
  relevance = Math.max(1, Math.min(10, relevance));

  // Grammar & clarity (1-10)
  let grammar = 6;
  if (avgSentLen >= 10 && avgSentLen <= 24) grammar += 2;
  else if (avgSentLen > 34 || avgSentLen < 6) grammar -= 1.5;
  const capStarts = sentences.filter((s) => /^[A-Z"']/.test(s)).length;
  if (sentences.length >= 4 && capStarts / sentences.length >= 0.85) grammar += 1;
  const repeatedSpaces = /\s{3,}|[a-z][.!?][A-Z]/.test(body);
  if (!repeatedSpaces && wordCount >= 180) grammar += 1;
  if (wordCount < 80) grammar = Math.min(grammar, 4);
  grammar = Math.max(1, Math.min(10, Math.round(grammar)));

  // Honesty & maturity (1-10)
  let maturity = 6;
  if (maritimeHits >= 4 && clicheHits === 0) maturity += 2;
  if (clicheHits > 0) maturity -= 2;
  if (/\b(for example|for instance|when i|during|habit|routine|responsibility|challenge)\b/i.test(body)) maturity += 1;
  if (pasted) maturity -= 2;
  if (wordCount < 120) maturity = Math.min(maturity, 4);
  maturity = Math.max(1, Math.min(10, Math.round(maturity)));

  const breakdown: EssayBreakdown = { structure, relevance, grammar, maturity };
  const score = Math.round(((structure + relevance + grammar + maturity) / 40) * 100);

  const strengths: string[] = [];
  const improvements: string[] = [];

  if (wordCount >= prompt.targetMin && wordCount <= prompt.targetMax) {
    strengths.push(`Hit the exact ${prompt.targetMin}-${prompt.targetMax} word target cleanly (${wordCount} words).`);
  } else if (wordCount < prompt.targetMin) {
    improvements.push(`Too brief at ${wordCount} words. Aim for ${prompt.targetMin}-${prompt.targetMax} words with one concrete example.`);
  } else {
    improvements.push(`Slightly long at ${wordCount} words. Trim repetition to stay inside ${prompt.targetMin}-${prompt.targetMax} words.`);
  }

  if (paragraphs.length >= 3) strengths.push(`Well-structured into ${paragraphs.length} clear paragraphs.`);
  else improvements.push('Break your essay into 3-4 clear paragraphs (opening stance, 1-2 grounded body paragraphs, concise conclusion).');

  if (maritimeHits >= 4) strengths.push('Uses grounded maritime context and shipboard realities.');
  else improvements.push('Connect your ideas more directly to real shipboard life, watchkeeping, safety checklists, or crew teamwork.');

  if (clicheHits > 0) improvements.push('Avoid clichés like "free travel" or "easy money" — sponsorship panels immediately discount them.');
  if (pasted) improvements.push('Paste event detected. Practice typing directly under the 20-minute timer as real CBT tests lock paste.');
  if (durationSec > 0 && durationSec < 90 && wordCount > 180) improvements.push('Completed unusually fast — make sure you draft in your own words without copying.');
  if (avgSentLen > 28) improvements.push('Some sentences run long. Shorter, crisp 14-20 word sentences read much better to maritime interviewers.');
  if (!strengths.length) strengths.push('Clear start on the topic — build depth with specific personal habits and shipboard examples.');
  if (!improvements.length) improvements.push('Strong draft. Before submitting in an actual exam, reserve 2 minutes at the end to proofread punctuation and verb tenses.');

  const summary =
    score >= 80
      ? 'Strong sponsorship-ready essay with clear structure, mature tone, and authentic maritime grounding.'
      : score >= 60
        ? 'Solid foundation. Tighten paragraph structure and add one concrete shipboard or personal example to stand out.'
        : 'Needs more depth and structure. Plan three quick bullet points first (opening, real example, takeaway) and aim for ~300 words.';

  const rewriteTip =
    paragraphs.length < 3
      ? 'Open with a direct 2-sentence thesis, follow with two focused body paragraphs backed by one real example each, and close with a calm 2-sentence takeaway.'
      : 'Tighten your opening sentence so it answers the prompt directly without generic filler like "In today\'s world...".';

  return { score, wordCount, breakdown, feedback: { summary, strengths, improvements, rewriteTip } };
}
