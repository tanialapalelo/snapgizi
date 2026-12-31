import { useEffect, useRef, type ReactNode } from 'react'
import { AddMeal } from './AddMeal'
import type { Meal } from './api'
import { EditItems } from './EditItems'

/** The form for a saved meal: item by item when it has several, one form otherwise. Both can delete it. */
export function EditMeal({ meal, onSaved, onCancel }: { meal: Meal; onSaved: () => void; onCancel: () => void }) {
  const Form = meal.items.length > 1 ? EditItems : AddMeal
  return (
    <DayForm title="Edit meal">
      <Form meal={meal} onSaved={onSaved} onCancel={onCancel} />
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
