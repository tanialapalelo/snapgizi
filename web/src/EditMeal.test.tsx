import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DayForm } from './EditMeal'

describe('DayForm', () => {
  // @ts-expect-error jsdom has no scrollIntoView
  afterEach(() => delete Element.prototype.scrollIntoView)

  it('scrolls into view and closes cleanly where scrollIntoView returns a promise, as new Chrome does', () => {
    const scroll = vi.fn(() => Promise.resolve())
    Element.prototype.scrollIntoView = scroll as unknown as typeof Element.prototype.scrollIntoView
    const { unmount } = render(<DayForm title="Edit meal">form</DayForm>)
    expect(screen.getByRole('heading', { name: 'Edit meal' })).toBeInTheDocument()
    expect(scroll).toHaveBeenCalledTimes(1)
    expect(unmount).not.toThrow()
  })
})
