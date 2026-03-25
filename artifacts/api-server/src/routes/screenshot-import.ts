import { Router, type IRouter } from "express";
import multer from "multer";
import { openai } from "@workspace/integrations-openai-ai-server";

const router: IRouter = Router({ mergeParams: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 10 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith("image/")) cb(null, true);
    else cb(new Error("Only image files are accepted"));
  },
});

const EXTRACTION_PROMPT = `You are analyzing a screenshot from a sales/outreach conversation (email, LinkedIn, phone call notes, meeting notes, etc.).

Extract activity details and return a JSON object with EXACTLY these fields:
{
  "type": one of "CALL" | "EMAIL" | "LINKEDIN" | "MEETING" | "OTHER",
  "direction": one of "OUTBOUND" | "INBOUND",
  "outcome": one of "NO_RESPONSE" | "RESPONDED" | "CONNECTED" | "NOT_INTERESTED" | null,
  "date": "YYYY-MM-DD" format if visible, otherwise today's date,
  "time": "HH:MM" 24-hour format if visible, otherwise null,
  "notes": concise summary of the interaction in 1-2 sentences, capturing key points,
  "nextFollowUpDate": "YYYY-MM-DD" if a follow-up date is mentioned, otherwise null,
  "confidence": number 0-100 indicating how confident you are in the extraction
}

Rules:
- type: EMAIL for email screenshots, LINKEDIN for LinkedIn screenshots, CALL for call logs/notes, MEETING for meeting screenshots/notes
- direction: OUTBOUND if you (the user) initiated, INBOUND if the prospect initiated
- outcome: RESPONDED or CONNECTED if there's a reply/response visible; NOT_INTERESTED if they declined; NO_RESPONSE if no reply; null if unclear
- notes: Be specific and useful, include prospect name if visible, key message content, any action items
- Return ONLY the JSON object, no markdown, no explanation`;

router.post("/", upload.array("images", 10), async (req, res) => {
  const files = req.files as Express.Multer.File[] | undefined;
  if (!files || files.length === 0) {
    res.status(400).json({ error: "No images provided" });
    return;
  }

  const today = new Date().toISOString().split("T")[0];

  const results = await Promise.allSettled(
    files.map(async (file, index) => {
      const base64 = file.buffer.toString("base64");
      const mimeType = file.mimetype as "image/jpeg" | "image/png" | "image/gif" | "image/webp";

      try {
        const response = await openai.chat.completions.create({
          model: "gpt-4o",
          max_completion_tokens: 800,
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: EXTRACTION_PROMPT },
                {
                  type: "image_url",
                  image_url: {
                    url: `data:${mimeType};base64,${base64}`,
                    detail: "high",
                  },
                },
              ],
            },
          ],
        });

        const raw = response.choices[0]?.message?.content ?? "";
        const jsonMatch = raw.match(/\{[\s\S]*\}/);
        if (!jsonMatch) throw new Error("No JSON in response");

        const parsed = JSON.parse(jsonMatch[0]);

        return {
          index,
          fileName: file.originalname,
          imageDataUrl: `data:${mimeType};base64,${base64}`,
          extracted: {
            type: parsed.type ?? "OTHER",
            direction: parsed.direction ?? "OUTBOUND",
            outcome: parsed.outcome ?? null,
            date: parsed.date ?? today,
            time: parsed.time ?? null,
            notes: parsed.notes ?? "",
            nextFollowUpDate: parsed.nextFollowUpDate ?? null,
          },
          confidence: parsed.confidence ?? 50,
          error: null,
        };
      } catch (err: any) {
        return {
          index,
          fileName: file.originalname,
          imageDataUrl: `data:${mimeType};base64,${base64}`,
          extracted: {
            type: "OTHER",
            direction: "OUTBOUND",
            outcome: null,
            date: today,
            time: null,
            notes: "",
            nextFollowUpDate: null,
          },
          confidence: 0,
          error: err?.message ?? "Extraction failed",
        };
      }
    })
  );

  const items = results.map((r, i) =>
    r.status === "fulfilled" ? r.value : {
      index: i, fileName: "unknown",
      imageDataUrl: "",
      extracted: { type: "OTHER", direction: "OUTBOUND", outcome: null, date: today, time: null, notes: "", nextFollowUpDate: null },
      confidence: 0,
      error: "Failed to process image",
    }
  );

  res.json({ items });
});

export default router;
