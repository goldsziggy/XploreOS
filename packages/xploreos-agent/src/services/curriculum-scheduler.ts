/**
 * XploreOS v0.7 — 41-week pacing engine (pure functions, no I/O).
 *
 * Dates are plain `YYYY-MM-DD` strings and all math runs in UTC so a plan
 * looks identical on every Device regardless of the local timezone.
 */
import {
  CURRICULUM_WEEKDAYS,
  type CurriculumPacingModel,
  type CurriculumWeekday,
  type WeekdayLoadMap,
} from '@xploreos/shared';

const DAY_MS = 24 * 60 * 60 * 1000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** JS getUTCDay() index (0 = Sunday) for each school weekday. */
const WEEKDAY_INDEX: Record<CurriculumWeekday, number> = { mon: 1, tue: 2, wed: 3, thu: 4, fri: 5 };

// ---------------------------------------------------------------------------
// Date helpers
// ---------------------------------------------------------------------------

export function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && parseIsoDate(value) !== null;
}

export function parseIsoDate(iso: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(ms)) return null;
  return isoFromUtc(ms) === iso ? ms : null;
}

export function isoFromUtc(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

/** Local calendar day of a timestamp (the child's wall-clock day). */
export function localIsoDay(now: number | Date = Date.now()): string {
  const d = now instanceof Date ? now : new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function addDays(iso: string, days: number): string {
  const ms = parseIsoDate(iso);
  if (ms === null) throw new Error(`Invalid date ${iso}`);
  return isoFromUtc(ms + days * DAY_MS);
}

export function daysBetween(fromIso: string, toIso: string): number {
  const a = parseIsoDate(fromIso);
  const b = parseIsoDate(toIso);
  if (a === null || b === null) return 0;
  return Math.round((b - a) / DAY_MS);
}

export function dayOfWeek(iso: string): number {
  const ms = parseIsoDate(iso);
  return ms === null ? -1 : new Date(ms).getUTCDay();
}

export function weekdayKeyOf(iso: string): CurriculumWeekday | null {
  const dow = dayOfWeek(iso);
  return (CURRICULUM_WEEKDAYS.find((key) => WEEKDAY_INDEX[key] === dow) ?? null) as CurriculumWeekday | null;
}

export function sundayOnOrBefore(iso: string): string {
  return addDays(iso, -Math.max(0, dayOfWeek(iso)));
}

export function shortDateLabel(iso: string): string {
  const ms = parseIsoDate(iso);
  if (ms === null) return iso;
  const d = new Date(ms);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** Parse `Aug 30` style labels, inferring the year from an academic start year (Aug–Dec = start year). */
export function isoFromShortLabel(label: string, academicStartYear: number): string | null {
  const match = /^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})$/.exec(label.trim());
  if (!match) return null;
  const month = MONTHS.findIndex((m) => m.toLowerCase() === match[1].toLowerCase());
  if (month < 0) return null;
  const year = month >= 6 ? academicStartYear : academicStartYear + 1;
  const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(Number(match[2])).padStart(2, '0')}`;
  return parseIsoDate(iso) === null ? null : iso;
}

export function emptyWeekdayLoad(): WeekdayLoadMap {
  return { mon: 0, tue: 0, wed: 0, thu: 0, fri: 0 };
}

export function sortWeekdays(days: readonly string[]): CurriculumWeekday[] {
  const set = new Set(days.map((d) => d.toLowerCase()));
  return CURRICULUM_WEEKDAYS.filter((d) => set.has(d));
}

// ---------------------------------------------------------------------------
// Week frames
// ---------------------------------------------------------------------------

export interface PlanWeekFrame {
  weekNumber: number;
  /** Sunday that opens the week (Timberdoodle weeks start on Sunday). */
  sunday: string;
  startDate: string;
  endDate: string;
  label: string;
  /** In-range Monday–Friday school days. */
  schoolDays: string[];
  isProRated: boolean;
}

export function buildWeekFrames(startDate: string, endDate: string): PlanWeekFrame[] {
  if (!isIsoDate(startDate) || !isIsoDate(endDate) || startDate > endDate) return [];
  const frames: PlanWeekFrame[] = [];
  let sunday = sundayOnOrBefore(startDate);
  let weekNumber = 1;
  while (sunday <= endDate && weekNumber <= 60) {
    const schoolDays: string[] = [];
    for (let i = 1; i <= 5; i += 1) {
      const day = addDays(sunday, i);
      if (day >= startDate && day <= endDate) schoolDays.push(day);
    }
    const monday = addDays(sunday, 1);
    const friday = addDays(sunday, 5);
    frames.push({
      weekNumber,
      sunday,
      startDate: schoolDays[0] ?? (monday < startDate ? startDate : monday),
      endDate: schoolDays[schoolDays.length - 1] ?? (friday > endDate ? endDate : friday),
      label: `Week ${weekNumber} · ${shortDateLabel(sunday)}`,
      schoolDays,
      isProRated: schoolDays.length > 0 && schoolDays.length < 5,
    });
    sunday = addDays(sunday, 7);
    weekNumber += 1;
  }
  return frames;
}

/** End date for a plan of `totalWeeks` Sunday-start weeks beginning at `startDate` (Friday of the last week). */
export function endDateForWeeks(startDate: string, totalWeeks: number): string {
  return addDays(sundayOnOrBefore(startDate), (Math.max(1, totalWeeks) - 1) * 7 + 5);
}

export function frameForDate(frames: PlanWeekFrame[], iso: string): PlanWeekFrame | null {
  const sunday = sundayOnOrBefore(iso);
  return frames.find((frame) => frame.sunday === sunday) ?? null;
}

/** Current week clamped into the plan (before the plan → week 1, after → last week). */
export function currentWeekNumber(frames: PlanWeekFrame[], iso: string): number {
  if (frames.length === 0) return 1;
  const hit = frameForDate(frames, iso);
  if (hit) return hit.weekNumber;
  return iso < frames[0].sunday ? 1 : frames[frames.length - 1].weekNumber;
}

// ---------------------------------------------------------------------------
// Pace distribution
// ---------------------------------------------------------------------------

export interface ScheduleCourse {
  id: string;
  title?: string;
  pacingModel: CurriculumPacingModel;
  totalUnits: number | null;
  completedUnits: number;
  weeklyPace: number;
  weekdays: CurriculumWeekday[];
  dayOffset: number;
  projectSlot?: string | null;
  projectOrder: number;
  active: boolean;
}

export function scheduleDays(course: Pick<ScheduleCourse, 'weekdays'>): CurriculumWeekday[] {
  const days = sortWeekdays(course.weekdays ?? []);
  return days.length > 0 ? days : [...CURRICULUM_WEEKDAYS];
}

/**
 * Units scheduled in the Nth (1-based, non-break) school week. Whole paces
 * repeat; fractional paces accumulate (1/month = 0.25 → weeks 1, 5, 9…).
 */
export function unitsForSchoolWeek(weeklyPace: number, schoolWeekIndex: number): number {
  const pace = Math.max(0, Number.isFinite(weeklyPace) ? weeklyPace : 0);
  if (pace === 0 || schoolWeekIndex < 1) return 0;
  if (Number.isInteger(pace)) return pace;
  const eps = 1e-9;
  return Math.ceil(schoolWeekIndex * pace - eps) - Math.ceil((schoolWeekIndex - 1) * pace - eps);
}

/**
 * Spread `units` across the course's days. The remainder is spaced evenly
 * (2 → Mon/Wed, 3 → Mon/Tue/Thu, 4 → Mon–Thu) and rotated by `offset`.
 * e.g. 9 poems/week → Mon–Thu 2, Fri 1.
 */
export function dailyDistribution(units: number, days: CurriculumWeekday[], offset = 0): WeekdayLoadMap {
  const load = emptyWeekdayLoad();
  const list = days.length > 0 ? days : [...CURRICULUM_WEEKDAYS];
  const n = list.length;
  const whole = Math.max(0, Math.floor(units));
  const base = Math.floor(whole / n);
  const rem = whole % n;
  for (const day of list) load[day] = base;
  const shift = ((Math.floor(offset) % n) + n) % n;
  for (let k = 0; k < rem; k += 1) {
    const pos = (Math.floor((k * n) / rem) + shift) % n;
    load[list[pos]] += 1;
  }
  return load;
}

function typicalUnits(course: ScheduleCourse): number {
  if (course.weeklyPace <= 0) return 0;
  return Math.max(1, Math.round(course.weeklyPace));
}

function isSlotCourse(course: ScheduleCourse): boolean {
  return course.pacingModel === 'sequential_project' && Boolean(course.projectSlot);
}

function remainingUnits(course: ScheduleCourse, completed = course.completedUnits): number {
  if (course.totalUnits == null) return Number.POSITIVE_INFINITY;
  return Math.max(0, course.totalUnits - Math.max(0, completed));
}

/** Active project for each sequential slot: the first (by projectOrder) not yet finished. */
export function activeSlotProjects(courses: ScheduleCourse[], completedOverride?: Map<string, number>): Map<string, ScheduleCourse> {
  const groups = new Map<string, ScheduleCourse[]>();
  for (const course of courses) {
    if (!course.active || !isSlotCourse(course)) continue;
    const list = groups.get(course.projectSlot!) ?? [];
    list.push(course);
    groups.set(course.projectSlot!, list);
  }
  const active = new Map<string, ScheduleCourse>();
  for (const [slot, list] of groups) {
    list.sort((a, b) => a.projectOrder - b.projectOrder || a.id.localeCompare(b.id));
    const next = list.find((course) => remainingUnits(course, completedOverride?.get(course.id) ?? course.completedUnits) > 0);
    if (next) active.set(slot, next);
  }
  return active;
}

/** Typical full-week load per weekday for the courses still in play. */
export function weekdayLoadFor(courses: ScheduleCourse[]): WeekdayLoadMap {
  const load = emptyWeekdayLoad();
  const slotActive = new Set([...activeSlotProjects(courses).values()].map((c) => c.id));
  for (const course of courses) {
    if (!course.active) continue;
    if (isSlotCourse(course) && !slotActive.has(course.id)) continue;
    if (remainingUnits(course) <= 0) continue;
    const dist = dailyDistribution(typicalUnits(course), scheduleDays(course), course.dayOffset);
    for (const day of CURRICULUM_WEEKDAYS) load[day] += dist[day];
  }
  return load;
}

/**
 * Greedy day balancer: pinned courses keep their offset, the rest pick the
 * rotation that minimises the heaviest weekday (then the spread).
 */
export function balanceDayOffsets(courses: ScheduleCourse[], pinned: Set<string> = new Set()): Map<string, number> {
  const load = emptyWeekdayLoad();
  const offsets = new Map<string, number>();
  const slotActive = new Set([...activeSlotProjects(courses).values()].map((c) => c.id));
  const active = courses.filter(
    (c) => c.active && c.weeklyPace > 0 && remainingUnits(c) > 0 && (!isSlotCourse(c) || slotActive.has(c.id))
  );
  const add = (course: ScheduleCourse, offset: number) => {
    const dist = dailyDistribution(typicalUnits(course), scheduleDays(course), offset);
    for (const day of CURRICULUM_WEEKDAYS) load[day] += dist[day];
  };
  const flexible: ScheduleCourse[] = [];
  for (const course of active) {
    const days = scheduleDays(course);
    const rem = typicalUnits(course) % days.length;
    if (pinned.has(course.id) || rem === 0 || days.length === 1) {
      offsets.set(course.id, course.dayOffset);
      add(course, course.dayOffset);
    } else {
      flexible.push(course);
    }
  }
  flexible
    .map((course, index) => ({ course, index, rem: typicalUnits(course) % scheduleDays(course).length }))
    .sort((a, b) => b.rem - a.rem || a.index - b.index)
    .forEach(({ course }) => {
      const days = scheduleDays(course);
      let best = 0;
      let bestScore = Number.POSITIVE_INFINITY;
      for (let offset = 0; offset < days.length; offset += 1) {
        const dist = dailyDistribution(typicalUnits(course), days, offset);
        const trial = CURRICULUM_WEEKDAYS.map((day) => load[day] + dist[day]);
        const max = Math.max(...trial);
        const squares = trial.reduce((sum, v) => sum + v * v, 0);
        const score = max * 10_000 + squares;
        if (score < bestScore) {
          bestScore = score;
          best = offset;
        }
      }
      offsets.set(course.id, best);
      add(course, best);
    });
  return offsets;
}

// ---------------------------------------------------------------------------
// Year projection (planned task counts) & today's assignments
// ---------------------------------------------------------------------------

export interface WeekProjection {
  weekNumber: number;
  total: number;
  byCourse: Map<string, number>;
}

/**
 * Project every course across the year from unit 1, skipping break weeks.
 * Finite courses stop when their units run out (pointers pause over breaks),
 * sequential projects run one after another in their slot.
 */
export function projectYear(courses: ScheduleCourse[], frames: PlanWeekFrame[], breakWeeks: Set<number>): WeekProjection[] {
  const used = new Map<string, number>();
  const result: WeekProjection[] = [];
  let schoolWeekIndex = 0;
  const actives = courses.filter((c) => c.active);
  for (const frame of frames) {
    const byCourse = new Map<string, number>();
    if (breakWeeks.has(frame.weekNumber) || frame.schoolDays.length === 0) {
      result.push({ weekNumber: frame.weekNumber, total: 0, byCourse });
      continue;
    }
    schoolWeekIndex += 1;
    const inRange = new Set(frame.schoolDays.map((day) => weekdayKeyOf(day)));
    for (const course of actives) {
      if (isSlotCourse(course)) continue;
      const units = unitsForSchoolWeek(course.weeklyPace, schoolWeekIndex);
      const dist = dailyDistribution(units, scheduleDays(course), course.dayOffset);
      let count = 0;
      for (const day of CURRICULUM_WEEKDAYS) if (inRange.has(day)) count += dist[day];
      const left = remainingUnits(course, used.get(course.id) ?? 0);
      count = Math.min(count, left);
      if (count > 0) {
        used.set(course.id, (used.get(course.id) ?? 0) + count);
        byCourse.set(course.id, count);
      }
    }
    // Sequential project slots: only the active project consumes the slot day.
    for (const project of activeSlotProjects(actives, used).values()) {
      const units = unitsForSchoolWeek(project.weeklyPace, schoolWeekIndex);
      const dist = dailyDistribution(units, scheduleDays(project), project.dayOffset);
      let count = 0;
      for (const day of CURRICULUM_WEEKDAYS) if (inRange.has(day)) count += dist[day];
      count = Math.min(count, remainingUnits(project, used.get(project.id) ?? 0));
      if (count > 0) {
        used.set(project.id, (used.get(project.id) ?? 0) + count);
        byCourse.set(project.id, count);
      }
    }
    let total = 0;
    for (const value of byCourse.values()) total += value;
    result.push({ weekNumber: frame.weekNumber, total, byCourse });
  }
  return result;
}

export interface DueToday {
  course: ScheduleCourse;
  unitsDue: number;
  weekday: CurriculumWeekday;
}

/**
 * Units due on `iso` for each course. `completedToday` lets finite courses
 * keep showing today's card after the child finishes it.
 */
export function dueOnDate(
  courses: ScheduleCourse[],
  frames: PlanWeekFrame[],
  breakWeeks: Set<number>,
  iso: string,
  completedToday: Map<string, number> = new Map()
): DueToday[] {
  const frame = frameForDate(frames, iso);
  const weekday = weekdayKeyOf(iso);
  if (!frame || !weekday || breakWeeks.has(frame.weekNumber) || !frame.schoolDays.includes(iso)) return [];
  const schoolWeekIndex = frames.filter((f) => f.weekNumber <= frame.weekNumber && !breakWeeks.has(f.weekNumber) && f.schoolDays.length > 0).length;
  const out: DueToday[] = [];
  const actives = courses.filter((c) => c.active);
  const dueFor = (course: ScheduleCourse): number => {
    const units = unitsForSchoolWeek(course.weeklyPace, schoolWeekIndex);
    const dist = dailyDistribution(units, scheduleDays(course), course.dayOffset);
    const startOfDay = Math.max(0, course.completedUnits - (completedToday.get(course.id) ?? 0));
    return Math.min(dist[weekday], remainingUnits(course, startOfDay));
  };
  for (const course of actives) {
    if (isSlotCourse(course)) continue;
    const due = dueFor(course);
    if (due > 0) out.push({ course, unitsDue: due, weekday });
  }
  for (const project of activeSlotProjects(actives).values()) {
    const units = unitsForSchoolWeek(project.weeklyPace, schoolWeekIndex);
    const dist = dailyDistribution(units, scheduleDays(project), project.dayOffset);
    const due = Math.min(dist[weekday], remainingUnits(project));
    if (due > 0) out.push({ course: project, unitsDue: due, weekday });
  }
  return out;
}

/** Parse "1/day", "9/week", "1/month" into units per week (`1/day` × school days). */
export function parsePaceText(raw: string, weekdays: CurriculumWeekday[]): number {
  const match = /^\s*(\d+(?:\.\d+)?)\s*\/\s*(day|week|month|wk|mo)\s*$/i.exec(raw);
  if (!match) return 0;
  const n = Number(match[1]);
  const unit = match[2].toLowerCase();
  if (unit === 'day') return n * (weekdays.length > 0 ? weekdays.length : 5);
  if (unit === 'month' || unit === 'mo') return Math.round((n / 4) * 100) / 100;
  return n;
}

/** Parse "Mon, Wed", "Wednesdays", "Mon–Fri" into weekday keys. */
export function parseWhenText(raw: string | null | undefined): CurriculumWeekday[] {
  if (!raw) return [];
  const text = raw.toLowerCase();
  const range = /\b(mon|tue|wed|thu|fri)[a-z]*\s*[-–—]\s*(mon|tue|wed|thu|fri)[a-z]*/.exec(text);
  if (range) {
    const from = CURRICULUM_WEEKDAYS.indexOf(range[1] as CurriculumWeekday);
    const to = CURRICULUM_WEEKDAYS.indexOf(range[2] as CurriculumWeekday);
    if (from >= 0 && to >= from) return CURRICULUM_WEEKDAYS.slice(from, to + 1) as CurriculumWeekday[];
  }
  const found = new Set<string>();
  for (const match of text.matchAll(/\b(mon|tue|wed|thu|fri)[a-z]*/g)) found.add(match[1]);
  return sortWeekdays([...found]);
}
