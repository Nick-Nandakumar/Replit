import { Router, type IRouter } from "express";
import { db, prospectsTable, activitiesTable } from "@workspace/db";
import { or, eq } from "drizzle-orm";
import { openai } from "@workspace/integrations-openai-ai-server";

const router: IRouter = Router();

export interface BulkImportRow {
  name: string;
  company?: string | null;
  email?: string | null;
  phone?: string | null;
  linkedinUrl?: string | null;
  notes?: string | null;
  pitchNotes?: string | null;
}

export interface ImportActivity {
  type: string;
  direction: string;
  notes?: string | null;
  outcome?: string | null;
  date?: string | null;
  time?: string | null;
}

export interface BulkImportRowWithAction extends BulkImportRow {
  action: "create" | "skip" | "overwrite" | "keepBoth";
  existingId?: number;
  activities?: ImportActivity[];
}

export interface DuplicateMatch {
  index: number;
  incoming: BulkImportRow;
  existing: {
    id: number;
    name: string;
    company: string | null;
    email: string | null;
    phone: string | null;
    linkedinUrl: string | null;
  };
  matchField: "email" | "linkedinUrl";
}

/* ── AI Parse System Prompt ───────────────────────────────── */
const AI_PARSE_PROMPT = `You are a data extraction assistant for a sales CRM.

You receive a SINGLE spreadsheet row (a JSON object with arbitrary column names).

YOUR TASK:
Identify what is present in this row and extract it. Process ONE row at a time. Never group or combine rows.

STEP 1 — Identify what the row contains:
- Prospect information (contact details)
- Notes (background or pitch context)
- Activity log (an interaction that took place)
- Any combination of the above

STEP 2 — Extract ONLY what is clearly present:

Prospect fields:
- name: full name — null if not clearly present
- company: company or organization — null if not present
- email: exact email address — null if not present
- phone: exact phone number — null if not present
- linkedinUrl: full LinkedIn URL — null if not present
- notes: general background, context — null if not present
- pitchNotes: sales strategy, talking points — null if not present

STEP 3 — Detect activity ONLY if the row explicitly mentions an interaction:
Trigger words that indicate an activity:
- "call", "called", "spoke", "dialed", "phone" → type: CALL
- "email", "emailed", "sent email", "received email" → type: EMAIL
- "linkedin", "inmessage", "linkedin message", "connected" → type: LINKEDIN
- "meeting", "met", "demo", "presentation", "zoom", "call scheduled" → type: MEETING
- Any other explicit interaction mention → type: OTHER

If an activity is detected, extract:
- type: CALL | EMAIL | LINKEDIN | MEETING | OTHER
- direction: OUTBOUND if we initiated it, INBOUND if they contacted us — null if unclear → default OUTBOUND
- notes: the exact interaction description from the row — null if nothing to copy
- outcome: only if explicitly stated — NO_RESPONSE | RESPONDED | CONNECTED | NOT_INTERESTED | null
- date: YYYY-MM-DD only if a date is explicitly present — null otherwise
- time: HH:MM (24h) only if a time is explicitly present — null otherwise

ABSOLUTE RULES:
- Extract ONLY what is explicitly written in the row
- Do NOT assume, infer, or fill in missing data
- Do NOT invent names, emails, phones, URLs, or dates
- If a field is unclear or absent → return null
- Return an empty activities array [] if no interaction is mentioned
- Return ONLY valid JSON — no markdown, no explanation

Return format (one object per row):
{
  "rowIndex": <number>,
  "prospect": {
    "name": null,
    "company": null,
    "email": null,
    "phone": null,
    "linkedinUrl": null,
    "notes": null,
    "pitchNotes": null
  },
  "activities": []
}`;

/* ── Batch constants ─────────────────────────────────────── */
const BATCH_SIZE = 25;   // rows per GPT call
const CONCURRENCY = 4;   // simultaneous GPT calls

/* ── Process a single batch of rows against GPT ─────────── */
async function processBatch(
  batchRows: Record<string, string>[],
  startIdx: number,
  groupCounter: { value: number },
): Promise<any[]> {
  const numbered = batchRows.map((row, idx) => ({
    rowIndex: startIdx + idx,
    data: row,
  }));

  const userMessage =
    `Process each of the following ${numbered.length} rows independently using the extraction rules. ` +
    `Return a JSON array with exactly one result object per row, in the same order.\n\n` +
    JSON.stringify(numbered, null, 2);

  let parsed: any[] = [];
  try {
    const completion = await openai.chat.completions.create({
      model: "gpt-4o",
      temperature: 0,
      max_tokens: 6000,
      messages: [
        { role: "system", content: AI_PARSE_PROMPT },
        { role: "user", content: userMessage },
      ],
    });

    const raw = completion.choices[0]?.message?.content ?? "[]";
    const clean = raw.replace(/```json[\s\S]*?```|```/g, "").trim();
    const maybeArray = clean.startsWith("[") ? clean : `[${clean}]`;
    parsed = JSON.parse(maybeArray);
    if (!Array.isArray(parsed)) parsed = [parsed];
  } catch {
    // Fallback: empty results for this batch
    parsed = batchRows.map((_, idx) => ({
      rowIndex: startIdx + idx,
      prospect: { name: null, company: null, email: null, phone: null, linkedinUrl: null, notes: null, pitchNotes: null },
      activities: [],
    }));
  }

  return parsed.map((result: any, idx: number) => {
    const rowIndex = typeof result.rowIndex === "number" ? result.rowIndex : startIdx + idx;
    const id = groupCounter.value++;
    return {
      _groupId: id,
      rowIndices: [rowIndex],
      prospect: {
        name:        result.prospect?.name        ?? null,
        company:     result.prospect?.company     ?? null,
        email:       result.prospect?.email       ?? null,
        phone:       result.prospect?.phone       ?? null,
        linkedinUrl: result.prospect?.linkedinUrl ?? null,
        notes:       result.prospect?.notes       ?? null,
        pitchNotes:  result.prospect?.pitchNotes  ?? null,
      },
      activities: Array.isArray(result.activities) ? result.activities : [],
    };
  });
}

/* ── POST /ai-parse  (SSE streaming + parallel batches) ───── */
router.post("/ai-parse", async (req, res) => {
  const { rows } = req.body as { rows: Record<string, string>[] };
  if (!Array.isArray(rows) || rows.length === 0) {
    res.status(400).json({ error: "rows must be a non-empty array" });
    return;
  }

  /* Set up Server-Sent Events so the client gets live progress */
  res.writeHead(200, {
    "Content-Type":    "text/event-stream",
    "Cache-Control":   "no-cache",
    "Connection":      "keep-alive",
    "X-Accel-Buffering": "no",   // disable nginx/Replit proxy buffering
  });

  const sendEvent = (data: object) => {
    try { res.write(`data: ${JSON.stringify(data)}\n\n`); } catch {}
  };

  /* Build the batch queue */
  const batches: Array<{ startIdx: number; batchRows: Record<string, string>[] }> = [];
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    batches.push({ startIdx: i, batchRows: rows.slice(i, i + BATCH_SIZE) });
  }

  const totalBatches   = batches.length;
  let   completedBatches = 0;
  const groupCounter     = { value: 0 };   // shared counter across parallel workers
  const queue            = [...batches];    // consumed by workers

  /* Handle client disconnect */
  let cancelled = false;
  req.on("close", () => { cancelled = true; });

  try {
    /* Launch up to CONCURRENCY workers that drain the shared queue */
    const workers = Array.from(
      { length: Math.min(CONCURRENCY, batches.length) },
      async () => {
        while (true) {
          if (cancelled) return;
          const batch = queue.shift();
          if (!batch) break;

          const batchGroups = await processBatch(batch.batchRows, batch.startIdx, groupCounter);

          completedBatches++;
          const rowsDone = Math.min(batch.startIdx + batch.batchRows.length, rows.length);

          sendEvent({
            type: "progress",
            completed:  completedBatches,
            total:      totalBatches,
            rowsDone,
            rowsTotal:  rows.length,
            groups:     batchGroups,
          });
        }
      },
    );

    await Promise.all(workers);

    if (!cancelled) {
      sendEvent({ type: "done" });
      res.end();
    }
  } catch (err: any) {
    console.error("AI parse streaming error:", err?.message);
    if (!cancelled) {
      sendEvent({ type: "error", error: "AI parsing failed. Please try again or use manual import." });
      res.end();
    }
  }
});

/* ── POST /check ──────────────────────────────────────────── */
router.post("/check", async (req, res) => {
  const { rows } = req.body as { rows: BulkImportRow[] };
  if (!Array.isArray(rows) || rows.length === 0) {
    res.status(400).json({ error: "rows must be a non-empty array" });
    return;
  }

  const emails    = rows.map((r) => r.email?.trim().toLowerCase()).filter(Boolean) as string[];
  const linkedins = rows.map((r) => r.linkedinUrl?.trim().toLowerCase()).filter(Boolean) as string[];

  const conditions = [
    ...emails.map((e) => eq(prospectsTable.email, e)),
    ...linkedins.map((l) => eq(prospectsTable.linkedinUrl, l)),
  ];

  const existing = conditions.length > 0
    ? await db.select({
        id: prospectsTable.id,
        name: prospectsTable.name,
        company: prospectsTable.company,
        email: prospectsTable.email,
        phone: prospectsTable.phone,
        linkedinUrl: prospectsTable.linkedinUrl,
      }).from(prospectsTable).where(or(...conditions))
    : [];

  const byEmail    = new Map(existing.filter((e) => e.email).map((e) => [e.email!.toLowerCase(), e]));
  const byLinkedin = new Map(existing.filter((e) => e.linkedinUrl).map((e) => [e.linkedinUrl!.toLowerCase(), e]));

  const duplicates: DuplicateMatch[] = [];

  rows.forEach((row, index) => {
    const emailMatch    = row.email      ? byEmail.get(row.email.trim().toLowerCase())           : undefined;
    const linkedinMatch = row.linkedinUrl ? byLinkedin.get(row.linkedinUrl.trim().toLowerCase()) : undefined;
    const match = emailMatch ?? linkedinMatch;
    if (match) {
      duplicates.push({
        index,
        incoming: row,
        existing: match,
        matchField: emailMatch ? "email" : "linkedinUrl",
      });
    }
  });

  res.json({ duplicates });
});

/* ── POST / (save) — bulk inserts for performance ─────────── */
router.post("/", async (req, res) => {
  const { rows } = req.body as { rows: BulkImportRowWithAction[] };
  if (!Array.isArray(rows) || rows.length === 0) {
    res.status(400).json({ error: "rows must be a non-empty array" });
    return;
  }

  let created       = 0;
  let skipped       = 0;
  let overwritten   = 0;
  let activitiesCreated = 0;
  const failed: Array<{ index: number; name: string; reason: string }> = [];

  const today        = new Date().toISOString().split("T")[0];
  const validTypes   = ["CALL", "EMAIL", "LINKEDIN", "MEETING", "OTHER"];
  const validDirs    = ["OUTBOUND", "INBOUND"];
  const validOutcomes = ["NO_RESPONSE", "RESPONDED", "CONNECTED", "NOT_INTERESTED"];

  /* ── 1. Skip validation pass ──────────────────────────── */
  const validatedRows = rows.map((row, i) => {
    if (!row.name?.trim()) {
      failed.push({ index: i, name: row.name || "(unnamed)", reason: "Name is required" });
      return null;
    }
    return { ...row, _originalIndex: i };
  });

  /* ── 2. Bulk-insert all CREATE / keepBoth rows ─────────── */
  type AnnotatedRow = BulkImportRowWithAction & { _originalIndex: number };
  const createRows  = validatedRows.filter(
    (r): r is AnnotatedRow => r !== null && (r.action === "create" || r.action === "keepBoth"),
  );

  // Map from originalIndex → prospectId
  const prospectIds = new Map<number, number>();

  if (createRows.length > 0) {
    try {
      const inserted = await db
        .insert(prospectsTable)
        .values(
          createRows.map((row) => ({
            name:        row.name.trim(),
            company:     row.company?.trim()     || null,
            email:       row.email?.trim()       || null,
            phone:       row.phone?.trim()       || null,
            linkedinUrl: row.linkedinUrl?.trim() || null,
            notes:       row.notes?.trim()       || null,
            pitchNotes:  row.pitchNotes?.trim()  || null,
            priority:    "NORMAL" as const,
          })),
        )
        .returning({ id: prospectsTable.id });

      inserted.forEach((ins, idx) => {
        prospectIds.set(createRows[idx]._originalIndex, ins.id);
      });
      created = inserted.length;
    } catch (err: any) {
      createRows.forEach((r) =>
        failed.push({ index: r._originalIndex, name: r.name, reason: err?.message ?? "Insert failed" }),
      );
    }
  }

  /* ── 3. Handle OVERWRITE rows (sequential, order-independent) */
  const overwriteRows = validatedRows.filter(
    (r): r is AnnotatedRow => r !== null && r.action === "overwrite" && !!r.existingId,
  );

  await Promise.all(
    overwriteRows.map(async (row) => {
      try {
        await db
          .update(prospectsTable)
          .set({
            name:        row.name.trim(),
            company:     row.company?.trim()     || null,
            email:       row.email?.trim()       || null,
            phone:       row.phone?.trim()       || null,
            linkedinUrl: row.linkedinUrl?.trim() || null,
            notes:       row.notes?.trim()       || null,
            pitchNotes:  row.pitchNotes?.trim()  || null,
          })
          .where(eq(prospectsTable.id, row.existingId!));
        prospectIds.set(row._originalIndex, row.existingId!);
        overwritten++;
      } catch (err: any) {
        failed.push({ index: row._originalIndex, name: row.name, reason: err?.message ?? "Update failed" });
      }
    }),
  );

  /* ── 4. Count skips ─────────────────────────────────── */
  skipped = validatedRows.filter((r) => r !== null && r.action === "skip").length;

  /* ── 5. Bulk-insert all activities in one query ──────── */
  const activityValues: Array<{
    prospectId: number;
    type: string;
    direction: string;
    notes: string | null;
    outcome: string | null;
    date: string;
    time: string | null;
    attachments: any[];
  }> = [];

  for (const row of validatedRows) {
    if (!row || !row.activities?.length) continue;
    const pid = prospectIds.get(row._originalIndex);
    if (!pid) continue;

    for (const act of row.activities) {
      const type      = validTypes.includes(act.type?.toUpperCase())      ? act.type.toUpperCase()      : "OTHER";
      const direction = validDirs.includes(act.direction?.toUpperCase())  ? act.direction.toUpperCase() : "OUTBOUND";
      const outcome   = act.outcome && validOutcomes.includes(act.outcome.toUpperCase())
        ? act.outcome.toUpperCase() : null;

      activityValues.push({
        prospectId: pid,
        type,
        direction,
        notes:      act.notes || null,
        outcome,
        date:       act.date  || today,
        time:       act.time  || null,
        attachments: [],
      });
    }
  }

  if (activityValues.length > 0) {
    try {
      await db.insert(activitiesTable).values(activityValues);
      activitiesCreated = activityValues.length;
    } catch (err: any) {
      console.error("Activity bulk insert failed:", err?.message);
      // Non-fatal — prospects already created; report 0 activities
    }
  }

  res.json({ created, skipped, overwritten, activitiesCreated, failed });
});

export default router;
