import { validateRRule, validateTimezone } from "@todu/core";

// rrule is CJS. Node wraps it in { default: ... }, Bun resolves ESM named exports.
// Use namespace import and unwrap at runtime to support both.
import * as rruleNs from "rrule";

// biome-ignore lint/suspicious/noExplicitAny: CJS/ESM interop requires runtime detection
const rruleMod = (rruleNs as any).default ?? rruleNs;
const RRule = rruleMod.RRule as typeof rruleNs.RRule;

/**
 * RRULE operates on floating calendar dates. UTC fields carry the local year,
 * month and day, not the instant of local midnight. Repeating that instant
 * would move midnight to the previous day when daylight saving ends.
 */
function parseRule(rule: string, startDate: string) {
  const options = RRule.parseString(rule);
  // RRULE preserves input order for time selectors. The first candidate on
  // each calendar date must be the earliest, regardless of the order supplied.
  for (const times of [options.byhour, options.byminute, options.bysecond]) {
    if (Array.isArray(times)) times.sort((a, b) => a - b);
  }
  // Keep absolute cutoffs out of floating clock comparisons: when the clock
  // goes back a later instant can appear earlier in local time.
  const until = /(?:^|;)UNTIL=\d{8}T\d{6}Z(?:;|$)/i.test(rule) ? options.until : null;
  if (until) delete options.until;
  return { rrule: new RRule({ ...options, dtstart: new Date(`${startDate}T00:00:00Z`) }), until };
}

/** Use the first occurrence of a repeated time and the pre-transition offset in a gap. */
function occurrenceInstant(wall: Date, timezone: string): Date {
  const day = 86_400_000;
  const time = wall.getTime();
  const offsetAt = (ms: number) => localCalendarFields(new Date(ms), timezone).getTime() - ms;
  const first = new Date(time - offsetAt(time - day));
  if (localCalendarFields(first, timezone).getTime() === time) return first;
  const second = new Date(time - offsetAt(time + day));
  return localCalendarFields(second, timezone).getTime() === time ? second : first;
}

/** Express an instant's local wall clock as floating RRULE fields. */
function localCalendarFields(instant: Date, timezone: string): Date {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hourCycle: "h23",
  }).formatToParts(instant);
  const value = (key: string) => Number(parts.find(({ type }) => type === key)?.value);
  return new Date(
    Date.UTC(
      value("year"),
      value("month") - 1,
      value("day"),
      value("hour"),
      value("minute"),
      value("second"),
    ),
  );
}

/** Replay the old UTC rule only to recognize existing dates, task IDs and skips. */
export function legacyOccurrenceDates(
  rule: string,
  startDate: string,
  timezone: string,
  date: string,
): string[] {
  try {
    // The old engine sampled the start offset at midnight UTC, not noon.
    const midnight = new Date(`${startDate}T00:00:00Z`);
    const offset = localCalendarFields(midnight, timezone).getTime() - midnight.getTime();
    const dtstart = new Date(midnight.getTime() - offset);
    const options = RRule.parseString(rule);
    const legacy = new RRule({ ...options, dtstart });
    if (!Number.isSafeInteger(legacy.options.interval) || legacy.options.interval < 1) return [];

    // Without a date selector the old rule inherited its day from the UTC
    // anchor, which can be the previous date east of Greenwich.
    const implicitDay = !/(?:^|;)BY(?:DAY|MONTHDAY|YEARDAY|WEEKNO|EASTER)=/i.test(rule);
    const utcDay = implicitDay && dtstart < midnight ? shiftDate(date, -1) : date;
    // Explicit BYHOUR/BYMINUTE values override the start's default UTC time.
    const matches = legacy.between(
      new Date(`${utcDay}T00:00:00Z`),
      new Date(`${utcDay}T23:59:59.999Z`),
      true,
    );
    return [
      ...new Set(
        matches.map((instant) => localCalendarFields(instant, timezone).toISOString().slice(0, 10)),
      ),
    ];
  } catch {
    return [];
  }
}

/**
 * Calculate the next occurrence after a given date.
 *
 * @param rule - RRULE string
 * @param startDate - Schedule start date (YYYY-MM-DD)
 * @param timezone - IANA timezone
 * @param afterDate - Find next occurrence after this date (YYYY-MM-DD)
 * @param endDate - Optional end date (YYYY-MM-DD) — no occurrences after this
 * @returns Next occurrence as YYYY-MM-DD string, or null if no more occurrences
 */
export function nextOccurrence(
  rule: string,
  startDate: string,
  timezone: string,
  afterDate: string,
  endDate?: string,
): string | null {
  return nextOccurrences(rule, startDate, timezone, shiftDate(afterDate, 1), 1, endDate)[0] ?? null;
}

/**
 * Calculate the next N occurrences starting from a given date (inclusive).
 * Used for the "upcoming" view.
 *
 * @param rule - RRULE string
 * @param startDate - Schedule start date (YYYY-MM-DD)
 * @param timezone - IANA timezone
 * @param fromDate - Start listing from this date (YYYY-MM-DD), inclusive
 * @param count - Number of occurrences to return
 * @param endDate - Optional end date (YYYY-MM-DD)
 * @returns Array of YYYY-MM-DD date strings
 */
export function nextOccurrences(
  rule: string,
  startDate: string,
  timezone: string,
  fromDate: string,
  count: number,
  endDate?: string,
): string[] {
  if (validateRRule(rule) || validateTimezone(timezone)) return [];
  // Some malformed rules parse successfully and only fail on the first iteration.
  try {
    const { rrule, until } = parseRule(rule, startDate);
    // A nonpositive or malformed interval cannot advance the iterator.
    if (!Number.isSafeInteger(rrule.options.interval) || rrule.options.interval < 1) return [];

    const results: string[] = [];
    let cursor = new Date(`${fromDate}T00:00:00Z`);
    if (!Number.isFinite(cursor.getTime())) return [];
    while (results.length < count) {
      const next = rrule.after(cursor, true);
      if (!next) break;
      if (until && occurrenceInstant(next, timezone) > until) {
        // A later wall time can be earlier in absolute time across a spring gap.
        const last = new Date(next);
        last.setUTCHours(23, 59, 59, 999);
        if (
          !rrule
            .between(next, last, true)
            .some((time) => occurrenceInstant(time, timezone) <= until)
        )
          break;
      }

      const date = next.toISOString().slice(0, 10);
      if (endDate && date > endDate) break;
      results.push(date);

      // Tasks have one occurrence per date, even if a rule includes several hours.
      cursor = new Date(next);
      cursor.setUTCHours(24, 0, 0, 0);
    }

    return results;
  } catch {
    return [];
  }
}

/**
 * Check if a specific date is a valid occurrence of the schedule.
 * Used to validate early materialization requests.
 */
export function isScheduledDate(
  rule: string,
  startDate: string,
  timezone: string,
  date: string,
  endDate?: string,
): boolean {
  // Check if date is within bounds
  if (date < startDate) return false;
  if (endDate && date > endDate) return false;

  return nextOccurrences(rule, startDate, timezone, date, 1, date)[0] === date;
}

// ============================================================================
// Human-readable schedule descriptions
// ============================================================================

const DAY_NAMES: Record<string, string> = {
  MO: "Monday",
  TU: "Tuesday",
  WE: "Wednesday",
  TH: "Thursday",
  FR: "Friday",
  SA: "Saturday",
  SU: "Sunday",
};

const SHORT_DAY_NAMES: Record<string, string> = {
  MO: "Mon",
  TU: "Tue",
  WE: "Wed",
  TH: "Thu",
  FR: "Fri",
  SA: "Sat",
  SU: "Sun",
};

/**
 * Convert an RRULE string to a human-readable description.
 */
export function describeSchedule(rule: string): string {
  const parts = parseRRuleParts(rule);
  const freq = (parts.FREQ || "").toUpperCase();
  const interval = parts.INTERVAL ? Number.parseInt(parts.INTERVAL, 10) : 1;
  const byday = parts.BYDAY;
  const bymonthday = parts.BYMONTHDAY;
  const bymonth = parts.BYMONTH;

  switch (freq) {
    case "DAILY": {
      if (interval === 1) {
        if (byday) return `Daily on ${formatDayList(byday)}`;
        return "Daily";
      }
      return `Every ${interval} days`;
    }

    case "WEEKLY": {
      const prefix = interval === 1 ? "Weekly" : `Every ${interval} weeks`;
      if (byday) {
        const days = byday.split(",");
        // Check for common patterns
        if (isWeekdays(days)) return interval === 1 ? "Every weekday" : `${prefix} on weekdays`;
        return `${prefix} on ${formatDayList(byday)}`;
      }
      return prefix;
    }

    case "MONTHLY": {
      const prefix = interval === 1 ? "Monthly" : `Every ${interval} months`;
      if (bymonthday) return `${prefix} on day ${bymonthday}`;
      return prefix;
    }

    case "YEARLY": {
      const prefix = interval === 1 ? "Yearly" : `Every ${interval} years`;
      if (bymonth && bymonthday) {
        const monthName = getMonthName(Number.parseInt(bymonth, 10));
        return `${prefix} on ${monthName} ${bymonthday}`;
      }
      return prefix;
    }

    default:
      return rule;
  }
}

// ============================================================================
// Today helper — get current date in a timezone
// ============================================================================

/**
 * Get today's date in the given timezone as YYYY-MM-DD.
 */
export function todayInTimezone(timezone: string): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(new Date());
}

// ============================================================================
// Internal helpers
// ============================================================================

/**
 * Shift a YYYY-MM-DD date string by N days.
 */
function shiftDate(dateStr: string, days: number): string {
  const [year, month, day] = dateStr.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Parse an RRULE string into key-value pairs.
 */
function parseRRuleParts(rule: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of rule.split(";")) {
    const [key, value] = part.split("=", 2);
    if (key && value) {
      result[key.toUpperCase()] = value;
    }
  }
  return result;
}

/**
 * Format a comma-separated BYDAY list into human-readable form.
 */
function formatDayList(byday: string): string {
  const days = byday.split(",").map((d) => d.trim().toUpperCase());

  if (days.length === 1) {
    return DAY_NAMES[days[0]] || days[0];
  }

  // Use short names for multiple days
  const names = days.map((d) => SHORT_DAY_NAMES[d] || d);

  if (names.length === 2) {
    return `${names[0]} and ${names[1]}`;
  }

  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

/**
 * Check if a set of days represents weekdays (Mon-Fri).
 */
function isWeekdays(days: string[]): boolean {
  const weekdays = new Set(["MO", "TU", "WE", "TH", "FR"]);
  if (days.length !== 5) return false;
  return days.every((d) => weekdays.has(d.toUpperCase()));
}

/**
 * Get month name from number (1-12).
 */
function getMonthName(month: number): string {
  const names = [
    "",
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  return names[month] || String(month);
}
