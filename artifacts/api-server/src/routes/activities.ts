import { Router, type IRouter } from "express";
import { db, activitiesTable } from "@workspace/db";
import { eq, desc } from "drizzle-orm";
import { CreateActivityBody, UpdateActivityBody } from "@workspace/api-zod";

const prospectRouter: IRouter = Router({ mergeParams: true });

prospectRouter.get("/", async (req, res) => {
  const prospectId = Number(req.params.id);
  const activities = await db
    .select()
    .from(activitiesTable)
    .where(eq(activitiesTable.prospectId, prospectId))
    .orderBy(desc(activitiesTable.date), desc(activitiesTable.createdAt));
  res.json(activities);
});

prospectRouter.post("/", async (req, res) => {
  const prospectId = Number(req.params.id);
  const body = CreateActivityBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  const [activity] = await db
    .insert(activitiesTable)
    .values({ ...body.data, prospectId })
    .returning();
  res.status(201).json(activity);
});

const activityRouter: IRouter = Router();

activityRouter.put("/:id", async (req, res) => {
  const id = Number(req.params.id);
  const body = UpdateActivityBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  const [updated] = await db
    .update(activitiesTable)
    .set(body.data)
    .where(eq(activitiesTable.id, id))
    .returning();
  if (!updated) {
    res.status(404).json({ error: "Activity not found" });
    return;
  }
  res.json(updated);
});

activityRouter.delete("/:id", async (req, res) => {
  const id = Number(req.params.id);
  await db.delete(activitiesTable).where(eq(activitiesTable.id, id));
  res.status(204).end();
});

export { prospectRouter as activitiesProspectRouter, activityRouter };
