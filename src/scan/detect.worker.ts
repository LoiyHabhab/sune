/** Finds the cube off the main thread, so the camera picture and the 3D cube never stutter. */
import type { Pixels } from './color'
import { detectFace, type Quad } from './detect'

self.onmessage = (e: MessageEvent<{ img: Pixels; last?: Quad }>) => self.postMessage(detectFace(e.data.img, undefined, e.data.last))
