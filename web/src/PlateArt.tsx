// A drawn plate of nasi uduk with telur balado and cucumber: the welcome
// picture and the empty state. Decoration only, hidden from screen readers.
export function PlateArt() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <circle cx="50" cy="50" r="44" fill="#fff" stroke="#ece2f4" strokeWidth="3" />
      <circle cx="50" cy="50" r="34" fill="#fdfaf6" />
      <ellipse cx="40" cy="54" rx="19" ry="16" fill="#fffef8" stroke="#eee5d4" strokeWidth="2" />
      <path d="M32 50h3M42 47h3M38 57h3" stroke="#e8dfcc" strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="66" cy="42" rx="12" ry="10" fill="#fff" stroke="#efe4d2" strokeWidth="2" />
      <circle cx="66" cy="42" r="5.5" fill="#f5b43a" />
      <path d="M58 50c4 4 12 4 16 0" stroke="#e0583f" strokeWidth="4" fill="none" strokeLinecap="round" />
      <circle cx="62" cy="68" r="6" fill="#9fd38a" />
      <circle cx="62" cy="68" r="3" fill="#e2f4d8" />
      <circle cx="73" cy="62" r="6" fill="#9fd38a" />
      <circle cx="73" cy="62" r="3" fill="#e2f4d8" />
    </svg>
  )
}
