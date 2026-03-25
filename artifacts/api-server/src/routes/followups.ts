import { Router, type IRouter } from "express";
import { db, followUpsTable, prospectsTable } from "@workspace/db";
import { eq, lte, gt, desc } from "drizzle-orm";
import { CreateFollowUpBody, UpdateFollowUpBody, ListFollowUpsQueryParams } from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/", async (req, res) => {
  const query = ListFollowUpsQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "Invalid query params" });
    return;
  }
  const { filter } = query.data;
  const now = new Date();

  const allFollowUps = await db
    .select({
      id: followUpsTable.id,
      prospectId: followUpsTable.prospectId,
      title: followUpsTable.title,
      dueAt: followUpsTable.dueAt,
      done: followUpsTable.done,
      createdAt: followUpsTable.createdAt,
      prospectName: prospectsTable.name,
    })
    .from(followUpsTable)
    .leftJoin(prospectsTable, eq(followUpsTable.prospectId, prospectsTable.id))
    .orderBy(followUpsTable.dueAt);

  let filtered = allFollowUps;
  if (filter === "upcoming") {
    filtered = allFollowUps.filter((f) => !f.done && f.dueAt > now);
  } else if (filter === "overdue") {
    filtered = allFollowUps.filter((f) => !f.done && f.dueAt <= now);
  }

  res.json(filtered);
});

router.post("/", async (req, res) => {
  const body = CreateFollowUpBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  const [followUp] = await db
    .insert(followUpsTable)
    .values({ ...body.data, done: false })
    .returning();
  const [prospect] = await db
    .select()
    .from(prospectsTable)
    .where(eq(prospectsTable.id, followUp.prospectId));
  res.status(201).json({ ...followUp, prospectName: prospect?.name ?? null });
});

router.put("/:id", async (req, res) => {
  const id = Number(req.params.id);
  const body = UpdateFollowUpBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  const [updated] = await db
    .update(followUpsTable)
    .set(body.data)
    .where(eq(followUpsTable.id, id))
    .returning();
  if (!updated) {
    res.status(404).json({ error: "Follow-up not found" });
    return;
  }
  const [prospect] = await db
    .select()
    .from(prospectsTable)
    .where(eq(prospectsTable.id, updated.prospectId));
  res.json({ ...updated, prospectName: prospect?.name ?? null });
});

router.delete("/:id", async (req, res) => {
  const id = Number(req.params.id);
  await db.delete(followUpsTable).where(eq(followUpsTable.id, id));
  res.status(204).end();
});

export default router;
