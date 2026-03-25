import { Router, type IRouter } from "express";
import healthRouter from "./health";
import prospectsRouter from "./prospects";
import { activitiesProspectRouter, activityRouter } from "./activities";
import dashboardRouter from "./dashboard";
import exportRouter from "./export";
import analyticsRouter from "./analytics";
import screenshotImportRouter from "./screenshot-import";
import bulkImportRouter from "./bulk-import";
import generatePitchRouter from "./generate-pitch";
import generateFollowupRouter from "./generate-followup";
import aiFollowupsRouter from "./ai-followups";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/prospects/bulk-import", bulkImportRouter);
router.use("/prospects", prospectsRouter);
router.use("/prospects/:id/activities", activitiesProspectRouter);
router.use("/prospects/:id/import-screenshots", screenshotImportRouter);
router.use("/prospects/:id/generate-pitch",   generatePitchRouter);
router.use("/prospects/:id/generate-followup", generateFollowupRouter);
router.use("/activities", activityRouter);
router.use("/dashboard", dashboardRouter);
router.use("/export", exportRouter);
router.use("/analytics", analyticsRouter);
router.use("/ai", aiFollowupsRouter);

export default router;
