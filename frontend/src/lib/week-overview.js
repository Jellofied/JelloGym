// The this-week-vs-last figures the Stats overview leads with. Pure: weeks on the profile's
// week start (lib/format.js, the same key the Muscles card and History use), sessions read
// back from the log, nothing stored.
import { isoOf, todayISO, weekKey, weekStartOf } from './format.js'
import { isWarmupRow } from './workout-model.js'
import { sessionVolume, setUnits, workoutDay } from './history.js'

const zero = () => ({ n: 0, sets: 0, vol: 0, prs: 0 })

// The week's work read back as it was logged: every set row of a session counts, done or not,
// at its own weight and reps - sides, drops and the per-bell factor included - warm-ups left
// out the way volume leaves them out everywhere. The count goes through sessionVolume with the
// rows marked done, so a strand of set logic never forks here.
const asLogged = w => ({
  ...w,
  entries: (w.entries || []).map(e => ({
    ...e,
    sets: (e.sets || []).map(s => (s.sides
      ? { ...s, done: true, sides: { L: { ...s.sides.L, done: true }, R: { ...s.sides.R, done: true } } }
      : { ...s, done: true })),
  })),
})

function weekOf(S, key) {
  const out = zero()
  for (const w of S.workouts || []) {
    if (!w) continue
    const day = workoutDay(w)
    if (!day || weekKey(day, weekStartOf(S)) !== key) continue
    out.n += 1
    for (const e of w.entries || []) for (const s of e.sets || []) if (!isWarmupRow(s)) out.sets += setUnits(s)
    out.vol += sessionVolume(asLogged(w), S)
    out.prs += new Set(Array.isArray(w.prs) ? w.prs : []).size
  }
  out.vol = Math.round(out.vol * 10) / 10
  return out
}

/**
 * Sessions, sets, volume and PRs of this week and the one before it.
 *
 * @param {object} S The app state (workouts, weekStart, unit).
 * @param {string} [today] Local date to read the weeks from; defaults to the real today.
 * @returns {{ cur: {n:number, sets:number, vol:number, prs:number},
 *             prev: {n:number, sets:number, vol:number, prs:number} }}
 */
export function weekOverview(S, today = todayISO()) {
  const ws = weekStartOf(S)
  const last = new Date(today + 'T12:00:00')
  last.setDate(last.getDate() - 7)
  return { cur: weekOf(S, weekKey(today, ws)), prev: weekOf(S, weekKey(isoOf(last), ws)) }
}
