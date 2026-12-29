import type { Written } from '../bank.js';

export const APTITUDE: Record<string, readonly Written[]> = {
  series: [
    [1, 'Which number comes next? 2, 3, 5, 7, 11, ___', '13', '12', '14', '15', 'Prime numbers.'],
    [2, 'Which number comes next? 1, 1, 2, 3, 5, 8, ___', '13', '11', '12', '15', 'Each is the sum of the two before it.'],
    [2, 'Which number comes next? 0, 7, 26, 63, ___', '124', '125', '120', '98', 'Cubes less one: 5³ − 1.'],
    [2, 'Which number does not belong? 4, 9, 16, 24, 36', '24', '9', '16', '36', 'The others are squares.'],
  ],
  coding: [
    [1, 'Which letters come next? AZ, BY, CX, ___', 'DW', 'DV', 'EW', 'DX', 'The first goes forward, the second goes back.'],
    [2, 'Which letter comes next? A, C, F, J, ___', 'O', 'N', 'M', 'P', 'Steps of 2, 3, 4, then 5.'],
    [2, 'If red is called blue, blue is called green and green is called white, what is the colour of the clear sky called?', 'green', 'blue', 'white', 'red', 'The sky is blue, and blue is called green.'],
  ],
  analogy: [
    [1, 'Pilot is to aeroplane as captain is to', 'ship', 'port', 'sea', 'crew', 'One commands the other.'],
    [1, 'Thermometer is to temperature as barometer is to', 'pressure', 'rain', 'wind', 'height of waves', 'The instrument and what it measures.'],
    [1, 'Which does not belong? Port, starboard, stern, runway', 'Runway', 'Port', 'Starboard', 'Stern', 'The others are parts of a ship.'],
    [2, 'Fish is to water as bird is to', 'air', 'nest', 'tree', 'wing', 'Where it moves.'],
    [2, 'Which does not belong? Copper, iron, bronze, zinc', 'Bronze', 'Copper', 'Iron', 'Zinc', 'Bronze is an alloy, the others are elements.'],
    [2, 'Doctor is to hospital as teacher is to', 'school', 'student', 'book', 'lesson', 'The person and the place of work.'],
    [2, 'Which does not belong? Pacific, Atlantic, Indian, Caspian', 'Caspian', 'Pacific', 'Atlantic', 'Indian', 'It is an inland sea, the others are oceans.'],
    [2, 'Lighthouse is to ship as traffic light is to', 'car', 'road', 'policeman', 'electricity', 'A signal and whom it guides.'],
    [2, 'Hunger is to food as thirst is to', 'water', 'glass', 'tongue', 'heat', 'A need and what ends it.'],
  ],
  directions: [
    [1, 'A ship heading north turns 90° to starboard. It now heads', 'east', 'west', 'south', 'north', 'Starboard is to the right.'],
    [2, 'A man walks 3 km north and then 4 km east. How far is he from where he began?', '5 km', '7 km', '1 km', '12 km', '√(3² + 4²).'],
    [2, 'In the morning a boy stands facing the sun. His right hand points', 'south', 'north', 'east', 'west', 'The sun rises in the east, and the right of east is south.'],
    [2, 'Pointing to a man, Anu says: "He is the only son of my father’s father." The man is Anu’s', 'father', 'uncle', 'brother', 'cousin', 'The only son of her father’s father is her father.'],
    [2, 'A is the brother of B. B is the sister of C. C is the father of D. How is A related to D?', 'uncle', 'father', 'grandfather', 'brother', 'A is a brother of D’s father.'],
    [2, 'A ship on a course of 045° turns 180°. Its new course is', '225°', '135°', '315°', '180°', '45 + 180.'],
    [3, 'Ravi’s mother is the only daughter of Mohan’s father. Mohan is Ravi’s', 'uncle', 'father', 'brother', 'grandfather', 'Ravi’s mother is Mohan’s sister, so he is the mother’s brother.'],
    [2, 'Five friends sit in a row. B is between A and C. D is to the right of C, and E is to the left of A. Who sits in the middle?', 'B', 'A', 'C', 'D', 'From the left: E, A, B, C, D.'],
  ],
  percent: [
    [2, 'A price goes up by 10% and then down by 10%. The final price is', '1% lower', 'the same', '1% higher', '10% lower', '1.1 × 0.9 = 0.99.'],
    [2, 'The side of a square is made 10% longer. Its area grows by', '21%', '10%', '20%', '100%', '1.1² = 1.21.'],
    [2, 'A is 25% more than B. Then B is less than A by', '20%', '25%', '30%', '15%', 'B = 100, A = 125: 25 of 125.'],
  ],
  work: [
    [2, 'Three men can do a work in 8 days. Six men, working at the same speed, need', '4 days', '16 days', '6 days', '2 days', 'Twice as many men need half the time.'],
    [2, 'A clock takes 5 seconds to strike six. To strike twelve, it takes', '11 seconds', '10 seconds', '12 seconds', '9 seconds', 'Six strokes have 5 gaps, twelve have 11.'],
  ],
  logic: [
    [2, 'All sailors can swim. Ravi is a sailor. So', 'Ravi can swim', 'everybody who can swim is a sailor', 'Ravi may not be able to swim', 'nothing follows', 'What is true for all is true for one of them.'],
    [2, 'All ships are vessels. Some vessels are old. So', 'nothing certain follows about old ships', 'some ships are old', 'all vessels are ships', 'no ship is old', 'The old vessels may be boats that are not ships.'],
    [2, 'No cadet is a captain. Some officers are captains. So', 'some officers are not cadets', 'no officer is a cadet', 'all officers are cadets', 'some cadets are captains', 'The officers who are captains cannot be cadets.'],
    [2, 'If it rains, the deck is wet. The deck is not wet. So', 'it did not rain', 'it rained', 'it may rain later', 'nothing follows', 'If it had rained, the deck would be wet.'],
    [3, 'If it rains, the deck is wet. The deck is wet. So', 'it may have rained, but it is not certain', 'it rained', 'it did not rain', 'the deck is always wet', 'Somebody may have washed it.'],
    [2, 'At three o’clock, the angle between the hands of a clock is', '90°', '60°', '120°', '75°', 'Each hour is 30°.'],
    [3, 'At half past three, the angle between the hands of a clock is', '75°', '90°', '105°', '60°', 'The minute hand is at 180°, the hour hand at 105°.'],
    [2, 'If the day after tomorrow is Sunday, then yesterday was', 'Thursday', 'Friday', 'Wednesday', 'Saturday', 'Today is Friday.'],
    [2, 'How many times in 24 hours are the hands of a clock exactly on top of each other?', '22', '24', '12', '20', 'Eleven times in 12 hours.'],
    [3, 'Four people shake hands, each with each of the others once. How many handshakes are there?', '6', '12', '8', '4', '4 × 3 / 2.'],
    [3, 'Statement: "Wear a helmet on deck." It is taken for granted that', 'something could hit your head there', 'helmets are cheap', 'nobody wears one', 'the deck is wet', 'Otherwise the order would have no sense.'],
  ],
};
