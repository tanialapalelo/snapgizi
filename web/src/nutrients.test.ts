import { describe, expect, it } from 'vitest'
import { formatAmount, leftOrOver, parseAmount, progress } from './nutrients'

describe('progress', () => {
  it('is the share of the target eaten, up to a full ring', () => {
    expect(progress(0, 2000)).toEqual({ share: 0, over: 0 })
    expect(progress(1000, 2000)).toEqual({ share: 0.5, over: 0 })
    expect(progress(2000, 2000)).toEqual({ share: 1, over: 0 })
  })

  it('keeps the ring full past the target and measures the overflow apart', () => {
    expect(progress(2200, 2000)).toEqual({ share: 1, over: 0.1 })
  })

  it('caps the drawn overflow at a quarter of the target', () => {
    expect(progress(5000, 2000)).toEqual({ share: 1, over: 0.25 })
  })

  it('draws nothing without a target', () => {
    expect(progress(300, 0)).toEqual({ share: 0, over: 0 })
  })
})

describe('leftOrOver', () => {
  it('says what is left while under target', () => {
    expect(leftOrOver(1160, 1410, 'kcal')).toBe('250 kcal left')
    expect(leftOrOver(60, 113, 'g')).toBe('53 g left')
  })

  it('says how much over, plainly, past the target', () => {
    expect(leftOrOver(1510, 1410, 'kcal')).toBe('100 kcal over')
    expect(leftOrOver(176.3, 142.5, 'g')).toBe('33.8 g over')
  })

  it('counts exactly on target as nothing left', () => {
    expect(leftOrOver(113, 113, 'g')).toBe('0 g left')
  })
})

describe('formatAmount', () => {
  it('writes whole numbers plainly, without a thousands separator', () => {
    expect(formatAmount(2040)).toBe('2040')
    expect(formatAmount(0)).toBe('0')
  })

  it('writes grams with one decimal only when needed, with a point', () => {
    expect(formatAmount(243.8)).toBe('243.8')
    expect(formatAmount(126.0)).toBe('126')
    expect(formatAmount(62.34)).toBe('62.3')
  })
})

describe('parseAmount', () => {
  it('reads a decimal point or a decimal comma', () => {
    expect(parseAmount('142.5')).toBe(142.5)
    expect(parseAmount('142,5')).toBe(142.5)
    expect(parseAmount(' 70 ')).toBe(70)
  })

  it('refuses anything that is not one plain number', () => {
    expect(parseAmount('')).toBeNull()
    expect(parseAmount('1.234,5')).toBeNull()
    expect(parseAmount('12a')).toBeNull()
    expect(parseAmount('-3')).toBeNull()
  })
})
