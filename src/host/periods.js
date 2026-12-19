/**
 * Time windows for the trending board.
 *
 * GitHub publishes star counts but not star velocity, so "hot this week" cannot
 * literally mean "gained the most stars this week". The defensible definition is
 * "created inside the window, ranked by stars", and the board says so in its
 * label rather than implying a momentum metric the API does not have.
 */

/** Window key -> length in days; `null` is all time. */
export const PERIODS = {
  day: 1,
  week: 7,
  month: 30,
  quarter: 91,
  year: 365,
  all: null,
}

export const PERIOD_KEYS = Object.keys(PERIODS)

/**
 * Coerce anything to a window key.
 *
 * An unknown key falls back to `week` rather than to all time: a typo should not
 * silently widen the board to the entire registry.
 * @param {unknown} period
 */
export function normalizePeriod(period) {
  return typeof period === 'string' && Object.hasOwn(PERIODS, period) ? period : 'week'
}

/**
 * The ISO timestamp a window starts at, or `null` for all time.
 * @param {string} period - one of {@link PERIODS}' keys.
 * @param {Date} [now] - reference instant, injectable for tests.
 */
export function periodSince(period, now = new Date()) {
  const days = PERIODS[normalizePeriod(period)]
  if (days === null || days === undefined) return null
  const since = new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
  return `${since.toISOString().slice(0, 19)}Z`
}

/**
 * Build the search query for one board.
 *
 * Only real GitHub search qualifiers belong here — `created:` and `stars:`. Order
 * and direction travel as separate URL parameters, so an all-time board needs no
 * extra qualifier at all.
 *
 * The star floor keeps the result list meaningful: an unfiltered "created in the
 * last day" search is mostly empty repositories.
 * @param {string} period
 * @param {number} [minStars]
 * @param {Date} [now]
 */
export function trendingQuery(period, minStars = 5, now = new Date()) {
  const since = periodSince(normalizePeriod(period), now)
  const floor = `stars:>=${Math.max(0, Math.trunc(minStars))}`
  return since === null ? floor : `created:>=${since} ${floor}`
}
