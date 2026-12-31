/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Vitest does not process stylesheets here, so the tokens are read from the file.
const css = readFileSync('src/index.css', 'utf8')

function token(name: string): string {
  const value = new RegExp(`--color-${name}: (#[0-9a-f]{6});`).exec(css)?.[1]
  if (!value) throw new Error(`no --color-${name} in index.css`)
  return value
}

// WCAG 2 relative luminance and contrast ratio.
function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [hi = 0, lo = 0] = [luminance(token(a)), luminance(token(b))].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('theme', () => {
  const texts = ['ink', 'ink-2', 'muted', 'primary', 'error', 'carbs', 'protein', 'fat']
  const surfaces = ['bg', 'surface', 'deep']
  it.each(texts.flatMap((t) => surfaces.map((s) => [t, s] as const)))('%s text on %s reaches 4.5:1', (text, surface) => {
    expect(contrast(text, surface)).toBeGreaterThanOrEqual(4.5)
  })

  it('text on lime is dark, and form errors are readable', () => {
    expect(contrast('on-primary', 'primary')).toBeGreaterThanOrEqual(4.5)
    expect(contrast('error', 'error-bg')).toBeGreaterThanOrEqual(4.5)
  })

  it('input borders reach 3:1 on the page and on cards', () => {
    expect(contrast('field', 'bg')).toBeGreaterThanOrEqual(3)
    expect(contrast('field', 'surface')).toBeGreaterThanOrEqual(3)
  })
})
