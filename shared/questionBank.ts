/**
 * Starter questions. Every one of these loads as a DRAFT: an administrator must
 * approve it, with its marking points, before a student is asked it in
 * production. They are representative questions, not any company's real paper.
 *
 * Tuple: topic name, level (1 recall, 2 explain, 3 apply), question, marking points.
 */

import { AREAS, type Area } from './rounds.js';
import { MORE } from './moreQuestions.js';
import { TOPICS, topicId, type BankQuestion } from './learning.js';

type Row = readonly [topic: string, level: 1 | 2 | 3, text: string, key: string];

const EXTRA: Record<Area, readonly Row[]> = {
  technical: [
    ['buoyancy and floating', 1, "State Archimedes' principle in your own words.", 'The upthrust on a body in a fluid equals the weight of the fluid it displaces.'],
    ['buoyancy and floating', 2, 'A ship sails from a river out to sea. What happens to its draught, and why?', 'Sea water is denser, so less volume is displaced for the same weight and the draught decreases slightly.'],
    ['buoyancy and floating', 3, 'Ice is floating in a glass of fresh water. When it melts, does the water level change?', 'No. The ice already displaced its own weight of water.'],
    ['electricity', 1, "What does Ohm's law say?", 'Current is proportional to voltage at constant temperature: V = I R.'],
    ['electricity', 2, 'Why are household lights connected in parallel and not in series?', 'Each lamp gets the full voltage and works independently; one failing does not break the circuit for the others.'],
    ['electricity', 3, 'Why should water never be used on a fire in a live electrical panel?', 'Ordinary water conducts, so it can carry current to the person and spread the fault. Isolate the supply and use carbon dioxide or dry powder.'],
    ['forces, moments and stability', 1, 'What is the difference between mass and weight?', 'Mass is the amount of matter, in kilograms. Weight is the force of gravity on it, mass times g, in newtons.'],
    ['forces, moments and stability', 2, "Give an everyday example of Newton's third law.", 'Every action has an equal and opposite reaction on a different body, for example a swimmer pushing water back and moving forward.'],
    ['forces, moments and stability', 3, 'What could happen to a ship if heavy cargo is stacked high on deck?', 'The centre of gravity rises, stability falls, and the ship rolls more and may capsize.'],
    ['speed, distance and simple calculation', 1, 'What is the difference between speed and velocity?', 'Speed is a scalar, distance over time. Velocity is a vector and includes direction.'],
    ['speed, distance and simple calculation', 2, 'A voyage is 240 nautical miles and the ship makes 12 knots. How long does it take?', '20 hours: distance divided by speed.'],
    ['speed, distance and simple calculation', 3, 'You are on a cliff 50 metres high and the angle of depression to a boat is 45 degrees. How far is the boat from the base?', '50 metres, because the tangent of 45 degrees is 1.'],
    ['pressure and fluids', 1, 'What is pressure, and what is its SI unit?', 'Force per unit area. The pascal, one newton per square metre.'],
    ['pressure and fluids', 2, 'Roughly how much extra pressure does a diver feel at ten metres depth in the sea?', 'About one more atmosphere, or one bar, so about two bar absolute.'],
    ['pressure and fluids', 3, 'Why does a drum of oil with a small hole near the bottom leak faster than one with a hole near the top?', 'Liquid pressure increases with depth below the surface, so the lower hole has a higher pressure behind it.'],
    ['heat engines', 1, 'What is the difference between a petrol engine and a diesel engine?', 'Petrol uses spark ignition of a fuel and air mixture. Diesel injects fuel into air heated by compression, so it ignites by itself.'],
    ['heat engines', 2, 'What is the difference between a two stroke and a four stroke engine?', 'Two stroke finishes a cycle in one crank revolution, four stroke in two.'],
    ['heat engines', 2, 'State the first law of thermodynamics in simple words.', 'Energy is conserved: heat added equals the rise in internal energy plus the work done by the system.'],
    ['marine diesel engines', 2, 'What is scavenging in a two stroke engine?', 'Clearing exhaust gas from the cylinder and filling it with fresh air.'],
    ['marine diesel engines', 3, 'Why does a four stroke engine usually need a larger flywheel than a two stroke of the same output?', 'It has one power stroke in two revolutions, so the turning force is less even and more energy must be stored.'],
    ['pumps and refrigeration', 2, 'Why must a positive displacement pump never be started with its discharge valve closed?', 'It keeps delivering a fixed volume, so pressure rises rapidly and can burst the line or damage the pump unless a relief valve opens.'],
    ['pumps and refrigeration', 2, 'What does the expansion valve do in a refrigeration system?', 'It drops the pressure and temperature of the liquid refrigerant and controls its flow into the evaporator.'],
    ['electrical machines and supply', 2, 'What is power factor, and why does it matter?', 'The ratio of real to apparent power. A low value means more current for the same work, so more losses.'],
    ['electrical machines and supply', 2, 'How do star and delta connections differ in voltage?', 'In star, line voltage is root three times phase voltage. In delta, line voltage equals phase voltage.'],
    ['motors, generators and transformers', 1, 'What does a transformer do?', 'It changes alternating voltage up or down by electromagnetic induction between two coils, with nearly the same power.'],
    ['motors, generators and transformers', 2, 'What happens to the current when a transformer steps the voltage up?', 'It falls in about the same proportion, because power stays nearly constant.'],
    ['direction, angles and the globe', 1, 'What is the difference between true north and magnetic north?', 'True north is the direction of the geographic pole; magnetic north is where a compass needle points. The angle between them is variation.'],
    ['direction, angles and the globe', 2, 'Why do different countries have different times?', 'The earth turns 360 degrees in 24 hours, so every 15 degrees of longitude is about one hour.'],
    ['corrosion and everyday chemistry', 1, 'What is rust, and what does it need to form?', 'Hydrated iron oxide. It needs both oxygen and water.'],
    ['corrosion and everyday chemistry', 2, 'How does painting a steel hull protect it?', 'It keeps oxygen and water away from the steel. Damage to the coating lets corrosion start.'],
    ['heat and boiling', 1, 'What are the three ways heat can travel?', 'Conduction, convection and radiation.'],
    ['heat and boiling', 2, 'Why does sweating cool the body?', 'Evaporation takes latent heat from the skin.'],
    ['mechanical aptitude', 2, 'Why is it easier to push a heavy box up a longer, gentler ramp?', 'Less force is needed over a longer distance. The work is about the same, ignoring friction.'],
    ['mechanical aptitude', 3, 'Two pulleys are joined by a crossed belt. If the first turns clockwise, which way does the second turn?', 'Anticlockwise. A crossed belt reverses the direction; an open belt does not.'],
    ['spoken English and clear explanation', 1, 'Explain, step by step, how to make a cup of tea.', 'Judge order, clarity and complete sentences, not accent.'],
    ['spoken English and clear explanation', 2, 'Describe your home town to a foreign officer who has never visited India.', 'Judge organisation, specific detail and a steady pace, not accent.'],
    ['spoken English and clear explanation', 3, 'I give you this order: check the port side lifebuoys, then report to the bridge. Repeat it back in your own words.', 'Repeats both parts in the right order: port side lifebuoys first, then report to the bridge.'],
  ],
  core: [
    ['departments and ranks on board', 1, 'What does a trainee do on board during sea training?', 'Learns under supervision: assists with watches, maintenance, cargo or machinery and safety duties, and keeps a training record.'],
    ['departments and ranks on board', 2, 'What is the captain responsible for?', 'Overall command: safety of the crew, ship and cargo, the environment, and following the law.'],
    ['ship types and cargo', 1, 'What does a container ship carry, and why are containers useful?', 'Standard steel boxes of mixed goods. They load quickly, move between ship, truck and train, and protect the cargo.'],
    ['ship types and cargo', 2, 'Why do gas carriers cool or pressurise their cargo?', 'To keep the gas liquid, which takes far less space.'],
    ['merchant navy and Indian Navy', 2, 'Are merchant navy officers part of the armed forces?', 'No. They are civilian professionals on commercial ships, though a merchant fleet may support a country in an emergency.'],
    ['fire on board', 2, 'You find a small fire in a bin in the mess room. Nobody else is there. What do you do?', 'Raise the alarm first, then use the correct extinguisher only if it is small and there is a clear way out, and report to the bridge.'],
    ['fire on board', 3, 'You feel that a closed cabin door is hot. What do you do?', 'Do not open it. Raise the alarm, report the location, and keep others away until the fire team arrives.'],
    ['enclosed space safety', 2, 'What must be done before anyone enters an enclosed space?', 'A permit, ventilation, testing for oxygen and gases, a trained person standing by at the entrance, and rescue equipment ready.'],
    ['enclosed space safety', 3, 'Your senior tells you to enter a tank without a permit because time is short. What do you say?', 'Refuse politely, explain that entry needs a permit, gas test, ventilation and a standby person, and take it to the officer in charge.'],
    ['man overboard', 2, 'Why must one person keep pointing at someone who has fallen into the sea?', 'A head in the water is lost from sight in seconds, and the ship keeps moving. Pointing guides the bridge back.'],
    ['an unsafe instruction from a senior', 2, 'You notice a colleague working without safety shoes and a helmet. What do you do?', 'Stop them politely, explain the risk, and report it if they refuse. Everyone on board may stop unsafe work.'],
    ['an unsafe instruction from a senior', 2, 'A senior gives you an instruction and you do not understand it. What do you do?', 'Ask, repeat it back to confirm, and never guess.'],
    ['owning a mistake', 2, 'You dropped a tool into machinery and nobody saw. What do you do?', 'Report it at once so the machine can be stopped and checked. Hiding it can injure people or damage the ship.'],
    ['protecting the sea', 2, 'You see oil going over the side while fuel is being loaded. What do you do?', 'Raise the alarm, have the transfer stopped at once, inform the duty officer, and help contain it. Never hide it.'],
    ['the main conventions', 1, 'What is the IMO?', 'The International Maritime Organization, the United Nations agency for shipping safety and preventing pollution from ships.'],
    ['the main conventions', 2, 'What does MARPOL deal with? Give one example.', 'Preventing pollution from ships, such as oil, garbage, sewage and air emissions.'],
    ['watchkeeping and fatigue', 3, 'You have hardly slept and your watch starts in an hour. What do you do?', 'Tell the officer in charge honestly before the watch. Fatigue is a safety risk and there are rules on hours of rest.'],
    ['basic ship language', 2, 'What colours are the side lights of a ship, and why do they matter?', 'Red on the port side and green on the starboard side. They show other ships which way the vessel is heading.'],
    ['the engine room', 2, 'What might you check during a round of the engine room?', 'Temperatures, pressures, levels, leaks, unusual noise, smell or vibration, and write the readings in the log.'],
  ],
  hr: [
    ['introduction', 1, 'Tell me about yourself in about one minute.', 'Education, one real interest, and the goal, in order, in 60 to 90 seconds.'],
    ['why the merchant navy', 2, 'What is the hardest part of this career, and why do you still want it?', 'Names a real hardship, such as isolation or long hours, and gives a personal reason that outweighs it.'],
    ['the chosen department', 2, 'What will you actually do each day in the department you have chosen?', 'Accurate daily duties for that department, not a general love of the sea.'],
    ['months away from home', 2, 'There is an emergency at home while you are in the middle of the ocean. What do you do?', 'Informs the master and the company, accepts that leaving takes time, and has thought about support at home.'],
    ['months away from home', 2, 'How do you handle loneliness or stress?', 'Healthy habits with an example, and willingness to ask for help.'],
    ['family support', 2, 'What worries your parents most about this career, and what did you tell them?', 'An honest worry and a real conversation. Never probe income, caste or religion.'],
    ['discipline and authority', 2, 'You disagree with a senior about how to do a job. What do you do?', 'Raises it respectfully; follows the instruction if it is safe; speaks up at once if it is not.'],
    ['teamwork with different people', 2, 'A cabin mate has habits you find difficult. How do you deal with it?', 'Talks directly and politely, compromises, and involves a senior only if needed.'],
    ['pressure and failure', 2, 'Tell me about a time you had too much to do and too little time.', 'A specific incident, what was put first and why, and the result.'],
    ['money and motives', 2, 'If the salary were half, would you still choose this?', 'An honest answer with reasons beyond pay. Admitting that pay matters is fine.'],
    ['health, fitness and habits', 2, 'What would you do if you found a crew mate drinking before a watch?', 'Reports it to the officer in charge, because it endangers everyone, without being cruel about it.'],
    ['knowledge of the company', 2, 'What questions would you ask us before joining?', 'Sensible questions on training, ship types, contract length or safety, not only pay.'],
    ['plan if not selected', 2, 'How many times would you try again if you were not selected?', 'A realistic plan with a next step and an alternative.'],
    ['long-term commitment', 2, 'What examinations and sea time stand between you and becoming an officer?', 'Knows there is approved sea training followed by competency examinations. Exact figures should come from the official notice.'],
  ],
};

/**
 * Marking points for the example questions that live with each topic. A topic's
 * own `key` covers the whole topic; a student is marked on the one question
 * they were asked, so each question has points of its own.
 */
const KEYS: Record<string, string> = {
  // Fundamentals
  'A steel nail sinks. Why does a steel ship float?': 'The hull is hollow and encloses air, so the ship as a whole is less dense than water. It settles until it has displaced water equal to its own weight. The nail is solid steel, denser than water.',
  'Does a ship sit deeper in river water or in sea water, and why?': 'Deeper in river water. Fresh water is less dense, about 1000 against 1025 kilograms per cubic metre, so more of it must be displaced to hold up the same weight.',
  'A 12 volt battery is connected across a 4 ohm resistor. What current flows, and what power is used?': '3 amperes: voltage divided by resistance. 36 watts: voltage times current.',
  'What is the difference between a fuse and a circuit breaker?': 'Both cut the circuit when the current is too high, and both sit in series with the load. A fuse melts once and must be replaced; a circuit breaker trips and can be reset.',
  'Why is a heavy load placed low in a ship rather than high up?': 'It keeps the centre of gravity low, so the ship is more stable and comes back upright after a roll. Weight placed high reduces stability and the ship may capsize.',
  'Why is it easier to open a door from the handle than from near the hinge?': 'Moment is force times perpendicular distance from the pivot. The handle is far from the hinge, so a small force gives a large turning effect.',
  'A ship makes 15 knots. How far does it travel in a full day?': '360 nautical miles: 15 nautical miles an hour for 24 hours.',
  'What is a knot?': 'A speed of one nautical mile per hour. A nautical mile is 1.852 kilometres, so a knot is about 1.85 kilometres per hour.',
  'How does a hydraulic jack lift a heavy load with a small push?': "Pascal's law: pressure applied to an enclosed liquid passes equally in all directions. The same pressure on a larger piston gives a larger force, and that piston moves a shorter distance.",
  'What happens to pressure as you go deeper in the sea?': 'It increases with depth, because of the weight of water above: about one more atmosphere for every ten metres.',
  'How does a diesel engine ignite its fuel without a spark plug?': 'It compresses the air so much that the air becomes hot enough to ignite the fuel when it is injected: compression ignition.',
  'Name the four strokes of a four stroke engine, in order.': 'Suction (intake), compression, power (expansion), exhaust, in that order.',
  'Why do large ships use slow two stroke engines?': 'They give high power at low speed, so they turn the propeller directly without a gearbox. They are very fuel efficient, can burn heavy fuel, and give a power stroke in every revolution.',
  'What does a turbocharger do?': 'It uses the energy of the exhaust gas to drive a compressor that pushes more air into the cylinders, so more fuel can be burned and the same engine gives more power.',
  'How does a centrifugal pump work?': 'A rotating impeller throws the liquid outwards and gives it speed; the casing slows it and turns that speed into pressure. It must be full of liquid, or primed, before it starts.',
  'Name the four main parts of a refrigeration cycle, in order.': 'Compressor, condenser, expansion valve, evaporator, in that order.',
  'How does an induction motor work?': 'The supply in the stator makes a rotating magnetic field. It induces current in the rotor, and the force on that current turns the rotor slightly slower than the field. The difference is called slip.',
  'What must match before you put two alternators in parallel?': 'Voltage, frequency, phase angle and phase sequence.',
  'What does a megger measure?': 'Insulation resistance, in megohms, with a high test voltage while the equipment is isolated from its supply.',
  'What is the difference between a motor and a generator?': 'A motor turns electrical energy into mechanical energy. A generator does the reverse.',
  'Why does a transformer not work on direct current?': 'It needs a changing magnetic flux to induce a voltage in the second coil. Steady direct current gives a steady flux, so nothing is induced, and the winding can overheat.',
  'What is the difference between latitude and longitude?': 'Latitude is the angle north or south of the equator, up to 90 degrees. Longitude is the angle east or west of the Greenwich meridian, up to 180 degrees.',
  'If you are heading east and turn 90 degrees to starboard, which way are you facing?': 'South. Starboard is right, and 90 degrees to the right of east is south.',
  'Why does steel rust faster at sea?': 'Rusting needs oxygen and water. The salt dissolved in sea water makes it a better electrolyte, which speeds the reaction up.',
  'Why are zinc blocks fixed to the hull of a ship?': 'Zinc is more reactive than iron, so it corrodes first and protects the steel. They are sacrificial anodes; the method is cathodic protection.',
  'Why does food cook faster in a pressure cooker?': 'Higher pressure raises the boiling point of water, so the food cooks at a higher temperature.',
  'Why does a metal spoon feel colder than a wooden one in the same room?': 'Both are at the same temperature. Metal is the better conductor, so it carries heat away from the hand faster.',
  'Explain to me, as if I had never seen one, how a bicycle pump works.': 'Judge order, clarity and complete sentences, not accent or vocabulary. A clear account says that pushing the handle squeezes the air, and a valve lets it into the tyre but not back out.',
  'Describe the route from your home to your school, clearly enough that I could follow it.': 'Judge order, clarity and complete sentences, not accent or vocabulary. A starting point, the turns in order, and landmarks, distances or times to go by.',
  // Ship and safety
  'Which departments are there on a ship, and who heads each one?': 'Deck under the Chief Officer, engine under the Chief Engineer, and the Master in overall command. Mentioning the catering staff as well is welcome.',
  'What rank do you join at, and what is the path to the top?': 'Deck: deck cadet, Third Officer, Second Officer, Chief Officer, Master. Engine: trainee or junior engineer, Fourth, Third, Second, then Chief Engineer. The ETO works in the engine department and reports to the Chief Engineer. Moving up needs sea time and competency examinations.',
  'Name three types of merchant ship and what each one carries.': 'Any three, each with its cargo. Tankers: liquids such as crude oil, products or chemicals. Bulk carriers: loose dry cargo such as grain, coal and ore. Container ships: containers. Gas carriers, car carriers and general cargo ships also count.',
  'How is a tanker different from a bulk carrier?': 'A tanker carries liquid cargo in tanks, moved through pipes by pumps. A bulk carrier carries loose dry cargo, such as grain, coal or ore, in holds with large hatches.',
  'You smell smoke in an empty corridor at two in the morning. What do you do first?': 'Raise the alarm first and report the exact location. Fight it only if it is small and there is a clear way out. Never open a door that feels hot.',
  'What three things does a fire need?': 'Heat, fuel and oxygen. Take any one away and the fire goes out.',
  'You notice an oily sheen in the water next to your ship. What do you do?': 'Report it at once to the duty officer, with the place and the time, so that any transfer can be stopped and the source found. Never hide it.',
  'Can plastic waste be thrown into the sea far from land?': 'No. MARPOL bans putting plastics into the sea anywhere. Plastic waste is kept on board and handed over in port.',
  'You are on watch and struggling to stay awake. What do you do?': 'Tell the officer of the watch honestly and early, so that a relief can be arranged. Never leave the post and never hide it.',
  'What do you understand by a watch?': 'A set period of duty, looking after the ship or its machinery, traditionally four hours on and eight off. Staying alert and handing over properly to the next person.',
  'What do port, starboard, bow and stern mean?': 'Facing forward, port is the left side and starboard is the right. The bow is the front of the ship and the stern is the back.',
  'What is the bridge, and what happens there?': 'The place from which the ship is navigated and commanded. The officer on watch keeps a lookout, follows the course, uses the radar and charts, and talks to other ships and to the engine room.',
  'What do you think a day in the engine room is like?': 'Hot, noisy, physical and routine: rounds to check temperatures, pressures and levels, planned maintenance, cleaning, and writing up the log. Realistic, not romantic.',
  'What does a generator do on a ship?': 'It supplies the electrical power for lights, pumps, steering gear, navigation and living spaces, usually driven by a diesel engine. It is the main engine that drives the propeller.',
  // New topics
  "State Newton's three laws of motion, with one example from daily life for each.": 'First: without a net force a body stays at rest or keeps moving straight on. Second: net force equals mass times acceleration. Third: every action has an equal and opposite reaction on the other body. One fitting example each.',
  'Why does a passenger lean forward when a bus brakes suddenly?': 'Inertia, the first law: the bus slows down, but the upper body keeps moving forward until a force stops it.',
  'A ship burns 20 tonnes of fuel a day. How much does it need for a voyage of 15 days?': '300 tonnes: 20 times 15. Somebody who adds a reserve for bad weather thinks like a sailor.',
  'Convert 45 degrees into radians.': 'Pi over 4, about 0.785: 180 degrees are pi radians.',
  'Name three pieces of equipment on the bridge and what each one is for.': 'Any three, each with its use: radar, ECDIS or paper charts, gyrocompass, magnetic compass, AIS, echo sounder, GPS, VHF radio, steering wheel, engine telegraph, VDR.',
  'What is ECDIS?': 'The Electronic Chart Display and Information System: an electronic sea chart that shows where the ship is and warns of danger. It takes the place of paper charts.',
  'Which canal joins the Mediterranean Sea to the Red Sea, and what does it save?': 'The Suez Canal, in Egypt. It saves the long way round Africa, about 7,000 kilometres or more than a week between Asia and Europe.',
  'Which strait lies between India and Sri Lanka?': 'The Palk Strait. The Gulf of Mannar lies to the south of it. Large ships go round Sri Lanka because the water there is shallow.',
  'Name three ports on the west coast of India and three on the east coast.': 'West, three of: Kandla (Deendayal), Mundra, Mumbai, Jawaharlal Nehru Port, Mormugao, New Mangalore, Kochi. East, three of: Tuticorin, Chennai, Kamarajar (Ennore), Visakhapatnam, Paradip, Kolkata, Haldia.',
  'Which states of India have a coast?': 'Gujarat, Maharashtra, Goa, Karnataka, Kerala, Tamil Nadu, Andhra Pradesh, Odisha and West Bengal: nine states. Some union territories have one too, such as Puducherry and the islands.',
  'How much of the world’s trade goes by sea, and why does that matter to you?': 'More than 80 percent by volume. So the world depends on ships and crews, and there is work with responsibility. In their own words.',
  'Tell me about something in shipping news that you followed recently.': 'One real event, roughly when it was, what happened, and why it matters to ships or crews. Says so when they are not sure of a detail.',
  'Tell me about your family.': 'Who is at home and what they are like, in a few warm sentences. Never probe income, caste or religion, and never mark what the family does.',
  'You will be away for months. Who at home will miss you most, and what have you said to them?': 'One person, a real conversation, and how they will stay in touch. Honest about it being hard.',
  'Which subject did you enjoy most in Class 12, and what is one thing you learned in it?': 'One subject, one thing explained correctly, and why they liked it.',
  'Are you satisfied with your marks in Class 12?': 'Honest: what went well, what did not, their own part in it and what they changed. No excuses and no blame.',
  'What do you do when nobody tells you what to do?': 'Something real, with a detail that shows they really do it.',
  'Teach me something about one of your hobbies.': 'One small thing, explained clearly and in order, so that a stranger could follow.',
  'Tell me one strength of yours, and when somebody else noticed it.': 'One strength that matters on a ship, with a real situation and what the other person said or did.',
  'What is your weakness, and what are you doing about it?': 'A real weakness, not a strength in disguise, and one concrete thing they do about it.',
  // The student
  'Tell me about yourself, starting with something that is not on your form.': 'Something real that is not on the form, then who they are and what they want, in about a minute. Not a list of marks, and not a memorised speech.',
  'Why this course, and not the other department?': 'A reason that comes from what that department does each day and from what they like doing. Speaks of the other department with respect.',
  'What does your family think about you going to sea?': 'An honest account of a real conversation, including any worry, and how it was settled or still stands. Never probe income, caste or religion.',
  'You will live with people from several countries. Tell me about working with someone very different from you.': 'One real person or group, what was different, what they did about it and what they learned. Respectful, with no jokes about where people come from.',
  'Tell me about something you failed at, and what you did the next day.': 'A real failure they own, what they did straight afterwards, and what came of it. Not a success dressed up as a failure.',
  'What would you find out about a company before accepting its sponsorship?': 'Sensible things: ship types, how cadets are trained, how many finish their sea time, the terms of any bond or contract, and speaking to someone who has sailed with them.',
  'If you are not selected this time, what will you do?': 'A realistic plan: find out what was weak, work on it, apply again, and something useful to do meanwhile. Stays calm about it.',
  'Where do you see yourself ten years after joining as a trainee?': 'A believable rank or goal, with the steps to it: sea time, examinations and learning from seniors. Realistic about how long it takes.',
  'Why do you want to go to sea, and not join your friends in engineering college?': 'A personal reason that belongs to ships and not to any job, and something they did to find out about the life. Knows what they are giving up. Not a memorised speech.',
  'Who first told you about this career, and what did they warn you about?': 'A real person or source, and a real warning such as months away, hard work or loneliness, with what they thought about it.',
  'You may miss festivals, weddings, even a family emergency. How have you thought about that?': 'Accepts that it will happen, has talked about it at home, and has a realistic way to cope and keep in touch. "It will not bother me" is a weak answer.',
  'When were you last away from home for a long time?': 'A true example: how long, what was hard and how they managed. If they have never been away, they say so and explain how they are preparing.',
  'Tell me about a time you followed a rule you did not agree with.': 'One incident: what the rule was, that they followed it, and how they raised their view with respect. Sees why rules matter on a ship.',
  'Tell me about a time you were corrected sharply. What did you do?': 'One incident. Took it calmly, put the mistake right and changed something afterwards. Does not blame the person who corrected them.',
  'Is the salary your main reason for choosing this career? Be honest with me.': 'An honest answer. Saying that pay matters is fine, with at least one believable reason beyond pay.',
  'If a shore job offered the same pay, what would you choose?': 'A clear choice, with a reason that comes from the work itself. Shows they have compared the two lives.',
  'How do you keep fit?': 'What they really do and how often, such as running, sport or exercise at home, and how they would keep it up on board.',
  'Ships have a strict drug and alcohol policy. How do you feel about that?': 'Accepts it fully and says why: one person can endanger everyone on board. Knows that there is testing and that breaking the policy can end a career.',
};

/** What to look for when a personal topic has no factual key. */
const PERSONAL_KEY = 'A specific, honest answer with a real example from their own life. Not a memorised speech. Realistic about life at sea.';

/** Stable across releases, so re-seeding never duplicates a question. */
function idFor(topic: string, text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return `${topic}.${(h >>> 0).toString(36)}`;
}

export function starterQuestions(): BankQuestion[] {
  const out: BankQuestion[] = [];
  for (const t of TOPICS) {
    t.topic.examples.forEach((text, i) => {
      out.push({
        id: idFor(t.id, text), topicId: t.id, round: t.round, level: Math.min(3, i + 1), text, key: KEYS[text] ?? t.topic.key ?? PERSONAL_KEY,
      });
    });
  }
  for (const round of AREAS) {
    for (const [name, level, text, key, companies] of [...EXTRA[round].map((r) => [...r, undefined] as const), ...MORE[round]]) {
      const topic = topicId(round, name);
      out.push({ id: idFor(topic, text), topicId: topic, round, level, text, key, companies: companies?.split(' ').filter((c) => c !== 'general') ?? [] });
    }
  }
  return out;
}

export const newQuestionId = idFor;
