import { Camera, History, House, Pencil, Scan, Settings, type LucideIcon } from 'lucide-react'
import { useWide } from './useWide'

export type Place = 'today' | 'history' | 'scan' | 'manual' | 'settings'

const places: { place: Place; label: string; Icon: LucideIcon }[] = [
  { place: 'today', label: 'Today', Icon: House },
  { place: 'history', label: 'History', Icon: History },
  { place: 'scan', label: 'Scan', Icon: Scan },
  { place: 'manual', label: 'Manual', Icon: Pencil },
  { place: 'settings', label: 'Settings', Icon: Settings },
]

type Props = { current: Place | null; onGo: (place: Place) => void }

// The viewfinder icon and the name, in the accent.
export function Mark() {
  return (
    <span className="mark">
      <Scan size={20} strokeWidth={1.75} aria-hidden="true" />
      Snapgizi
    </span>
  )
}

// A bar fixed to the bottom on phones with Scan in the middle; from 960px a
// side bar without Scan, plus a "Scan a meal" button at the top right of the
// page. The caller hides it on Scan, Check meal and, on phones, Add and Edit.
export function Nav({ current, onGo }: Props) {
  const wide = useWide()
  return (
    <>
      <nav aria-label="Main" className="nav">
        <Mark />
        {places
          .filter(({ place }) => !wide || place !== 'scan')
          .map(({ place, label, Icon }) => (
            <button
              key={place}
              type="button"
              className={place === 'scan' ? 'nav-item nav-scan' : 'nav-item'}
              aria-current={place === current ? 'page' : undefined}
              onClick={() => onGo(place)}
            >
              <Icon size={20} strokeWidth={1.5} aria-hidden="true" />
              <span className={place === 'scan' ? 'visually-hidden' : undefined}>{label}</span>
            </button>
          ))}
      </nav>
      {wide && (
        <button type="button" className="scan-cta" onClick={() => onGo('scan')}>
          <Camera size={20} strokeWidth={1.75} aria-hidden="true" />
          Scan a meal
        </button>
      )}
    </>
  )
}
