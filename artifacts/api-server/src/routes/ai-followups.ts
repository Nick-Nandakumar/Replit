import { Router, type IRouter } from "express";
import { db, prospectsTable, activitiesTable } from "@workspace/db";
import { openai } from "@workspace/integrations-openai-ai-server";
import { desc, sql } from "drizzle-orm";

const router: IRouter = Router();

const MAX_CANDIDATES = 10;

/* ── Scoring constants ──────────────────────────────────── */
const SCORE = {
  perDayOverdue:       8,   // per day overdue, capped
  overdueCap:          120,
  dueToday:            60,
  pendingFuture:       10,
  neverContacted:      50,
  perDayInactive:      1.5, // per day since last activity, capped
  inactiveCap:         60,
  outcomeNoResponse:   40,
  outcomeResponded:    15,
  outcomeConnected:    5,
  priorityPursuit:     40,
};

function daysDiff(dateStr: string, anchor: string): number {
  return Math.floor(
    (new Date(anchor).getTime() - new Date(dateStr).getTime()) / 86_400_000,
  );
}

function urgencyFromScore(score: number): "HIGH" | "MEDIUM" | "LOW" {
  return score >= 100 ? "HIGH" : score >= 50 ? "MEDIUM" : "LOW";
}

const AI_SYSTEM_PROMPT = `You are a sales assistant.

Based on the prospect's activity history:
- Identify if follow-up is needed
- Explain WHY
- Suggest best channel (call/email/linkedin)

Be concise and practical.

Do NOT make assumptions beyond given data.

For each prospect return exactly these fields:
- reason: 1–2 sentences stating why follow-up is needed, grounded only in the provided history. If no follow-up is needed, say so plainly.
- suggestedAction: one of CALL, EMAIL, LINKEDIN, MEETING — based strictly on what the history shows
- urgencyLevel: use the pre-computed score — HIGH (score ≥ 100), MEDIUM (score ≥ 50), LOW (score < 50)

Return ONLY a valid JSON array — no markdown, no explanation:
[{"prospectId": <number>, "reason": "<string>", "suggestedAction": "<string>", "urgencyLevel": "<string>"}, ...]`;

/* ── GET /followups ─────────────────────────────────────── */
router.get("/followups", async (req, res) => {
  const today = new Date().toISOString().slice(0, 10);

  /* ── 1. Fetch all data in parallel ─────────────────────── */
  const [allProspects, allActivities, followUpActivities] = await Promise.all([
    db.select().from(prospectsTable),

    // All activities sorted newest-first (for latest-per-prospect)
    db
      .select({
        prospectId: activitiesTable.prospectId,
        date:       activitiesTable.date,
        outcome:    activitiesTable.outcome,
        type:       activitiesTable.type,
        createdAt:  activitiesTable.createdAt,
      })
      .from(activitiesTable)
      .orderBy(desc(activitiesTable.date), desc(activitiesTable.createdAt)),

    // Activities that have a nextFollowUpDate set
    db
      .select({
        prospectId:      activitiesTable.prospectId,
        nextFollowUpDate: activitiesTable.nextFollowUpDate,
      })
      .from(activitiesTable)
      .where(sql`${activitiesTable.nextFollowUpDate} IS NOT NULL`),
  ]);

  /* ── 2. Build latest-activity map (first hit = most recent) */
  const latestAct = new Map<number, typeof allActivities[0]>();
  for (const a of allActivities) {
    if (!latestAct.has(a.prospectId)) latestAct.set(a.prospectId, a);
  }

  /* ── 3. Build earliest follow-up map ────────────────────── */
  const fuMap = new Map<number, string>();
  for (const f of followUpActivities) {
    if (!f.nextFollowUpDate) continue;
    const existing = fuMap.get(f.prospectId);
    if (!existing || f.nextFollowUpDate < existing) {
      fuMap.set(f.prospectId, f.nextFollowUpDate);
    }
  }

  /* ── 4. Score each prospect ─────────────────────────────── */
  const candidates: Array<{
    prospectId:       number;
    name:             string;
    company:          string | null;
    priority:         string;
    lastActivityDate: string | null;
    lastOutcome:      string | null;
    lastActivityType: string | null;
    nextFollowUpDate: string | null;
    score:            number;
  }> = [];

  for (const p of allProspects) {
    const act    = latestAct.get(p.id);
    const nextFU = fuMap.get(p.id) ?? null;

    // Exclude prospects whose last interaction was NOT_INTERESTED
    if (act?.outcome === "NOT_INTERESTED") continue;

    let score = 0;

    // Follow-up date scoring
    if (nextFU) {
      if (nextFU < today) {
        score += Math.min(daysDiff(nextFU, today) * SCORE.perDayOverdue, SCORE.overdueCap);
      } else if (nextFU === today) {
        score += SCORE.dueToday;
      } else {
        score += SCORE.pendingFuture;
      }
    }

    // Inactivity scoring
    if (act?.date) {
      score += Math.min(Math.floor(daysDiff(act.date, today) * SCORE.perDayInactive), SCORE.inactiveCap);
    } else {
      score += SCORE.neverContacted;
    }

    // Last outcome scoring
    if (act?.outcome === "NO_RESPONSE")  score += SCORE.outcomeNoResponse;
    else if (act?.outcome === "RESPONDED")  score += SCORE.outcomeResponded;
    else if (act?.outcome === "CONNECTED")  score += SCORE.outcomeConnected;

    // Priority boost
    if (p.priority === "PURSUIT") score += SCORE.priorityPursuit;

    candidates.push({
      prospectId:       p.id,
      name:             p.name,
      company:          p.company ?? null,
      priority:         p.priority,
      lastActivityDate: act?.date ?? null,
      lastOutcome:      act?.outcome ?? null,
      lastActivityType: act?.type ?? null,
      nextFollowUpDate: nextFU,
      score,
    });
  }

  /* ── 5. Sort and limit ──────────────────────────────────── */
  candidates.sort((a, b) => b.score - a.score);
  const top = candidates.slice(0, MAX_CANDIDATES);

  if (top.length === 0) {
    res.json([]);
    return;
  }

  /* ── 6. Build AI context and call GPT ───────────────────── */
  const contextList = top.map((c) => ({
    prospectId:           c.prospectId,
    name:                 c.name,
    company:              c.company,
    priority:             c.priority,
    lastActivityDate:     c.lastActivityDate,
    lastActivityType:     c.lastActivityType,
    lastOutcome:          c.lastOutcome,
    nextFollowUpDate:     c.nextFollowUpDate,
    isFollowUpOverdue:    c.nextFollowUpDate ? c.nextFollowUpDate < today : false,
    daysOverdue:          c.nextFollowUpDate && c.nextFollowUpDate < today
      ? daysDiff(c.nextFollowUpDate, today) : 0,
    daysInactive:         c.lastActivityDate ? daysDiff(c.lastActivityDate, today) : null,
    neverContacted:       !c.lastActivityDate,
    score:                c.score,
  }));

  // Fallback reason generator (used if AI fails)
  const fallbackReason = (c: typeof top[0]) => {
    if (c.nextFollowUpDate && c.nextFollowUpDate < today) {
      const d = daysDiff(c.nextFollowUpDate, today);
      return `Follow-up is ${d} day${d !== 1 ? "s" : ""} overdue — reach out now.`;
    }
    if (c.nextFollowUpDate === today) return "Follow-up is due today.";
    if (!c.lastActivityDate) return "No previous contact — a good time to reach out cold.";
    const d = daysDiff(c.lastActivityDate, today);
    return `Last contacted ${d} day${d !== 1 ? "s" : ""} ago${c.lastOutcome === "NO_RESPONSE" ? " with no response" : ""} — time to reconnect.`;
  };

  try {
    const completion = await openai.chat.completions.create({
      model:       "gpt-4o",
      temperature: 0.35,
      max_tokens:  2500,
      messages: [
        { role: "system", content: AI_SYSTEM_PROMPT },
        { role: "user",   content: JSON.stringify(contextList, null, 2) },
      ],
    });

    const raw   = completion.choices[0]?.message?.content ?? "[]";
    const clean = raw.replace(/```json[\s\S]*?```|```/g, "").trim();
    const aiArr: any[] = JSON.parse(clean.startsWith("[") ? clean : `[${clean}]`);
    const aiMap = new Map(aiArr.map((r) => [r.prospectId, r]));

    res.json(
      top.map((c) => {
        const ai = aiMap.get(c.prospectId);
        return {
          prospectId:      c.prospectId,
          name:            c.name,
          company:         c.company,
          priority:        c.priority,
          reason:          ai?.reason          ?? fallbackReason(c),
          suggestedAction: ai?.suggestedAction ?? "EMAIL",
          urgencyLevel:    (ai?.urgencyLevel as "HIGH" | "MEDIUM" | "LOW") ?? urgencyFromScore(c.score),
        };
      }),
    );
  } catch (err: any) {
    console.error("AI followups error:", err?.message);
    // Return scored results with fallback reasons — never hard-fail
    res.json(
      top.map((c) => ({
        prospectId:      c.prospectId,
        name:            c.name,
        company:         c.company,
        priority:        c.priority,
        reason:          fallbackReason(c),
        suggestedAction: c.lastActivityType ?? "EMAIL",
        urgencyLevel:    urgencyFromScore(c.score),
      })),
    );
  }
});

export default router;
