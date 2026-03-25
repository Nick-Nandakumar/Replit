import { Router, type IRouter } from "express";
import { db, prospectsTable, activitiesTable } from "@workspace/db";
import { eq, ilike, and, desc, sql } from "drizzle-orm";
import {
  CreateProspectBody,
  UpdateProspectBody,
  ListProspectsQueryParams,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/", async (req, res) => {
  const query = ListProspectsQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "Invalid query params" });
    return;
  }
  const { search, priority } = query.data;

  const conditions = [];
  if (search) conditions.push(ilike(prospectsTable.name, `%${search}%`));
  if (priority) conditions.push(eq(prospectsTable.priority, priority));

  const prospects = await db
    .select()
    .from(prospectsTable)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(prospectsTable.createdAt));

  if (prospects.length === 0) {
    res.json([]);
    return;
  }

  const ids = prospects.map((p) => p.id);

  const latestActivities = await db
    .select({
      prospectId: activitiesTable.prospectId,
      lastActivityDate: sql<string>`MAX(${activitiesTable.date})`.as("last_activity_date"),
    })
    .from(activitiesTable)
    .groupBy(activitiesTable.prospectId);

  // Upcoming follow-ups (on or after today)
  const nextFollowUps = await db
    .select({
      prospectId: activitiesTable.prospectId,
      nextFollowUpDate: sql<string>`MIN(${activitiesTable.nextFollowUpDate})`.as("next_follow_up_date"),
    })
    .from(activitiesTable)
    .where(sql`${activitiesTable.nextFollowUpDate} >= CURRENT_DATE`)
    .groupBy(activitiesTable.prospectId);

  // Overdue follow-ups (before today, only prospects with no upcoming follow-up)
  const overdueFollowUps = await db
    .select({
      prospectId: activitiesTable.prospectId,
      overdueFollowUpDate: sql<string>`MAX(${activitiesTable.nextFollowUpDate})`.as("overdue_follow_up_date"),
    })
    .from(activitiesTable)
    .where(sql`${activitiesTable.nextFollowUpDate} < CURRENT_DATE`)
    .groupBy(activitiesTable.prospectId);

  const lastMap = new Map(latestActivities.map((a) => [a.prospectId, a.lastActivityDate]));
  const nextMap = new Map(nextFollowUps.map((a) => [a.prospectId, a.nextFollowUpDate]));
  const overdueMap = new Map(overdueFollowUps.map((a) => [a.prospectId, a.overdueFollowUpDate]));

  const result = prospects.map((p) => {
    const upcoming = nextMap.get(p.id) ?? null;
    const overdue = !upcoming ? (overdueMap.get(p.id) ?? null) : null;
    return {
      ...p,
      lastActivityDate: lastMap.get(p.id) ?? null,
      nextFollowUpDate: upcoming ?? overdue,
      isOverdue: !upcoming && overdueMap.has(p.id),
    };
  });

  res.json(result);
});

router.post("/", async (req, res) => {
  const body = CreateProspectBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  const [prospect] = await db
    .insert(prospectsTable)
    .values({ ...body.data, priority: body.data.priority ?? "NORMAL" })
    .returning();
  res.status(201).json({ ...prospect, lastActivityDate: null, nextFollowUpDate: null });
});

router.get("/:id", async (req, res) => {
  const id = Number(req.params.id);
  const [prospect] = await db.select().from(prospectsTable).where(eq(prospectsTable.id, id));
  if (!prospect) {
    res.status(404).json({ error: "Prospect not found" });
    return;
  }
  const activities = await db
    .select()
    .from(activitiesTable)
    .where(eq(activitiesTable.prospectId, id))
    .orderBy(desc(activitiesTable.date), desc(activitiesTable.createdAt));

  const nextFollowUp = activities.find(
    (a) => a.nextFollowUpDate && a.nextFollowUpDate >= new Date().toISOString().slice(0, 10)
  );
  const lastActivity = activities[0];

  res.json({
    ...prospect,
    lastActivityDate: lastActivity?.date ?? null,
    nextFollowUpDate: nextFollowUp?.nextFollowUpDate ?? null,
    activities,
  });
});

router.put("/:id", async (req, res) => {
  const id = Number(req.params.id);
  const body = UpdateProspectBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  const [updated] = await db
    .update(prospectsTable)
    .set(body.data)
    .where(eq(prospectsTable.id, id))
    .returning();
  if (!updated) {
    res.status(404).json({ error: "Prospect not found" });
    return;
  }
  res.json({ ...updated, lastActivityDate: null, nextFollowUpDate: null });
});

router.delete("/:id", async (req, res) => {
  const id = Number(req.params.id);
  await db.delete(prospectsTable).where(eq(prospectsTable.id, id));
  res.status(204).end();
});

export default router;
