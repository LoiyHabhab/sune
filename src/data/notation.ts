/** Letters turn clockwise as you look straight at that face. */
export const NOTATION: { move: string; meaning: string }[] = [
  { move: 'R', meaning: 'Right face, a quarter turn clockwise (the front of it goes up).' },
  { move: 'L', meaning: 'Left face, clockwise (the front of it goes down).' },
  { move: 'U', meaning: 'Top face, clockwise seen from above (the front of it goes left).' },
  { move: 'D', meaning: 'Bottom face, clockwise seen from below (the front of it goes right).' },
  { move: 'F', meaning: 'Front face, clockwise (the top of it goes right).' },
  { move: 'B', meaning: 'Back face, clockwise seen from behind (the top of it goes left).' },
  { move: "R'", meaning: 'Say "R prime". A prime turns the same layer the other way, counter-clockwise.' },
  { move: 'R2', meaning: 'A half turn. Direction does not matter.' },
  { move: 'r', meaning: 'Wide turn: the right face and the middle slice together, in the direction of R. Also written Rw.' },
  { move: 'l', meaning: 'Wide turn: the left face and the middle slice together, in the direction of L.' },
  { move: 'u', meaning: 'Wide turn: the top two layers together, in the direction of U.' },
  { move: 'd', meaning: 'Wide turn: the bottom two layers together, in the direction of D.' },
  { move: 'f', meaning: 'Wide turn: the front two layers together, in the direction of F.' },
  { move: 'b', meaning: 'Wide turn: the back two layers together, in the direction of B.' },
  { move: 'M', meaning: 'The slice between left and right, in the direction of L (the front goes down).' },
  { move: 'E', meaning: 'The slice between top and bottom, in the direction of D (the front goes right).' },
  { move: 'S', meaning: 'The slice between front and back, in the direction of F (the top goes right).' },
  { move: 'x', meaning: 'Turn the whole cube in the direction of R: the front becomes the top.' },
  { move: 'y', meaning: 'Turn the whole cube in the direction of U: the right side becomes the front.' },
  { move: 'z', meaning: 'Turn the whole cube in the direction of F: the left side becomes the top.' },
]

/** Short move groups that show up inside dozens of algorithms. Learn these as one motion each. */
export const TRIGGERS: { name: string; alg: string; note: string }[] = [
  { name: 'Righty trigger', alg: "R U R' U'", note: 'The most common trigger. Cubers usually call it the sexy move. Six in a row bring the cube back to where it started.' },
  { name: 'Righty, reversed', alg: "U R U' R'", note: 'The righty trigger played backwards. As an F2L move it inserts a joined pair into the front right slot.' },
  { name: 'Lefty trigger', alg: "L' U' L U", note: 'The mirror of the righty trigger, for the left hand.' },
  { name: 'Sledgehammer', alg: "R' F R F'", note: 'Inserts an F2L pair without a U turn, and ends many OLLs. Push F with the right index finger or thumb.' },
  { name: 'Hedgeslammer', alg: "F R' F' R", note: 'The sledgehammer played backwards. Solves F2L case 2 on its own.' },
  { name: 'Sune', alg: "R U R' U R U2 R'", note: 'Twists three top corners and keeps the yellow cross. Your first last-layer algorithm.' },
  { name: 'Antisune', alg: "R U2 R' U' R U' R'", note: 'The Sune played backwards.' },
  { name: 'Fat Sune', alg: "r U R' U R U2 r'", note: 'A Sune with wide first and last turns. This is OLL 7.' },
  { name: 'Line trigger', alg: "F R U R' U' F'", note: 'A righty trigger between F and F\'. Turns a yellow line into a cross.' },
  { name: 'L trigger', alg: "f R U R' U' f'", note: 'The same with a wide f. Turns a yellow L into a cross.' },
  { name: 'Corner twister', alg: "R' D' R D", note: 'Do it twice or four times to twist the corner at the top front right. The last step of the beginner method.' },
  { name: 'Niklas', alg: "U R U' L' U R' U' L", note: 'Cycles three top corners. Used to place corners in the beginner method.' },
]
