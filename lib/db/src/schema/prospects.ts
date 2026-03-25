import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const prospectsTable = pgTable("prospects", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  company: text("company"),
  phone: text("phone"),
  email: text("email"),
  linkedinUrl: text("linkedin_url"),
  notes: text("notes"),
  pitchNotes: text("pitch_notes"),
  priority: text("priority").notNull().default("NORMAL"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  generatedPitch: text("generated_pitch"),
  pitchGeneratedAt: timestamp("pitch_generated_at"),
});

export const insertProspectSchema = createInsertSchema(prospectsTable).omit({ id: true, createdAt: true });
export type InsertProspect = z.infer<typeof insertProspectSchema>;
export type Prospect = typeof prospectsTable.$inferSelect;
