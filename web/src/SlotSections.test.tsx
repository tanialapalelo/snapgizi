import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Meal } from './api'
import { SlotSections } from './SlotSections'

const meal = (id: string, slot: Meal['slot'], kcal: number, name = id): Meal => ({
  id, slot, name, kcal, protein_g: 10, carbs_g: 20, fat_g: 5, eaten_at: '2026-12-19T05:05:00Z', has_thumbnail: false, origins: [], items: [],
})

describe('SlotSections', () => {
  it('shows four plain "Add" lines on an empty day, with no drawing', async () => {
    const onAdd = vi.fn()
    const user = userEvent.setup()
    const { container } = render(<SlotSections meals={[]} timezone="Asia/Jakarta" onAdd={onAdd} />)
    for (const name of ['Breakfast', 'Lunch', 'Dinner', 'Snack']) {
      expect(screen.getByRole('region', { name })).toBeInTheDocument()
    }
    expect(screen.getByRole('region', { name: 'Dinner' })).toHaveTextContent(/^Dinner\s*\+ Add$/)
    expect(container.querySelector('svg')).toBeNull()
    await user.click(screen.getByRole('button', { name: /Dinner/ }))
    expect(onAdd).toHaveBeenCalledWith('dinner')
  })

  it('puts meals under their slot with the slot kcal, as slot, time, name and kcal', () => {
    render(<SlotSections meals={[meal('a', 'lunch', 620, 'Nasi padang'), meal('b', 'lunch', 180, 'Es teh'), meal('c', 'snack', 95)]} timezone="Asia/Jakarta" onAdd={() => undefined} />)
    const lunch = screen.getByRole('region', { name: 'Lunch' })
    expect(lunch).toHaveTextContent('800 kcal')
    expect(within(lunch).getByText('Nasi padang')).toBeInTheDocument()
    expect(within(lunch).getAllByText('Lunch · 12:05')).toHaveLength(2) // 05:05 UTC is 12:05 in Jakarta
    expect(within(lunch).getByRole('button', { name: 'Add to Lunch' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Snack' })).toHaveTextContent('95 kcal')
    // the other two slots stay as lines to tap
    expect(screen.getByRole('button', { name: /Breakfast/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Dinner/ })).toBeInTheDocument()
  })

  it('adds to a slot that already has meals through its plus button', async () => {
    const onAdd = vi.fn()
    const user = userEvent.setup()
    render(<SlotSections meals={[meal('a', 'lunch', 100)]} timezone="Asia/Jakarta" onAdd={onAdd} />)
    await user.click(screen.getByRole('button', { name: 'Add to Lunch' }))
    expect(onAdd).toHaveBeenCalledWith('lunch')
  })

  it('shows empty slots as plain rows where a meal cannot be added', () => {
    render(<SlotSections meals={[]} timezone="Asia/Jakarta" />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Breakfast' })).toHaveTextContent('Nothing logged')
  })
  it('labels a meal with a chip per origin next to the slot and time, and only when set', () => {
    render(<SlotSections meals={[{ ...meal('a', 'lunch', 100, 'Soto'), origins: ['home_cooked', 'packaged'] }, meal('b', 'lunch', 50, 'Tea')]} timezone="Asia/Jakarta" />)
    expect(screen.getAllByText('Home-cooked')).toHaveLength(1)
    expect(screen.getAllByText('Packaged')).toHaveLength(1)
    expect(screen.queryByText('Restaurant')).not.toBeInTheDocument()
  })
})
