import { useEffect, useState } from 'react'

// Matches the 960px breakpoint where the nav becomes a left rail (index.css).
const query = '(min-width: 960px)'

function matches(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(query).matches
}

// True from 960px up, where the rail does not cover any form buttons.
export function useWide(): boolean {
  const [wide, setWide] = useState(matches)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(query)
    const onChange = () => setWide(mq.matches)
    mq.addEventListener('change', onChange)
    onChange()
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return wide
}
