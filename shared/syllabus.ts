/**
 * What an interview can ask about: the courses, and the topics of each round
 * with the points a correct answer contains.
 *
 * It prepares students for company sponsorship and pre-sea selection
 * interviews. IMU CET itself is a computer-based test with no interview; its
 * syllabus is only the source of the fundamentals here.
 *
 * Like the rest of `shared/`: no dependencies, no Node, no DOM.
 */

import type { Area } from './rounds.js';

export type Department = 'deck' | 'engine' | 'electrical';

export interface Course {
  id: string;
  label: string;
  department: Department;
  /** Entered after a degree or diploma, so fundamentals go deeper. */
  graduate?: boolean;
}

export const COURSES: readonly Course[] = [
  { id: 'dns', label: 'DNS (Diploma in Nautical Science)', department: 'deck' },
  { id: 'bsc-nautical', label: 'B.Sc. Nautical Science', department: 'deck' },
  { id: 'btech-marine', label: 'B.Tech Marine Engineering', department: 'engine' },
  { id: 'gme', label: 'GME (Graduate Marine Engineering)', department: 'engine', graduate: true },
  { id: 'eto', label: 'ETO (Electro-Technical Officer)', department: 'electrical', graduate: true },
];

export function courseById(id: string | undefined): Course | undefined {
  return COURSES.find((c) => c.id === id);
}

/** One planned topic. The model chooses the wording; the facts are fixed here. */
export interface Topic {
  name: string;
  /** Example questions, to set the level. Not to be read out verbatim every time. */
  examples: string[];
  /** What a correct answer contains, so a wrong one is not waved through. */
  key?: string;
  /** Limits the topic to these departments. Absent means everyone. */
  departments?: Department[];
  /** Only for graduate entry courses. */
  graduate?: boolean;
}

/**
 * Topics per round. Key points are the marking scheme: the interviewer model is
 * told to judge against them rather than against its own recall.
 */
export const ROUND_TOPICS: Record<Area, readonly Topic[]> = {
  technical: [
    {
      name: 'buoyancy and floating',
      examples: ['A steel nail sinks. Why does a steel ship float?', 'Does a ship sit deeper in river water or in sea water, and why?'],
      key: 'A floating ship displaces water equal to its own weight; the hull encloses air, so its average density is below that of water. Fresh water is less dense (about 1000 against 1025 kilograms per cubic metre), so the ship sits deeper in fresh water.',
    },
    {
      name: 'electricity',
      examples: ['A 12 volt battery is connected across a 4 ohm resistor. What current flows, and what power is used?', 'What is the difference between a fuse and a circuit breaker?'],
      key: "Ohm's law: 3 amperes, 36 watts. A fuse melts once and is replaced; a breaker trips and can be reset. Fuses sit in series with the load.",
    },
    {
      name: 'forces, moments and stability',
      examples: ['Why is a heavy load placed low in a ship rather than high up?', 'Why is it easier to open a door from the handle than from near the hinge?'],
      key: 'A lower centre of gravity improves stability. Moment is force times perpendicular distance from the pivot.',
    },
    {
      name: 'speed, distance and simple calculation',
      examples: ['A ship makes 15 knots. How far does it travel in a full day?', 'What is a knot?'],
      key: 'A knot is one nautical mile per hour; a nautical mile is 1.852 kilometres. 15 knots for 24 hours is 360 nautical miles.',
    },
    {
      name: 'pressure and fluids',
      examples: ['How does a hydraulic jack lift a heavy load with a small push?', 'What happens to pressure as you go deeper in the sea?'],
      key: "Pascal's law: pressure applied to an enclosed fluid is transmitted equally, so a larger piston gives a larger force over a shorter distance. Water pressure rises by about one atmosphere for every ten metres of depth.",
    },
    {
      name: 'heat engines',
      examples: ['How does a diesel engine ignite its fuel without a spark plug?', 'Name the four strokes of a four stroke engine, in order.'],
      key: 'Compression heats the air enough to ignite the injected fuel. Suction, compression, power, exhaust.',
      departments: ['engine', 'electrical'],
    },
    {
      name: 'marine diesel engines',
      examples: ['Why do large ships use slow two stroke engines?', 'What does a turbocharger do?'],
      key: 'Two stroke completes a cycle in one crank revolution, four stroke in two. Large slow two strokes are efficient, burn heavy fuel and couple directly to the propeller. A turbocharger uses exhaust gas to compress intake air, so more fuel can be burned for more power.',
      departments: ['engine'],
      graduate: true,
    },
    {
      name: 'pumps and refrigeration',
      examples: ['How does a centrifugal pump work?', 'Name the four main parts of a refrigeration cycle, in order.'],
      key: 'The impeller gives the liquid velocity and the casing converts it to pressure. Compressor, condenser, expansion valve, evaporator.',
      departments: ['engine', 'electrical'],
      graduate: true,
    },
    {
      name: 'electrical machines and supply',
      examples: ['How does an induction motor work?', 'What must match before you put two alternators in parallel?', 'What does a megger measure?'],
      key: 'A rotating stator field induces current in the rotor, which turns slightly slower than the field: slip. To synchronise: voltage, frequency, phase angle and phase sequence. A megger measures insulation resistance.',
      departments: ['electrical'],
      graduate: true,
    },
    {
      name: 'motors, generators and transformers',
      examples: ['What is the difference between a motor and a generator?', 'Why does a transformer not work on direct current?'],
      key: 'A motor turns electrical energy into mechanical energy; a generator does the reverse. A transformer needs a changing magnetic flux, which steady direct current does not give.',
      departments: ['engine', 'electrical'],
    },
    {
      name: 'direction, angles and the globe',
      examples: ['What is the difference between latitude and longitude?', 'If you are heading east and turn 90 degrees to starboard, which way are you facing?'],
      key: 'Latitude is the angle north or south of the equator; longitude is the angle east or west of the Greenwich meridian. Starboard is right, so the new heading is south.',
      departments: ['deck'],
    },
    {
      name: 'corrosion and everyday chemistry',
      examples: ['Why does steel rust faster at sea?', 'Why are zinc blocks fixed to the hull of a ship?'],
      key: 'Rusting needs oxygen and water; dissolved salt makes water a better electrolyte and speeds it up. Zinc is more reactive than iron and corrodes first: sacrificial anode, or cathodic protection.',
    },
    {
      name: 'heat and boiling',
      examples: ['Why does food cook faster in a pressure cooker?', 'Why does a metal spoon feel colder than a wooden one in the same room?'],
      key: 'Higher pressure raises the boiling point of water, so the food cooks at a higher temperature. Both spoons are at room temperature; metal conducts heat away from the hand faster.',
    },
    {
      name: 'mechanical aptitude',
      examples: ['A small gear drives a gear with twice as many teeth. What happens to the speed and the turning force?'],
      key: 'The larger gear turns at half the speed with about twice the torque, and in the opposite direction.',
    },
    {
      name: 'laws of motion and gravity',
      examples: ["State Newton's three laws of motion, with one example from daily life for each.", 'Why does a passenger lean forward when a bus brakes suddenly?'],
      key: 'First law: a body stays at rest or in uniform motion unless a net force acts, which is inertia. Second: net force equals mass times acceleration. Third: every action has an equal and opposite reaction on the other body. Gravity attracts any two masses; near the ground it gives about 9.8 metres per second squared.',
    },
    {
      name: 'quick maths',
      examples: ['A ship burns 20 tonnes of fuel a day. How much does it need for a voyage of 15 days?', 'Convert 45 degrees into radians.'],
      key: 'Says the method first, then the figure with its unit. Checks whether the size of the answer makes sense.',
    },
    {
      name: 'spoken English and clear explanation',
      examples: ['Explain to me, as if I had never seen one, how a bicycle pump works.', 'Describe the route from your home to your school, clearly enough that I could follow it.'],
      key: 'Judge order, clarity and complete sentences, not accent or vocabulary.',
    },
  ],
  core: [
    {
      name: 'departments and ranks on board',
      examples: ['Which departments are there on a ship, and who heads each one?', 'What rank do you join at, and what is the path to the top?'],
      key: 'Deck department under the Chief Officer, engine department under the Chief Engineer, with the Master in overall command. Deck: deck cadet, Third Officer, Second Officer, Chief Officer, Master. Engine: trainee or junior engineer, Fourth, Third, Second, then Chief Engineer. The ETO works in the engine department and reports to the Chief Engineer.',
    },
    {
      name: 'ship types and cargo',
      examples: ['Name three types of merchant ship and what each one carries.', 'How is a tanker different from a bulk carrier?'],
      key: 'Tankers carry liquids such as crude oil, products or chemicals; bulk carriers carry loose dry cargo such as grain, coal and ore; container ships, gas carriers, car carriers and general cargo ships are other types.',
    },
    {
      name: 'merchant navy and Indian Navy',
      examples: ['What is the difference between the merchant navy and the Indian Navy?'],
      key: 'The merchant navy is commercial shipping that carries cargo and passengers; the Indian Navy is a defence force. A merchant navy officer is a civilian professional.',
    },
    {
      name: 'fire on board',
      examples: ['You smell smoke in an empty corridor at two in the morning. What do you do first?', 'What three things does a fire need?'],
      key: 'Raise the alarm and report the location first; fight it only if it is small and safe to do so, and never open a hot door. Fire needs heat, fuel and oxygen. Water is not used on live electrical fires.',
    },
    {
      name: 'enclosed space safety',
      examples: ['You see a crew member lying unconscious inside a tank. What do you do?'],
      key: 'Do not enter. Raise the alarm and wait for a trained team with breathing apparatus. The space may lack oxygen or hold toxic gas, and would-be rescuers often become casualties.',
    },
    {
      name: 'man overboard',
      examples: ['You see someone fall into the sea. What are your first actions?'],
      key: 'Shout man overboard and which side, throw a lifebuoy, inform the bridge, and keep pointing at the person without losing sight of them. Do not jump in.',
    },
    {
      name: 'an unsafe instruction from a senior',
      examples: ['A senior tells you to work at height without a harness because the job is urgent. What do you say?'],
      key: 'Stop politely, give the reason, ask for the equipment and permit, and take it to the officer in charge if pressed. Everyone on board may stop unsafe work.',
    },
    {
      name: 'owning a mistake',
      examples: ['You wrote a wrong reading in the log and nobody has noticed. What do you do?'],
      key: 'Report and correct it at once. Hiding it is a serious fault, because others act on that record.',
    },
    {
      name: 'protecting the sea',
      examples: ['You notice an oily sheen in the water next to your ship. What do you do?', 'Can plastic waste be thrown into the sea far from land?'],
      key: 'Report at once to the duty officer; do not hide it. MARPOL bans discharge of plastics into the sea everywhere.',
    },
    {
      name: 'the main conventions',
      examples: ['What does SOLAS stand for, and why does it exist?'],
      key: 'SOLAS: Safety of Life at Sea. MARPOL: prevention of pollution from ships. STCW: training, certification and watchkeeping standards. MLC: working and living conditions of seafarers. The IMO is the United Nations shipping agency; the MLC comes from the ILO.',
    },
    {
      name: 'watchkeeping and fatigue',
      examples: ['You are on watch and struggling to stay awake. What do you do?', 'What do you understand by a watch?'],
      key: 'Tell the officer of the watch honestly and early; never leave the post or hide it. A watch is a set duty period, traditionally four hours on and eight off.',
    },
    {
      name: 'basic ship language',
      examples: ['What do port, starboard, bow and stern mean?', 'What is the bridge, and what happens there?'],
      key: 'Facing forward, port is left (red light) and starboard is right (green light). Bow is the front, stern is the back. The ship is navigated from the bridge.',
      departments: ['deck'],
    },
    {
      name: 'bridge equipment',
      examples: ['Name three pieces of equipment on the bridge and what each one is for.', 'What is ECDIS?'],
      key: 'Radar shows ships and land around, also in fog. ECDIS is the electronic chart with the ship on it. AIS exchanges the identity, position and course of ships. A gyrocompass points to true north. The VDR records what happened, like the black box of an aircraft. GMDSS is the distress and safety radio system.',
      departments: ['deck'],
    },
    {
      name: 'seas, straits and canals',
      examples: ['Which canal joins the Mediterranean Sea to the Red Sea, and what does it save?', 'Which strait lies between India and Sri Lanka?'],
      key: 'Suez Canal: Mediterranean to Red Sea, saving the way round Africa. Panama Canal: Atlantic to Pacific. Kiel Canal: North Sea to Baltic. Palk Strait: India and Sri Lanka. Strait of Malacca: Malaysia and Indonesia. Strait of Hormuz: out of the Persian Gulf. Bering Strait: Asia and North America.',
    },
    {
      name: 'the coast and ports of India',
      examples: ['Name three ports on the west coast of India and three on the east coast.', 'Which states of India have a coast?'],
      key: 'West: Kandla (Deendayal), Mumbai, Jawaharlal Nehru Port, Mormugao, New Mangalore, Kochi. East: Tuticorin, Chennai, Kamarajar (Ennore), Visakhapatnam, Paradip, Kolkata and Haldia. Coastal states: Gujarat, Maharashtra, Goa, Karnataka, Kerala, Tamil Nadu, Andhra Pradesh, Odisha and West Bengal.',
    },
    {
      name: 'shipping today',
      examples: ['How much of the world’s trade goes by sea, and why does that matter to you?', 'Tell me about something in shipping news that you followed recently.'],
      key: 'More than 80 percent of world trade by volume goes by sea. For news: one real event, when it was, and why it matters to ships or crews. Says honestly when they are not sure of a detail.',
    },
    {
      name: 'the engine room',
      examples: ['What do you think a day in the engine room is like?', 'What does a generator do on a ship?'],
      key: 'Hot, noisy, physical and routine: watch rounds, checking temperatures and pressures, maintenance, logs. The main engine drives the propeller; generators supply electrical power.',
      departments: ['engine', 'electrical'],
    },
  ],
  hr: [
    { name: 'introduction', examples: ['Tell me about yourself, starting with something that is not on your form.'] },
    { name: 'family and home', examples: ['Tell me about your family.', 'You will be away for months. Who at home will miss you most, and what have you said to them?'] },
    { name: 'school, marks and subjects', examples: ['Which subject did you enjoy most in Class 12, and what is one thing you learned in it?', 'Are you satisfied with your marks in Class 12?'] },
    { name: 'hobbies and interests', examples: ['What do you do when nobody tells you what to do?', 'Teach me something about one of your hobbies.'] },
    { name: 'strengths and weaknesses', examples: ['Tell me one strength of yours, and when somebody else noticed it.', 'What is your weakness, and what are you doing about it?'] },
    { name: 'why the merchant navy', examples: ['Why do you want to go to sea, and not join your friends in engineering college?', 'Who first told you about this career, and what did they warn you about?'] },
    { name: 'the chosen department', examples: ['Why this course, and not the other department?'] },
    { name: 'months away from home', examples: ['You may miss festivals, weddings, even a family emergency. How have you thought about that?', 'When were you last away from home for a long time?'] },
    { name: 'family support', examples: ['What does your family think about you going to sea?'] },
    { name: 'discipline and authority', examples: ['Tell me about a time you followed a rule you did not agree with.', 'Tell me about a time you were corrected sharply. What did you do?'] },
    { name: 'teamwork with different people', examples: ['You will live with people from several countries. Tell me about working with someone very different from you.'] },
    { name: 'pressure and failure', examples: ['Tell me about something you failed at, and what you did the next day.'] },
    { name: 'money and motives', examples: ['Is the salary your main reason for choosing this career? Be honest with me.', 'If a shore job offered the same pay, what would you choose?'] },
    { name: 'health, fitness and habits', examples: ['How do you keep fit?', 'Ships have a strict drug and alcohol policy. How do you feel about that?'] },
    { name: 'knowledge of the company', examples: ['What would you find out about a company before accepting its sponsorship?'] },
    { name: 'plan if not selected', examples: ['If you are not selected this time, what will you do?'] },
    { name: 'long-term commitment', examples: ['Where do you see yourself ten years after joining as a trainee?'] },
  ],
};

/** The topics a candidate on this course can be asked in this round. */
export function topicsFor(round: Area, courseId?: string): Topic[] {
  const course = courseById(courseId);
  return ROUND_TOPICS[round].filter(
    (t) => (!t.graduate || course?.graduate) && (!t.departments || (course ? t.departments.includes(course.department) : false)),
  );
}
