import { Router, type IRouter } from "express";
import { db, prospectsTable, activitiesTable } from "@workspace/db";
import { eq, desc } from "drizzle-orm";
import { openai } from "@workspace/integrations-openai-ai-server";

const router: IRouter = Router({ mergeParams: true });

/* The fixed call opener — always prepended to the AI continuation */
const CALL_OPENER = (name: string) =>
  `Hi ${name}, this is Nick from Nous, just wanted to quickly follow up on our last conversation...`;

const SYSTEM_PROMPT = `You are helping a sales professional at Nous Infosystems write follow-up outreach messages.

About Nous Infosystems: Works with Fortune 500 companies in AI, Data, Cloud, Analytics, and IT services.

Tone: Natural, non-salesy, conversational, short.

Generate 3 outputs using ONLY the provided context. Never invent details not in the data.

1. callScriptContinuation — The call opener is already written. Write ONLY what comes after it.
   Opener (already written, do not repeat it): "Hi [name], this is Nick from Nous, just wanted to quickly follow up on our last conversation..."
   Your part: 1–2 short sentences. Reference the last touchpoint or what was discussed. End with a soft, low-pressure ask.
   Examples of good endings: "Did you get a chance to look at that?" / "Any chance we could connect for a few minutes this week?"

2. email — Short, polite, curiosity-driven.
   - subject: under 10 words
   - body: 2–4 sentences. Reference the last touchpoint. One clear, low-pressure ask. Do NOT open with filler like "I hope this finds you well".

3. linkedIn — Very short and informal. Under 50 words. Casual tone. Reference the connection or last interaction. End with a light question.

Rules:
- Do NOT sound pushy or exaggerate
- Keep everything crisp
- Use the actual name in email/LinkedIn — never write placeholders like [Name]
- If there is not enough context to write meaningful messages (no name, no company, no notes, no activity history), set insufficientData to true and set all other fields to null

Return ONLY valid JSON — no markdown fences, no explanation:
{
  "callScriptContinuation": "string or null",
  "email": { "subject": "string or null", "body": "string or null" },
  "linkedIn": "string or null",
  "insufficientData": false
}`;

/* ── POST /api/prospects/:id/generate-followup ─────────── */
router.post("/", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) { res.status(400).json({ error: "Invalid prospect ID" }); return; }

  /* Fetch prospect */
  const [prospect] = await db
    .select()
    .from(prospectsTable)
    .where(eq(prospectsTable.id, id));

  if (!prospect) { res.status(404).json({ error: "Prospect not found" }); return; }

  /* Fetch recent activities (newest first) */
  const activities = await db
    .select()
    .from(activitiesTable)
    .where(eq(activitiesTable.prospectId, id))
    .orderBy(desc(activitiesTable.date), desc(activitiesTable.createdAt))
    .limit(5);

  const lastAct = activities[0] ?? null;

  const recentNotes = activities
    .filter((a) => a.notes)
    .slice(0, 3)
    .map((a) => `  [${a.type} — ${a.date}${a.outcome ? `, outcome: ${a.outcome}` : ""}]: ${a.notes}`)
    .join("\n");

  /* Build context string */
  const context = [
    `Prospect: ${prospect.name}`,
    `Company: ${prospect.company ?? "Unknown"}`,
    `Notes: ${prospect.notes || "None"}`,
    `Pitch Notes: ${prospect.pitchNotes || "None"}`,
    lastAct
      ? [
          `Last Activity:`,
          `  Type: ${lastAct.type}`,
          `  Direction: ${lastAct.direction}`,
          `  Outcome: ${lastAct.outcome ?? "Not recorded"}`,
          `  Date: ${lastAct.date}`,
          `  Notes: ${lastAct.notes ?? "None"}`,
        ].join("\n")
      : `Last Activity: None`,
    recentNotes ? `Recent Activity Notes:\n${recentNotes}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  try {
    const completion = await openai.chat.completions.create({
      model:       "gpt-4o",
      temperature: 0.4,
      max_tokens:  800,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user",   content: context },
      ],
    });

    const raw   = completion.choices[0]?.message?.content ?? "";
    const clean = raw.replace(/```json[\s\S]*?```|```/g, "").trim();

    let result: any;
    try { result = JSON.parse(clean); }
    catch {
      res.status(500).json({ error: "AI returned malformed response. Please try again." });
      return;
    }

    if (result.insufficientData) {
      res.json({ insufficientData: true });
      return;
    }

    /* Prepend the fixed opener to the AI-generated continuation */
    const continuation = result.callScriptContinuation?.trim() ?? "";
    const callScript   = continuation
      ? `${CALL_OPENER(prospect.name)} ${continuation}`
      : CALL_OPENER(prospect.name);

    res.json({
      callScript,
      email:            { subject: result.email?.subject ?? null, body: result.email?.body ?? null },
      linkedIn:         result.linkedIn ?? null,
      insufficientData: false,
    });
  } catch (err: any) {
    console.error("Generate followup error:", err?.message);
    res.status(500).json({ error: "Failed to generate messages. Please try again." });
  }
});

export default router;
