import { Camera, History, House, Pencil, Settings, type LucideIcon } from 'lucide-react'

export type Place = 'today' | 'history' | 'scan' | 'manual' | 'settings'

const places: { place: Place; label: string; Icon: LucideIcon }[] = [
  { place: 'today', label: 'Today', Icon: House },
  { place: 'history', label: 'History', Icon: History },
  { place: 'scan', label: 'Scan', Icon: Camera },
  { place: 'manual', label: 'Manual', Icon: Pencil },
  { place: 'settings', label: 'Settings', Icon: Settings },
]

type Props = { current: Place | null; onGo: (place: Place) => void }

// The floating pill on phones, the left rail from 960px. Scan is the one
// round candy button. The caller hides it on Scan, Check meal, Add and Edit.
export function Nav({ current, onGo }: Props) {
  return (
    <nav aria-label="Main" className="nav">
      {places.map(({ place, label, Icon }) => (
        <button
          key={place}
          type="button"
          className={place === 'scan' ? 'nav-item nav-scan' : 'nav-item'}
          aria-current={place === current ? 'page' : undefined}
          onClick={() => onGo(place)}
        >
          <Icon size={24} strokeWidth={2} aria-hidden="true" />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  )
}
