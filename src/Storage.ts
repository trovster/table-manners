import { CLOTHS } from './sim/Cloths.ts'
import type { Cloth } from './sim/Cloths.ts'
import { LEVELS } from './sim/Rival.ts'
import type { Level } from './sim/Rival.ts'
import { STICKS } from './sim/Rods.ts'
import type { Sticks } from './sim/Rods.ts'

const NS = 'table-manners:'
const read = (key: string) => { try { return localStorage.getItem(NS + key) } catch { return null } }
const write = (key: string, value: string) => { try { localStorage.setItem(NS + key, value) } catch { /* Storage may be full or switched off. */ } }

export const readSticks = (): Sticks => STICKS.find(s => String(s) === read('sticks')) ?? 4
export const saveSticks = (sticks: Sticks) => write('sticks', String(sticks))
export const readLevel = (): Level => LEVELS.find(l => l === read('level')) ?? 'easy'
export const saveLevel = (level: Level) => write('level', level)
export const readCloth = (): Cloth => CLOTHS.find(c => c.id === read('cloth')) ?? CLOTHS[0]
export const saveCloth = (cloth: Cloth) => write('cloth', cloth.id)
export const readEasy = () => read('easy') === '1'
export const saveEasy = (easy: boolean) => write('easy', easy ? '1' : '0')
export const readMuted = () => read('muted') === '1'
export const saveMuted = (muted: boolean) => write('muted', muted ? '1' : '0')
