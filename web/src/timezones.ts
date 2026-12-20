/** The timezone names the browser knows, with `current` always among them. */
export function timezoneNames(current: string): string[] {
  const names = Intl.supportedValuesOf('timeZone')
  return names.includes(current) ? names : [current, ...names]
}
