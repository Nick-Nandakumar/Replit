export interface ActivityTypeConfig {
  dot: string;
  bg: string;
  text: string;
  label: string;
}

export const TYPE_COLORS: Record<string, ActivityTypeConfig> = {
  CALL:     { dot: "bg-blue-500",    bg: "bg-blue-50",    text: "text-blue-700",    label: "Call" },
  EMAIL:    { dot: "bg-emerald-500", bg: "bg-emerald-50", text: "text-emerald-700", label: "Email" },
  LINKEDIN: { dot: "bg-purple-500",  bg: "bg-purple-50",  text: "text-purple-700",  label: "LinkedIn" },
  MEETING:  { dot: "bg-amber-500",   bg: "bg-amber-50",   text: "text-amber-700",   label: "Meeting" },
  OTHER:    { dot: "bg-slate-400",   bg: "bg-slate-50",   text: "text-slate-600",   label: "Other" },
} as const;

export const INSIGHT_ICONS_BY_INDEX = ["timer", "calendar", "sun", "trending", "bar"] as const;
export type InsightIconName = typeof INSIGHT_ICONS_BY_INDEX[number];

export function insightIconByIndex(i: number): InsightIconName {
  return INSIGHT_ICONS_BY_INDEX[Math.min(i, INSIGHT_ICONS_BY_INDEX.length - 1)];
}

export function insightIconByContent(text: string): InsightIconName {
  const t = text.toLowerCase();
  if (t.includes("respond")) return "timer";
  if (
    t.includes("day") ||
    t.includes("monday") || t.includes("tuesday") || t.includes("wednesday") ||
    t.includes("thursday") || t.includes("friday") || t.includes("saturday") || t.includes("sunday")
  ) return "calendar";
  if (t.includes("time") || t.includes(" am") || t.includes(" pm")) return "sun";
  if (t.includes("rate") || t.includes("%")) return "trending";
  return "bar";
}
