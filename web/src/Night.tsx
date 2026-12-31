import { ArrowLeft, CalendarDays, ChevronLeft, Pencil, Plus, Utensils } from 'lucide-react'
import { thumbnailUrl, type DayTotals, type Meal, type Nutrition, type Slot, type Targets } from './api'
import { formatTime, type weekOf } from './day'
import { MealThumb } from './MealFacts'
import { bySlot, originLabel } from './meals'
import { progress } from './nutrients'

type Macro = { key: 'carbs' | 'protein' | 'fat'; label: string; eaten: number; target: number }

function macrosOf(totals: Nutrition, targets: Targets): Macro[] {
  return [
    { key: 'carbs', label: 'Carbs', eaten: totals.carbs_g, target: targets.carbs_g },
    { key: 'protein', label: 'Protein', eaten: totals.protein_g, target: targets.protein_g },
    { key: 'fat', label: 'Fat', eaten: totals.fat_g, target: targets.fat_g },
  ]
}

type HeadProps = { date: string; onYesterday: () => void; onHistory: () => void }

export function NightHead({ date, onYesterday, onHistory }: HeadProps) {
  return (
    <header className="n-head">
      <button type="button" className="n-round" aria-label="Yesterday" onClick={onYesterday}><ChevronLeft size={20} strokeWidth={1.75} aria-hidden="true" /></button>
      <div>
        <h1>Today</h1>
        <p>{date}</p>
      </div>
      <button type="button" className="n-round" aria-label="All days" onClick={onHistory}><CalendarDays size={18} strokeWidth={1.75} aria-hidden="true" /></button>
    </header>
  )
}

/** An inner screen: a round back button and a centred title. */
export function BackHead({ title, back, onBack }: { title: string; back: string; onBack: () => void }) {
  return (
    <header className="n-head">
      <button type="button" className="n-round" aria-label={back} onClick={onBack}><ArrowLeft size={20} strokeWidth={1.75} aria-hidden="true" /></button>
      <h1>{title}</h1>
    </header>
  )
}

type WeekProps = { week: ReturnType<typeof weekOf>; past: DayTotals[]; today: string; eaten: number; target: number; onOpen: (date: string) => void }

const short = (label: string) => label.slice(0, 3)

/** A day's number; the arc round it is that day's kcal against the target (none: nothing logged). */
export function DayCircle({ day, share }: { day: number | string; share: number | null }) {
  return (
    <b>
      {share !== null && (
        <svg viewBox="0 0 42 42" aria-hidden="true">
          <circle cx="21" cy="21" r="20" />
          <circle cx="21" cy="21" r="20" pathLength="100" strokeDasharray={`${share * 100} 100`} />
        </svg>
      )}
      <i>{day}</i>
    </b>
  )
}

/** Seven days. A filled day has something logged; the arc round it is that day's kcal against the target. */
export function NightWeek({ week, past, today, eaten, target, onOpen }: WeekProps) {
  return (
    <div role="group" aria-label="This week" className="n-week">
      {week.map((d) => {
        const isToday = d.date === today
        const kcal = isToday ? eaten : past.find((p) => p.date === d.date)?.totals.kcal
        return (
          <button key={d.date} type="button" className="n-day" data-state={isToday ? 'today' : kcal === undefined ? 'none' : 'logged'}
            aria-label={isToday ? `${d.label}, today` : d.label} aria-current={isToday ? 'date' : undefined} onClick={() => onOpen(d.date)}>
            <span>{short(d.label)}</span>
            <DayCircle day={d.day} share={kcal === undefined ? null : progress(kcal, target).share} />
          </button>
        )
      })}
    </div>
  )
}

// One third of the ring, clockwise from the top, with room for the round ends.
function arc(i: number): string {
  const at = (deg: number) => {
    const a = ((deg - 90) * Math.PI) / 180
    return `${(96 + 90.5 * Math.cos(a)).toFixed(2)} ${(96 + 90.5 * Math.sin(a)).toFixed(2)}`
  }
  return `M${at(i * 120 + 5)}A90.5 90.5 0 0 1 ${at(i * 120 + 115)}`
}

/** The day: a ring of three thirds, one per macro, round the kcal; the same macros as meters beside it. */
export function NightSummary({ totals, targets }: { totals: Nutrition; targets: Targets }) {
  const macros = macrosOf(totals, targets)
  const left = Math.round(targets.kcal - totals.kcal)
  return (
    <section aria-label="Day summary" className="n-summary">
      <div className="n-ring" role="group" aria-label="Calories">
        <svg viewBox="0 0 192 192" aria-hidden="true">
          {macros.map((m, i) => {
            const share = progress(m.eaten, m.target).share
            return (
              <g key={m.key} data-macro={m.key}>
                <path d={arc(i)} />
                {share > 0 && <path className="n-fill" d={arc(i)} pathLength="100" strokeDasharray={`${share * 100} 200`} />}
              </g>
            )
          })}
        </svg>
        <p className="n-left">{Math.abs(left)} {left < 0 ? 'over' : 'left'}</p>
        <p className="n-kcal"><Utensils size={20} strokeWidth={1.5} aria-hidden="true" />{Math.round(totals.kcal)}</p>
        <p className="n-of">of {targets.kcal} kcal</p>
      </div>
      <ul className="n-macros">
        {macros.map((m) => (
          <li key={m.key} data-macro={m.key}>
            <span className="n-meter" aria-hidden="true"><span style={{ clipPath: `inset(${100 - progress(m.eaten, m.target).share * 100}% 0 0 0)` }} /></span>
            <p><b>{Math.round(m.eaten)}</b>/{Math.round(m.target)}g<span>{m.label}</span></p>
          </li>
        ))}
      </ul>
    </section>
  )
}

type MealsProps = {
  meals: Meal[]
  timezone: string
  loading: boolean
  /** leave out where a meal cannot be added (a past day); each card then also says where the food was from */
  onAdd?: (slot?: Slot) => void
  onEdit: (id: string) => void
}

/** A card per meal in the order of the day, then a dashed row for each slot that is still empty. */
export function NightMeals({ meals, timezone, loading, onAdd, onEdit }: MealsProps) {
  const groups = bySlot(meals)
  const empty = onAdd ? groups.filter((g) => g.meals.length === 0) : []
  return (
    <section aria-labelledby="meals-title" className="n-meals">
      <header className="n-section">
        <h2 id="meals-title">Meals</h2>
        {onAdd && <button type="button" onClick={() => onAdd()}>Add by hand <Pencil size={16} strokeWidth={1.75} aria-hidden="true" /></button>}
      </header>
      {loading ? <p role="status" className="n-loading">Loading meals</p> : (
        <ul>
          {groups.flatMap((g) => g.meals.map((m) => (
            <li key={m.id} className="n-meal">
              {m.has_thumbnail && <span className="n-glow" aria-hidden="true" style={{ backgroundImage: `url(${thumbnailUrl(m.id)})` }} />}
              <button type="button" className="n-meal-text" aria-label={`Edit ${m.name}`} onClick={() => onEdit(m.id)}>
                <span className="n-when">{g.label} {formatTime(m.eaten_at, timezone)} <span aria-hidden="true">•</span> <b>{m.kcal} kcal</b></span>
                <span className="n-name">{m.name}</span>
                {!onAdd && m.origins.length > 0 && <span className="n-origin">{m.origins.map(originLabel).join(', ')}</span>}
                <span className="n-grams">
                  <span data-macro="carbs">{Math.round(m.carbs_g)}g carbs</span>
                  <span data-macro="protein">{Math.round(m.protein_g)}g protein</span>
                  <span data-macro="fat">{Math.round(m.fat_g)}g fat</span>
                </span>
              </button>
              {m.has_thumbnail && <MealThumb meal={m} />}
            </li>
          )))}
          {!onAdd && meals.length === 0 && <li className="n-loading">No meals logged</li>}
          {empty.map((g) => (
            <li key={g.slot}>
              <button type="button" className="n-dashed" aria-label={`Add to ${g.label}`} onClick={() => onAdd?.(g.slot)}>
                {g.label} <Plus size={22} strokeWidth={1.5} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
