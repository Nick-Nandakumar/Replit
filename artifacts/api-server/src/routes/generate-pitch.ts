import { Router, type IRouter } from "express";
import { db, prospectsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { openai } from "@workspace/integrations-openai-ai-server";

const router: IRouter = Router({ mergeParams: true });

const SYSTEM_PROMPT = `You are a sales assistant helping a business development executive at Nous Infosystems.

Nous Infosystems works with Fortune 500 companies across: AI, Analytics, Cloud, Data Engineering, IT Services, Digital Transformation.

Your job is to analyze a prospect's information and generate a short, natural cold-call pitch.

RULES:
- DO NOT make up information. Only use what is provided.
- Keep the pitch short and conversational — never salesy.
- If domain cannot be determined from the data, use the fallback line.
- Return ONLY valid JSON. No markdown fences, no extra text.

Return this exact JSON shape:
{
  "domain": "string — one of: AI | Analytics | Cloud | Data Engineering | IT Services | Digital Transformation | Unknown",
  "talkingPoints": ["string", "string", "string"],
  "pitchScript": "string — the full call script"
}

The pitch script MUST follow this EXACT structure and style:

"Good Morning [name], this is Nick calling you from Nous. How are you doing today?

I see that you take care of the [domain] side of [company].

We are working with Fortune 500 companies in the [domain] space, I would like to showcase some of the capabilities in terms of [1-2 specific, relevant capabilities drawn from the prospect's notes].

How does [suggest a realistic time window like 'sometime this week' or 'early next week'] look for you?"

If domain is Unknown, replace the second line with:
"I understand you are involved in technology initiatives at [company]."
And replace "in the [domain] space" with "in the technology space".

Keep the entire script under 80 words. Sound like a human, not a brochure.`;

/* ── GET /api/prospects/:id/generate-pitch ─────────────────
   Returns the cached pitch (if any). No AI call made.       */
router.get("/", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) { res.status(400).json({ error: "Invalid prospect ID" }); return; }

  const [prospect] = await db
    .select({
      generatedPitch:   prospectsTable.generatedPitch,
      pitchGeneratedAt: prospectsTable.pitchGeneratedAt,
    })
    .from(prospectsTable)
    .where(eq(prospectsTable.id, id));

  if (!prospect) { res.status(404).json({ error: "Prospect not found" }); return; }

  if (!prospect.generatedPitch) {
    res.json({ cached: null });
    return;
  }

  try {
    const parsed = JSON.parse(prospect.generatedPitch);
    res.json({
      cached: {
        ...parsed,
        generatedAt: prospect.pitchGeneratedAt,
      },
    });
  } catch {
    res.json({ cached: null });
  }
});

/* ── POST /api/prospects/:id/generate-pitch ────────────────
   Calls OpenAI, saves the result, returns it.              */
router.post("/", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) { res.status(400).json({ error: "Invalid prospect ID" }); return; }

  const [prospect] = await db
    .select()
    .from(prospectsTable)
    .where(eq(prospectsTable.id, id));

  if (!prospect) { res.status(404).json({ error: "Prospect not found" }); return; }

  const userMessage = `
Prospect Name: ${prospect.name}
Company: ${prospect.company || "Unknown"}
Notes: ${prospect.notes || "None provided"}
Pitch Notes (internal talking points already logged): ${prospect.pitchNotes || "None provided"}
`.trim();

  try {
    const completion = await openai.chat.completions.create({
      model: "gpt-4o",
      temperature: 0.4,
      max_tokens: 600,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user",   content: userMessage },
      ],
    });

    const raw = completion.choices[0]?.message?.content ?? "";
    let parsed: { domain: string; talkingPoints: string[]; pitchScript: string };

    try {
      parsed = JSON.parse(raw);
    } catch {
      res.status(500).json({ error: "AI returned malformed response. Please try again." });
      return;
    }

    if (!parsed.pitchScript || !parsed.domain || !Array.isArray(parsed.talkingPoints)) {
      res.status(500).json({ error: "Incomplete AI response. Please try again." });
      return;
    }

    const now = new Date();

    await db
      .update(prospectsTable)
      .set({
        generatedPitch:   JSON.stringify(parsed),
        pitchGeneratedAt: now,
      })
      .where(eq(prospectsTable.id, id));

    res.json({
      domain:        parsed.domain,
      talkingPoints: parsed.talkingPoints,
      pitchScript:   parsed.pitchScript,
      generatedAt:   now,
    });
  } catch (err: any) {
    console.error("OpenAI error:", err?.message);
    res.status(500).json({ error: "Failed to generate pitch. Please try again." });
  }
});

export default router;
