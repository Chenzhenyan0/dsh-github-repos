/**
 * Assertions for the trending windows.
 *
 * The board's honesty depends on this module: only real GitHub search qualifiers
 * may reach `q`, and an unrecognised window must not silently become all-time.
 * A bad qualifier is accepted by the URL builder and then rejected (or ignored) by
 * GitHub, so the panel would show a plausible-looking but wrong board.
 */
import { PERIODS, normalizePeriod, periodSince, trendingQuery } from '../src/host/periods.js'

const results = []
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail })
const now = new Date('2026-12-19T12:00:00.000Z')
const DAY = 24 * 60 * 60 * 1000

check('normalize keeps known keys', normalizePeriod('quarter') === 'quarter', normalizePeriod('quarter'))
check('normalize maps junk to week', normalizePeriod('fortnight') === 'week', normalizePeriod('fortnight'))
check('normalize maps undefined to week', normalizePeriod(undefined) === 'week', normalizePeriod(undefined))
check('normalize keeps all-time', normalizePeriod('all') === 'all', normalizePeriod('all'))

check('day window is one day back', Date.parse(periodSince('day', now)) === now.getTime() - DAY, periodSince('day', now))
check('week window is seven days back', Date.parse(periodSince('week', now)) === now.getTime() - 7 * DAY, periodSince('week', now))
check('quarter window is 91 days back', Date.parse(periodSince('quarter', now)) === now.getTime() - 91 * DAY, periodSince('quarter', now))
check('all-time has no window', periodSince('all', now) === null, String(periodSince('all', now)))
check('window ends in Z and is second precision', /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(periodSince('month', now)), periodSince('month', now))

const week = trendingQuery('week', 5, now)
check('week query bounds creation', week.includes('created:>=') && week.includes('stars:>=5'), week)
check('week query has no invented qualifier', !/sort-ordering|all-time/.test(week), week)
const all = trendingQuery('all', 100, now)
check('all-time query drops created:', !all.includes('created:'), all)
check('all-time query keeps the star floor', all.includes('stars:>=100'), all)
check('an unknown window narrows to week', trendingQuery('nonsense', 5, now).includes('created:>='), trendingQuery('nonsense', 5, now))
check('star floor never goes negative', trendingQuery('day', -5, now).includes('stars:>=0'), trendingQuery('day', -5, now))

// Every key must produce a usable query, otherwise a chip in the UI would 422.
for (const key of Object.keys(PERIODS)) {
  const query = trendingQuery(key, 5, now)
  check(`period "${key}" builds a query`, query.length > 0 && query.includes('stars:>='), query)
}

for (const result of results) {
  console.log(`${result.pass ? 'PASS' : 'FAIL'}  ${result.name}${result.pass ? '' : `  <- ${result.detail}`}`)
}
const failed = results.filter((result) => !result.pass).length
console.log(`${results.length - failed}/${results.length} passed`)
if (failed > 0) process.exitCode = 1