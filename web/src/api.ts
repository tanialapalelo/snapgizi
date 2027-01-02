// Thin wrappers around the Go API. Every call goes to a relative /api path, so
// the same build works behind the Vite dev proxy and from the Go binary.

import type { ScanItem, ScanReply } from './scanReply'

/** Carbs and fat are grams with one decimal. */
export type Targets = { kcal: number; protein_g: number; carbs_g: number; fat_g: number }

export type User = {
  email: string
  timezone: string
  /** null until onboarding is done */
  targets: Targets | null
}

export type Stats = {
  sex: 'male' | 'female'
  age: number
  height_cm: number
  weight_kg: number
  activity: 'sedentary' | 'light' | 'moderate' | 'very_active'
  goal: 'lose_fat' | 'maintain'
}

export type Suggestion = Targets & { kcal_why: string; protein_why: string; carbs_why: string; fat_why: string }

/** An API error: `code` is the server's snake_case code, `message` is for people. */
export class ApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

const loginEnded = new Set<() => void>()

/** Calls `f` when the server says the login is no longer valid; returns how to stop. */
export function onLoginEnded(f: () => void): () => void {
  loginEnded.add(f)
  return () => loginEnded.delete(f)
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(path, init)
  if (res.ok) return res
  const body = (await res.json().catch(() => null)) as { error?: string; message?: string } | null
  if (res.status === 401 && body?.error === 'unauthorized') loginEnded.forEach((f) => f())
  throw new ApiError(res.status, body?.error ?? 'unknown', body?.message ?? 'Something went wrong.')
}

function postJSON(path: string, body: unknown): Promise<Response> {
  return request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

/** The logged-in user, or null when there is no valid session. */
export async function getMe(signal?: AbortSignal): Promise<User | null> {
  // Always 200 ({"user": null} when logged out): a 401 here would print a
  // console error on every page load before login.
  return ((await (await request('/api/auth/session', { signal })).json()) as { user: User | null }).user
}

export async function signUp(email: string, password: string): Promise<User> {
  return (await (await postJSON('/api/auth/signup', { email, password })).json()) as User
}

export async function logIn(email: string, password: string): Promise<User> {
  return (await (await postJSON('/api/auth/login', { email, password })).json()) as User
}

export async function logOut(): Promise<void> {
  await request('/api/auth/logout', { method: 'POST' })
}

export async function suggestTargets(stats: Stats): Promise<Suggestion> {
  return (await (await postJSON('/api/targets/suggest', stats)).json()) as Suggestion
}

/** Saves the stats (without weight) and the targets the user settled on. */
export async function saveProfile(stats: Stats, targets: Targets): Promise<Targets> {
  // Weight only feeds the suggestion; it is not saved here.
  const res = await request('/api/profile', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sex: stats.sex,
      age: stats.age,
      height_cm: stats.height_cm,
      activity: stats.activity,
      goal: stats.goal,
      target_kcal: targets.kcal,
      target_protein_g: targets.protein_g,
      target_carbs_g: targets.carbs_g,
      target_fat_g: targets.fat_g,
    }),
  })
  return (await res.json()) as Targets
}

export type Slot = 'breakfast' | 'lunch' | 'dinner' | 'snack'

/** Where a meal came from; left out when unknown. */
export type Origin = 'home_cooked' | 'restaurant' | 'packaged'

export type Nutrition = { kcal: number; protein_g: number; carbs_g: number; fat_g: number }

/** One food or drink of a meal; `id` names it in an edit. */
export type MealItem = Nutrition & { id: number; name: string; portion: string; uncertain: boolean }

export type Meal = Nutrition & {
  id: string
  slot: Slot
  name: string
  eaten_at: string
  has_thumbnail: boolean
  /** as many as apply; empty when unknown */
  origins: Origin[]
  items: MealItem[]
}

/** A saved workout. Hand-typed ones have no MET: their kcal do not follow the minutes. */
export type Workout = { id: string; name: string; minutes: number; kcal: number; done_at: string; video_id: string | null; hand_typed: boolean }

/** `workouts` and `workouts_kcal` sit beside the meals and are never part of `totals`. */
export type Today = { date: string; totals: Nutrition; meals: Meal[]; workouts?: Workout[]; workouts_kcal?: number }

/** `date` (YYYY-MM-DD) adds to an earlier local day; left out, the meal is eaten now. In an edit it moves the meal. */
export type NewMeal = { id: string; date?: string; name: string; slot: Slot; kcal: number; protein_g: number; carbs_g?: number; fat_g?: number; origins?: Origin[] }

/** A checked scan: its items with the answers applied, and the thumbnail the scan returned. */
export type ScannedMeal = { id: string; date?: string; slot: Slot; items: ScanItem[]; thumbnail: string; origins?: Origin[] }

/** Today's meals and totals, counted by the user's local day. */
export async function getToday(signal?: AbortSignal): Promise<Today> {
  return (await (await request('/api/today', { signal })).json()) as Today
}

/** Saving the same `id` again is safe: the server keeps one meal. */
export async function addMeal(meal: NewMeal): Promise<Meal> {
  return (await (await postJSON('/api/meals', meal)).json()) as Meal
}

/** Saving the same `id` again is safe, as with a manual meal. */
export async function addScannedMeal(meal: ScannedMeal): Promise<Meal> {
  return (await (await postJSON('/api/meals', meal)).json()) as Meal
}

/** One AI call for 1 to 3 photos (already resized JPEGs). Counts as one scan toward the daily cap. */
export async function scanPhotos(photos: Blob[], context: { origins?: Origin[]; note?: string } = {}): Promise<ScanReply> {
  const form = new FormData()
  for (const p of photos) form.append('photos', p, 'meal.jpg')
  // Context goes along only when the user gave it.
  for (const o of context.origins ?? []) form.append('origins', o)
  if (context.note) form.append('note', context.note)
  return (await (await request('/api/scan', { method: 'POST', body: form })).json()) as ScanReply
}

/** Where a meal's thumbnail is served (its owner only). */
export function thumbnailUrl(mealId: string): string {
  return `/api/meals/${mealId}/thumbnail`
}

export type DayTotals = { date: string; totals: Nutrition; meals: number }

/**
 * Days that have meals or workouts, newest first, with totals: the latest ones, or those of `month` (YYYY-MM).
 * A workouts-only day has meals: 0 and zero totals.
 */
export async function getHistory(signal?: AbortSignal, month?: string): Promise<DayTotals[]> {
  return ((await (await request(month ? `/api/history?month=${month}` : '/api/history', { signal })).json()) as { days: DayTotals[] }).days
}

/** One local day (YYYY-MM-DD) with its meals. */
export async function getDay(date: string, signal?: AbortSignal): Promise<Today> {
  return (await (await request(`/api/days/${date}`, { signal })).json()) as Today
}

/** A meal eaten before, with the numbers it had the last time. */
export type RecentMeal = Nutrition & { name: string; origins: Origin[] }

/** What was eaten in the last half year, one entry per name: the most often eaten first. */
export async function getRecentMeals(signal?: AbortSignal): Promise<RecentMeal[]> {
  return ((await (await request('/api/meals/recent', { signal })).json()) as { meals: RecentMeal[] }).meals
}

/** Edits a meal; the id stays the same. */
export async function updateMeal(meal: NewMeal): Promise<Meal> {
  const res = await request(`/api/meals/${meal.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(meal),
  })
  return (await res.json()) as Meal
}

export async function deleteMeal(id: string): Promise<void> {
  await request(`/api/meals/${id}`, { method: 'DELETE' })
}

/**
 * Edits a meal's slot and the listed items; items left out stay as they are.
 * `removeItems` are deleted in the same request, so a failed save changes nothing.
 */
export async function updateMealItems(
  id: string,
  slot: Slot,
  items: (Nutrition & { id: number; name: string })[],
  removeItems: number[] = [],
  /** leave out to keep the meal's origins; [] clears them */
  origins?: Origin[],
  /** moves the meal to this day (YYYY-MM-DD) */
  date?: string,
): Promise<Meal> {
  const res = await request(`/api/meals/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slot, items, ...(date && { date }), ...(origins !== undefined && { origins }), ...(removeItems.length > 0 && { remove_items: removeItems }) }),
  })
  return (await res.json()) as Meal
}

/** Today's weight in kg, or null until it is logged. */
export type TodayWeight = { date: string; weight_kg: number | null }

export async function getWeight(signal?: AbortSignal): Promise<TodayWeight> {
  return (await (await request('/api/weight', { signal })).json()) as TodayWeight
}

/** A weight logged on a local day (YYYY-MM-DD). */
export type DayWeight = { date: string; weight_kg: number }

/** The weights logged from one local day to another (both included), oldest first. */
export async function getWeights(from: string, to: string, signal?: AbortSignal): Promise<DayWeight[]> {
  return ((await (await request(`/api/weight/history?from=${from}&to=${to}`, { signal })).json()) as { weights: DayWeight[] }).weights
}

/** One weight per day: logging again the same day overwrites it. */
export async function logWeight(kg: number): Promise<TodayWeight> {
  return (await (await putJSON('/api/weight', { weight_kg: kg })).json()) as TodayWeight
}

/** Replaces the targets and keeps the onboarding answers. */
export async function saveTargets(targets: Targets): Promise<Targets> {
  return (await (await putJSON('/api/targets', targets)).json()) as Targets
}

/** Other devices are logged out; this one stays in. */
export async function changePassword(current: string, next: string): Promise<void> {
  await putJSON('/api/password', { current_password: current, new_password: next })
}

/** An IANA name such as Asia/Jakarta; it moves the day boundaries. */
export async function setTimezone(timezone: string): Promise<void> {
  await putJSON('/api/timezone', { timezone })
}

function putJSON(path: string, body: unknown): Promise<Response> {
  return request(path, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

/** A meal described in words, as the AI reads it; nothing is saved yet. `items` are what it assumed. */
export type MealEstimate = {
  name: string
  kcal: number
  protein_g: number
  carbs_g: number
  fat_g: number
  items: { name: string; portion: string; kcal: number }[]
}

/** One AI call; counts toward the same daily limit as scans. */
export async function estimateMeal(text: string, origins: Origin[]): Promise<MealEstimate> {
  return (await (await postJSON('/api/meals/estimate', { text, ...(origins.length > 0 && { origins }) })).json()) as MealEstimate
}

/** What an estimate returns; nothing is saved yet. Kcal follow minutes in the app: see `kcalBurned`. */
export type WorkoutEstimate = {
  name: string
  met_tenths: number
  video_id: string | null
  had_note: boolean
  minutes: number | null
  minutes_from_link: boolean
  weight_needed: boolean
  weight_tenths: number | null
  kcal: number | null
}

/** One AI call (none for a video logged again without a note); counts toward the daily estimate cap. */
export async function estimateWorkout(text: string, minutes?: number): Promise<WorkoutEstimate> {
  return (await (await postJSON('/api/workouts/estimate', { text, ...(minutes !== undefined && { minutes }) })).json()) as WorkoutEstimate
}

export type NewWorkout = { id: string; name: string; minutes: number; met_tenths?: number; video_id?: string; had_note?: boolean; kcal?: number }

/** Adds to today. Saving the same `id` again is safe. */
export async function addWorkout(workout: NewWorkout): Promise<Workout> {
  return (await (await postJSON('/api/workouts', workout)).json()) as Workout
}

/** Changes name and minutes; a hand-typed workout also takes `kcal`. */
export async function updateWorkout(id: string, change: { name: string; minutes: number; kcal?: number }): Promise<Workout> {
  return (await (await putJSON(`/api/workouts/${id}`, change)).json()) as Workout
}

export async function deleteWorkout(id: string): Promise<void> {
  await request(`/api/workouts/${id}`, { method: 'DELETE' })
}
