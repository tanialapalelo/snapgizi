import { useEffect, useRef } from 'react'

type Props = {
  /** the meal's name; a long one is cut short so the question stays small */
  name: string
  /** the question, when it is not "Delete <name>?" */
  question?: string
  yesLabel?: string
  busy?: boolean
  error?: string
  onYes: () => void
  onKeep: () => void
}

// The "Delete <name>?" step, shared by History and both edit forms. It scrolls
// itself into view, and a failed delete shows its error right here.
export function DeleteConfirm({ name, question, yesLabel = 'Yes, delete', busy, error, onYes, onKeep }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.scrollIntoView?.({ block: 'center' })
  }, [])
  return (
    <div ref={ref} role="alertdialog" aria-label={question ?? `Delete ${name}?`} className="row-actions delete-confirm">
      {question ? <p className="delete-question">{question}</p> : <p className="delete-question">Delete {name}?</p>}
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
      <button type="button" className="button-text" disabled={busy} onClick={onYes}>
        {yesLabel}
      </button>
      <button type="button" className="button-text" onClick={onKeep}>
        Keep it
      </button>
    </div>
  )
}
