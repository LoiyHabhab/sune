import { FACES, SOLVED, algPerm, applyAlg, invertAlg, isSolved, parseAlg, type Facelets, type Move } from '../core/cube'
import { CORNERS, EDGES, normalizeRotation } from '../core/pieces'
import type { Method } from '../solver/types'
import { ALGS } from './algs'
import { caseState } from './cases'
import { ROADMAP } from './roadmap'

/** One card of a lesson. The cube above always shows exactly what the card says. */
export type Page = { title: string; text: string; /** Sticker positions to point out; everything else dims. */ focus?: number[] } & (
  /** Watch: `play` runs in a loop with arrows, or `frames` change one after the other. */
  | { kind: 'look'; cube: Facelets; play?: Move[]; frames?: Facelets[] }
  /** Make these turns, one arrow at a time. */
  | { kind: 'turn'; cube: Facelets; moves: Move[] }
  /** Answer a question about what the cube shows. */
  | { kind: 'ask'; cube: Facelets; play?: Move[]; options: string[]; answer: number; why: string }
  /** Do one stage alone on a mixed cube, with help on request. */
  | { kind: 'try'; stage: string; method: Method; last?: boolean; done: (s: Facelets) => boolean; goal: Facelets }
  /** Take it to the real cube. */
  | { kind: 'own'; cube: Facelets; steps: string[] }
)
export interface Lesson {
  id: string; title: string; about: string; group: 'first' | 'fast'
  /** What the cube looks like at the end of the lesson. */
  goal: Facelets
  pages: Page[]
  /** Stage of the Easy guide that this lesson explains. */
  stage?: string
}

// ---------------------------------------------------------------- pictures

type Show = (label: number) => boolean
const CUBIES = [...CORNERS, ...EDGES], faces = (c: readonly number[]) => c.map((i) => FACES[Math.floor(i / 9)])
/** Labels of the pieces with these home colours, such as "UF" for white and green. */
const only = (...names: string[]): Show => { const s = new Set(CUBIES.filter((c) => names.some((n) => n.length === c.length && faces(c).every((f) => n.includes(f)))).flat()); return (l) => s.has(l) }
const both = (...a: Show[]): Show => (l) => a.some((f) => f(l))
/** Yellow on top and green in front, then these turns. Grey stickers do not matter yet. */
const held = (setup: string | readonly Move[], show: Show = () => true): Facelets => Array.from(algPerm(['z2', ...(typeof setup === 'string' ? parseAlg(setup) : setup)]), (l) => (l % 9 === 4 || show(l) ? FACES[Math.floor(l / 9)] : '.')).join('')
/** The position that these turns finish. */
const before = (moves: string, show?: Show) => held(invertAlg(parseAlg(moves)), show)
const m = parseAlg

const W_EDGES = only('UF', 'UR', 'UL', 'UB'), W_LAYER = both(W_EDGES, only('UFR', 'UFL', 'UBR', 'UBL')), TWO = both(W_LAYER, only('FR', 'FL', 'BR', 'BL'))
const Y_EDGES_UP: Show = (l) => [28, 30, 32, 34].includes(l), Y_UP: Show = (l) => l >= 27 && l < 36
const Y_EDGES = only('DF', 'DR', 'DL', 'DB')
const NONE: Show = () => false
const DAISY = 'F2 R2 B2 L2', SEXY = "R U R' U'", SUNE = "R U R' U R U2 R'", CROSS = "F R U R' U' F'", CYCLE = "U R U' L' U R' U' L", TWIST = "R' D' R D"
const RIGHT = "U R U' R' U' F' U F", LEFT = "U' L' U L U F U' F'"
const times = (a: string, n: number) => Array(n).fill(a).join(' ')

// ---------------------------------------------------------------- has it been done?

const plain = (s: Facelets) => applyAlg(s, normalizeRotation(s))
const home = (show: Show) => { const need = [...SOLVED].flatMap((_, i) => (show(i) ? [i] : [])); return (s: Facelets) => { const t = plain(s); return need.every((i) => t[i] === SOLVED[i]) } }
const twoLayers = home(TWO)
export const DONE: Record<string, (s: Facelets) => boolean> = {
  'Daisy': (s) => { const t = plain(s); return [28, 30, 32, 34].every((i) => t[i] === 'U') },
  'White cross': home(W_EDGES), 'White corners': home(W_LAYER), 'Middle layer': twoLayers,
  'Yellow cross': (s) => { const t = plain(s); return twoLayers(s) && [28, 30, 32, 34].every((i) => t[i] === 'D') },
  'Yellow edges': home(both(TWO, Y_EDGES)),
  'Place yellow corners': (s) => { const t = plain(s); return home(both(TWO, Y_EDGES))(s) && CORNERS.slice(4).every((c) => c.map((i) => t[i]).sort().join() === faces(c).sort().join()) },
  'Twist yellow corners': isSolved,
  'Cross': home(W_EDGES), 'F2L': twoLayers, 'OLL': isSolved,
}
const attempt = (stage: string, title: string, text: string, goal: Facelets, method: Method = 'beginner', last = false): Page => ({ kind: 'try', stage, title, text, method, last, done: DONE[stage], goal })
const byId = (id: string) => ALGS.find((c) => c.id === id)!
const caseTurns = (id: string, title: string, text: string): Page => ({ kind: 'turn', title, text, cube: caseState(byId(id)), moves: parseAlg(byId(id).alg) })

// ---------------------------------------------------------------- from nothing to a first solve

const FIRST: Lesson[] = [
  {
    id: 'pieces', group: 'first', title: 'Meet your cube', about: 'Three kinds of pieces, and the one big secret', goal: held('', NONE),
    pages: [
      { kind: 'look', title: 'It is done in layers', text: 'Nobody solves a cube side by side. You build it like a cake: the bottom layer, then the middle, then the top. Watch it grow.', cube: held('', W_LAYER), frames: [held('', NONE), held('', W_LAYER), held('', TWO), held('')] },
      { kind: 'look', title: 'Centres never move', text: 'The middle piece of each side only spins in place. So the yellow centre always tells you which side will be yellow.', cube: held('', NONE), play: m('R U F L') },
      { kind: 'look', title: 'Edges have two colours', text: 'There are 12 edges. Each sits between two centres.', cube: held('', (l) => EDGES.flat().includes(l)) },
      { kind: 'look', title: 'Corners have three colours', text: 'There are 8 corners. A corner can never become an edge, however you turn.', cube: held('', (l) => CORNERS.flat().includes(l)) },
      { kind: 'ask', title: 'Which kind is this?', text: 'Look at the bright piece and count its colours.', cube: held(''), focus: [...EDGES[8]], options: ['Centre', 'Edge', 'Corner'], answer: 1, why: 'Two colours, so it is an edge.' },
      { kind: 'ask', title: 'And this one?', text: 'Count its colours again.', cube: held(''), focus: [...CORNERS[0]], options: ['Centre', 'Edge', 'Corner'], answer: 2, why: 'Three colours, so it is a corner.' },
      { kind: 'look', title: 'The secret: every piece has one home', text: 'This edge is green and white. Its only home is between the green centre and the white centre. Solving means bringing pieces home, one after another.', cube: held('F2', only('UF')), play: m('F2') },
    ],
  },
  {
    id: 'turns', group: 'first', title: 'Hold it and turn it', about: 'How to hold the cube, and what the letters mean', goal: held(''),
    pages: [
      { kind: 'look', title: 'Hold it like this', text: 'Yellow centre on top, green centre facing you. White is underneath. Keep it this way unless a step tells you otherwise.', cube: SOLVED, play: ['z2'] },
      { kind: 'turn', title: 'R is the right side', text: 'R means: push the right side up, away from you. Follow the arrow: drag the right side of this cube, or tap the button to see it.', cube: held(''), moves: ['R'] },
      { kind: 'turn', title: "The little mark means back", text: "R' is said \"R prime\". It is the same side, turned the other way: pull it down, towards you.", cube: held('R'), moves: ["R'"] },
      { kind: 'turn', title: 'U is the top', text: "U is short for up. U turns the top layer to the left. U' brings it back to the right.", cube: held(''), moves: m("U U'") },
      { kind: 'turn', title: 'F is the front', text: "F turns the side facing you like a clock hand. F' goes back.", cube: held(''), moves: m("F F'") },
      { kind: 'turn', title: 'L is the left side', text: "L pulls the left side down, towards you. L' pushes it back up. It is the mirror of the right side.", cube: held(''), moves: m("L L'") },
      { kind: 'turn', title: 'D is the bottom, B is the back', text: 'D is short for down. You need these two far less often, so there is no need to learn them by heart now.', cube: held(''), moves: m("D D' B B'") },
      { kind: 'turn', title: 'A 2 means twice', text: 'R2 is the right side turned twice, so half way round. The direction does not matter.', cube: held(''), moves: m('R2 R2') },
      { kind: 'ask', title: 'Which turn was that?', text: 'Watch the cube. Which letter did it just do?', cube: held(''), play: ['R'], options: ['R', "R'", 'U', 'F'], answer: 0, why: 'The right side went up, so that is R.' },
      { kind: 'ask', title: 'And that?', text: 'Watch which layer moves, and which way.', cube: held(''), play: ["U'"], options: ['U', "U'", "R'", 'L'], answer: 1, why: "The top went to the right, so that is U'." },
      { kind: 'turn', title: 'The four turns you will use most', text: 'Right side up, top left, right side down, top right. Say it out loud: up, left, down, right.', cube: held(''), moves: m(SEXY) },
      { kind: 'look', title: 'It looks like a mess, but it is not', text: 'Do those four turns six times and everything comes back. Try it on your own cube. Always finish a set of turns, even when it looks wrong halfway.', cube: held(''), play: m(times(SEXY, 6)) },
    ],
  },
  {
    id: 'daisy', group: 'first', title: 'Make a daisy', about: 'Four white petals around the yellow centre', stage: 'Daisy', goal: held(DAISY, W_EDGES),
    pages: [
      { kind: 'look', title: 'This is the goal', text: 'A daisy: yellow centre on top, a white petal on each of the four edges around it. The corners do not matter.', cube: held(DAISY, W_EDGES) },
      { kind: 'look', title: 'Look only at white edges', text: 'There are just four pieces to find: the edges with white on them. Ignore every grey piece here, whatever colour it has on your cube.', cube: held("F2 R2 U F L' B D' R", W_EDGES) },
      { kind: 'turn', title: 'White in the middle row', text: 'The easiest case. Turn the side that the white sticker will ride up on. One turn and it is a petal.', cube: held('F2 F', only('UF')), moves: ["F'"] },
      { kind: 'turn', title: 'White on the bottom', text: 'Turn that side twice. The white comes all the way up.', cube: held('', only('UF')), moves: ['F2'] },
      { kind: 'turn', title: 'White on the side of the top', text: 'It is on top but shows the wrong side. Turn its side once, so it lands in the middle row. From there you know what to do.', cube: held('F2 F R', only('UF')), moves: m("R' F'") },
      { kind: 'turn', title: 'Do not knock out a petal', text: 'A petal already sits where the new one will land. Turn the top first so there is an empty place, then bring the new one up.', cube: held("F2 L2 F U'", only('UF', 'UR')), moves: m("U F'") },
      attempt('Daisy', 'Now you', 'Make the daisy on this mixed cube. There is no hurry, and Hint shows one turn whenever you want it.', held(DAISY, W_EDGES)),
      { kind: 'own', title: 'On your own cube', text: 'Your turn, with the real thing.', cube: held(DAISY, W_EDGES), steps: ['Hold yellow on top.', 'Bring up the four white edges, one at a time.', 'Four white petals around yellow? Go on to the next lesson.'] },
    ],
  },
  {
    id: 'white-cross', group: 'first', title: 'White cross', about: 'Send each petal down to its own side', stage: 'White cross', goal: applyAlg(held('', W_EDGES), 'x2'),
    pages: [
      { kind: 'look', title: 'This is the goal', text: 'A white cross where each arm also matches the centre beside it: green by green, orange by orange. White will be at the bottom; here you see it from below.', cube: applyAlg(held('', W_EDGES), 'x2') },
      { kind: 'look', title: 'Each petal has a second colour', text: 'Look at the side of a petal. This one is green, so it belongs to the green centre.', cube: held('F2 U', only('UF')) },
      { kind: 'turn', title: 'Match it, then turn twice', text: 'Turn the top until green sits above the green centre. Then turn that side twice, and the petal goes down to white.', cube: held('F2 U', only('UF')), moves: m("U' F2") },
      { kind: 'turn', title: 'Same for all four', text: 'Take any petal, turn the top until its side colour meets its centre, then turn that side twice.', cube: before("U F2 U R2 B2 U L2", W_EDGES), moves: m("U F2 U R2 B2 U L2") },
      attempt('White cross', 'Now you', 'The daisy is done. Send the four petals down. Remember: match the side first.', held('', W_EDGES)),
      { kind: 'own', title: 'On your own cube', text: 'Turn your daisy into a cross.', cube: applyAlg(held('', W_EDGES), 'x2'), steps: ['Yellow on top. Pick any petal.', 'Turn the top until its side matches the centre below it.', 'Turn that side twice. Do all four.', 'Look underneath: a white cross, and every arm matches its side.'] },
    ],
  },
  {
    id: 'white-corners', group: 'first', title: 'White corners', about: 'Finish the whole bottom layer', stage: 'White corners', goal: held('', W_LAYER),
    pages: [
      { kind: 'look', title: 'This is the goal', text: 'The whole bottom layer is done: white underneath, and a full row of matching colours all the way round.', cube: held('', W_LAYER) },
      { kind: 'look', title: 'Find a corner with white', text: 'This one is white, green and orange. So its home is between green and orange. Grey pieces do not matter yet.', cube: before("R U R'", both(W_EDGES, only('UFL'))), focus: [8, 9, 20, 22, 13] },
      { kind: 'turn', title: 'Park it above its home', text: 'Turn the top until the corner is right above its place, between its own two colours. Hold the cube so that spot is at the front right.', cube: before("U R U R'", both(W_EDGES, only('UFL'))), moves: ['U'] },
      { kind: 'turn', title: 'Then up, left, down, right', text: "These are the four turns you know: R U R' U'. Repeat them until the corner drops in with white at the bottom. Here it takes one round.", cube: before(SEXY, W_LAYER), moves: m(SEXY) },
      { kind: 'turn', title: 'Sometimes it takes more rounds', text: 'If white faces up, it takes three rounds. The cross seems to break in between, and comes back at the end of every round. Keep going.', cube: before(times(SEXY, 3), W_LAYER), moves: m(times(SEXY, 3)) },
      { kind: 'turn', title: 'A shortcut for later', text: "When white faces you, F' U' F does it in three turns instead of five rounds. You can skip this for now.", cube: before("F' U' F", W_LAYER), moves: m("F' U' F") },
      { kind: 'turn', title: 'Stuck in the wrong place?', text: "A white corner at the bottom, but wrong or twisted: hold it at the front right and do R U R'. That lifts it to the top, and you can start fresh.", cube: before(times(SEXY, 2), W_LAYER), moves: m("R U R'") },
      attempt('White corners', 'One corner left', 'Three corners are home. Find the last one and bring it in.', held('', W_LAYER), 'beginner', true),
      attempt('White corners', 'Now all four', 'Turn the whole cube with the button below to get each corner to the front right.', held('', W_LAYER)),
      { kind: 'own', title: 'On your own cube', text: 'Finish your first layer.', cube: held('', W_LAYER), steps: ['Yellow on top. Find a white corner in the top layer.', 'Park it above its home, at the front right.', "Repeat R U R' U' until it is in, white at the bottom.", 'Turn the whole cube for the next one.'] },
    ],
  },
  {
    id: 'middle', group: 'first', title: 'Middle layer', about: 'Four edges, and then two thirds are done', stage: 'Middle layer', goal: held('', TWO),
    pages: [
      { kind: 'look', title: 'This is the goal', text: 'Two layers done. Only four edges are missing, and none of them has yellow on it.', cube: held('', TWO) },
      { kind: 'ask', title: 'Does this edge go in the middle?', text: 'Look at the bright edge on top. The middle layer has no yellow.', cube: before(RIGHT), focus: [7, 19], options: ['Yes', 'No'], answer: (() => { const s = before(RIGHT); return s[7] === 'D' || s[19] === 'D' ? 1 : 0 })(), why: 'No yellow on either side, so its home is in the middle layer.' },
      { kind: 'turn', title: 'Make an upside-down T', text: 'Turn the top until the front of the edge matches the centre below it. Here: green on green. Now look at its top colour to see where it goes.', cube: before(`U ${RIGHT}`, both(W_LAYER, only('FL'))), moves: ['U'] },
      { kind: 'turn', title: 'It goes to the right', text: 'Its top is orange, and orange is on your right. First turn the top away from it, then right side up, top back, right side down, and the front finishes it.', cube: before(RIGHT, TWO), moves: m(RIGHT) },
      { kind: 'turn', title: 'It goes to the left', text: 'Its top is red, and red is on your left. It is the same trick in a mirror, starting with the left hand.', cube: before(LEFT, TWO), moves: m(LEFT) },
      { kind: 'look', title: 'No edge without yellow on top?', text: 'Then one is stuck in the middle, but wrong. Hold it at the front right and do the right-hand turns once. That pops it out to the top.', cube: before(times(RIGHT, 2), TWO), play: m(RIGHT) },
      attempt('Middle layer', 'One edge left', 'Three are in. Match the last one with its centre, then send it left or right.', held('', TWO), 'beginner', true),
      attempt('Middle layer', 'Now the whole layer', 'Same again, from the start of the middle layer.', held('', TWO)),
      { kind: 'own', title: 'On your own cube', text: 'Do the middle layer.', cube: held('', TWO), steps: ['Find a top edge without yellow.', 'Match its front with the centre below.', `To the right: ${RIGHT}`, `To the left: ${LEFT}`, 'Two layers done? Look how far you have come.'] },
    ],
  },
  {
    id: 'yellow-cross', group: 'first', title: 'Yellow cross', about: 'One short set of turns, up to three times', stage: 'Yellow cross', goal: held('', both(TWO, Y_EDGES_UP)),
    pages: [
      { kind: 'look', title: 'This is the goal', text: 'A yellow cross on top. Its sides need not match yet, and the corners do not matter at all.', cube: held('', both(TWO, Y_EDGES_UP)) },
      { kind: 'look', title: 'You will see one of these', text: 'Look only at the yellow edges on top: a single dot, a corner shape, a line, or already a cross.', cube: before(CROSS, both(TWO, Y_EDGES_UP)), frames: [before(`${CROSS} U2 ${CROSS} ${CROSS}`, both(TWO, Y_EDGES_UP)), before(`${CROSS} ${CROSS}`, both(TWO, Y_EDGES_UP)), before(CROSS, both(TWO, Y_EDGES_UP)), held('', both(TWO, Y_EDGES_UP))] },
      { kind: 'turn', title: 'Line: hold it flat', text: 'Turn the top until the line runs from left to right. Then: front, up, left, down, right, front back. The middle four are the ones you know.', cube: before(CROSS, both(TWO, Y_EDGES_UP)), moves: m(CROSS) },
      { kind: 'turn', title: 'Corner shape: back and left', text: "Hold it so the two yellow edges point to the back and to the left, like nine o'clock. Do the turns twice.", cube: before(`${CROSS} ${CROSS}`, both(TWO, Y_EDGES_UP)), moves: m(`${CROSS} ${CROSS}`) },
      { kind: 'look', title: 'Only a dot?', text: 'Do the turns once from any side and you get a corner shape. Carry on from there.', cube: before(`${CROSS} U2 ${CROSS} ${CROSS}`, both(TWO, Y_EDGES_UP)), play: m(CROSS) },
      attempt('Yellow cross', 'Now you', 'Look at the shape, turn the top so it sits right, then do the turns.', held('', both(TWO, Y_EDGES_UP))),
      { kind: 'own', title: 'On your own cube', text: 'Make your yellow cross.', cube: held('', both(TWO, Y_EDGES_UP)), steps: ['Line flat, or corner shape at the back and left.', CROSS, 'Look again and repeat until there is a cross.'] },
    ],
  },
  {
    id: 'yellow-edges', group: 'first', title: 'Match the yellow cross', about: 'Each arm meets its own side', stage: 'Yellow edges', goal: held('', both(TWO, Y_EDGES)),
    pages: [
      { kind: 'look', title: 'This is the goal', text: 'The yellow cross, with every arm matching the centre of its side.', cube: held('', both(TWO, Y_EDGES)) },
      { kind: 'look', title: 'Find two that match', text: 'Turn the top slowly and look at the sides. You can always get at least two arms to match their centres. All four? Then you are done here.', cube: held([...invertAlg(m(`${SUNE} U`)), "U'"], both(TWO, Y_EDGES)), play: ['U'] },
      { kind: 'turn', title: 'Hold the two at the back and right', text: 'Turn the whole cube so the matching arms are at the back and on the right. Then do these turns, called the Sune. This app is named after it.', cube: before(`${SUNE} U`, both(TWO, Y_EDGES)), moves: m(`${SUNE} U`) },
      { kind: 'look', title: 'Matching arms opposite each other?', text: 'Do the Sune once from any side. After that, two neighbours will match, and you know what to do.', cube: before(`${SUNE} U' ${SUNE}`, both(TWO, Y_EDGES)), play: m(SUNE) },
      attempt('Yellow edges', 'Now you', 'Turn the top until two arms match, hold them at the back and right, then do the Sune.', held('', both(TWO, Y_EDGES))),
      { kind: 'own', title: 'On your own cube', text: 'Match your cross.', cube: held('', both(TWO, Y_EDGES)), steps: ['Turn the top until two arms match.', 'Hold them at the back and on the right.', `${SUNE}, then turn the top until all match.`] },
    ],
  },
  {
    id: 'place-corners', group: 'first', title: 'Place the last corners', about: 'Right place first, right way round later', stage: 'Place yellow corners', goal: before(`${times(TWIST, 2)} U ${times(TWIST, 4)} U'`),
    pages: [
      { kind: 'look', title: 'This is the goal', text: 'Every corner sits between its own three colours. Some may still be twisted, and that is fine for now.', cube: before(`${times(TWIST, 2)} U ${times(TWIST, 4)} U'`) },
      { kind: 'look', title: 'Find one that is already right', text: 'Look for a corner whose three colours are the same as the three sides it touches, even if it is twisted. The bright one is right.', cube: before(CYCLE), focus: [8, 9, 20] },
      { kind: 'turn', title: 'Keep it at the front right', text: 'Hold the good corner at the front right. These turns leave it alone and move the other three round. The hands take turns: right, left, right, left.', cube: before(CYCLE), moves: m(CYCLE) },
      { kind: 'look', title: 'Still not right?', text: 'Do the same turns once more. If no corner was right to begin with, do them once from any side, and then one will be.', cube: before(times(CYCLE, 2)), play: m(times(CYCLE, 2)) },
      attempt('Place yellow corners', 'Now you', 'Find the good corner, bring it to the front right with the button below, then do the turns.', before(`${times(TWIST, 2)} U ${times(TWIST, 4)} U'`)),
      { kind: 'own', title: 'On your own cube', text: 'Put your last corners in place.', cube: before(`${times(TWIST, 2)} U ${times(TWIST, 4)} U'`), steps: ['Find a corner that has the right three colours for its place.', 'Hold it at the front right.', CYCLE, 'Once more if the others are not right yet.'] },
    ],
  },
  {
    id: 'twist-corners', group: 'first', title: 'Twist the last corners', about: 'The final step, and where most people panic', stage: 'Twist yellow corners', goal: held(''),
    pages: [
      { kind: 'look', title: 'The last step', text: 'Only some corners are twisted. You turn each one until yellow is on top, always at the front right.', cube: before(`${times(TWIST, 2)} U ${times(TWIST, 4)} U'`), focus: [...CORNERS[0], ...CORNERS[1], ...CORNERS[2], ...CORNERS[3]] },
      { kind: 'turn', title: 'Down, across, up, back', text: "Repeat R' D' R D until the front right corner shows yellow on top. It takes two or four rounds. Always finish all four turns.", cube: before(`${times(TWIST, 2)} U ${times(TWIST, 4)} U'`), moves: m(times(TWIST, 2)) },
      { kind: 'look', title: 'It looks broken. It is not.', text: 'The layers below look mixed up now. This is where most people give up, but they repair themselves when the last corner is done.', cube: before(`U ${times(TWIST, 4)} U'`) },
      { kind: 'turn', title: 'Next corner: turn only the top', text: 'Never turn the whole cube now. Turn just the top layer to bring the next twisted corner to the front right, and carry on.', cube: before(`U ${times(TWIST, 4)} U'`), moves: m(`U ${times(TWIST, 4)} U'`) },
      attempt('Twist yellow corners', 'Now you', "Front right corner, R' D' R D until yellow is up, then turn the top for the next one.", held('')),
      { kind: 'own', title: 'On your own cube', text: 'Finish it.', cube: held(''), steps: ['Twisted corner at the front right.', `${TWIST}, two or four rounds, until yellow is on top.`, 'Turn only the top for the next corner.', 'Turn the top to line it up. You just solved a cube.'] },
    ],
  },
  {
    id: 'whole-solve', group: 'first', title: 'Your first whole solve', about: 'Put the eight steps together', goal: held(''),
    pages: [
      { kind: 'look', title: 'You know every step now', text: 'Daisy, white cross, white corners, middle layer, yellow cross, match it, place the corners, twist the corners. Watch them go by.', cube: held(DAISY, W_EDGES), frames: [held(DAISY, W_EDGES), held('', W_EDGES), held('', W_LAYER), held('', TWO), held('', both(TWO, Y_EDGES_UP)), held('', both(TWO, Y_EDGES)), before(`${times(TWIST, 2)} U ${times(TWIST, 4)} U'`), held('')] },
      { kind: 'ask', title: 'What comes after this?', text: 'Look at what is finished.', cube: held('', W_LAYER), options: ['Yellow cross', 'Middle layer', 'Daisy'], answer: 1, why: 'The bottom layer is done, so the middle layer is next.' },
      { kind: 'ask', title: 'And after this?', text: 'Two layers are done, and there is a cross on top.', cube: before(`${SUNE} U`, both(TWO, Y_EDGES)), options: ['Match the cross', 'Twist the corners', 'White corners'], answer: 0, why: 'The arms do not match their sides yet, so that comes first.' },
      { kind: 'own', title: 'Now do it for real', text: 'Mix up your cube and solve it. Look at the lessons as often as you like: everyone does at first.', cube: held(''), steps: ['Do a few solves with help, then one stage from memory, then two.', 'Most people know it by heart after ten to twenty solves.', 'Scan your cube in Solve whenever you get lost.'] },
    ],
  },
]

// ---------------------------------------------------------------- from solving to fast

const road = (id: string) => ROADMAP.find((r) => r.id === id)!
const fast = (id: string, about: string, goal: Facelets, pages: Page[]): Lesson => ({ id, group: 'fast', title: road(id).title, about, goal, pages: [...pages, { kind: 'own', title: 'How to practise', text: `Goal: ${road(id).target.charAt(0).toLowerCase()}${road(id).target.slice(1)}. ${road(id).why}`, cube: goal, steps: road(id).drills }] })
const FOUR = "D' R F2 L' D2", PAIR = "U R U' R'"

const FAST: Lesson[] = [
  fast('finger-tricks', 'Smooth hands before fast hands', held(''), [
    { kind: 'look', title: 'Hold it lightly', text: 'Thumbs on the front, fingers on the back. The right hand holds the right side and the left hand the left, so both can turn without letting go.', cube: held('') },
    { kind: 'turn', title: 'Push the top with one finger', text: "For U, push the back right corner of the top with your right index finger. For U', do the same with your left. Your wrists stay still.", cube: held(''), moves: m("U U' U U'") },
    { kind: 'turn', title: 'One flowing motion', text: "Wrist up, right finger, wrist down, left finger. That is R U R' U'. Do it on your own cube until the four turns feel like one.", cube: held(''), moves: m(SEXY) },
    { kind: 'look', title: 'Six in a row', text: 'Six rounds bring the cube back to where it started. Aim for smooth first. Under five seconds is a good first target.', cube: held(''), play: m(times(SEXY, 6)) },
  ]),
  fast('cross', 'Skip the daisy', held('', W_EDGES), [
    { kind: 'look', title: 'Straight to the bottom', text: 'The daisy brings each edge up, then down again. You can send white edges straight to their place and save half the turns.', cube: before(FOUR, W_EDGES), play: m(FOUR) },
    { kind: 'turn', title: 'Five turns, four edges', text: 'Look at the white edges first and see where each will go. Only then start turning.', cube: before(FOUR, W_EDGES), moves: m(FOUR) },
    { kind: 'look', title: 'They only have to agree', text: 'White edges can sit in the right order but one step round. One turn of the bottom then fixes all four at once.', cube: held('D', W_EDGES), play: m("D'") },
    attempt('Cross', 'Now you', 'White cross on the bottom, no daisy. Eight turns are always enough, but take as many as you need.', held('', W_EDGES), 'cfop2'),
  ]),
  fast('intuitive-f2l', 'Two pieces with one trick', held('', TWO), [
    { kind: 'look', title: 'A corner and its edge are a pair', text: 'Until now you put in the white corner, then the edge above it. They belong together, so put them in together.', cube: before(PAIR, both(W_EDGES, only('UFL', 'FL'))), play: m(PAIR) },
    { kind: 'turn', title: 'Joined pair', text: 'The two already stick together. Move them aside, open the slot, bring them over it, close it.', cube: before(PAIR, TWO), moves: m(PAIR) },
    { kind: 'turn', title: 'Apart, but ready', text: 'Corner and edge are apart, with matching colours facing the right way. Three turns pick up both.', cube: before("R U R'", TWO), moves: m("R U R'") },
    { kind: 'turn', title: 'And the mirror', text: "The same with the left-hand side of the slot. Everything else in this step is a way of reaching one of these.", cube: before("F' U' F", TWO), moves: m("F' U' F") },
    attempt('F2L', 'One pair left', 'Find the white corner and the edge that shares its other two colours. Bring them together, then put them in.', held('', TWO), 'cfop2', true),
  ]),
  fast('two-look-ll', 'The last layer in four quick looks', held(''), [
    { kind: 'look', title: 'Four questions', text: 'Is there a yellow cross? Is the top all yellow? Are the corners placed? Are the edges placed? Each has only a few answers.', cube: held('', TWO), frames: [held('', both(TWO, Y_EDGES_UP)), held('', both(TWO, Y_UP)), before("M2 U M U2 M' U M2"), held('')] },
    { kind: 'turn', title: 'Look 1: yellow cross', text: 'You know the line already. The corner shape gets its own short version, with two front layers.', cube: before("f R U R' U' f'", both(TWO, Y_EDGES_UP)), moves: m("f R U R' U' f'") },
    caseTurns('oll-27', 'Look 2: all yellow', 'Count the yellow corners on top. Just one? Hold it at the front left and do the Sune. Seven shapes in all, and this is the one to learn first.'),
    caseTurns('pll-t', 'Look 3: corners', 'Two corners of one colour on a side are called headlights. Hold them on the left and do this one.'),
    caseTurns('pll-ua', 'Look 4: edges', 'Corners done, three edges to go round. One side is finished already: hold it at the back.'),
    attempt('OLL', 'Now you', 'Two layers are done. Finish the cube, one look at a time.', held(''), 'cfop2'),
  ]),
  fast('full-pll', 'Place the whole top in one go', held(''), [
    { kind: 'look', title: 'Read the sides, not the top', text: 'The top is all yellow, so the case is written on the sides. Look at the row of three stickers at the front and at the right.', cube: caseState(byId('pll-jb')) },
    caseTurns('pll-jb', 'A bar means finished', 'Three of one colour in a row is a bar: that part is already solved. Bars and headlights tell you almost every case.'),
    caseTurns('pll-aa', 'Three corners', 'The edges are right and three corners go round. Its twin, Ab, goes the other way. Learn twins together.'),
  ]),
  fast('f2l-efficiency', 'Stop pausing', held('', TWO), [
    { kind: 'look', title: 'Slow hands, no stops', text: 'Watch how even this is. While one pair goes in, your eyes already search for the next. That beats fast turns with pauses.', cube: before("U R U' R' U' L' U L", TWO), play: m("U R U' R' U' L' U L") },
    { kind: 'turn', title: 'Use the back slots', text: 'A pair can go in at the back right without turning the whole cube. Every turn of the whole cube that you leave out saves time.', cube: before("U' R' U R", TWO), moves: m("U' R' U R") },
    attempt('F2L', 'All four pairs', 'From the cross to two layers. Turn slowly, and look for the next pair before you finish this one.', held('', TWO), 'cfop'),
  ]),
  fast('full-oll', 'Make the top yellow in one go', held('', both(TWO, Y_UP)), [
    { kind: 'look', title: '57 shapes, but really about 20', text: 'Many shapes are mirrors of each other or the same turns backwards. Learn them by family.', cube: caseState(byId('oll-27')), frames: ['oll-27', 'oll-26', 'oll-45', 'oll-44', 'oll-21'].map((x) => caseState(byId(x))) },
    caseTurns('oll-27', 'The Sune', 'You know this one.'),
    caseTurns('oll-26', 'The same thing, backwards', 'The Antisune is the Sune played in reverse. Two shapes for the price of one.'),
    caseTurns('oll-33', 'A T shape', 'First the four turns you know, then a short finish called the sledgehammer. Almost every case is made of such small sets.'),
  ]),
  fast('beyond', 'Planning, flow and better choices', held(''), [
    { kind: 'look', title: 'See further before you start', text: 'You may look at the cube for 15 seconds first. Plan the cross, and then follow where the first pair ends up while you do it.', cube: before("R U R'", both(W_EDGES, only('UFL', 'FL'))), play: m("R U R'") },
    { kind: 'turn', title: 'Know the last turn early', text: 'Good solvers see the final turn of the top before the last algorithm is over. Watch the sides near the end and guess it.', cube: before(`${byId('pll-ua').alg} U'`), moves: m(`${byId('pll-ua').alg} U'`) },
  ]),
]

export const LESSONS: Lesson[] = [...FIRST, ...FAST]
export const lessonFor = (stage: string) => LESSONS.find((l) => l.stage === stage)
/** The old roadmap had one tick for the whole first solve. */
export const isDone = (done: readonly string[], l: Lesson) => done.includes(l.id) || (l.group === 'first' && done.includes('first-solve'))
