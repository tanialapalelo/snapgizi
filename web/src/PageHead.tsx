import { ArrowLeft, CalendarDays, ChevronLeft } from 'lucide-react'

type DayHeadProps = { date: string; onYesterday: () => void; onHistory: () => void }

/** The head of Today: yesterday on the left, every day on the right. */
export function TodayHead({ date, onYesterday, onHistory }: DayHeadProps) {
  return (
    <header className="head">
      <button type="button" className="button-round" aria-label="Yesterday" onClick={onYesterday}>
        <ChevronLeft size={20} strokeWidth={1.75} aria-hidden="true" />
      </button>
      <div>
        <h1>Today</h1>
        <p>{date}</p>
      </div>
      <button type="button" className="button-round" aria-label="All days" onClick={onHistory}>
        <CalendarDays size={18} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </header>
  )
}

/** The head of an inner screen: a round back button and a centred title. `back` names where it goes. */
export function BackHead({ title, back, onBack }: { title: string; back: string; onBack: () => void }) {
  return (
    <header className="head">
      <button type="button" className="button-round" aria-label={`Back to ${back}`} onClick={onBack}>
        <ArrowLeft size={20} strokeWidth={1.75} aria-hidden="true" />
      </button>
      <h1>{title}</h1>
    </header>
  )
}
