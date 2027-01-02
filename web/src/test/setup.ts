import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach } from 'vitest'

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

// useBack tidies the browser history just after a screen closes: let it finish
// before the test page goes away. Taken here, before a test can fake the timers.
const realTimeout = setTimeout
afterAll(() => new Promise<void>((done) => realTimeout(done, 30)))
