/** MET x weight (kg) x minutes / 60 in integers, rounded to the nearest 10: the server's formula (MET and weight in tenths). */
export function kcalBurned(metTenths: number, weightTenths: number, minutes: number): number {
  return Math.floor((metTenths * weightTenths * minutes + 30000) / 60000) * 10
}

/** Whole minutes from 1 to 600, or null. */
export function parseMinutes(text: string): number | null {
  if (!/^\d{1,3}$/.test(text.trim())) return null
  const n = Number(text)
  return n >= 1 && n <= 600 ? n : null
}
