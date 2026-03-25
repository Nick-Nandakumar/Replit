import { Router, type IRouter } from "express";
import { db, activitiesTable } from "@workspace/db";
import { eq } from "drizzle-orm";

const router: IRouter = Router();

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function formatHourRange(hour: number): string {
  const h12 = (h: number) => { const v = h % 12; return v === 0 ? 12 : v; };
  const mer = (h: number) => h < 12 ? "AM" : "PM";
  const next = (hour + 1) % 24;
  if (mer(hour) === mer(next) || next === 0) {
    return `${h12(hour)}–${h12(next)} ${mer(hour)}`;
  }
  return `${h12(hour)} ${mer(hour)}–${h12(next)} ${mer(next)}`;
}

function topEntry(counts: Record<number, number>): number | null {
  const entries = Object.entries(counts);
  if (entries.length === 0) return null;
  return parseInt(entries.sort((a, b) => Number(b[1]) - Number(a[1]))[0][0]);
}

function computeInsights(activities: any[]) {
  const total = activities.length;
  const responded = activities.filter((a) =>
    a.outcome === "RESPONDED" || a.outcome === "CONNECTED"
  );
  const outbound = activities.filter((a) => a.direction === "OUTBOUND");
  const outboundResponded = outbound.filter(
    (a) => a.outcome === "RESPONDED" || a.outcome === "CONNECTED"
  );

  // Best day of week (activities that got a response)
  const dayCounts: Record<number, number> = {};
  for (const act of responded) {
    const d = new Date(String(act.date) + "T12:00:00");
    if (!isNaN(d.getTime())) {
      const dow = d.getDay();
      dayCounts[dow] = (dayCounts[dow] ?? 0) + 1;
    }
  }
  const bestDow = topEntry(dayCounts);
  const bestDayOfWeek = bestDow !== null ? DAYS[bestDow] : null;

  // Best outbound hour (time on activities that got a response)
  const sentHourCounts: Record<number, number> = {};
  for (const act of responded) {
    if (act.time) {
      const hour = parseInt(String(act.time).split(":")[0]);
      if (!isNaN(hour)) sentHourCounts[hour] = (sentHourCounts[hour] ?? 0) + 1;
    }
  }
  const bestSentHour = topEntry(sentHourCounts);
  const bestTimeToReach = bestSentHour !== null ? formatHourRange(bestSentHour) : null;

  // Response window (hour prospects reply — from responseTime column)
  const replyHourCounts: Record<number, number> = {};
  for (const act of activities) {
    if (act.responseTime) {
      const d = new Date(String(act.responseTime));
      if (!isNaN(d.getTime())) {
        const h = d.getHours();
        replyHourCounts[h] = (replyHourCounts[h] ?? 0) + 1;
      }
    }
  }
  const bestReplyHour = topEntry(replyHourCounts);
  const responseWindow = bestReplyHour !== null ? formatHourRange(bestReplyHour) : null;

  // Response rate (outbound only)
  const responseRate =
    outbound.length >= 2
      ? Math.round((outboundResponded.length / outbound.length) * 100)
      : null;

  // Average response time in minutes
  const diffs: number[] = [];
  for (const act of activities) {
    if (act.responseTime && act.time && act.date) {
      const sent = new Date(String(act.date).split("T")[0] + "T" + String(act.time));
      const replied = new Date(String(act.responseTime));
      const diff = replied.getTime() - sent.getTime();
      if (diff > 0) diffs.push(diff / 60000);
    }
  }
  const avgResponseMins =
    diffs.length > 0
      ? Math.round(diffs.reduce((a, b) => a + b, 0) / diffs.length)
      : null;

  // Build human-readable insight sentences
  const insights: string[] = [];
  if (responseWindow && Object.keys(replyHourCounts).length > 0) {
    insights.push(`Usually responds between ${responseWindow}`);
  }
  if (bestDayOfWeek && responded.length >= 2) {
    insights.push(`Most responsive on ${bestDayOfWeek}s`);
  }
  if (bestTimeToReach && responded.length >= 2) {
    insights.push(`Best time to reach out: ${bestTimeToReach}`);
  }
  if (responseRate !== null) {
    insights.push(`${responseRate}% response rate on outbound`);
  }
  if (avgResponseMins !== null) {
    const hrs = Math.floor(avgResponseMins / 60);
    const mins = avgResponseMins % 60;
    const label = hrs > 0 ? (mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`) : `${mins}m`;
    insights.push(`Avg response time: ${label}`);
  }

  return {
    bestDayOfWeek,
    bestTimeToReach,
    responseWindow,
    responseRate,
    avgResponseMins,
    totalActivities: total,
    respondedCount: responded.length,
    insights,
  };
}

// GET /api/analytics — global (all activities)
router.get("/", async (_req, res) => {
  const activities = await db.select().from(activitiesTable);
  res.json(computeInsights(activities));
});

// GET /api/analytics/prospect/:id — per prospect
router.get("/prospect/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid prospect id" });
    return;
  }
  const activities = await db
    .select()
    .from(activitiesTable)
    .where(eq(activitiesTable.prospectId, id));
  res.json(computeInsights(activities));
});

export default router;
