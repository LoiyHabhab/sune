import { describe, expect, it } from 'vitest'
import { randomCube } from '../src/core/pieces'
import { applyAlg, applyMove, type Facelets } from '../src/core/cube'
import { FOCUSED, matching } from './lessonFacts'
import { DONE, LESSONS, isDone, lessonFor, type Page } from '../src/data/lessons'
import { petalsDown } from '../src/ui/Lesson'
import { solve } from '../src/solver/solve'
import { SOLVED } from '../src/core/cube'

const page = (id: string, title: string) => LESSONS.find((l) => l.id === id)!.pages.find((p) => p.title === title)! as Extract<Page, { cube: Facelets }>
const after = (p: Page) => { if (p.kind !== 'turn') throw new Error(p.title); return applyAlg(p.cube, p.moves) }
const goal = (id: string) => LESSONS.find((l) => l.id === id)!.goal
/** Every sticker that both pictures colour agrees. */
const agrees = (a: Facelets, b: Facelets) => [...a].every((c, i) => c === b[i] || c === '.' || b[i] === '.')

describe('lessons', () => {
  it('have unique names, short cards and valid pictures', () => {
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length)
    for (const l of LESSONS) {
      expect(l.pages.length, l.id).toBeGreaterThan(2)
      expect(l.pages.at(-1)!.kind === 'own' || l.id === 'pieces' || l.id === 'turns', l.id).toBe(true)
      for (const p of l.pages) {
        expect(p.text.split(/\s+/).length, `${l.id}: ${p.title}`).toBeLessThanOrEqual(48)
        const cubes = p.kind === 'try' ? [p.goal] : [p.cube, ...(p.kind === 'look' ? p.frames ?? [] : [])]
        for (const c of [...cubes, l.goal]) expect(c, p.title).toMatch(/^[URFDLB.]{54}$/)
        if (p.kind === 'ask') expect(p.options[p.answer]).toBeTruthy()
      }
    }
  })
  it('hold the cube yellow up and green in front unless a card says otherwise', () => {
    for (const l of LESSONS) for (const p of l.pages) if (p.kind === 'turn' || p.kind === 'try') expect((p.kind === 'try' ? p.goal : p.cube)[4], `${l.id}: ${p.title}`).toBe('D')
  })
  it('turns end where the card says', () => {
    const petal = (s: Facelets) => [1, 3, 5, 7].filter((i) => s[i] === 'U').length
    for (const [t, n] of [['White in the middle row', 1], ['White on the bottom', 1], ['White on the side of the top', 1], ['Do not knock out a petal', 2]] as const) expect(petal(after(page('daisy', t))), t).toBe(n)
    expect(petal(page('white-cross', 'Same for all four').cube)).toBe(4)
    for (const [id, titles] of Object.entries({
      'white-cross': ['Match it, then turn twice', 'Same for all four'], 'white-corners': ['Then up, left, down, right', 'Sometimes it takes more rounds', 'A shortcut for later'],
      middle: ['It goes to the right', 'It goes to the left'], 'yellow-cross': ['Line: hold it flat', 'Corner shape: back and left'], 'yellow-edges': ['Hold the two at the back and right'],
      'twist-corners': ['Next corner: turn only the top'], cross: ['Five turns, four edges'], 'intuitive-f2l': ['Joined pair', 'Apart, but ready', 'And the mirror'], 'f2l-efficiency': ['Use the back slots'],
    })) for (const t of titles) { const g = id === 'white-cross' ? applyAlg(goal(id), 'x2') : goal(id); expect(agrees(after(page(id, t)), g), `${id}: ${t}`).toBe(true); expect([...g].every((c, i) => c === '.' || page(id, t).cube[i] === c), `${id}: ${t} starts unfinished`).toBe(false) }
  })
  it('send petals down in any order, each to its own side', () => {
    for (let n = 0; n < 40; n++) {
      const { start, steps } = solve(randomCube(), 'beginner'), at = steps.findIndex((x) => x.stage === 'White cross')
      if (at < 0) continue
      let s = steps.slice(0, at).reduce((a, x) => applyAlg(a, x.moves), start)
      const way = petalsDown(s)
      if (!DONE.Daisy(s)) continue
      expect(way).not.toBeNull(); s = applyAlg(s, way!); expect(DONE['White cross'](s)).toBe(true)
    }
  })
  it('say true things about what is on the cube', () => {
    expect(page('white-cross', 'Each petal has a second colour').cube).toContain('F')
    // Corner parked above its home, white to the right for one round, white up for three, white in front for the shortcut.
    const w = (t: string) => { const s = page('white-corners', t).cube; return ['up', 'right', 'front'][[8, 9, 20].findIndex((i) => s[i] === 'U')] }
    expect([w('Then up, left, down, right'), w('Sometimes it takes more rounds'), w('A shortcut for later')]).toEqual(['right', 'up', 'front'])
    const right = page('middle', 'It goes to the right').cube, left = page('middle', 'It goes to the left').cube
    expect([right[19], right[7], right[13], left[19], left[7], left[40]]).toEqual(['F', 'L', 'L', 'F', 'R', 'R'])
    const up = (id: string, t: string) => { const s = page(id, t).cube; return [1, 3, 5, 7].filter((i) => s[i] === 'D').join() }
    expect(up('yellow-cross', 'Line: hold it flat')).toBe('3,5'); expect(up('yellow-cross', 'Corner shape: back and left')).toBe('1,3'); expect(up('yellow-cross', 'Only a dot?')).toBe('')
    const dot = page('yellow-cross', 'Only a dot?') as Extract<Page, { kind: 'look' }>, s = applyAlg(dot.cube, dot.play!)
    expect([1, 3, 5, 7].filter((i) => s[i] === 'D')).toHaveLength(2)
    expect(matching(page('yellow-edges', 'Hold the two at the back and right').cube)).toEqual(['right', 'back'])
    const opp = page('yellow-edges', 'Matching arms opposite each other?').cube, best = ['', 'U', 'U2', "U'"].map((a) => matching(a ? applyAlg(opp, a) : opp)).sort((a, b) => b.length - a.length)[0]
    expect(['front,back', 'right,left']).toContain(best.join())
    expect(FOCUSED(page('place-corners', 'Find one that is already right'))).toBe(true)
  })
  it('match the Easy guide stage by stage, and know when a stage is done', () => {
    let s = applyAlg(SOLVED, "R U2 F' L D B2 R' U F2 D' L2 B R2 U'")
    const all = solve(s, 'beginner').steps, stages = [...new Set(all.map((x) => x.stage))].filter((x) => x !== 'Hold'), seen = new Set<string>()
    expect(stages).toHaveLength(8)
    for (const step of all) {
      if (step.stage !== 'Hold') { expect(lessonFor(step.stage), step.stage).toBeTruthy(); expect(DONE[step.stage](s), step.title).toBe(false) }
      for (const m of step.moves) { s = applyMove(s, m); for (const x of stages) if (DONE[x](s)) seen.add(x) }
    }
    expect([...seen].sort()).toEqual([...stages].sort())
  })
  it('keep a tick from the old roadmap', () => {
    expect(LESSONS.filter((l) => isDone(['first-solve', 'cross'], l)).length).toBe(LESSONS.filter((l) => l.group === 'first').length + 1)
  })
})
