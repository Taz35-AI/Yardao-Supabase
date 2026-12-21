// src/utils/serviceBookings/regSearch.ts
// Registration matching that ignores spaces, dashes and case, so "AB12 CDE",
// "ab12cde" and "AB12-CDE" are all the same vehicle.

export const regKey = (reg?: string | null): string =>
  (reg || '').toUpperCase().replace(/[^A-Z0-9]/g, '')

/** Shortest search that is specific enough to look up. */
export const MIN_REG_SEARCH = 2

export const regMatches = (reg: string | undefined | null, search: string): boolean => {
  const key = regKey(search)
  return key.length > 0 && regKey(reg).includes(key)
}

/** Postgres regex matching the typed characters with any separators between
 *  them. Safe to build from user input: regKey leaves only A-Z and 0-9. */
export const regSearchPattern = (search: string): string =>
  regKey(search).split('').join('[^A-Za-z0-9]*')
