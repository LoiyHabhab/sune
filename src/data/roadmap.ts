import type { RoadmapStep } from './types'

const oll = (...n: number[]) => n.map((i) => `oll-${i}`)
const pll = (...n: string[]) => n.map((i) => `pll-${i}`)
const f2l = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `f2l-${from + i}`)

/** Times are typical averages of people who practise, not rules. Cases are in learning order. */
export const ROADMAP: RoadmapStep[] = [
  {
    id: 'first-solve',
    title: 'Solve it without help',
    target: 'Any time, then under 2 minutes',
    why: 'You need to know where pieces belong before speed means anything.',
    drills: ['Pick Easy in the Solve tab, scan your cube and follow the steps. Do that for five solves, then try five without looking.', 'Say out loud what each step is for before you do it.', 'Learn the turn letters well enough to read R U R\' U\' without thinking.'],
    guide: { method: 'beginner', label: 'Open the Easy guide' },
  },
  {
    id: 'finger-tricks',
    title: 'Turn with your fingers, not your wrists',
    target: 'About 1:30',
    why: 'Good habits are cheap now and expensive to fix later. Every algorithm after this is built from the same few motions.',
    drills: ['Home grip: thumbs on the front, fingers on the back. Push U with the right index finger and U\' with the left.', 'Do R U R\' U\' (the "righty trigger") six times without stopping; the cube returns to where it started. Aim for smooth, then for under 5 seconds.', 'Flick U2 with index then middle finger.', 'Turn only as fast as you can without locking up.'],
  },
  {
    id: 'cross',
    title: 'White cross on the bottom',
    target: 'About 1:15',
    why: 'Solving the cross face down lets you see the first pair before the cross is done.',
    drills: ['Put white edges straight onto the bottom, without gathering them around the yellow centre first.', 'Work out a whole cross with no timer, then do it with your eyes closed.', 'Count your moves. Eight is always enough; most crosses need six or seven.'],
  },
  {
    id: 'intuitive-f2l',
    title: 'Pairs instead of single pieces',
    target: 'About 45 seconds',
    why: 'Solving a corner and its edge together removes a whole step and is the biggest single gain from the beginner method.',
    drills: ['Learn the first four F2L cases, where the pair goes straight in. Every other case is a way of reaching one of them.', 'Solve pairs slowly and ask why each move is there.', 'Do ten solves that stop when the first two layers are done.'],
    cases: f2l(1, 24),
    guide: { method: 'cfop2', label: 'Follow it on a cube with 2-look CFOP' },
  },
  {
    id: 'two-look-ll',
    title: '2-look OLL and 2-look PLL',
    target: 'About 35 seconds',
    why: '16 algorithms solve every last layer in at most four steps, and all of them stay in use in full CFOP.',
    drills: ['Start with the yellow line and the yellow L. A lone yellow centre is just both, one after the other. Then Sune and Antisune.', 'Learn one or two a day, and repeat yesterday\'s first.', 'Practise naming the case before your hands start.'],
    cases: [...oll(45, 44, 2, 27, 26, 21, 22, 24, 23, 25), ...pll('ua', 'ub', 'h', 'z', 't', 'y')],
    guide: { method: 'cfop2', label: 'Follow it on a cube with 2-look CFOP' },
  },
  {
    id: 'full-pll',
    title: 'Full PLL',
    target: 'About 25 to 30 seconds',
    why: 'Only 15 new algorithms, and they remove one stop from most solves. Learn these before full OLL.',
    drills: ['Learn at most two a day. Jb and F are easy once you know T.', 'Learn pairs together: Aa with Ab, Ra with Rb, then the four G perms.', 'Recognise from the front and right faces only, without turning the cube.', 'Guess the final U turn before the algorithm ends.'],
    cases: pll('jb', 'ja', 'f', 'aa', 'ab', 'ra', 'rb', 'ga', 'gb', 'gc', 'gd', 'v', 'na', 'nb', 'e'),
  },
  {
    id: 'f2l-efficiency',
    title: 'Efficient F2L and look-ahead',
    target: 'About 20 seconds',
    why: 'F2L is about half of the solve, and most of the waste is pausing to search, not slow turning.',
    drills: ['Turn slowly enough that you never stop. Find the next pair while you insert this one.', 'Learn better answers for pieces stuck in the slot.', 'Solve pairs into the back slots without rotating.', 'Plan the cross and the first pair together in inspection.', 'Film a solve and count the pauses.'],
    cases: f2l(25, 41),
  },
  {
    id: 'full-oll',
    title: 'Full OLL',
    target: 'About 15 to 18 seconds',
    why: 'It saves one stop per solve, but it is 47 new algorithms, so it pays off only when F2L already flows.',
    drills: ['Learn one shape at a time. Many cases are mirrors of each other.', 'Do the common shapes first and leave the dots for last.', 'Keep using 2-look for the cases you do not know yet.'],
    cases: oll(33, 5, 6, 7, 8, 9, 10, 35, 37, 48, 47, 51, 56, 52, 55, 57, 28, 46, 34, 43, 31, 32, 36, 38, 39, 40, 11, 12, 13, 14, 15, 16, 53, 54, 49, 50, 41, 42, 29, 30, 1, 3, 4, 17, 18, 19, 20),
    guide: { method: 'cfop', label: 'Follow it on a cube with Full CFOP' },
  },
  {
    id: 'beyond',
    title: 'Sub-15 and beyond',
    target: 'Under 15 seconds',
    why: 'You know every case now. What is left is planning, flow and choosing better solutions.',
    drills: ['Plan the cross and first pair in every solve, then try to follow the second pair.', 'Drill the last layer until recognition and execution take under 4 seconds together.', 'Compare your solves with recorded solves by fast cubers and ask why they chose each pair.', 'Predict which slot to solve last so the final pair is easy.', 'Look at COLL or winter variation only once your last layer is no longer the slow part.', 'Track the average of 50 or 100 solves, not your best one.'],
  },
]
