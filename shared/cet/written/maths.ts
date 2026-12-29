import type { Written } from '../bank.js';

export const MATHS: Record<string, readonly Written[]> = {
  sets: [
    [1, 'The function f(x) = x³ + x is', 'odd', 'even', 'neither odd nor even', 'constant', 'f(−x) = −x³ − x = −f(x).'],
    [2, 'The relation "is a brother of" among all people is', 'not symmetric', 'reflexive', 'symmetric', 'an equivalence relation', 'A man can be the brother of a woman, who is not his brother.'],
    [1, 'The domain of f(x) = √(x − 3) is', 'x ≥ 3', 'x > 0', 'x ≤ 3', 'all real numbers', 'The number under the root must not be negative.'],
    [2, 'If f(x) = 2x + 3, its inverse is', '(x − 3)/2', '(x + 3)/2', '2x − 3', '1/(2x + 3)', 'Write y = 2x + 3 and solve for x.'],
  ],
  quadratics: [
    [1, 'The equation x² + x + 1 = 0 has', 'no real roots', 'two equal real roots', 'two different real roots', 'one root equal to zero', 'b² − 4ac = 1 − 4 = −3, below zero.'],
    [1, 'The value of i + i² + i³ + i⁴ is', '0', '1', 'i', '−1', 'i − 1 − i + 1 = 0.'],
    [2, 'The conjugate of 1/(1 + i) is', '(1 + i)/2', '(1 − i)/2', '1 − i', '(i − 1)/2', '1/(1 + i) = (1 − i)/2, and the conjugate changes the sign of i.'],
    [2, 'If one root of x² − 5x + k = 0 is 2, then k is', '6', '−6', '10', '3', '4 − 10 + k = 0.'],
  ],
  series: [
    [1, 'If a, b and c are in arithmetic progression, then', '2b = a + c', 'b² = ac', 'b = a + c', '2/b = 1/a + 1/c', 'The middle one is the average of its neighbours.'],
    [1, 'The geometric mean of 4 and 9 is', '6', '6.5', '36', '5', '√(4 × 9) = 6.'],
    [2, 'The sum of the first n odd numbers is', 'n²', 'n(n + 1)', 'n(n + 1)/2', '2n', '1 = 1, 1 + 3 = 4, 1 + 3 + 5 = 9.'],
  ],
  counting: [
    [1, 'The value of 0! is', '1', '0', 'not defined', 'infinite', 'There is one way to arrange nothing.'],
    [2, 'In how many ways can the letters of the word SHIP be arranged?', '24', '12', '16', '256', 'Four different letters: 4! = 24.'],
    [2, 'In how many ways can the letters of the word DECK be arranged so that D comes first?', '6', '24', '12', '4', 'The other three letters: 3! = 6.'],
    [3, 'In how many ways can the letters of the word BANANA be arranged?', '60', '720', '120', '360', '6!/(3! × 2!) = 720/12.'],
    [3, 'How many diagonals does a polygon with 8 sides have?', '20', '28', '16', '24', '⁸C₂ − 8 = 28 − 8.'],
  ],
  matrices: [
    [1, 'A square matrix has no inverse when its determinant is', '0', '1', '−1', 'not a whole number', 'The inverse divides by the determinant.'],
    [1, 'If A is a 2 × 3 matrix and B is a 3 × 4 matrix, then AB is of order', '2 × 4', '3 × 3', '4 × 2', 'not possible', 'The inner numbers match, and the outer ones remain.'],
    [2, 'For a skew-symmetric matrix, the elements on the main diagonal are', 'all zero', 'all one', 'all equal but not zero', 'any numbers', 'aᵢᵢ = −aᵢᵢ is possible only for zero.'],
    [2, 'If two rows of a determinant are exchanged, its value', 'changes its sign', 'stays the same', 'becomes zero', 'is doubled', 'If two rows are equal, it is zero.'],
  ],
  trigonometry: [
    [1, 'The value of sin² 20° + cos² 20° is', '1', '0', '2', '½', 'It is 1 for every angle.'],
    [1, 'The value of tan 45° + cot 45° is', '2', '1', '0', '√2', 'Both are 1.'],
    [2, 'The greatest value of 3 sin x + 4 cos x is', '5', '7', '1', '12', '√(3² + 4²) = 5.'],
    [2, 'The value of sin 75° is', '(√6 + √2)/4', '(√6 − √2)/4', '√3/2', '(√3 + 1)/2', 'sin(45° + 30°) = (1/√2)(√3/2) + (1/√2)(½).'],
    [2, 'The period of the function sin 2x is', 'π', '2π', 'π/2', '4π', 'It runs twice as fast as sin x.'],
    [2, 'The value of sin⁻¹(½) + cos⁻¹(½) is', 'π/2', 'π/3', 'π/6', 'π', 'sin⁻¹x + cos⁻¹x is always π/2.'],
  ],
  lines: [
    [1, 'The slope of a line parallel to the x-axis is', '0', '1', 'not defined', '−1', 'It does not rise at all. A line parallel to the y-axis has no slope.'],
    [1, 'The centre of the circle x² + y² − 4x + 6y = 12 is', '(2, −3)', '(−2, 3)', '(4, −6)', '(−4, 6)', 'The centre is (−g, −f) with 2g = −4 and 2f = 6.'],
    [2, 'The lines 2x + 3y = 5 and 4x + 6y = 9 are', 'parallel', 'perpendicular', 'the same line', 'crossing at the origin', 'Both have the slope −⅔, and they are not the same line.'],
  ],
  conics: [
    [1, 'The eccentricity of a parabola is', '1', '0', 'less than 1', 'more than 1', 'Each point is as far from the focus as from the directrix.'],
    [1, 'The eccentricity of a circle is', '0', '1', '½', 'infinite', 'Its two foci fall together in the centre.'],
    [2, 'The equation x²/16 + y²/25 = 1 is an ellipse whose longer axis lies along', 'the y-axis', 'the x-axis', 'the line y = x', 'no axis', '25 is the larger one and stands under y².'],
    [2, 'The path of a planet round the sun is', 'an ellipse', 'a parabola', 'a hyperbola', 'a perfect circle', 'The sun is in one of its foci.'],
  ],
  derivatives: [
    [1, 'The limit of (sin x)/x as x goes to 0 is', '1', '0', 'infinite', 'not defined', 'x has to be in radians.'],
    [1, 'The derivative of ln x is', '1/x', 'x', 'eˣ', '−1/x²', 'For x above zero.'],
    [2, 'The derivative of sin² x is', 'sin 2x', '2 sin x', 'cos² x', '−sin 2x', '2 sin x cos x = sin 2x.'],
    [2, 'The function |x| at x = 0 is', 'continuous but has no derivative', 'not continuous', 'continuous with derivative 0', 'continuous with derivative 1', 'The slope jumps from −1 to 1.'],
    [2, 'The derivative of eˢⁱⁿˣ, that is e to the power sin x, is', 'cos x · e^(sin x)', 'e^(sin x)', 'e^(cos x)', 'sin x · e^(cos x)', 'Chain rule: the outside, times the derivative of the inside.'],
  ],
  uses: [
    [1, 'At a point where a smooth curve has a local maximum, the slope of its tangent is', '0', '1', 'infinite', 'negative', 'The tangent is level.'],
    [2, 'For f′(a) = 0 and f″(a) > 0, the function has at a', 'a minimum', 'a maximum', 'a jump', 'a point where it is not defined', 'The slope goes from negative to positive.'],
    [2, 'Of all rectangles with the same perimeter, the largest area belongs to', 'the square', 'the longest one', 'the one with sides 2 : 1', 'all have the same area', 'With a fixed sum of sides, the product is greatest when they are equal.'],
  ],
  integration: [
    [1, 'The integral of 1/x is', 'ln |x| + C', '−1/x² + C', 'x + C', 'eˣ + C', 'It is the reverse of the derivative of ln x.'],
    [2, 'The integral of x³ from −2 to 2 is', '0', '8', '4', '16', 'The function is odd, so the two halves cancel.'],
    [2, 'The integral of sin² x from 0 to π/2 is', 'π/4', 'π/2', '1', '½', 'sin² x is ½ on average, over a length of π/2.'],
    [2, 'The integral of x·eˣ is', 'eˣ(x − 1) + C', 'eˣ(x + 1) + C', 'x²eˣ/2 + C', 'xeˣ + C', 'By parts: xeˣ − ∫eˣ dx.'],
    [2, 'The area between the curve y = sin x and the x-axis from 0 to π is', '2', '1', '0', 'π', '[−cos x] from 0 to π = 1 + 1.'],
  ],
  equations: [
    [1, 'The order of the equation d²y/dx² + (dy/dx)³ + y = 0 is', '2', '3', '1', '5', 'The highest derivative is the second one.'],
    [1, 'The degree of the equation (d²y/dx²)³ + (dy/dx)⁴ = x is', '3', '4', '2', '7', 'It is the power of the highest derivative.'],
    [2, 'The solution of dy/dx = y/x is', 'y = Cx', 'y = Cx²', 'xy = C', 'y = x + C', 'dy/y = dx/x gives ln y = ln x + c.'],
    [2, 'The integrating factor of dy/dx + y/x = x² is', 'x', '1/x', 'eˣ', 'x²', 'e^(∫dx/x) = e^(ln x) = x.'],
    [2, 'The equation of a population that grows in proportion to itself is dP/dt = kP. Its solution is', 'P = P₀·e^(kt)', 'P = P₀ + kt', 'P = P₀·t^k', 'P = P₀/(1 + kt)', 'dP/P = k dt.'],
    [1, 'The general solution of a differential equation of the second order contains', 'two constants', 'one constant', 'three constants', 'no constant', 'One for each integration.'],
  ],
  vectors: [
    [1, 'Two vectors are at a right angle when their', 'dot product is zero', 'cross product is zero', 'sum is zero', 'lengths are equal', 'a·b = |a||b| cos 90° = 0.'],
    [1, 'The value of i × j is', 'k', '0', '−k', '1', 'i, j and k follow each other in a circle.'],
    [2, 'If |a + b| = |a − b|, then the angle between a and b is', '90°', '0°', '45°', '180°', 'Squaring both sides gives 4a·b = 0.'],
    [2, 'A line makes equal angles with the three axes. The cosine of each angle is', '1/√3', '1/3', '1/2', '1/√2', 'Three equal squares add up to 1.'],
  ],
  probability: [
    [1, 'The probability of an event that is certain is', '1', '0', '½', '100', 'Probabilities lie between 0 and 1.'],
    [1, 'Two coins are thrown. The probability of at least one head is', '3/4', '1/2', '1/4', '1', '1 − P(no head) = 1 − 1/4.'],
    [2, 'Two dice are thrown. The probability that the sum is 7 is', '1/6', '1/12', '7/36', '1/7', 'Six of the 36 results: 1+6, 2+5, 3+4 and the reverse.'],
    [2, 'A card is drawn from a pack of 52. The probability that it is a king or a heart is', '4/13', '17/52', '1/4', '1/13', '4 + 13 − 1 = 16 of 52.'],
    [1, 'The mode of the numbers 3, 5, 5, 7, 9 is', '5', '5.8', '7', '6', 'It is the number that comes most often.'],
    [2, 'Each of ten numbers is made larger by 4. The variance', 'does not change', 'rises by 4', 'rises by 16', 'becomes 4 times as large', 'The numbers move together, so their spread stays.'],
  ],
};
