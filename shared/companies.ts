/**
 * Company rooms: practice in the manner of one company's selection.
 *
 * NERV has nothing to do with any of these companies. What a room says about a
 * company comes from its own pages, with the date it was read; what candidates
 * report is marked as that; everything else is our own guess and says so. All
 * of it is in docs/research/companies.md. Intakes change every season, so a
 * room always sends the student to the company's current notice.
 */

import type { PanelStyle } from './learning.js';
import type { Area } from './rounds.js';
import { topicId } from './topicId.js';

/** Where a statement comes from. */
export type Basis = 'official' | 'reported' | 'ours';

export interface Fact {
  text: string;
  basis: Basis;
}

export interface Company {
  id: string;
  name: string;
  /** For sentences: "What do you know about ...?" */
  short: string;
  /** What a candidate should know before going in. */
  facts: readonly Fact[];
  /** The steps of the selection, in order. */
  stages: readonly Fact[];
  /** What the interview is like. */
  interview: readonly Fact[];
  /** Questions from each area, ten in all. */
  mix: Record<Area, number>;
  /** Topics that come up here more than elsewhere. */
  topics: readonly string[];
  style: PanelStyle;
  /** One sentence for the interviewers. */
  manner: string;
  /** Where to look for the current notice. */
  site: string;
  /** How much is known about its interviews. */
  known: 'some' | 'little';
}

const T = (area: Area, ...names: string[]) => names.map((n) => topicId(area, n));
const o = (text: string): Fact => ({ text, basis: 'official' });
const r = (text: string): Fact => ({ text, basis: 'reported' });
const g = (text: string): Fact => ({ text, basis: 'ours' });

/** When the companies' pages were read. */
export const COMPANIES_CHECKED = '2027-01-02';

export const COMPANIES: readonly Company[] = [
  {
    id: 'anglo-eastern', name: 'Anglo-Eastern Ship Management', short: 'Anglo-Eastern', site: 'angloeastern.com', known: 'some', style: 'standard',
    facts: [
      o('A ship manager from Hong Kong, founded in 1974. It runs ships for their owners.'),
      o('It says it has more than 700 ships in full technical management and about 39,000 seafarers.'),
      o('Bulk carriers, oil and chemical tankers, container ships, gas carriers, car carriers and more.'),
      o('Its own academy, AEMA, is at Karjat near Mumbai.'),
      o('It says it wants people with the courage to do what is right.'),
    ],
    stages: [o('Application with marks, age and medical requirements'), o('Written and psychometric tests, IMU-CET where the course needs it'), o('Panel interview, in formal dress and with original marksheets'), o('Medical examination, then the merit list')],
    interview: [
      o('A panel. Deck candidates have written an essay of about 300 words on the day.'),
      r('Why the merchant navy, where you see yourself in five and ten years, whether you applied elsewhere, and the career path after DNS.'),
      r('Family, hobbies and daily routine, with cross-questions.'),
      r('Why ships float, Archimedes, tides, how a pressure cooker works. Easy sums on averages, time and work, heights and distances.'),
      r('Reports differ from relaxed to rude. One candidate spoke of about an hour and a half in all.'),
    ],
    mix: { technical: 4, core: 2, hr: 4 },
    topics: [...T('technical', 'buoyancy and floating', 'laws of motion and gravity', 'quick maths', 'heat and boiling'), ...T('core', 'departments and ranks on board'), ...T('hr', 'why the merchant navy', 'hobbies and interests', 'long-term commitment', 'knowledge of the company', 'family and home')],
    manner: 'Cross-question what they say about themselves: ask for the detail behind a hobby, a habit or a plan.',
  },
  {
    id: 'synergy', name: 'Synergy Marine Group', short: 'Synergy', site: 'synergymarinegroup.com', known: 'little', style: 'strict',
    facts: [
      o('A ship manager with its head office in Singapore and 31 offices in 15 countries.'),
      o('Bulk carriers, tankers, gas carriers, offshore and special ships.'),
      o('Its values: integrity, safety, transparency, empathy, empowerment, respect.'),
    ],
    stages: [o('Online test at a centre: 200 questions in 180 minutes, half on physics, chemistry and maths, half on English and aptitude, 0.25 off for a wrong answer'), o('IMU-CET must be qualified for the interview and the final selection'), o('Personal interview. An NCC certificate gets special consideration'), o('Medical examination')],
    interview: [
      r('Superintendents and captains ask about basic science, how you speak and how well you concentrate.'),
      r('Why the merchant navy, what you know about Synergy, lights and shapes of ships.'),
      r('An old list also has a question about family income. We never ask that. If you are asked, a short, polite answer is enough.'),
    ],
    mix: { technical: 4, core: 3, hr: 3 },
    topics: [...T('technical', 'buoyancy and floating', 'electricity', 'pressure and fluids'), ...T('core', 'basic ship language', 'ship types and cargo', 'an unsafe instruction from a senior'), ...T('hr', 'why the merchant navy', 'knowledge of the company', 'discipline and authority')],
    manner: 'Keep up the pace: when an answer is loose, ask for the exact reason at once.',
  },
  {
    id: 'msc', name: 'MSC Crewing Services', short: 'MSC', site: 'mscshipmanagement.com', known: 'some', style: 'standard',
    facts: [
      o('MSC is a container shipping line. MSC Crewing Services finds and trains crews in India for its own ships, not for other owners.'),
      o('A valid passport is required for all its pre-sea courses.'),
    ],
    stages: [o('Online test at home with a camera: one and a half hours of English, maths, physics, chemistry and general knowledge'), o('Interview in person, in the city chosen when registering'), o('IMU-CET with a good rank'), o('Medical and eyesight test, and a psychometric test')],
    interview: [
      r('Education, reasons for the merchant navy and for DNS, strengths and weaknesses, why the company should choose you.'),
      r('Buoyancy, Archimedes, Newton and some chemistry. Geography and general knowledge.'),
      o('A false statement leads to disqualification.'),
    ],
    mix: { technical: 3, core: 3, hr: 4 },
    topics: [...T('technical', 'buoyancy and floating', 'laws of motion and gravity', 'corrosion and everyday chemistry'), ...T('core', 'seas, straits and canals', 'ship types and cargo', 'shipping today'), ...T('hr', 'strengths and weaknesses', 'why the merchant navy', 'the chosen department', 'knowledge of the company')],
    manner: 'Be friendly, but come back to anything that sounds learned by heart.',
  },
  {
    id: 'great-eastern', name: 'The Great Eastern Shipping Company', short: 'Great Eastern', site: 'greatship.com', known: 'some', style: 'strict',
    facts: [
      o('An Indian ship owner. Its first voyage was in 1948, with the SS Fort Elice, under Vasant J. Sheth.'),
      o('It owns its ships, so it is not a manager for others.'),
      o('Its own institute, GEIMS, is at Lonavala.'),
    ],
    stages: [o('Online test: English, logic, physics, chemistry, maths and a psychometric part'), o('Personal interview in Mumbai or Lonavala'), o('Medical examination by the company doctor'), o('Merit list from school marks, test, interview and medical')],
    interview: [
      r('How keen you are on a life at sea and what you know about it, how you speak, teamwork, basic technical sense.'),
      r('Why the merchant navy, why the deck department, what a deck officer does, why Great Eastern, leadership.'),
      r('Some candidates found the interviewer harsh.'),
    ],
    mix: { technical: 2, core: 3, hr: 5 },
    topics: [...T('core', 'departments and ranks on board', 'ship types and cargo', 'shipping today'), ...T('technical', 'mechanical aptitude', 'buoyancy and floating'), ...T('hr', 'why the merchant navy', 'the chosen department', 'months away from home', 'teamwork with different people', 'strengths and weaknesses', 'knowledge of the company')],
    manner: 'Test how serious they are: ask what they gave up for this, and what they did to find out about the life.',
  },
  {
    id: 'bsm', name: 'Bernhard Schulte Shipmanagement', short: 'BSM', site: 'bs-shipmanagement.com', known: 'some', style: 'standard',
    facts: [
      o('A ship manager and part of the Schulte Group, a family business founded in 1883.'),
      o('It says it runs more than 700 ships with about 40,000 seafarers and six maritime training centres.'),
      o('Container ships, tankers, gas carriers, bulk carriers, offshore and cruise ships.'),
      o('One of its training centres is at Kochi.'),
    ],
    stages: [o('The company looks at English, reasoning, resilience and readiness for the profession'), r('A first round through a partner institute, then the company interview'), g('IMU-CET and the medical examination, as for every sponsor')],
    interview: [
      r('Floating, Archimedes and Bernoulli are almost certain. Then Newton, Ohm, Kirchhoff and the metacentre.'),
      r('Many quick questions on canals, straits, oceans, ports and capitals.'),
      r('Family, relatives at sea, a gap year, the most stressful moment, problems of a cadet, working in a mixed crew.'),
      r('Short sums, such as a seesaw or the fuel for a voyage.'),
    ],
    mix: { technical: 4, core: 3, hr: 3 },
    topics: [...T('technical', 'buoyancy and floating', 'pressure and fluids', 'forces, moments and stability', 'electricity', 'quick maths'), ...T('core', 'seas, straits and canals', 'the coast and ports of India', 'shipping today', 'bridge equipment'), ...T('hr', 'family and home', 'strengths and weaknesses', 'why the merchant navy', 'knowledge of the company')],
    manner: 'Ask for the reasoning behind every fact: why does it float, why is that route shorter.',
  },
  {
    id: 'fleet', name: 'Fleet Management Limited', short: 'Fleet Management', site: 'fleetship.com', known: 'some', style: 'standard',
    facts: [
      o('A ship manager with a history of about thirty years. It belongs to the Caravel Group of Hong Kong.'),
      o('Its page speaks of more than 600 ships in one place and more than 650 in another.'),
      o('Chemical tankers, gas carriers, bulk carriers and container ships.'),
      o('For DNS it asked for 70 percent in physics, chemistry and maths, and 70 percent in English, in the intake of January 2027.'),
    ],
    stages: [o('Online test'), o('Interview'), o('Psychometric test'), o('Checks on speech, eyesight, height and weight')],
    interview: [
      r('Yourself, your family, hobbies, why the merchant navy and why this company.'),
      r('Newton, specific and latent heat, temperature scales, magnetism, probability.'),
      r('Straits such as the Bosphorus. ECDIS, AIS, VDR. What a cadet does on board. Commitment to safety.'),
    ],
    mix: { technical: 3, core: 4, hr: 3 },
    topics: [...T('technical', 'laws of motion and gravity', 'heat and boiling', 'quick maths'), ...T('core', 'bridge equipment', 'seas, straits and canals', 'departments and ranks on board', 'an unsafe instruction from a senior'), ...T('hr', 'family and home', 'hobbies and interests', 'knowledge of the company')],
    manner: 'Look for a safe way of thinking in every answer, also in those that are not about safety.',
  },
  {
    id: 'esm', name: 'Executive Ship Management (SIMS)', short: 'Executive Ship Management', site: 'samundra.com', known: 'little', style: 'standard',
    facts: [
      o('A ship manager with its head office in Singapore.'),
      o('Its institute, SIMS, trains cadets at Lonavala. It has trained since 2002.'),
      o('It says it is known for excellence, for new ideas, and trusted for honesty.'),
    ],
    stages: [o('Online test with a part on written English'), o('A personality questionnaire, 16PF. Answer it honestly: there is nothing to learn for it'), o('Interview by a teacher of SIMS and a superintendent of the company'), o('Medical examination, and IMU-CET for DNS and B.Tech')],
    interview: [o('The interviewers write a report on schooling, aptitude, attitude and family background.'), g('We found no report by a candidate. The questions are our choice, following that list.')],
    mix: { technical: 3, core: 2, hr: 5 },
    topics: [...T('technical', 'mechanical aptitude', 'buoyancy and floating', 'spoken English and clear explanation'), ...T('core', 'owning a mistake', 'ship types and cargo'), ...T('hr', 'school, marks and subjects', 'family and home', 'discipline and authority', 'teamwork with different people', 'knowledge of the company')],
    manner: 'Ask calmly and go into detail about school, home and how they deal with people.',
  },
  {
    id: 'torm', name: 'TORM', short: 'TORM', site: 'torm.com', known: 'little', style: 'standard',
    facts: [
      o('A Danish shipping company, founded in 1889. It owns and runs its own tankers.'),
      o('Product tankers: they carry petrol, diesel, jet fuel and chemicals. Its page says around 80 to 90 ships.'),
      o('About 3,600 seafarers, and an office in India.'),
    ],
    stages: [g('A test, an interview, IMU-CET and a medical examination are usual. The current notice decides.')],
    interview: [r('What you know about the work on tankers.'), g('We found no list of its questions. The rest of the mix is ours.')],
    mix: { technical: 3, core: 4, hr: 3 },
    topics: [...T('core', 'ship types and cargo', 'enclosed space safety', 'fire on board', 'protecting the sea'), ...T('technical', 'pressure and fluids', 'heat and boiling'), ...T('hr', 'knowledge of the company', 'discipline and authority', 'why the merchant navy')],
    manner: 'Come back to safety with dangerous cargo wherever it fits.',
  },
  {
    id: 'pil', name: 'Pacific International Lines', short: 'PIL', site: 'pilship.com', known: 'little', style: 'standard',
    facts: [o('A container shipping line, founded in Singapore in 1967.'), o('Around 100 container ships.'), o('Its mission: driving connectivity.')],
    stages: [g('A test, an interview, IMU-CET and a medical examination are usual. The current notice decides.')],
    interview: [g('We found no report of its interviews. The mix is ours and fits a container line.')],
    mix: { technical: 3, core: 4, hr: 3 },
    topics: [...T('core', 'ship types and cargo', 'seas, straits and canals', 'departments and ranks on board'), ...T('technical', 'quick maths', 'buoyancy and floating'), ...T('hr', 'teamwork with different people', 'months away from home', 'knowledge of the company')],
    manner: 'Be interested in how they would manage many ports, short stays and a mixed crew.',
  },
  {
    id: 'goodwood', name: 'Goodwood Ship Management', short: 'Goodwood', site: 'goodwoodship.com.sg', known: 'little', style: 'standard',
    facts: [
      o('An independent ship manager headquartered in Singapore, founded in 2008.'),
      o('Manages a diversified fleet of VLCCs, Suezmax and Aframax crude tankers, product and chemical tankers, LPG carriers, bulk carriers and container ships.'),
      o('Operates in India through Goodwood Marine Services in Mumbai, which also runs a training centre.'),
    ],
    stages: [g('Application screening, written or online assessment, panel interview, IMU-CET where required, and a medical examination. Check the current notice on their careers page.')],
    interview: [g('We found no public list of its interview questions. The mix is ours and reflects a tanker-heavy third-party ship manager.')],
    mix: { technical: 3, core: 4, hr: 3 },
    topics: [...T('core', 'ship types and cargo', 'enclosed space safety', 'fire on board', 'protecting the sea'), ...T('technical', 'buoyancy and floating', 'pressure and fluids', 'heat and boiling'), ...T('hr', 'knowledge of the company', 'why the merchant navy', 'discipline and authority')],
    manner: 'Probe tanker safety awareness and whether they understand life on an independently managed fleet.',
  },
  {
    id: 'imec', name: "IMEC (International Maritime Employers' Council)", short: 'IMEC', site: 'imec.org.uk', known: 'some', style: 'standard',
    facts: [
      o("The International Maritime Employers' Council is an international maritime employers' organisation established over 50 years ago, with offices in the United Kingdom and Manila."),
      o('It does not own ships itself; it runs Cadet Training Programmes in India, the Philippines and South Africa on behalf of its member shipping companies.'),
      o('Its India Cadet Training Programme launched in 2023 for deck and engine cadets in partnership with approved maritime institutes.'),
    ],
    stages: [
      o('Application and academic screening through partner maritime institutes'),
      o('Selection interviews with representatives from participating IMEC member companies'),
      g('IMU-CET qualification and a DG Shipping medical examination, as required for the course'),
    ],
    interview: [
      r('Understanding of how the IMEC cadet pool works and willingness to sail with any participating member company.'),
      g('No full public question list is available. The rest of the mix is ours, focusing on adaptability and multinational crews.'),
    ],
    mix: { technical: 3, core: 3, hr: 4 },
    topics: [...T('technical', 'buoyancy and floating', 'laws of motion and gravity', 'spoken English and clear explanation'), ...T('core', 'departments and ranks on board', 'the main conventions', 'an unsafe instruction from a senior'), ...T('hr', 'knowledge of the company', 'teamwork with different people', 'why the merchant navy', 'months away from home')],
    manner: 'Check whether they understand what an employers council is and how well they adapt to working with different international shipowners.',
  },
  {
    id: 'maersk', name: 'A.P. Moller - Maersk', short: 'Maersk', site: 'maersk.com', known: 'some', style: 'standard',
    facts: [
      o('A Danish global container shipping and integrated logistics company, founded in 1904 and headquartered in Copenhagen.'),
      o('Operates a fleet of more than 700 owned and chartered container vessels worldwide.'),
      o('Partners with Indian maritime institutes including AMET University in Chennai and Cochin Shipyard METI in Kochi for cadet training, with strong initiatives for diversity at sea.'),
    ],
    stages: [
      o('Online application and academic eligibility screening through Maersk Careers or partner institutes'),
      r('Aptitude and psychometric assessments, followed by technical and HR interviews'),
      g('IMU-CET where required and a medical examination before joining'),
    ],
    interview: [
      r('Values, safety mindset, teamwork in a multinational crew, and why Maersk and container shipping.'),
      r('Core physics, ship stability basics, navigation or engine fundamentals, and real-world situational judgement.'),
    ],
    mix: { technical: 3, core: 3, hr: 4 },
    topics: [...T('technical', 'buoyancy and floating', 'forces, moments and stability', 'quick maths'), ...T('core', 'ship types and cargo', 'seas, straits and canals', 'shipping today', 'protecting the sea'), ...T('hr', 'knowledge of the company', 'teamwork with different people', 'discipline and authority', 'long-term commitment')],
    manner: 'Ask behaviour-based questions about values, inclusion and speaking up on safety, and expect structured answers.',
  },
  {
    id: 'mol', name: 'Mitsui O.S.K. Lines', short: 'MOL', site: 'mol.co.jp', known: 'some', style: 'strict',
    facts: [
      o('A major Japanese shipping company founded in 1884, headquartered in Tokyo.'),
      o('Operates a diverse global fleet of roughly 800 to 900 vessels including dry bulk carriers, LNG carriers, oil and chemical tankers, and car carriers.'),
      o('Recruits and manages Indian officers and cadets through its wholly owned subsidiary MOL Maritime India, established in 2004, partnering with institutes such as TMI and TS Rahaman.'),
    ],
    stages: [
      r('Academic screening (often 70 percent in Class 12 PCM and strong English marks) and IMU-CET rank'),
      r('Written or online test and psychometric assessment'),
      r('Technical and HR panel interview with MOL Maritime India'),
      g('DG Shipping medical examination before pre-sea admission'),
    ],
    interview: [
      r('Basic physics, ship types in the MOL fleet, safety discipline, and clear spoken English.'),
      r('Why MOL, readiness for strict onboard procedures, and long-term career plans.'),
    ],
    mix: { technical: 4, core: 3, hr: 3 },
    topics: [...T('technical', 'buoyancy and floating', 'pressure and fluids', 'heat and boiling', 'laws of motion and gravity'), ...T('core', 'ship types and cargo', 'the main conventions', 'enclosed space safety', 'seas, straits and canals'), ...T('hr', 'knowledge of the company', 'discipline and authority', 'long-term commitment')],
    manner: 'Hold them to disciplined, precise explanations and check respect for procedures and continuous improvement.',
  },
  {
    id: 'sci', name: 'Shipping Corporation of India', short: 'SCI', site: 'shipindia.com', known: 'some', style: 'standard',
    facts: [
      o('India’s premier public sector shipping company, founded on 2 October 1961 and headquartered in Mumbai.'),
      o('A Navratna Public Sector Undertaking operating roughly 55 to 60 vessels across crude and product tankers, VLCCs, LNG and LPG gas carriers, bulk carriers, liner and offshore support ships.'),
      o('Runs its own Maritime Training Institute (MTI) at Powai in Mumbai for DNS and other pre-sea training.'),
    ],
    stages: [
      o('Eligibility check (Class 12 PCM at least 60 percent and English at least 50 percent for DNS) and valid IMU-CET rank'),
      o('Direct application through SCI official notices, with no third-party agents'),
      g('Document verification, interview or merit selection, and medical examination as stated in the current notice'),
    ],
    interview: [
      r('Knowledge of Indian shipping, coastal ports, the difference between the merchant navy and the Indian Navy, and SCI’s fleet.'),
      r('Class 12 physics and maths fundamentals, shipboard ranks and duties, and motivation for a sea career.'),
    ],
    mix: { technical: 3, core: 4, hr: 3 },
    topics: [...T('technical', 'buoyancy and floating', 'laws of motion and gravity', 'electricity'), ...T('core', 'the coast and ports of India', 'merchant navy and Indian Navy', 'departments and ranks on board', 'shipping today'), ...T('hr', 'knowledge of the company', 'why the merchant navy', 'school, marks and subjects')],
    manner: 'Expect solid awareness of Indian maritime geography, public-sector discipline and honest fundamentals.',
  },
  {
    id: 'scorpio', name: 'Scorpio Tankers (Scorpio Marine Management)', short: 'Scorpio', site: 'scorpiotankers.com', known: 'some', style: 'strict',
    facts: [
      o('Scorpio Tankers was founded in 2009 and is headquartered in Monaco, operating a modern fleet of over 100 product tankers (LR2, MR and Handymax).'),
      o('Scorpio Marine Management handles technical and crew management, with a major Indian office in Powai, Mumbai.'),
      o('It runs a direct, merit-based recruitment policy with zero hiring fees and recruits cadets through its portal and partner institutes.'),
    ],
    stages: [
      o('Direct online application through the official Scorpio careers portal or partner institute drives'),
      r('Written or online aptitude and technical screening, followed by a panel interview'),
      g('IMU-CET qualification and medical examination as required by the course'),
    ],
    interview: [
      r('Tanker operations awareness, fire and enclosed space safety, and Class 12 science fundamentals.'),
      r('Why tankers, handling strict safety rules, and readiness for long contracts.'),
    ],
    mix: { technical: 3, core: 4, hr: 3 },
    topics: [...T('technical', 'pressure and fluids', 'heat and boiling', 'corrosion and everyday chemistry'), ...T('core', 'ship types and cargo', 'fire on board', 'enclosed space safety', 'protecting the sea'), ...T('hr', 'knowledge of the company', 'discipline and authority', 'pressure and failure')],
    manner: 'Be sharp on tanker hazards, pollution rules and zero-shortcut safety discipline.',
  },
  {
    id: 'seven-islands', name: 'Seven Islands Shipping', short: 'Seven Islands', site: 'sishipping.com', known: 'some', style: 'standard',
    facts: [
      o('An Indian private-sector shipping company founded in 2002 by Capt. Thomas W. Pinto and headquartered in Mumbai.'),
      o('Owns and operates a fleet of around 25 to 30 Indian-flagged crude oil tankers, product carriers and LPG gas carriers.'),
      o('Trains sponsored DNS and GME cadets through its own Seven Islands Maritime Training Institute (SIMTI) near Khopoli, Maharashtra.'),
    ],
    stages: [
      r('Eligibility screening (typically 70 percent in Class 12 PCM and 60 percent in English for DNS) and valid IMU-CET rank'),
      r('Online entrance test and psychometric assessment'),
      r('Personal interview and DG Shipping medical examination'),
    ],
    interview: [
      r('Why Seven Islands and Indian-flagged tankers, personal background, and readiness for life at sea.'),
      r('Basic physics, buoyancy, fire and tanker safety, and knowledge of Indian ports.'),
    ],
    mix: { technical: 3, core: 3, hr: 4 },
    topics: [...T('technical', 'buoyancy and floating', 'pressure and fluids', 'mechanical aptitude'), ...T('core', 'ship types and cargo', 'the coast and ports of India', 'fire on board'), ...T('hr', 'knowledge of the company', 'family and home', 'why the merchant navy', 'months away from home')],
    manner: 'Balance technical basics with personal resilience and genuine interest in sailing on Indian-owned tankers.',
  },
  {
    id: 'vgroup', name: 'V.Group (V.Ships)', short: 'V.Group', site: 'vgrouplimited.com', known: 'some', style: 'standard',
    facts: [
      o('One of the world’s largest ship managers, founded in 1984 and headquartered in London, operating its main ship management brand V.Ships.'),
      o('Manages a global fleet of well over 1,000 vessels across tankers, bulk carriers, container ships, gas carriers, offshore and passenger ships, with over 44,000 seafarers.'),
      o('Runs the V.Ships Global Cadet Programme and recruits deck, engine and ETO cadets in India, including with partner academies.'),
    ],
    stages: [
      o('Application and academic screening through V.Ships or partner maritime academies'),
      r('Ability tests (such as APRO) and psychometric assessment'),
      r('Personal interview, IMU-CET qualification where required, and medical examination'),
    ],
    interview: [
      r('Clear communication, safety attitude, teamwork in a multinational crew, and knowledge of ship management.'),
      r('Fundamentals of physics, stability, watchkeeping and ship types across a mixed fleet.'),
    ],
    mix: { technical: 3, core: 3, hr: 4 },
    topics: [...T('technical', 'buoyancy and floating', 'forces, moments and stability', 'spoken English and clear explanation'), ...T('core', 'departments and ranks on board', 'ship types and cargo', 'an unsafe instruction from a senior'), ...T('hr', 'knowledge of the company', 'teamwork with different people', 'strengths and weaknesses', 'why the merchant navy')],
    manner: 'Evaluate global readiness, clear communication and whether they take ownership of safety and learning.',
  },
  {
    id: 'wallem', name: 'Wallem Group', short: 'Wallem', site: 'wallem.com', known: 'little', style: 'standard',
    facts: [
      o('A global maritime services and third-party ship management group founded in 1903 by Haakon J. Wallem, with its historic base in Hong Kong and operations across 19 countries.'),
      o('Manages over 100 vessels across diverse ship types with a pool of more than 6,000 seafarers.'),
      o('Maintains a corporate office in Mumbai and sponsors Indian DNS and GME cadets in partnership with approved maritime institutes.'),
    ],
    stages: [
      r('Academic eligibility checks and company assessment test through partner institutes or Mumbai office'),
      r('Technical and HR interview, IMU-CET qualification and medical examination'),
    ],
    interview: [g('No detailed public question list is available. The mix is ours and fits a long-established third-party ship manager.')],
    mix: { technical: 3, core: 3, hr: 4 },
    topics: [...T('technical', 'buoyancy and floating', 'laws of motion and gravity', 'quick maths'), ...T('core', 'departments and ranks on board', 'owning a mistake', 'the main conventions'), ...T('hr', 'knowledge of the company', 'family and home', 'why the merchant navy', 'long-term commitment')],
    manner: 'Be calm and thorough, checking reliability, honesty about mistakes and steady long-term commitment.',
  },
  {
    id: 'xt-group', name: 'XT Group', short: 'XT Group', site: 'xtholdings.com', known: 'little', style: 'standard',
    facts: [
      o('A global shipping and holdings group headquartered in Haifa, Israel, rooted in the Ofer family shipping business founded in the 1950s and rebranded as XT Group in 2012.'),
      o('Operates a modern fleet of roughly 40 vessels, mainly container ships and bulk carriers.'),
      o('Recruits Indian seafarers and cadets through XT Ships Management India in Mumbai, with a focus on long-term retention.'),
    ],
    stages: [g('Application through the company or partner institutes, screening test, panel interview, IMU-CET where required, and medical examination.')],
    interview: [g('We found no public report of its interview questions. The mix is ours and fits an owner-operator of container ships and bulk carriers.')],
    mix: { technical: 3, core: 3, hr: 4 },
    topics: [...T('technical', 'buoyancy and floating', 'forces, moments and stability', 'electricity'), ...T('core', 'ship types and cargo', 'seas, straits and canals', 'watchkeeping and fatigue'), ...T('hr', 'knowledge of the company', 'long-term commitment', 'teamwork with different people', 'why the merchant navy')],
    manner: 'Look for loyalty, steadiness and genuine motivation to grow from cadet to senior officer within one fleet.',
  },
  {
    id: 'asp', name: 'ASP Ships Group', short: 'ASP Ships', site: 'aspships.com', known: 'little', style: 'standard',
    facts: [
      o('A global ship management and crew management group founded in 1964 and headquartered in Singapore.'),
      o('Manages a diverse range of vessels including bulk carriers, oil and chemical tankers, container ships, tugs and offshore or specialised ships.'),
      o('Operates an office in Andheri East, Mumbai, supporting crew management and cadet development.'),
    ],
    stages: [g('Screening of marks and eligibility, written or online test, personal interview, IMU-CET where required, and medical examination.')],
    interview: [g('We found no public list of its interview questions. The mix is ours and reflects a multi-sector ship manager.')],
    mix: { technical: 3, core: 4, hr: 3 },
    topics: [...T('technical', 'buoyancy and floating', 'mechanical aptitude', 'pressure and fluids'), ...T('core', 'ship types and cargo', 'fire on board', 'man overboard', 'departments and ranks on board'), ...T('hr', 'knowledge of the company', 'discipline and authority', 'teamwork with different people')],
    manner: 'Test practical common sense, emergency response basics and adaptability across different vessel types.',
  },
  {
    id: 'berge-bulk', name: 'Berge Bulk', short: 'Berge Bulk', site: 'bergebulk.com', known: 'some', style: 'standard',
    facts: [
      o('An independent dry bulk shipowner and operator founded in 2007 and headquartered in Singapore.'),
      o('Owns and operates a fleet of more than 100 dry bulk carriers totaling over 15 million deadweight tonnes, carrying iron ore, coal and other bulk cargoes.'),
      o('Runs a structured Cadet Progression Programme and recruits Indian cadets through authorised manning partners.'),
    ],
    stages: [
      o('Application through authorised manning representatives or partner institutes, with IMU-CET qualification'),
      r('Written aptitude and technical screening followed by a panel interview and medical examination'),
    ],
    interview: [
      r('Dry bulk ship knowledge, stability and cargo safety, basic physics and maritime geography.'),
      r('Motivation for a long career on bulk carriers and teamwork on long ocean voyages.'),
    ],
    mix: { technical: 3, core: 4, hr: 3 },
    topics: [...T('technical', 'buoyancy and floating', 'forces, moments and stability', 'corrosion and everyday chemistry'), ...T('core', 'ship types and cargo', 'seas, straits and canals', 'protecting the sea', 'watchkeeping and fatigue'), ...T('hr', 'knowledge of the company', 'months away from home', 'long-term commitment')],
    manner: 'Focus on dry bulk fundamentals, ocean voyages and environmental responsibility.',
  },
  {
    id: 'eastaway', name: 'Eastaway Ship Management', short: 'Eastaway', site: 'eastaway.com', known: 'little', style: 'standard',
    facts: [
      o('The dedicated shipowning and ship management arm of the X-Press Feeders Group, headquartered in Singapore.'),
      o('Manages more than 50 container feeder vessels ranging from roughly 700 TEU to 7,000 TEU, including new dual-fuel methanol-capable ships, within a wider group operating over 100 vessels.'),
      o('Holds a DG Shipping RPSL licence and operates an Indian office in Andheri East, Mumbai, running structured deck and engine cadet programmes.'),
    ],
    stages: [g('Application through Eastaway India or partner maritime institutes, written test, panel interview, IMU-CET and medical examination.')],
    interview: [g('No detailed public question list was found. The mix is ours and fits busy container feeder operations.')],
    mix: { technical: 3, core: 4, hr: 3 },
    topics: [...T('technical', 'buoyancy and floating', 'quick maths', 'forces, moments and stability'), ...T('core', 'ship types and cargo', 'seas, straits and canals', 'shipping today', 'watchkeeping and fatigue'), ...T('hr', 'knowledge of the company', 'teamwork with different people', 'pressure and failure')],
    manner: 'Check how they handle fast port turnarounds, tight schedules and fatigue without cutting safety corners.',
  },
  {
    id: 'eps', name: 'Eastern Pacific Shipping', short: 'EPS', site: 'epshipping.com.sg', known: 'some', style: 'strict',
    facts: [
      o('A major Singapore-headquartered ship management company founded in 1988.'),
      o('Manages a modern fleet of over 350 vessels totaling around 38 million deadweight tonnes across container ships, dry bulk carriers, tankers, dual-fuel gas carriers and vehicle carriers.'),
      o('Operates crewing offices in Mumbai and New Delhi and warns candidates never to pay any fee for recruitment or sponsorship.'),
    ],
    stages: [
      o('Direct application through official EPS channels or partner institutes, with zero recruitment fees'),
      r('Online aptitude and technical assessment, panel interview, IMU-CET where required, and medical examination'),
    ],
    interview: [
      r('Strong fundamentals in physics and ship stability, awareness of green fuels and modern shipboard technology, and safety culture.'),
      r('Personal discipline, why EPS, and readiness for a high-standard global fleet.'),
    ],
    mix: { technical: 4, core: 3, hr: 3 },
    topics: [...T('technical', 'buoyancy and floating', 'pressure and fluids', 'forces, moments and stability', 'laws of motion and gravity'), ...T('core', 'ship types and cargo', 'shipping today', 'protecting the sea', 'an unsafe instruction from a senior'), ...T('hr', 'knowledge of the company', 'discipline and authority', 'long-term commitment')],
    manner: 'Set a high bar on technical accuracy, green shipping awareness and uncompromising safety standards.',
  },
];

const BY_ID = new Map(COMPANIES.map((c) => [c.id, c]));
export const companyById = (id: string | null | undefined): Company | undefined => (id ? BY_ID.get(id) : undefined);

/** What the panel may hold an answer about the company against. */
export const companyKey = (c: Company): string => c.facts.filter((f) => f.basis === 'official').map((f) => f.text).join(' ');
