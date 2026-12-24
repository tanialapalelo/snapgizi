import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AuthForm } from './AuthForm'

describe('AuthForm', () => {
  it('shows the meal photo, the mark, the headline and the line', () => {
    const { container } = render(<AuthForm onDone={vi.fn()} />)
    expect(screen.getByRole('heading', { level: 1, name: 'Snap your plate, see the calories' })).toBeInTheDocument()
    expect(screen.getByText('Calories and protein for Indonesian food, from one photo')).toBeInTheDocument()
    expect(screen.getByText('Snapgizi')).toBeInTheDocument()
    const photo = container.querySelector('img')
    expect(photo).not.toBeNull()
    expect(photo?.getAttribute('src')).toContain('login-meal')
    expect(container.querySelectorAll('.corner')).toHaveLength(4)
  })

  it('switches to sign up and back, keeping the invite note', async () => {
    render(<AuthForm onDone={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Have an invite? Sign up' }))
    expect(screen.getByRole('button', { name: 'Sign up' })).toBeInTheDocument()
    expect(screen.getByText(/Sign-up is by invite/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Already have an account? Log in' }))
    expect(screen.getByRole('button', { name: 'Log in' })).toBeInTheDocument()
  })
})
