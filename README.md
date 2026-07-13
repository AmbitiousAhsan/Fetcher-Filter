# Job Fetch & Filter — Phase 1

Internal app for collecting medical billing job listings, filtering against closed clients / hot leads / staffing agencies / running history, and exporting clean application lists per candidate profile.

**Flow:** Plan → Fetch → Filter → Review → Export

## Stack

- Next.js 16 (App Router) + TypeScript
- Prisma + SQLite
- Vitest for unit/integration tests
- Separate source adapters for Indeed, ZipRecruiter, SimplyHired, Glassdoor (Phase 1 ships deterministic mock connectors that validate pages and feed the **same** filtering engine as CSV uploads)

## Quick start

```bash
npm install
npx prisma migrate dev
npm run db:seed
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Or click **Load sample data** on the dashboard.

## Daily CSV workflow

1. Create / select a profile
2. Upload closed clients, hot leads, running DB (or mark empty)
3. Ensure global staffing-agency list exists
4. Import a fresh-leads CSV (`sample-data/fresh-leads-sample.csv`)
5. Run filter → review Clean / Blocked / Review tabs
6. Approve clean batch → export clean + rejected CSVs

## Fetch workflow

1. Open **Fetch**
2. Select profiles, states, titles, sources
3. Create plan → Start fetch
4. Retry failed tasks if needed
5. **Send to filter** (uses the shared rules engine)

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Dev server |
| `npm run build` | Production build |
| `npm test` | Normalization + filtering tests |
| `npm run db:seed` | Seed admin, agencies, sample profiles |
| `npm run db:migrate` | Apply migrations |

## CSV format

| Column | Required |
| --- | ---: |
| Date | Yes |
| Company Name | Yes |
| Job Title | Yes |
| Job Link | Yes |
| Checkbox | No (preserved) |
| Extra Column | No (preserved) |

Header aliases like `Employer`, `Position`, `URL`, `Posted Date` are accepted. Import preview shows the final mapping before confirm.

## Roles

Phase 1 uses a single administrator account in the data model (`TEAM_LEAD` / `ADMINISTRATOR` roles are separate). Audit logs record uploads, filters, approvals, and alias confirmations.
