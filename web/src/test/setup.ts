import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// Tests see the final state at once, as a visitor who asks for reduced motion does.
// useCountUp.test.tsx overrides this to test the count itself.
window.matchMedia = ((query: string) => ({
  matches: query.includes('prefers-reduced-motion'),
  media: query,
  addEventListener: () => {},
  removeEventListener: () => {},
})) as unknown as typeof window.matchMedia

afterEach(() => {
  cleanup()
})
