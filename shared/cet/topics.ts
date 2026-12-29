/**
 * What the written test asks about, with the notes a student revises from, and
 * the thirteen weeks. The subjects are those IMU names; the topics follow the
 * Class 11 and 12 books and what coaching sites reported from the 2026 paper.
 */

import type { Subject } from './papers.js';

export interface CetTopic {
  id: string;
  subject: Subject;
  name: string;
  /** How to think about it, in a few sentences. */
  note: string;
  /** To know by heart. */
  facts: readonly string[];
}

const t = (subject: Subject, slug: string, name: string, note: string, ...facts: string[]): CetTopic => ({ id: `${subject}.${slug}`, subject, name, note, facts });

export const CET_TOPICS: readonly CetTopic[] = [
  // --- physics -----------------------------------------------------------------
  t('physics', 'units', 'Units, dimensions and errors', 'Many units and dimensions can be worked out from one formula you know. When an equation is right, both sides have the same dimensions. In a product or a quotient, percentage errors add up, and a power multiplies the error.',
    'Force [MLT⁻²], energy [ML²T⁻²], power [ML²T⁻³], pressure [ML⁻¹T⁻²]', 'If z = xᵃyᵇ, then Δz/z = a·Δx/x + b·Δy/y', '1 knot = 1.852 km/h', '1 bar = 10⁵ Pa'),
  t('physics', 'motion', 'Motion and projectiles', 'Write down what you know, then choose the equation that has only one unknown. A projectile is two motions at once: steady sideways, falling downwards. At the highest point only the sideways speed is left.',
    'v = u + at', 's = ut + ½at²', 'v² = u² + 2as', 'Range R = u² sin 2θ / g', 'Greatest height H = u² sin²θ / 2g', 'Time in the air T = 2u sin θ / g'),
  t('physics', 'forces', 'Laws of motion and friction', 'Draw the body alone with every force on it. The net force gives the acceleration, not the largest one. Static friction is only as big as it has to be, up to its limit.',
    'F = ma', 'Impulse = F·t = change of momentum', 'Greatest friction f = μN', 'In a lift going up with acceleration a: N = m(g + a)'),
  t('physics', 'energy', 'Work, energy and power', 'Force and movement at a right angle do no work. When only gravity acts, energy changes its form but the sum stays. Momentum is kept in every collision, kinetic energy only in an elastic one.',
    'W = F·s·cos θ', 'Kinetic energy = ½mv²', 'Potential energy = mgh', 'P = W/t = F·v', '1 horsepower = 746 W'),
  t('physics', 'rotation', 'Rotation and moment of inertia', 'Moment of inertia does in rotation what mass does in straight motion. It grows with the square of the distance from the axis. When no torque acts, a skater who pulls in the arms turns faster.',
    'Ring MR², disc ½MR², solid sphere ⅖MR², rod about its middle ML²/12, rod about its end ML²/3', 'τ = Iα', 'L = Iω', 'Kinetic energy of rotation = ½Iω²'),
  t('physics', 'gravitation', 'Gravitation', 'Every pull falls with the square of the distance from the centre. A satellite falls all the time and keeps missing the earth, so what is inside has no weight.',
    'F = Gm₁m₂/r²', 'g = GM/R²', 'g at height h = g(R/(R+h))²', 'Escape speed = √(2gR) ≈ 11.2 km/s', 'Orbital speed near the earth = √(gR) ≈ 7.9 km/s', 'T² ∝ r³'),
  t('physics', 'matter', 'Fluids and elasticity', 'A floating body pushes aside water of its own weight. Where a fluid runs faster, its pressure is lower. Stress is the cause, strain is the effect.',
    'P = hρg', 'Buoyant force = weight of the fluid pushed aside', 'A₁v₁ = A₂v₂', 'Young’s modulus = stress / strain', 'Excess pressure in a drop 2T/r, in a soap bubble 4T/r'),
  t('physics', 'heat', 'Heat and thermodynamics', 'Temperature in gas and engine questions is always in kelvin. First law: heat given to a gas becomes internal energy or work. No engine turns all its heat into work.',
    'K = °C + 273', 'Q = mcΔT, and Q = mL when it melts or boils', 'PV = nRT', 'ΔQ = ΔU + ΔW', 'Best efficiency = 1 − T₂/T₁'),
  t('physics', 'shm', 'Simple harmonic motion', 'The pull back is in proportion to the distance from the middle. Speed is greatest in the middle, acceleration at the ends. The period does not depend on how far it swings.',
    'x = A sin ωt', 'v = ω√(A² − x²)', 'a = −ω²x', 'Pendulum T = 2π√(l/g)', 'Spring T = 2π√(m/k)', 'Energy = ½mω²A²'),
  t('physics', 'waves', 'Waves and sound', 'The source sets the frequency, the medium sets the speed. A closed pipe has only odd harmonics, an open one has all.',
    'v = fλ', 'Open pipe f = v/2l', 'Closed pipe f = v/4l', 'Beats a second = f₁ − f₂', 'String f = (1/2l)√(T/μ)', 'Sound in air: about 340 m/s'),
  t('physics', 'electrostatics', 'Charge, field and capacitors', 'Like charges push, unlike pull, and the force falls with the square of the distance. Inside a charged conductor there is no field. Capacitors add in parallel, the other way round from resistors.',
    'F = kq₁q₂/r², k = 9 × 10⁹', 'E = F/q', 'C = Q/V', 'Parallel C = C₁ + C₂', 'Series 1/C = 1/C₁ + 1/C₂', 'Energy = ½CV²'),
  t('physics', 'current', 'Current electricity', 'In series the current is the same, in parallel the voltage. Two bridges in balance have no current through the meter. For power, choose the formula with the quantity that stays the same.',
    'V = IR', 'R = ρl/A', 'Series R = R₁ + R₂', 'Parallel 1/R = 1/R₁ + 1/R₂', 'P = VI = I²R = V²/R', '1 unit = 1 kWh = 3.6 × 10⁶ J', 'Wheatstone: P/Q = R/S'),
  t('physics', 'magnetism', 'Magnetism, induction and alternating current', 'A magnetic force needs a moving charge, and it does no work. A voltage is induced only while the flux changes, and it works against the change. A transformer needs alternating current.',
    'F = BIl sin θ', 'F = qvB sin θ', 'e = −N·dΦ/dt', 'V₂/V₁ = N₂/N₁', 'rms = peak/√2', 'Inductance X = 2πfL, capacitance X = 1/(2πfC)'),
  t('physics', 'optics', 'Light and optics', 'A real image is turned upside down. Light bends towards the normal when it enters a denser medium. Total reflection happens only from dense to rare.',
    'Mirror 1/v + 1/u = 1/f, with f = R/2', 'Lens 1/v − 1/u = 1/f', 'n = c/v', 'sin C = 1/n', 'Power P = 1/f in metres, in dioptre'),
  t('physics', 'modern', 'Modern physics and electronics', 'Below a certain frequency no electron comes out, however strong the light. More light gives more electrons, a higher frequency gives faster ones. A diode lets current through in one direction.',
    'E = hf', 'hf = work function + greatest kinetic energy', 'λ = h/p', 'Hydrogen Eₙ = −13.6/n² eV', 'N = N₀(½)ⁿ after n half lives', 'E = mc²'),

  // --- maths --------------------------------------------------------------------
  t('maths', 'sets', 'Sets, relations and functions', 'Draw the circles for a question with two or three groups. A function gives one value for each input. Take the functions in fg(x) from the inside out.',
    'n(A ∪ B) = n(A) + n(B) − n(A ∩ B)', 'A set with n elements has 2ⁿ subsets', 'Even: f(−x) = f(x). Odd: f(−x) = −f(x)'),
  t('maths', 'quadratics', 'Quadratic equations and complex numbers', 'Sum and product of the roots answer most questions without solving. The powers of i repeat after four.',
    'x = (−b ± √(b² − 4ac)) / 2a', 'Sum = −b/a, product = c/a', 'Equal roots: b² = 4ac', 'i² = −1, i⁴ = 1', '|a + ib| = √(a² + b²)'),
  t('maths', 'series', 'Sequences and series', 'Look at the difference first, then at the ratio.',
    'AP: nth term a + (n−1)d, sum n/2·(2a + (n−1)d)', 'GP: nth term arⁿ⁻¹, sum a(rⁿ − 1)/(r − 1)', 'GP without end, |r| < 1: a/(1 − r)', '1 + 2 + … + n = n(n+1)/2'),
  t('maths', 'counting', 'Permutations, combinations and binomial', 'Does the order matter? Then arrange, otherwise choose. Letters that repeat are divided out.',
    'ⁿPᵣ = n!/(n−r)!', 'ⁿCᵣ = n!/(r!(n−r)!)', '(a+b)ⁿ has n + 1 terms, and its coefficients add up to 2ⁿ'),
  t('maths', 'matrices', 'Matrices and determinants', 'A product needs as many columns in the first as rows in the second. A matrix without an inverse has determinant zero.',
    '|a b; c d| = ad − bc', '|AB| = |A||B|', '|kA| = kⁿ|A| for n × n', '(AB)⁻¹ = B⁻¹A⁻¹', '(AB)ᵀ = BᵀAᵀ'),
  t('maths', 'trigonometry', 'Trigonometry', 'Learn the values for 0, 30, 45, 60 and 90 degrees. For heights, draw the triangle and use the tangent.',
    'sin² + cos² = 1', '1 + tan² = sec²', 'sin 2A = 2 sin A cos A', 'cos 2A = 1 − 2 sin² A', 'π radians = 180°', 'a/sin A = b/sin B = 2R'),
  t('maths', 'lines', 'Straight lines and circles', 'Bring a line to y = mx + c and read off the slope. Complete the squares to find a circle’s centre.',
    'Slope = (y₂ − y₁)/(x₂ − x₁)', 'Parallel m₁ = m₂, perpendicular m₁m₂ = −1', 'Distance from a point to a line = |ax₁ + by₁ + c|/√(a² + b²)', 'x² + y² + 2gx + 2fy + c = 0: centre (−g, −f), radius √(g² + f² − c)'),
  t('maths', 'conics', 'Conic sections', 'The eccentricity tells you which curve it is.',
    'Parabola y² = 4ax: focus (a, 0), latus rectum 4a, e = 1', 'Ellipse x²/a² + y²/b² = 1: e = √(1 − b²/a²), below 1', 'Hyperbola x²/a² − y²/b² = 1: e = √(1 + b²/a²), above 1'),
  t('maths', 'derivatives', 'Limits and derivatives', 'Put the value in first. Only when you get 0/0 do you need another way. Chain rule: outside first, then times the inside.',
    'lim sin x / x = 1 as x → 0', 'd/dx xⁿ = nxⁿ⁻¹', 'd/dx sin x = cos x, cos x → −sin x, tan x → sec² x', 'd/dx eˣ = eˣ, ln x → 1/x', '(uv)′ = u′v + uv′'),
  t('maths', 'uses', 'Use of derivatives', 'The slope is zero at a maximum and at a minimum. The second derivative tells which: below zero a maximum, above zero a minimum.',
    'Slope of the tangent = dy/dx', 'Rising where f′ > 0', 'dA/dt = dA/dr · dr/dt', 'With a fixed sum, a product is greatest when the parts are equal'),
  t('maths', 'integration', 'Integration', 'Check an answer by differentiating it. An odd function from −a to a gives zero.',
    '∫xⁿ dx = xⁿ⁺¹/(n+1)', '∫1/x dx = ln|x|', '∫sin x dx = −cos x', '∫eˣ dx = eˣ', '∫u dv = uv − ∫v du', '∫₀^(π/2) sin² x dx = π/4'),
  t('maths', 'equations', 'Differential equations', 'Order is the highest derivative. Degree is its power, once roots and fractions are cleared. Bring all y to one side and all x to the other.',
    'dy/dx = ky gives y = Ceᵏˣ', 'dy/dx + Py = Q: multiply by e^(∫P dx)', 'As many constants as the order'),
  t('maths', 'vectors', 'Vectors and three dimensions', 'Dot product zero: at a right angle. Cross product zero: parallel.',
    'a·b = |a||b| cos θ = a₁b₁ + a₂b₂ + a₃b₃', '|a × b| = |a||b| sin θ = area of the parallelogram', 'l² + m² + n² = 1', 'Distance = √(Δx² + Δy² + Δz²)'),
  t('maths', 'probability', 'Probability and statistics', 'Count what you want, divide by what is possible. "At least one" is one minus "none".',
    'P(A or B) = P(A) + P(B) − P(A and B)', 'Independent: P(A and B) = P(A)·P(B)', 'P(A|B) = P(A and B)/P(B)', 'Variance = mean of the squares − square of the mean'),

  // --- chemistry ----------------------------------------------------------------
  t('chemistry', 'mole', 'Mole concept and atomic structure', 'Turn everything into moles first. The number of protons decides which element it is.',
    '1 mole = 6.022 × 10²³ particles = 22.4 L of gas at 0 °C and 1 atm', 'Moles = mass / molar mass', 'A shell holds up to 2n² electrons', 'Isotopes: the same protons, other neutrons'),
  t('chemistry', 'bonding', 'Periodic table and bonding', 'Across a period atoms get smaller and hold their electrons more tightly. Down a group they get larger. Shape follows from pairs that push each other away.',
    'Most electronegative: fluorine', 'CH₄ tetrahedral 109.5°, NH₃ pyramidal 107°, H₂O bent 104.5°, BF₃ flat 120°, CO₂ straight 180°', 'sp straight, sp² flat, sp³ tetrahedral'),
  t('chemistry', 'solutions', 'Gases and solutions', 'What depends only on the number of particles: lower vapour pressure, higher boiling point, lower freezing point, osmotic pressure. That is why sea water freezes below 0 °C.',
    'Molarity = moles / litres of solution', 'Molality = moles / kilograms of solvent', 'M₁V₁ = M₂V₂', 'PV = nRT'),
  t('chemistry', 'equilibrium', 'Energy, equilibrium, acids and bases', 'Push a balance and it moves so that the push gets smaller. A catalyst reaches the balance sooner and does not move it.',
    'pH = −log[H⁺]', 'pH + pOH = 14 at 25 °C', 'Exothermic: ΔH below zero', 'ΔG = ΔH − TΔS, by itself when below zero'),
  t('chemistry', 'redox', 'Redox, electrochemistry and corrosion', 'Oxidation is loss of electrons, reduction is gain. Oxidation happens at the anode. A more reactive metal corrodes first and so protects the other.',
    'E° of the cell = E° cathode − E° anode', '1 faraday = 96 500 C', 'Mass set free = (M/nF)·I·t', 'Rust: hydrated iron(III) oxide'),
  t('chemistry', 'kinetics', 'Rates and surfaces', 'Heat, more concentration and a catalyst make a reaction faster. A catalyst lowers the energy that is needed to start.',
    'First order: k = 0.693/t½', 'After n half lives (½)ⁿ is left', 'Order comes from experiment, not from the equation'),
  t('chemistry', 'organic', 'Organic chemistry: names and groups', 'Find the longest chain with the main group, and number it so that the group gets the lowest number.',
    'Alkane CₙH₂ₙ₊₂, alkene CₙH₂ₙ, alkyne CₙH₂ₙ₋₂', '-OH alcohol, -CHO aldehyde, -CO- ketone, -COOH acid', 'Boiling point: acid above alcohol above aldehyde above alkane, for a similar mass', 'Branches lower the boiling point'),
  t('chemistry', 'reactions', 'Organic reactions', 'Double bonds add, benzene replaces. Markovnikov: hydrogen goes where more hydrogen already is.',
    'Alcohol + acid → ester + water', 'Tollens’ reagent: aldehydes give a silver mirror', 'Bromine water loses its colour with a double bond', 'Iodoform test: CH₃CO- group, and ethanol'),
  t('chemistry', 'elements', 'Metals, gases and everyday chemistry', 'Learn what each is used for: these are quick marks.',
    'Brass: copper and zinc. Bronze: copper and tin', 'Baking soda NaHCO₃, washing soda Na₂CO₃·10H₂O', 'Haber makes ammonia, contact process makes sulphuric acid', 'Haematite is iron ore, bauxite is aluminium ore'),

  // --- english ------------------------------------------------------------------
  t('english', 'words', 'Synonyms and antonyms', 'Put the word into a sentence before you choose. Watch whether they ask for the same meaning or the opposite.', 'Learn ten words a day, each with a sentence of your own'),
  t('english', 'oneword', 'One word for many, and idioms', 'Greek endings help: -logy is a study, -cide is killing, -phobia is fear, -cracy is rule.', 'An idiom never means its single words'),
  t('english', 'voice', 'Active, passive and reported speech', 'In the passive, the object comes first and the verb gets a form of "be" with the third form. In reported speech, the tense moves one step back.', 'writes → is written', 'wrote → was written', 'has written → has been written', 'is writing → is being written', 'will write → will be written'),
  t('english', 'grammar', 'Tenses and agreement', 'Find the real subject: "One of the boys is". Either, neither, each and every take a singular verb. With "since" and "for", use the perfect tense.', 'Either A or B: the verb follows the nearer one', 'If I had known, I would have come', 'No sooner … than, hardly … when'),
  t('english', 'prepositions', 'Prepositions and articles', 'The sound decides between a and an: an hour, a university.', 'senior to, junior to, prefer to', 'good at, afraid of, depend on, capable of, comply with, insist on', '"The" for rivers, seas and straits, none for single lakes and most countries'),
  t('english', 'sentences', 'Order of sentences and comprehension', 'Look for the sentence that can stand alone: it is the first. "He", "this" and "but" point back to something. Answer from the passage, not from what you know.', 'Read the questions first, then the passage'),

  // --- general knowledge --------------------------------------------------------
  t('gk', 'ports', 'Ports and coasts of India', 'Learn the ports in order around the coast, from Kandla in the west to Kolkata in the east.', 'West: Kandla (Deendayal), Mumbai, Jawaharlal Nehru, Mormugao, New Mangalore, Kochi', 'East: Tuticorin (V.O. Chidambaranar), Chennai, Ennore (Kamarajar), Visakhapatnam, Paradip, Kolkata with Haldia', 'Island: Port Blair, now Sri Vijaya Puram'),
  t('gk', 'waters', 'Seas, straits and canals', 'For each strait know the two waters and the two lands. Panels ask the same.', 'Suez: Mediterranean and Red Sea', 'Panama: Atlantic and Pacific', 'Malacca: Andaman Sea and South China Sea', 'Hormuz: Persian Gulf and Gulf of Oman', 'Gibraltar: Atlantic and Mediterranean', 'Palk Strait: India and Sri Lanka'),
  t('gk', 'ships', 'Ships and life on board', 'Learn the ship’s language: it is asked in the test and in the interview.', 'Port is left with a red light, starboard is right with a green light', 'Bow is the front, stern is the back', '1 nautical mile = 1852 m', 'Draught: from the waterline to the keel'),
  t('gk', 'maritime', 'Maritime organisations and rules', 'Know the short names and what each is for.', 'IMO: the UN agency for shipping, in London', 'SOLAS safety, MARPOL pollution, STCW training, MLC seafarers’ rights', 'Directorate General of Shipping: Mumbai', 'National Maritime Day: 5 April. World Maritime Day: the last week of September', 'IMU: in Chennai, since 2008'),
  t('gk', 'india', 'India: history, geography, constitution', 'Learn firsts, longest and highest, and the dates everybody knows.', 'Constitution in force on 26 January 1950', 'First satellite: Aryabhata, 1975', 'Longest river in India: Ganga', '28 states and 8 union territories'),
  t('gk', 'world', 'World, science and sport', 'For current affairs no book is new enough: read a newspaper for ten minutes a day, and note awards, sport and shipping news of the last twelve months.', 'Largest ocean: Pacific', 'Deepest point: Mariana Trench', 'United Nations: 1945, New York'),

  // --- aptitude -----------------------------------------------------------------
  t('aptitude', 'series', 'Number series', 'Write the differences under the numbers, then the differences of those. Then try times, squares, and two series mixed.', 'Squares to 30, cubes to 12', 'Primes: 2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31'),
  t('aptitude', 'coding', 'Coding and decoding', 'Write the alphabet with its numbers in the margin before you begin.', 'A 1, E 5, J 10, O 15, T 20, Y 25', 'Opposites add up to 27: A and Z, B and Y'),
  t('aptitude', 'analogy', 'Analogy and odd one out', 'Say the link as a sentence: "a captain leads a ship". Then find the pair for which the same sentence is true.', 'Be exact: the closer sentence wins'),
  t('aptitude', 'directions', 'Directions and relations', 'Draw it. North is up. For families, draw a tree and mark men and women.', 'Right turn from north: east, south, west', 'Shortest distance: Pythagoras'),
  t('aptitude', 'percent', 'Percentages, ratio and averages', 'Take 100 when no number is given. Sum = average × how many.', 'Up 10% and down 10% is 1% less', 'Profit % is on the cost price', 'Simple interest = PRT/100'),
  t('aptitude', 'work', 'Time, work, speed and distance', 'Work with what is done in one day or one hour, and add that up.', 'Together: ab/(a + b) days', 'km/h × 5/18 = m/s', 'Average speed there and back = 2ab/(a + b)', 'With the current: add. Against it: take away'),
  t('aptitude', 'logic', 'Logic and statements', 'Accept what the statements say, even if it is not true in life. Draw circles. A conclusion follows only when it must be so.', 'All A are B does not mean all B are A', 'Clock: the minute hand 6° a minute, the hour hand 0.5°'),
];

const BY_ID = new Map(CET_TOPICS.map((x) => [x.id, x]));
export const cetTopic = (id: string | null | undefined): CetTopic | undefined => (id ? BY_ID.get(id) : undefined);
export const topicsOf = (s: Subject): CetTopic[] => CET_TOPICS.filter((x) => x.subject === s);

export interface CetWeek {
  week: number;
  title: string;
  topics: readonly string[];
  /** A test for the weekend. */
  test: { kind: 'paper'; id: string } | { kind: 'subject'; id: Subject };
}

/** Beside the interviews: four or five short topics a week, and a test at its end. */
export const CET_WEEKS: readonly CetWeek[] = [
  { week: 1, title: 'See where you stand', topics: ['physics.units', 'maths.sets', 'english.words', 'aptitude.series', 'gk.ships'], test: { kind: 'paper', id: 'imu-cet-half' } },
  { week: 2, title: 'Motion, forces and algebra', topics: ['physics.motion', 'physics.forces', 'maths.quadratics', 'chemistry.mole', 'english.grammar'], test: { kind: 'subject', id: 'maths' } },
  { week: 3, title: 'Energy, turning and gravity', topics: ['physics.energy', 'physics.rotation', 'physics.gravitation', 'maths.series', 'gk.waters'], test: { kind: 'subject', id: 'physics' } },
  { week: 4, title: 'Fluids, heat and bonding', topics: ['physics.matter', 'physics.heat', 'maths.counting', 'chemistry.bonding', 'english.oneword'], test: { kind: 'paper', id: 'imu-cet-half' } },
  { week: 5, title: 'Swings, waves and matrices', topics: ['physics.shm', 'physics.waves', 'maths.matrices', 'chemistry.solutions', 'aptitude.coding'], test: { kind: 'subject', id: 'chemistry' } },
  { week: 6, title: 'Charge, current and triangles', topics: ['physics.electrostatics', 'physics.current', 'maths.trigonometry', 'english.voice', 'gk.ports'], test: { kind: 'subject', id: 'physics' } },
  { week: 7, title: 'Halfway: the first full paper', topics: ['maths.lines', 'maths.conics', 'chemistry.equilibrium', 'aptitude.percent'], test: { kind: 'paper', id: 'imu-cet' } },
  { week: 8, title: 'Magnets, light and slopes', topics: ['physics.magnetism', 'physics.optics', 'maths.derivatives', 'chemistry.redox', 'gk.maritime'], test: { kind: 'subject', id: 'maths' } },
  { week: 9, title: 'Atoms and areas', topics: ['physics.modern', 'maths.uses', 'maths.integration', 'chemistry.kinetics', 'aptitude.work'], test: { kind: 'paper', id: 'imu-cet' } },
  { week: 10, title: 'Organic chemistry and equations', topics: ['maths.equations', 'chemistry.organic', 'chemistry.reactions', 'english.prepositions', 'aptitude.directions'], test: { kind: 'paper', id: 'imu-cet-b' } },
  { week: 11, title: 'The last new topics', topics: ['maths.vectors', 'maths.probability', 'chemistry.elements', 'english.sentences', 'aptitude.analogy', 'aptitude.logic', 'gk.india', 'gk.world'], test: { kind: 'paper', id: 'imu-cet' } },
  { week: 12, title: 'Go back to what is weak', topics: [], test: { kind: 'paper', id: 'imu-cet-b' } },
  { week: 13, title: 'Full papers, as on the day', topics: [], test: { kind: 'paper', id: 'imu-cet' } },
];
