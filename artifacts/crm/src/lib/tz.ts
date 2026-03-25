/* ─── Timezone constants ─────────────────────────────────── */

const TZ_KEY = "trace_crm_timezone";
export const DEFAULT_TZ = "America/New_York";

export const TIMEZONE_OPTIONS = [
  { label: "Eastern Time (EST/EDT)",    value: "America/New_York",     abbr: "EST" },
  { label: "Central Time (CST/CDT)",    value: "America/Chicago",      abbr: "CST" },
  { label: "Mountain Time (MST/MDT)",   value: "America/Denver",       abbr: "MST" },
  { label: "Pacific Time (PST/PDT)",    value: "America/Los_Angeles",  abbr: "PST" },
  { label: "India Standard Time (IST)", value: "Asia/Kolkata",         abbr: "IST" },
  { label: "Greenwich Mean Time (GMT)", value: "Europe/London",        abbr: "GMT" },
  { label: "UTC",                       value: "UTC",                  abbr: "UTC" },
] as const;

export type TzOption = typeof TIMEZONE_OPTIONS[number];

/* ─── Storage ────────────────────────────────────────────── */

export function getStoredTz(): string {
  try { return localStorage.getItem(TZ_KEY) ?? DEFAULT_TZ; } catch { return DEFAULT_TZ; }
}

export function setStoredTz(tz: string): void {
  try {
    localStorage.setItem(TZ_KEY, tz);
    window.dispatchEvent(new Event("tz-changed"));
  } catch {}
}

/* ─── Helpers ────────────────────────────────────────────── */

/** Short abbreviation for a timezone at the current moment (e.g. "EST", "IST"). */
export function getTzAbbr(tz: string): string {
  const opt = TIMEZONE_OPTIONS.find((o) => o.value === tz);
  if (opt) return opt.abbr;
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "short" }).formatToParts(new Date());
    return parts.find((p) => p.type === "timeZoneName")?.value ?? tz;
  } catch { return tz; }
}

/**
 * Returns the current date (YYYY-MM-DD) and time (HH:MM) in the given IANA timezone.
 * Used to auto-fill the activity form with the user's local "now".
 */
export function getCurrentInTz(tz: string): { date: string; time: string } {
  const now = new Date();
  // en-CA locale gives YYYY-MM-DD
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(now);
  const h = (parts.find((p) => p.type === "hour")?.value ?? "00").replace(/^24$/, "00");
  const m = parts.find((p) => p.type === "minute")?.value ?? "00";
  return { date, time: `${h.padStart(2, "0")}:${m.padStart(2, "0")}` };
}

/**
 * Convert a local date + time (HH:MM) in the given IANA timezone → UTC HH:MM string.
 * Used when saving an activity so the time is stored as UTC in the database.
 */
export function localTimeToUtcTime(localDate: string, localTime: string, tz: string): string {
  if (!localTime) return localTime;
  try {
    // Step 1: Treat the local date+time as if it were UTC (placeholder)
    const placeholder = new Date(`${localDate}T${localTime}:00Z`);

    // Step 2: See what the placeholder UTC looks like in the target timezone
    const tzParts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false,
    }).formatToParts(placeholder);
    const tzH = parseInt(tzParts.find((p) => p.type === "hour")?.value ?? "0", 10);
    const tzM = parseInt(tzParts.find((p) => p.type === "minute")?.value ?? "0", 10);

    // Step 3: Compute how many minutes to add to get from the tz-display back to the wanted local time
    const [wantH, wantM] = localTime.split(":").map(Number);
    const displayMins = (tzH === 24 ? 0 : tzH) * 60 + tzM;
    const wantMins   = wantH * 60 + wantM;
    const offsetMs   = (wantMins - displayMins) * 60_000;

    // Step 4: The actual UTC time is the placeholder shifted by the offset
    const actualUtc = new Date(placeholder.getTime() + offsetMs);
    const utcParts = new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC", hour: "2-digit", minute: "2-digit", hour12: false,
    }).formatToParts(actualUtc);
    const utcH = (utcParts.find((p) => p.type === "hour")?.value ?? "00").replace(/^24$/, "00");
    const utcM = utcParts.find((p) => p.type === "minute")?.value ?? "00";
    return `${utcH.padStart(2, "0")}:${utcM.padStart(2, "0")}`;
  } catch { return localTime; }
}

/**
 * Convert a stored UTC HH:MM + date to display time in the user's IANA timezone.
 * Used when showing activity times in the timeline/calendar.
 */
export function utcTimeToLocalDisplay(utcDate: string, utcTime: string, tz: string): string {
  if (!utcTime) return utcTime;
  try {
    const d = new Date(`${utcDate}T${utcTime}:00Z`);
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false,
    }).formatToParts(d);
    const h = (parts.find((p) => p.type === "hour")?.value ?? "00").replace(/^24$/, "00");
    const m = parts.find((p) => p.type === "minute")?.value ?? "00";
    return `${h.padStart(2, "0")}:${m.padStart(2, "0")}`;
  } catch { return utcTime; }
}

/* ─── Display formatters ─────────────────────────────────── */

/** Format a date-only string (YYYY-MM-DD) or timestamp in the user's timezone. */
export function formatDateInTz(dateString: string | null | undefined, tz: string): string {
  if (!dateString) return "";
  const d = /^\d{4}-\d{2}-\d{2}$/.test(String(dateString))
    ? new Date(String(dateString) + "T12:00:00Z")
    : new Date(String(dateString));
  return new Intl.DateTimeFormat("en-US", {
    timeZone: tz, month: "short", day: "numeric", year: "numeric",
  }).format(d);
}

/** Format a full UTC timestamp as date + time in the user's timezone. */
export function formatDateTimeInTz(dateString: string | null | undefined, tz: string): string {
  if (!dateString) return "";
  const d = new Date(String(dateString));
  return new Intl.DateTimeFormat("en-US", {
    timeZone: tz, month: "short", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit",
  }).format(d);
}

/** Format a UTC responseTime timestamp for display in the user's timezone. */
export function formatResponseTimestampInTz(responseTime: string, tz: string): string {
  try {
    const d = new Date(responseTime);
    if (isNaN(d.getTime())) return responseTime;
    return new Intl.DateTimeFormat("en-US", {
      timeZone: tz, month: "short", day: "numeric", year: "numeric",
      hour: "numeric", minute: "2-digit", hour12: true,
    }).format(d);
  } catch { return responseTime; }
}

/**
 * Compute the time elapsed between a sent time (UTC date + UTC time) and a
 * responseTime (full UTC ISO timestamp). Returns a human-readable string like
 * "2h 15m", "1d 3h", etc., or null if the inputs are invalid or the response
 * came before the send.
 */
export function computeResponseDuration(
  sentUtcDate: string,
  sentUtcTime: string | null | undefined,
  responseTimeUtc: string,
): string | null {
  try {
    const sentStr = sentUtcTime
      ? `${sentUtcDate}T${sentUtcTime}:00Z`
      : `${sentUtcDate}T00:00:00Z`;
    const sent      = new Date(sentStr);
    const responded = new Date(responseTimeUtc);
    if (isNaN(sent.getTime()) || isNaN(responded.getTime())) return null;
    const diffMs = responded.getTime() - sent.getTime();
    if (diffMs < 0) return null;
    const totalMins = Math.round(diffMs / 60_000);
    if (totalMins < 60) return `${totalMins}m`;
    const hours = Math.floor(totalMins / 60);
    const mins  = totalMins % 60;
    if (hours < 24) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
    const days = Math.floor(hours / 24);
    const remH = hours % 24;
    return remH > 0 ? `${days}d ${remH}h` : `${days}d`;
  } catch { return null; }
}
