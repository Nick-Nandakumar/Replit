import { pgTable, serial, text, timestamp, integer, date, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { prospectsTable } from "./prospects";

export interface Attachment {
  url: string;
  name: string;
  mimeType: string;
  size: number;
}

export const activitiesTable = pgTable("activities", {
  id: serial("id").primaryKey(),
  prospectId: integer("prospect_id").notNull().references(() => prospectsTable.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  direction: text("direction").notNull(),
  outcome: text("outcome"),
  notes: text("notes"),
  date: date("date").notNull(),
  time: text("time"),
  nextFollowUpDate: date("next_follow_up_date"),
  attachments: jsonb("attachments").$type<Attachment[]>().default([]),
  responseTime: timestamp("response_time"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertActivitySchema = createInsertSchema(activitiesTable).omit({ id: true, createdAt: true });
export type InsertActivity = z.infer<typeof insertActivitySchema>;
export type Activity = typeof activitiesTable.$inferSelect;
