import { Router, type IRouter } from "express";
import ExcelJS from "exceljs";
import { db, prospectsTable, activitiesTable } from "@workspace/db";
import { eq, desc } from "drizzle-orm";

const exportRouter: IRouter = Router();

exportRouter.get("/", async (_req, res) => {
  try {
    const prospects = await db.select().from(prospectsTable).orderBy(prospectsTable.name);
    const activities = await db
      .select()
      .from(activitiesTable)
      .orderBy(desc(activitiesTable.date), desc(activitiesTable.createdAt));

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "TraceCRM";
    workbook.created = new Date();

    /* ── Colour palette ── */
    const BLUE = "FF2563EB";
    const AMBER = "FFB45309";
    const HEADER_FONT = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    const HEADER_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: BLUE } };
    const ALT_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };

    function applyHeaderRow(sheet: ExcelJS.Worksheet, columns: { header: string; key: string; width: number }[]) {
      sheet.columns = columns;
      const headerRow = sheet.getRow(1);
      headerRow.font = HEADER_FONT;
      headerRow.fill = HEADER_FILL;
      headerRow.alignment = { vertical: "middle", horizontal: "left" };
      headerRow.height = 22;
    }

    function styleDataRows(sheet: ExcelJS.Worksheet) {
      sheet.eachRow((row, rowNumber) => {
        if (rowNumber === 1) return;
        row.height = 18;
        row.alignment = { vertical: "middle", wrapText: false };
        if (rowNumber % 2 === 0) {
          row.fill = ALT_FILL;
        }
        row.eachCell((cell) => {
          cell.border = {
            top: { style: "thin", color: { argb: "FFE2E8F0" } },
            bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
          };
        });
      });
    }

    /* ────────────────────────────────── */
    /*  Sheet 1 – Prospects               */
    /* ────────────────────────────────── */
    const pSheet = workbook.addWorksheet("Prospects", {
      views: [{ state: "frozen", ySplit: 1 }],
    });

    applyHeaderRow(pSheet, [
      { header: "ID", key: "id", width: 6 },
      { header: "Name", key: "name", width: 24 },
      { header: "Company", key: "company", width: 22 },
      { header: "Email", key: "email", width: 28 },
      { header: "Phone", key: "phone", width: 18 },
      { header: "LinkedIn URL", key: "linkedinUrl", width: 36 },
      { header: "Priority", key: "priority", width: 12 },
      { header: "Next Follow-up", key: "nextFollowUpDate", width: 16 },
      { header: "Last Activity", key: "lastActivityDate", width: 16 },
      { header: "Notes", key: "notes", width: 40 },
      { header: "Pitch Notes", key: "pitchNotes", width: 40 },
      { header: "Created At", key: "createdAt", width: 18 },
    ]);

    for (const p of prospects) {
      const prospectActivities = activities.filter((a) => a.prospectId === p.id);
      const nextFollowUp = prospectActivities
        .filter((a) => a.nextFollowUpDate)
        .sort((a, b) => (a.nextFollowUpDate! > b.nextFollowUpDate! ? 1 : -1))[0]?.nextFollowUpDate ?? null;
      const lastActivity = prospectActivities[0]?.date ?? null;

      const row = pSheet.addRow({
        id: p.id,
        name: p.name,
        company: p.company ?? "",
        email: p.email ?? "",
        phone: p.phone ?? "",
        linkedinUrl: p.linkedinUrl ?? "",
        priority: p.priority,
        nextFollowUpDate: nextFollowUp ?? "",
        lastActivityDate: lastActivity ?? "",
        notes: p.notes ?? "",
        pitchNotes: p.pitchNotes ?? "",
        createdAt: p.createdAt ? new Date(p.createdAt).toLocaleString() : "",
      });

      /* Colour-code priority cell */
      const priorityCell = row.getCell("priority");
      priorityCell.font = { bold: true, color: { argb: p.priority === "PURSUIT" ? AMBER : "FF1E40AF" } };
    }

    styleDataRows(pSheet);

    /* ────────────────────────────────── */
    /*  Sheet 2 – Activities              */
    /* ────────────────────────────────── */
    const aSheet = workbook.addWorksheet("Activities", {
      views: [{ state: "frozen", ySplit: 1 }],
    });

    applyHeaderRow(aSheet, [
      { header: "ID", key: "id", width: 6 },
      { header: "Prospect", key: "prospectName", width: 22 },
      { header: "Company", key: "company", width: 20 },
      { header: "Type", key: "type", width: 12 },
      { header: "Direction", key: "direction", width: 12 },
      { header: "Outcome", key: "outcome", width: 16 },
      { header: "Date", key: "date", width: 12 },
      { header: "Time", key: "time", width: 10 },
      { header: "Next Follow-up", key: "nextFollowUpDate", width: 16 },
      { header: "Notes", key: "notes", width: 50 },
      { header: "Created At", key: "createdAt", width: 18 },
    ]);

    const prospectMap = new Map(prospects.map((p) => [p.id, p]));

    for (const a of activities) {
      const prospect = prospectMap.get(a.prospectId);
      aSheet.addRow({
        id: a.id,
        prospectName: prospect?.name ?? `#${a.prospectId}`,
        company: prospect?.company ?? "",
        type: a.type,
        direction: a.direction,
        outcome: a.outcome ?? "",
        date: a.date ?? "",
        time: a.time ?? "",
        nextFollowUpDate: a.nextFollowUpDate ?? "",
        notes: a.notes ?? "",
        createdAt: a.createdAt ? new Date(a.createdAt).toLocaleString() : "",
      });
    }

    styleDataRows(aSheet);

    /* ────────────────────────────────── */
    /*  Sheet 3 – Follow-up Summary       */
    /* ────────────────────────────────── */
    const fSheet = workbook.addWorksheet("Follow-up Summary", {
      views: [{ state: "frozen", ySplit: 1 }],
    });

    const RED_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEE2E2" } };
    const GREEN_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD1FAE5" } };

    applyHeaderRow(fSheet, [
      { header: "Prospect", key: "prospectName", width: 24 },
      { header: "Company", key: "company", width: 22 },
      { header: "Priority", key: "priority", width: 12 },
      { header: "Follow-up Date", key: "nextFollowUpDate", width: 16 },
      { header: "Status", key: "status", width: 14 },
      { header: "Last Activity Type", key: "activityType", width: 18 },
      { header: "Last Activity Notes", key: "activityNotes", width: 50 },
    ]);

    const today = new Date().toISOString().split("T")[0];

    const followUpItems: { prospectId: number; nextFollowUpDate: string; activityType: string; activityNotes: string }[] = [];
    for (const a of activities) {
      if (a.nextFollowUpDate) {
        followUpItems.push({
          prospectId: a.prospectId,
          nextFollowUpDate: a.nextFollowUpDate,
          activityType: a.type,
          activityNotes: a.notes ?? "",
        });
      }
    }

    const latestFollowUps = new Map<number, typeof followUpItems[0]>();
    for (const item of followUpItems) {
      const existing = latestFollowUps.get(item.prospectId);
      if (!existing || item.nextFollowUpDate > existing.nextFollowUpDate) {
        latestFollowUps.set(item.prospectId, item);
      }
    }

    const sortedFollowUps = Array.from(latestFollowUps.values()).sort(
      (a, b) => a.nextFollowUpDate.localeCompare(b.nextFollowUpDate),
    );

    for (const item of sortedFollowUps) {
      const prospect = prospectMap.get(item.prospectId);
      const status = item.nextFollowUpDate < today ? "OVERDUE" : item.nextFollowUpDate === today ? "DUE TODAY" : "UPCOMING";

      const row = fSheet.addRow({
        prospectName: prospect?.name ?? "",
        company: prospect?.company ?? "",
        priority: prospect?.priority ?? "",
        nextFollowUpDate: item.nextFollowUpDate,
        status,
        activityType: item.activityType,
        activityNotes: item.activityNotes,
      });

      const statusCell = row.getCell("status");
      if (status === "OVERDUE") {
        statusCell.fill = RED_FILL;
        statusCell.font = { bold: true, color: { argb: "FFB91C1C" } };
      } else if (status === "DUE TODAY") {
        statusCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF3C7" } };
        statusCell.font = { bold: true, color: { argb: "FFB45309" } };
      } else {
        statusCell.fill = GREEN_FILL;
        statusCell.font = { bold: true, color: { argb: "FF065F46" } };
      }
    }

    styleDataRows(fSheet);

    /* ── Stream response ── */
    const filename = `TraceCRM-Export-${today}.xlsx`;
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);

    await workbook.xlsx.write(res);
    res.end();
  } catch (err: any) {
    console.error("Export error:", err);
    res.status(500).json({ error: "Failed to generate export" });
  }
});

export default exportRouter;
