import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Meal } from './api'
import { MealCards } from './MealCards'

const meal = (id: string, slot: Meal['slot'], over: Partial<Meal> = {}): Meal => ({
  id, slot, name: id, kcal: 300, protein_g: 10.4, carbs_g: 20, fat_g: 5, eaten_at: '2026-12-19T05:05:00Z', has_thumbnail: false, origins: [], items: [], ...over,
})

function show(meals: Meal[], loading = false) {
  const onAdd = vi.fn()
  const onEdit = vi.fn()
  render(<MealCards meals={meals} timezone="Asia/Jakarta" loading={loading} onAdd={onAdd} onEdit={onEdit} />)
  return { onAdd, onEdit, user: userEvent.setup() }
}

describe('MealCards', () => {
  it('shows a card per meal in the order of the day, then a row per empty slot', () => {
    show([meal('Pisang', 'snack'), meal('Nasi padang', 'lunch', { kcal: 620 }), meal('Es teh', 'lunch')])
    const items = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(items).toHaveLength(5)
    // 05:05 UTC is 12:05 in Jakarta
    expect(items[0]).toHaveTextContent('Lunch 12:05 • 620 kcalNasi padang20g carbs10g protein5g fat')
    expect(items[1]).toHaveTextContent('Es teh')
    expect(items[2]).toHaveTextContent('Snack 12:05')
    expect(within(items[3]!).getByRole('button', { name: 'Add to Breakfast' })).toBeInTheDocument()
    expect(within(items[4]!).getByRole('button', { name: 'Add to Dinner' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add to Lunch' })).not.toBeInTheDocument()
  })

  it('opens a meal from its text, and its photo large from the photo', async () => {
    const { user, onEdit } = show([meal('Soto', 'lunch', { has_thumbnail: true })])
    await user.click(screen.getByRole('button', { name: 'Show photo of Soto' }))
    expect(screen.getByRole('dialog', { name: 'Soto' })).toBeInTheDocument()
    expect(onEdit).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('button', { name: 'Edit Soto' }))
    expect(onEdit).toHaveBeenCalledWith('Soto')
  })

  it('shows a meal without a photo as text only', () => {
    show([meal('Soto', 'lunch')])
    const card = screen.getByRole('button', { name: 'Edit Soto' }).closest('li')!
    expect(card.querySelector('img, .meal-glow')).toBeNull()
  })

  it('adds to the tapped empty slot, or to any slot by hand', async () => {
    const { user, onAdd } = show([])
    await user.click(screen.getByRole('button', { name: 'Add to Dinner' }))
    expect(onAdd).toHaveBeenLastCalledWith('dinner')
    await user.click(screen.getByRole('button', { name: 'Add by hand' }))
    expect(onAdd).toHaveBeenLastCalledWith()
  })

  it('shows quiet placeholders, not empty slots, while loading', () => {
    show([], true)
    expect(screen.getByRole('status', { name: 'Loading meals' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Add to/ })).not.toBeInTheDocument()
  })

  it('leaves where the food was from to the past days', () => {
    show([meal('Soto', 'lunch', { origins: ['restaurant'] })])
    expect(screen.queryByText('Restaurant')).not.toBeInTheDocument()
  })
})
