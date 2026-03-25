import { Router, type IRouter } from "express";
import { db, prospectsTable, activitiesTable } from "@workspace/db";
import { eq, desc, sql } from "drizzle-orm";

const router: IRouter = Router();

router.get("/stats", async (req, res) => {
  const today = new Date().toISOString().slice(0, 10);

  const [prospects, recentActivities, allPendingFollowUps] = await Promise.all([
    db.select().from(prospectsTable),
    db
      .select()
      .from(activitiesTable)
      .orderBy(desc(activitiesTable.date), desc(activitiesTable.createdAt))
      .limit(10),
    db
      .select({
        activityId: activitiesTable.id,
        prospectId: activitiesTable.prospectId,
        nextFollowUpDate: activitiesTable.nextFollowUpDate,
        activityType: activitiesTable.type,
        notes: activitiesTable.notes,
        prospectName: prospectsTable.name,
        company: prospectsTable.company,
      })
      .from(activitiesTable)
      .leftJoin(prospectsTable, eq(activitiesTable.prospectId, prospectsTable.id))
      .where(sql`${activitiesTable.nextFollowUpDate} IS NOT NULL`)
      .orderBy(activitiesTable.nextFollowUpDate),
  ]);

  const totalProspects = prospects.length;
  const pursuitCount = prospects.filter((p) => p.priority === "PURSUIT").length;
  const normalCount = prospects.filter((p) => p.priority === "NORMAL").length;

  const overdueFollowUps = allPendingFollowUps.filter(
    (f) => f.nextFollowUpDate && f.nextFollowUpDate < today
  );
  const dueTodayFollowUps = allPendingFollowUps.filter(
    (f) => f.nextFollowUpDate && f.nextFollowUpDate === today
  );
  const upcomingFollowUps = allPendingFollowUps.filter(
    (f) => f.nextFollowUpDate && f.nextFollowUpDate > today
  );

  res.json({
    totalProspects,
    pursuitCount,
    normalCount,
    overdueFollowUps: overdueFollowUps.map((f) => ({
      activityId: f.activityId,
      prospectId: f.prospectId,
      prospectName: f.prospectName ?? "Unknown",
      company: f.company ?? null,
      nextFollowUpDate: f.nextFollowUpDate!,
      activityType: f.activityType,
      notes: f.notes ?? null,
    })),
    dueTodayFollowUps: dueTodayFollowUps.map((f) => ({
      activityId: f.activityId,
      prospectId: f.prospectId,
      prospectName: f.prospectName ?? "Unknown",
      company: f.company ?? null,
      nextFollowUpDate: f.nextFollowUpDate!,
      activityType: f.activityType,
      notes: f.notes ?? null,
    })),
    upcomingFollowUps: upcomingFollowUps.map((f) => ({
      activityId: f.activityId,
      prospectId: f.prospectId,
      prospectName: f.prospectName ?? "Unknown",
      company: f.company ?? null,
      nextFollowUpDate: f.nextFollowUpDate!,
      activityType: f.activityType,
      notes: f.notes ?? null,
    })),
    recentActivities,
  });
});

export default router;
