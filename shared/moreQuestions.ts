/**
 * The second part of the starter questions: what candidates say companies ask.
 *
 * The themes come from lists that candidates and coaching institutes published
 * (docs/research/companies.md has each source and its date). The wording and
 * the marking points are ours. A company behind a question means that this
 * theme was reported from its interviews, not that these are its words. All of
 * them load as drafts, like every other question.
 *
 * Words in curly brackets are filled in from the student's form or the company
 * room. A question whose blank stays empty is not asked.
 */

import type { Area } from './rounds.js';

export type MoreRow = readonly [topic: string, level: 1 | 2 | 3, text: string, key: string, companies?: string];

export const MORE: Record<Area, readonly MoreRow[]> = {
  technical: [
    // Floating and fluids
    ['buoyancy and floating', 1, 'What does the law of floatation say?', 'A floating body displaces fluid whose weight equals its own weight.', 'bsm anglo-eastern msc'],
    ['buoyancy and floating', 2, 'How does density decide whether something floats or sinks?', 'If its average density is less than that of the fluid, it floats with part of it above the surface. If it is more, it sinks. A ship counts as a whole, with the air inside it.', 'bsm msc'],
    ['buoyancy and floating', 3, 'What is a load line, and why is it painted on the side of a ship?', 'It shows how deep the ship may be loaded, with different marks for fresh water, tropical, summer and winter waters. It keeps enough of the hull above water to stay safe.', 'general'],
    ['pressure and fluids', 2, "What does Bernoulli's principle say, and where do you see it?", 'Where a fluid flows faster at the same height, its pressure is lower. Examples: the lift of a wing, a spray bottle, two ships that pass too close and are drawn together.', 'bsm'],
    ['pressure and fluids', 1, "What is Pascal's law? Give one use of it.", 'Pressure applied to an enclosed fluid is passed on equally in all directions. Hydraulic brakes, jacks and the steering gear of a ship use it.', 'bsm'],
    ['forces, moments and stability', 3, 'What is the metacentre of a ship, in simple words?', 'The point through which the upthrust acts when the ship heels a little, seen along her centre line. If it lies above the centre of gravity, the ship comes back upright. If it lies below, she does not.', 'bsm'],
    ['forces, moments and stability', 2, 'A child of 25 kilograms sits 2 metres from the middle of a seesaw. Where must a child of 50 kilograms sit to balance it?', 'One metre from the middle on the other side: 25 times 2 equals 50 times 1.', 'bsm'],
    // Motion and gravity
    ['laws of motion and gravity', 1, 'What is the SI unit of force, and how is it defined?', 'The newton: the force that gives one kilogram an acceleration of one metre per second squared.', 'himt'],
    ['laws of motion and gravity', 2, "What does Newton's law of gravitation say?", 'Any two masses attract each other with a force that grows with the product of the masses and falls with the square of the distance between them.', 'himt'],
    ['laws of motion and gravity', 2, 'How much is the acceleration due to gravity, and is it the same everywhere on earth?', 'About 9.8 metres per second squared. It is slightly more at the poles than at the equator, and becomes smaller with height.', 'himt'],
    ['laws of motion and gravity', 3, 'What is escape velocity, and roughly how much is it for the earth?', 'The speed needed to leave the pull of a planet without further push: about 11.2 kilometres per second for the earth, without air resistance.', 'himt'],
    ['laws of motion and gravity', 2, 'Is friction useful or harmful? Give me one example of each.', 'Both. It lets us walk, brake and hold a rope; it also wears parts and wastes energy as heat, which is why machines are oiled.', 'himt'],
    ['laws of motion and gravity', 3, 'How are the tides made?', 'Mainly by the pull of the moon on the water of the turning earth, and less by the sun. When sun and moon pull in one line, at new and full moon, tides are largest: spring tides.', 'anglo-eastern'],
    ['laws of motion and gravity', 2, 'What is the Doppler effect? Can you give an example with a ship or a train?', 'The pitch or frequency changes when the source and the listener move towards or away from each other. A passing horn sounds lower as it goes away. Ships measure speed with it.', 'anglo-eastern'],
    // Electricity
    ['electricity', 2, "What do Kirchhoff's two laws say?", 'The currents into a junction equal the currents out of it. Around any closed loop the voltages add up to zero.', 'bsm'],
    ['electricity', 1, 'What does a capacitor do, and what is the unit of capacitance?', 'It stores electric charge. The unit is the farad: one coulomb per volt.', 'himt'],
    ['heat and boiling', 2, 'What is the difference between specific heat and latent heat?', 'Specific heat raises the temperature of one kilogram by one degree. Latent heat changes its state, such as melting or boiling, without changing the temperature.', 'fleet'],
    ['heat and boiling', 1, 'It is 40 degrees Celsius today. How much is that in kelvin?', 'About 313 kelvin: add 273.', 'fleet'],
    ['corrosion and everyday chemistry', 2, 'What is the difference between an element, a compound and a mixture?', 'An element has one kind of atom. A compound has elements joined chemically in a fixed ratio, such as water. A mixture can be separated by physical means, such as salt water.', 'msc'],
    ['corrosion and everyday chemistry', 2, 'What does the pH of a liquid tell you?', 'How acidic or basic it is, from 0 to 14. Seven is neutral, below is acidic, above is basic. Sea water is slightly basic, about 8.', 'msc'],
    // Quick maths
    ['quick maths', 2, 'What is the probability of getting a total of seven with two dice?', 'One in six: 6 of the 36 results give seven.', 'anglo-eastern fleet'],
    ['quick maths', 1, "Say Pythagoras' theorem, and tell me where a sailor could use it.", 'In a right angled triangle the square of the longest side equals the sum of the squares of the other two. For example the straight distance after sailing 3 miles east and 4 miles north: 5 miles.', 'bsm himt'],
    ['quick maths', 2, 'Where would you use sine, cosine or tangent in real life?', 'Any true example with a right angled triangle, such as finding the height of a tower from its distance and angle, or the distance of a lighthouse of known height.', 'himt'],
    ['quick maths', 2, 'Six people do a job in 10 days. How long do four people need at the same speed?', '15 days: 60 days of work shared by four.', 'anglo-eastern'],
    ['quick maths', 2, 'A ship covers 300 nautical miles at 15 knots and comes back at 10 knots. What was her average speed?', '12 knots: 600 miles in 20 plus 30 hours. Not 12.5, because more time is spent at the lower speed.', 'anglo-eastern'],
    ['quick maths', 1, 'The average of five numbers is 20. Four of them are 10, 20, 25 and 30. What is the fifth?', '15: the total must be 100, and the four make 85.', 'anglo-eastern'],
    ['quick maths', 3, 'A tank holds 1,200 tonnes and is filled at 80 tonnes an hour, while 20 tonnes an hour leak out. How long until it is full?', '20 hours: 60 tonnes an hour stay in.', 'general'],
    ['heat and boiling', 3, 'How does a pressure cooker work?', 'Steam cannot escape, so the pressure rises, water boils at a higher temperature, about 120 degrees, and the food cooks faster. A valve keeps the pressure safe.', 'anglo-eastern'],
    ['spoken English and clear explanation', 2, 'Talk to me for one minute about water.', 'Judge order, clarity and complete sentences, not accent. A simple plan, such as what it is, why we need it and what it means to a sailor, is enough.', 'fleet'],
    ['spoken English and clear explanation', 2, 'Describe your school to somebody who has never been to India.', 'Judge order, specific detail and clear sentences, not accent.', 'himt'],
    ['mechanical aptitude', 2, 'How does a ship turn?', 'The rudder at the stern is put over. Water that flows past it pushes the stern to one side, so the bow swings to the other. It needs water flowing past the rudder to work.', 'general'],
    ['mechanical aptitude', 2, 'A ship has no brakes. How does she stop?', 'The propeller is stopped and then turned the other way, or its blades are set to push backwards. A large ship still runs on for a long way, often more than a mile. An anchor holds a ship that is nearly stopped; it is not a brake at speed.', 'general'],
  ],
  core: [
    ['departments and ranks on board', 1, 'What are the duties of a deck cadet?', 'Learns under supervision: stands watches with an officer, keeps a lookout, helps with mooring, cargo, maintenance and safety rounds, and writes up the training record book.', 'bsm fleet great-eastern'],
    ['departments and ranks on board', 2, 'Explain the path of a cadet after DNS, with roughly how long each step takes.', 'One year of pre-sea training, then about 18 months of sea training, then the Second Mate examinations and certificate, then Third Officer. Later Chief Mate and Master, each with more sea time and examinations. The current notice decides the exact figures.', 'anglo-eastern'],
    ['departments and ranks on board', 2, 'What will be difficult for you in the first weeks on board?', 'Realistic: seasickness, tiredness, new language and ranks, being corrected, missing home. And one thing they would do about it.', 'bsm himt'],
    ['ship types and cargo', 2, 'Which kinds of ships does {company} run, and what do they carry?', 'Names ship types that this company really has, with the cargo of each. An honest "I am not sure, but I would look at your fleet list" is better than a guess.', 'anglo-eastern synergy msc great-eastern bsm fleet torm pil esm'],
    ['ship types and cargo', 2, 'What is special about working on an oil tanker?', 'The cargo gives off gas that can burn or poison, so there are strict rules about sparks, smoking, phones, gas tests and entering tanks. Loading and discharging go through pipes and pumps.', 'torm'],
    ['ship types and cargo', 2, 'Why does a container ship spend only a short time in port, and what does that mean for the crew?', 'Containers are lifted quickly by cranes. So there are many ports, short stays, busy watches and little time ashore.', 'pil msc'],
    ['basic ship language', 1, 'What is the keel of a ship?', 'The long, strong part along the bottom of the hull, from bow to stern, like a backbone.', 'bsm himt'],
    ['basic ship language', 1, 'What is draught, and what is freeboard?', 'Draught is how deep the ship lies in the water, from the waterline to the bottom. Freeboard is the height from the waterline to the main deck.', 'general'],
    ['bridge equipment', 2, 'What is the difference between a gyrocompass and a magnetic compass?', 'A gyrocompass uses a fast spinning wheel and points to true north, but needs power. A magnetic compass points to magnetic north and works without power, so every ship has one.', 'bsm himt'],
    ['bridge equipment', 1, 'What does RADAR stand for, and what does it do on a ship?', 'Radio detection and ranging. It sends out radio waves and shows what sends them back, with distance and direction: ships, land and buoys, also at night and in fog.', 'himt'],
    ['bridge equipment', 2, 'What is a VDR, and why does a ship have one?', 'The voyage data recorder. It stores position, speed, voices on the bridge and more, so that people can find out what happened after an accident.', 'bsm himt fleet'],
    ['bridge equipment', 2, 'What does AIS tell the officer on watch, and why should they not trust it alone?', 'Name, position, course and speed of ships around. It depends on what each ship sends, and small boats may send nothing. So a proper lookout and radar are still needed.', 'fleet himt'],
    ['basic ship language', 3, 'You see the red side light of another ship on your starboard side, and she is crossing ahead. What does that tell you?', 'You see her port side, so she is crossing from right to left. The ship that has the other on her own starboard side keeps out of the way, so that is us. A cadet reports it to the officer of the watch at once.', 'synergy'],
    ['seas, straits and canals', 1, 'Which strait do tankers pass when they leave the Persian Gulf?', 'The Strait of Hormuz.', 'bsm'],
    ['seas, straits and canals', 1, 'Which canal joins the Atlantic and the Pacific Ocean?', 'The Panama Canal. Its locks lift ships up to a lake and down again.', 'bsm himt anglo-eastern'],
    ['seas, straits and canals', 2, 'Where is the Bosphorus, and which two seas lie at its ends?', 'In Turkey, at Istanbul. It joins the Black Sea to the Sea of Marmara, which leads on to the Mediterranean through the Dardanelles.', 'fleet'],
    ['seas, straits and canals', 1, 'Which strait lies between Malaysia and Indonesia, and why is it important?', 'The Strait of Malacca. It is the short way between the Indian Ocean and the Pacific, and one of the busiest in the world.', 'himt bsm'],
    ['seas, straits and canals', 1, 'Which strait separates Asia from North America?', 'The Bering Strait, between Russia and Alaska.', 'bsm'],
    ['seas, straits and canals', 3, 'Take me on the shortest sea route from Mumbai to London.', 'Arabian Sea, Gulf of Aden, Bab el Mandeb, Red Sea, Suez Canal, Mediterranean, Strait of Gibraltar, Atlantic and Bay of Biscay, English Channel, Thames. When the Red Sea is not safe, ships go round the Cape of Good Hope.', 'bsm'],
    ['seas, straits and canals', 1, 'Name the five oceans, and tell me which is the largest and which is the smallest.', 'Pacific, Atlantic, Indian, Southern and Arctic. The Pacific is the largest, the Arctic the smallest.', 'bsm himt'],
    ['seas, straits and canals', 2, 'What is the difference between a gulf and a bay?', 'Both are parts of the sea reaching into the land. A gulf is usually larger, deeper cut and more closed by land; a bay is wider open. Names do not always follow this: the Bay of Bengal is huge.', 'bsm'],
    ['seas, straits and canals', 2, 'What is the International Date Line, and what happens when a ship crosses it?', 'A line near 180 degrees of longitude. Crossing it to the west, the date goes one day forward; to the east, one day back.', 'general'],
    ['seas, straits and canals', 1, 'What is the deepest known place in the ocean?', 'The Challenger Deep in the Mariana Trench, in the western Pacific, nearly 11 kilometres deep.', 'himt'],
    ['seas, straits and canals', 1, 'Where is the Kiel Canal, and what does it join?', 'In northern Germany. It joins the North Sea to the Baltic Sea and saves the way round Denmark.', 'bsm'],
    ['the coast and ports of India', 2, 'Which port handles the most cargo in India?', 'Among the major ports run under the central government, Paradip has been first in recent years. The private port of Mundra handles more than any of them. Either is right when they say which kind they mean.', 'bsm'],
    ['the coast and ports of India', 2, 'Which is the oldest major port of India?', 'Kolkata, opened in 1870, a port on a river. A student who mentions the ancient dock at Lothal in Gujarat knows the subject well.', 'bsm'],
    ['the coast and ports of India', 1, 'Name two large ports in Gujarat.', 'Two of: Kandla, now called Deendayal Port, Mundra, Pipavav, Hazira, Dahej, Sikka.', 'himt'],
    ['the coast and ports of India', 1, 'Which seas and which ocean surround India?', 'The Arabian Sea to the west, the Bay of Bengal to the east, the Indian Ocean to the south.', 'himt'],
    ['the coast and ports of India', 2, 'Which port is nearest to your home, and what goes through it?', 'A real port with one or two of its cargoes. Somebody from inland names the port that serves their region.', 'general'],
    ['the coast and ports of India', 2, 'What is Sagarmala?', 'A programme of the Government of India to modernise ports, connect them better by road and rail, and move more goods along the coast.', 'general'],
    ['shipping today', 1, 'When is National Maritime Day in India, and what does it remember?', 'The 5th of April. In 1919 the SS Loyalty, of the Scindia company, sailed from Mumbai to London.', 'bsm'],
    ['shipping today', 1, 'Name three Indian shipping companies.', 'For example the Shipping Corporation of India, Great Eastern Shipping, and Essar, Seven Islands or Varun, now or in the past. Knows that many firms that hire here are ship managers from abroad.', 'bsm'],
    ['shipping today', 2, 'What is the difference between a ship owner and a ship manager?', 'The owner has bought the ship. The manager runs her for the owner: crew, maintenance, safety and supplies. Many companies that sponsor cadets are managers.', 'anglo-eastern synergy fleet bsm esm'],
    ['shipping today', 3, 'Why are ship owners trying new fuels such as LNG, methanol and ammonia?', 'To cut greenhouse gases and other pollution from ships, as rules become stricter. Each has a problem of its own: LNG can leak methane, methanol holds less energy, ammonia is poisonous.', 'general'],
    ['shipping today', 2, 'Piracy and attacks on ships are in the news. How do you feel about that risk?', 'Takes it seriously without drama. Knows that companies plan routes, keep watch and train crews, and that a crew follows the ship\u2019s security plan.', 'general'],
    ['the main conventions', 1, 'What does IMO stand for, and where is its head office?', 'International Maritime Organization, a United Nations agency. London.', 'bsm himt'],
    ['the main conventions', 2, 'Which convention came after the Titanic, and what does it ask for?', 'SOLAS, Safety of Life at Sea. Enough lifeboats, drills, fire safety, radio watch and much more.', 'bsm himt'],
  ],
  hr: [
    // Family and home
    ['family and home', 1, 'Tell me about {town}. What should I see there?', 'Specific and warm, in an order that can be followed. Something only a person from there would know.', 'himt'],
    ['family and home', 2, 'Do your parents agree with your choice? What did they ask you?', 'An honest account of a real talk, including a worry, and where it stands. Never probe income, caste or religion.', 'bsm himt fleet'],
    ['family and home', 2, 'If somebody at home does not want you to go to sea, how would you talk to them?', 'Listens first, takes the worry seriously, brings facts about safety, contact and career, gives time. Does not make fun of the worry.', 'bsm himt'],
    ['family and home', 2, 'You wrote that {relative} works at sea. What did they tell you about the bad days?', 'A real thing they heard, such as rough weather, missing a wedding or a hard senior, and what they think about it. Not only the good side.', 'bsm himt anglo-eastern'],
    ['family and home', 2, '{!relative}Nobody in your family works at sea. How did you find out what this life is really like?', 'Something they really did: spoke to a seafarer, visited a port, read or watched something honest. And one thing that surprised them.', 'himt bsm'],
    ['family and home', 1, 'What does your name mean, and who chose it?', 'A short, friendly answer. If they do not know, they say so and say what they like about it.', 'himt'],
    // School
    ['school, marks and subjects', 2, 'You wrote that {subject} is your favourite subject. Explain one idea from it as if I were ten years old.', 'Chooses one idea, explains it correctly in simple words, with an example. Shows that they like it.', 'bsm himt'],
    ['school, marks and subjects', 2, 'Your marks in {weak} are lower than the others. What happened?', 'Owns it without excuses: what went wrong, what they changed, what is better now.', 'himt'],
    ['school, marks and subjects', 1, 'Which board did you study under, and what was good and bad about it?', 'Names the board, one fair good point and one fair weak point.', 'himt'],
    ['school, marks and subjects', 2, '{?gap}I see a gap in your education. What did you do in that time?', 'Honest and specific: what they did, what they learned. Preparing for an examination is fine when they can say how.', 'bsm'],
    ['school, marks and subjects', 2, 'What was your rank in IMU CET, or how are you preparing for it?', 'An honest figure or plan: which subject is weakest, and what they do about it each week.', 'bsm synergy msc'],
    ['school, marks and subjects', 2, 'How will you manage studies and work on board at the same time?', 'A realistic plan: fixed times after watch, the training record book, asking officers, small steps each day.', 'himt'],
    // Hobbies
    ['hobbies and interests', 2, 'You wrote that you like {hobby}. What has it taught you that would help on a ship?', 'A real link, such as patience, teamwork, early hours or fixing things, with one example.', 'bsm himt anglo-eastern fleet'],
    ['hobbies and interests', 2, 'You play {sport}. Tell me about a match that you lost.', 'One real match, what went wrong, their own part in it, and what they did afterwards.', 'general'],
    ['hobbies and interests', 1, 'How did you spend yesterday, from morning to night?', 'A clear order, honest, with something that shows discipline or interest.', 'anglo-eastern'],
    ['hobbies and interests', 1, 'What did you read or watch in the news this week?', 'One real item, told in two or three sentences, with what they think about it.', 'himt'],
    // Strengths
    ['strengths and weaknesses', 2, 'Why should we choose you and not the next candidate?', 'One or two strengths that matter on a ship, each with proof from their life. No attack on others, no begging.', 'msc fleet bsm'],
    ['strengths and weaknesses', 2, 'What was the most stressful moment of your life so far, and how did you get through it?', 'A real moment, what they did step by step, and what they learned. They choose how much to tell.', 'bsm'],
    ['strengths and weaknesses', 2, 'What are you afraid of?', 'An honest fear and how they deal with it. "Nothing" is a weak answer.', 'general'],
    ['strengths and weaknesses', 2, 'How do you motivate yourself on a day when you do not feel like working?', 'Something they really do, with an example.', 'himt'],
    ['strengths and weaknesses', 3, 'Tell me about a time when others followed you.', 'One situation, what they did, how the others reacted, the result. A small example that is true is better than a big one that is not.', 'great-eastern'],
    // Motive
    ['why the merchant navy', 1, 'How did you first hear about the merchant navy?', 'A real source, and what made them look further.', 'himt'],
    ['why the merchant navy', 2, 'What do you know about the problems a cadet faces on board?', 'Two or three real ones, such as long hours, homesickness, seasickness or strict seniors, and how they would deal with one of them.', 'bsm'],
    ['why the merchant navy', 2, 'Have you ever been on board a ship? If not, what do you imagine it is like?', 'Honest. Describes noise, movement, small cabins, routine and team, not only sunsets.', 'himt'],
    ['the chosen department', 2, 'Why did you choose DNS and not the three year B.Sc.?', 'Knows the difference: one year ashore and then sea training, against a three year degree. A reason that fits their own situation.', 'general'],
    ['the chosen department', 2, 'Why deck and not engine, or engine and not deck?', 'A reason from the daily work of the department they chose, said with respect for the other.', 'himt great-eastern'],
    ['knowledge of the company', 1, 'What do you know about {company}?', 'Correct facts about this company: what it does, its ships, where it is based, how it trains cadets. Facts, not praise.', 'anglo-eastern synergy msc great-eastern bsm fleet torm pil esm'],
    ['knowledge of the company', 2, 'Why do you want to join {company}, and not another company?', 'A reason that would not fit every company, such as its ships, its training or somebody they spoke to.', 'anglo-eastern synergy msc great-eastern bsm fleet torm pil esm'],
    ['knowledge of the company', 2, 'Have you applied to other companies as well? What was the result?', 'The truth, calmly. Applying to several is normal. A rejection is told with what they learned from it.', 'bsm anglo-eastern'],
    ['knowledge of the company', 2, 'Safety comes first at {company}. Tell me about a time when you put safety before speed.', 'A real situation, small is fine, what they did and what others said.', 'fleet bsm'],
    ['long-term commitment', 2, 'What will you do in the leave between two contracts?', 'Rest and family first, then something for the career, such as courses, studies or examinations.', 'himt'],
    ['long-term commitment', 2, 'What value would you bring to {company} after we have trained you?', 'Realistic: reliability, willingness to learn, staying with the company, with one example that makes it believable.', 'anglo-eastern'],
    ['teamwork with different people', 2, 'Your leave is cancelled at the last moment because your relief has not arrived. How do you react?', 'Disappointed but calm. Informs the family, does the job properly, asks politely about a new date.', 'general'],
    ['teamwork with different people', 2, 'You share a cabin with somebody whose language you do not speak. What do you do in the first week?', 'Greets, learns some words, uses simple English and signs, shares food or a game, agrees on times and order.', 'bsm'],
  ],
};
