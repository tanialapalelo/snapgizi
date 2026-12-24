import { useEffect, useState } from 'react'

const DURATION_MS = 900 // matches --dur-fill

function prefersReducedMotion(): boolean {
  // No matchMedia (old browsers, jsdom) counts as "no movement": show the final value.
  return typeof window.matchMedia !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * A whole number that counts up from 0 to `value` once, when it first is above 0.
 * Later changes show at once, and with reduced motion the final value is there
 * from the first render. It always ends on `value` exactly.
 */
export function useCountUp(value: number): number {
  // How far the one count has got, 0 to 1. Starts done when motion is reduced.
  const [done, setDone] = useState(() => (prefersReducedMotion() ? 1 : 0))

  // The count waits for the first real figure: Today shows 0 while its data loads.
  const ready = value > 0

  useEffect(() => {
    if (!ready || done >= 1) return
    const start = performance.now()
    let frame = 0
    const tick = () => {
      const t = Math.min(1, (performance.now() - start) / DURATION_MS)
      setDone(t)
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the count starts once, when the figure first arrives
  }, [ready])

  return done >= 1 || !ready ? value : Math.round(value * (1 - Math.pow(1 - done, 3)))
}
