# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Personal follow-up and prospect tracking CRM.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Frontend**: React + Vite + Tailwind CSS + React Query

## Database Schema

### `prospects`
- `id` serial PK
- `name` text NOT NULL
- `company` text
- `phone` text
- `email` text
- `linkedin_url` text
- `notes` text
- `pitch_notes` text
- `priority` text NOT NULL default 'NORMAL' — values: `NORMAL`, `PURSUIT`
- `created_at` timestamp

### `activities`
- `id` serial PK
- `prospect_id` integer FK → prospects(id) CASCADE
- `type` text — `CALL`, `EMAIL`, `LINKEDIN`, `MEETING`, `OTHER`
- `direction` text — `OUTBOUND`, `INBOUND`
- `outcome` text — `NO_RESPONSE`, `RESPONDED`, `CONNECTED`, `NOT_INTERESTED`
- `notes` text
- `date` date NOT NULL
- `time` text
- `next_follow_up_date` date — drives follow-up tracking on dashboard
- `created_at` timestamp

## CRM Features

- **Dashboard**: stats (total, pursuit count, due today, overdue), overdue follow-ups section, due today section, upcoming, recent activities
- **Prospects List**: searchable + filterable by priority (NORMAL/PURSUIT), cards with contact info + last activity + next follow-up date
- **Add Prospect**: form with all fields including pitch notes
- **Prospect Detail**: contact card, notes, pitch notes, activity timeline with icons, Log Activity form
- **Follow-ups**: tracked via `next_follow_up_date` on each activity (no separate table)

## API Routes

- `GET/POST /api/prospects` — list (with search/priority filter) + create
- `GET/PUT/DELETE /api/prospects/:id` — CRUD
- `GET/POST /api/prospects/:id/activities` — activity log
- `PUT/DELETE /api/activities/:id` — update/delete activity
- `GET /api/dashboard/stats` — stats + overdue/due-today/upcoming follow-ups

## Packages

### `artifacts/crm` (`@workspace/crm`)

React + Vite frontend. Wouter for routing. React Query for data fetching. framer-motion, date-fns, lucide-react.

Key shared modules:
- `src/lib/api.ts` — shared `API_BASE` constant (used by all API calls)
- `src/lib/activity-config.ts` — `TYPE_COLORS` map, insight icon helpers
- `src/lib/utils.ts` — `formatDate`, `formatDateTime`, `formatResponseDuration`, `formatResponseTimestamp`
- `src/components/activity-components.tsx` — `ActivityTypeIcon`, `ActivityIcon`, `OutcomeBadge`
- `src/components/insights-card.tsx` — reusable `InsightsCard` (violet/emerald variants, index/content icon strategies)

### `artifacts/api-server` (`@workspace/api-server`)

Express 5 API server. Routes in `src/routes/`.

### `lib/db` (`@workspace/db`)

Drizzle ORM + PostgreSQL. Run migrations: `pnpm --filter @workspace/db run push`

### `lib/api-spec` (`@workspace/api-spec`)

OpenAPI 3.1 spec + Orval codegen. Run: `pnpm --filter @workspace/api-spec run codegen`
