// week-overview.js: the this-week-vs-last figures the Stats overview leads with. Pure: weeks on
// the profile's week start, sessions read back from the log, nothing stored.
import { describe, expect, it } from 'vitest'
import { weekOverview } from './week-overview.js'

const day = (id, d, opts = {}) => ({
  id, d, start: new Date(d + 'T12:00:00').getTime(), end: new Date(d + 'T13:00:00').getTime(),
  entries: [{ id: '0025', target: { id: '0025', sets: 3, reps: 5 },
    sets: Array.from({ length: opts.sets ?? 3 }, (_, i) => ({ w: opts.w ?? 60, r: 5, done: i < (opts.done ?? 3) })) }],
  prs: opts.prs || [],
})

const S = (workouts, weekStart = 1) => ({ unit: 'kg', weekStart, workouts })

describe('weekOverview', () => {
  it("splits the log on the profile's week start: this week, last week, older left out", () => {
    // Wed 30 Dec 2026 sits in a Monday week with 28 Dec; the week before is 21-27 Dec.
    const S1 = S([
      day('a', '2026-12-30', { sets: 4, done: 4, w: 60 }),
      day('b', '2026-12-24', { sets: 3, w: 60 }),
      day('c', '2026-12-10', { sets: 9 }),
    ], 1)
    const r = weekOverview(S1, '2026-12-30')
    expect(r.cur).toEqual({ n: 1, sets: 4, vol: 4 * 60 * 5, prs: 0 })
    expect(r.prev).toEqual({ n: 1, sets: 3, vol: 3 * 60 * 5, prs: 0 })
  })

  it('respects a Sunday week start', () => {
    // Sat 26 Dec 2026: a Sunday-start week runs Sun 20 to Sat 26, so the 26th closes it and
    // Sat 19 Dec is the last day of the week before.
    const S1 = S([day('a', '2026-12-26', { sets: 2 })], 0)
    const r = weekOverview(S1, '2026-12-26')
    expect(r.cur.n).toBe(1)
    const S2 = S([day('a', '2026-12-26', { sets: 2 }), day('b', '2026-12-19', { sets: 2 })], 0)
    expect(weekOverview(S2, '2026-12-26')).toMatchObject({ cur: { n: 1 }, prev: { n: 1 } })
  })

  it('counts a PR once a session even when the same lift beat the record twice', () => {
    const S1 = S([day('a', '2026-12-30', { prs: ['0025', '0025'] })])
    expect(weekOverview(S1, '2026-12-30').cur.prs).toBe(1)
  })

  it('skips sessions without a day and an absent log, and rounds the volume', () => {
    expect(weekOverview(S([{ id: 'x', entries: [] }, null]), '2026-12-30'))
      .toEqual({ cur: { n: 0, sets: 0, vol: 0, prs: 0 }, prev: { n: 0, sets: 0, vol: 0, prs: 0 } })
    const S1 = S([day('a', '2026-12-30', { sets: 1, w: 100 / 3 })])
    expect(weekOverview(S1, '2026-12-30').cur.vol).toBe(Math.round(100 / 3 * 5 * 10) / 10)
  })
})
