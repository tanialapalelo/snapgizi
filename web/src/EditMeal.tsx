import { useEffect, useRef, type ReactNode } from 'react'
import { AddMeal } from './AddMeal'
import type { Meal } from './api'
import { EditItems } from './EditItems'

/** The form for a saved meal: item by item when it has several, one form otherwise. Both can delete it. */
type Props = {
  meal: Meal
  /** the local day (YYYY-MM-DD) the meal is on, and today's */
  day: string
  today: string
  /** called with the meal's new day when it was moved */
  onSaved: (moved?: string) => void
  onCancel: () => void
}

export function EditMeal({ meal, day, today, onSaved, onCancel }: Props) {
  const Form = meal.items.length > 1 ? EditItems : AddMeal
  return (
    <DayForm title="Edit meal">
      <Form meal={meal} date={day} today={today} onSaved={onSaved} onCancel={onCancel} />
    </DayForm>
  )
}

/** A form in the place of a day's meals, brought into view: the meal may have been tapped far down the page. */
export function DayForm({ title, children }: { title: string; children: ReactNode }) {
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => {
    top.current?.scrollIntoView?.()
  }, [])
  return (
    <div className="day-form" ref={top}>
      <h2>{title}</h2>
      {children}
    </div>
  )
}
