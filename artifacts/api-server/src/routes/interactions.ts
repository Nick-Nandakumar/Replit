import { Router, type IRouter } from "express";
import { db, interactionsTable, prospectsTable } from "@workspace/db";
import { eq, desc } from "drizzle-orm";
import { CreateInteractionBody } from "@workspace/api-zod";

const router: IRouter = Router({ mergeParams: true });

router.get("/", async (req, res) => {
  const prospectId = Number(req.params.id);
  const interactions = await db
    .select()
    .from(interactionsTable)
    .where(eq(interactionsTable.prospectId, prospectId))
    .orderBy(desc(interactionsTable.occurredAt));
  res.json(interactions);
});

router.post("/", async (req, res) => {
  const prospectId = Number(req.params.id);
  const body = CreateInteractionBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  await db
    .update(prospectsTable)
    .set({ updatedAt: new Date() })
    .where(eq(prospectsTable.id, prospectId));
  const [interaction] = await db
    .insert(interactionsTable)
    .values({ ...body.data, prospectId })
    .returning();
  res.status(201).json(interaction);
});

export default router;

const deleteRouter: IRouter = Router();

deleteRouter.delete("/:interactionId", async (req, res) => {
  const id = Number(req.params.interactionId);
  await db.delete(interactionsTable).where(eq(interactionsTable.id, id));
  res.status(204).end();
});

export { deleteRouter as interactionDeleteRouter };
