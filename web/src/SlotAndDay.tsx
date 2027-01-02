import type { Slot } from './api'
import { addableDays } from './day'
import { slots } from './meals'

type Props = {
  slot: Slot
  onSlot: (slot: Slot) => void
  date?: string
  /** today's local date; without it there is no Day field */
  today?: string
  onDate: (date: string) => void
}

/** When a meal was eaten: its slot, and beside it the day. */
export function SlotAndDay({ slot, onSlot, date, today, onDate }: Props) {
  return (
    <div className="field-row">
      <label className="field">
        Slot
        <select value={slot} onChange={(e) => onSlot(e.target.value as Slot)}>
          {slots.map((s) => (
            <option key={s.slot} value={s.slot}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      {today && (
        <label className="field">
          Day
          <input type="date" {...addableDays(today, date)} value={date} onChange={(e) => onDate(e.target.value)} required />
        </label>
      )}
    </div>
  )
}
