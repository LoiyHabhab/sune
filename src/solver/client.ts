import type { Facelets, Move } from '../core/cube'
import { randomCube } from '../core/pieces'
import type { Request } from './worker'
import type { Method, Solution } from './types'

let worker: Worker | null = null
let nextId = 1
const waiting = new Map<number, { resolve: (v: never) => void; reject: (e: Error) => void }>()

function failAll(message: string) {
  for (const w of waiting.values()) w.reject(new Error(message))
  waiting.clear()
  worker?.terminate()
  worker = null
}

function ask<T>(req: Request extends infer R ? (R extends unknown ? Omit<R, 'id'> : never) : never): Promise<T> {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
      const w = waiting.get(e.data.id)
      waiting.delete(e.data.id)
      if (e.data.error) w?.reject(new Error(e.data.error))
      else w?.resolve(e.data.result as never)
    }
    worker.onerror = () => failAll('The solver could not start. Reload the page to try again.')
  }
  const id = nextId++
  return new Promise<T>((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    worker!.postMessage({ ...req, id })
  })
}

export const warm = () => void ask<void>({ kind: 'warm' }).catch(() => {})
export const solveAsync = (facelets: Facelets, method: Method) => ask<Solution>({ kind: 'solve', facelets, method })
/** Random-state scramble, the kind used in competition. */
export const newScramble = () => ask<Move[]>({ kind: 'scramble', facelets: randomCube() })
