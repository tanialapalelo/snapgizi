import { describe, expect, it } from 'vitest'
import { barGeometry, formatAmount, TICK_AT } from './nutrients'

describe('barGeometry', () => {
  it('puts the target tick at 80% of the track', () => {
    expect(TICK_AT).toBe(80)
    expect(barGeometry(0, 2000)).toEqual({ fill: 0, over: 0, overAmount: 0 })
  })

  it('fills up to the tick under target', () => {
    expect(barGeometry(1000, 2000)).toEqual({ fill: 40, over: 0, overAmount: 0 })
    expect(barGeometry(2000, 2000)).toEqual({ fill: 80, over: 0, overAmount: 0 })
  })

  it('runs past the tick when over target, by the amount over', () => {
    expect(barGeometry(2200, 2000)).toEqual({ fill: 80, over: 8, overAmount: 200 })
  })

  it('caps the drawn overflow at a quarter of the target, not the number', () => {
    expect(barGeometry(5000, 2000)).toEqual({ fill: 80, over: 20, overAmount: 3000 })
  })

  it('draws nothing without a target', () => {
    expect(barGeometry(300, 0)).toEqual({ fill: 0, over: 0, overAmount: 0 })
  })

  it('rounds the amount over to one decimal for grams', () => {
    expect(barGeometry(176.3, 142.5).overAmount).toBe(33.8)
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
