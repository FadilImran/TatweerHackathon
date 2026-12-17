# Future work: regional analytics

**Regional analytics are not part of the current system.** An early version was removed in December 2026, because it was too thin to demonstrate:
- **No role or demo account.** No one could get the analyst role, and there was no demo account for it.
- **No data.** Nothing ever reached the five-account privacy threshold.
- **Little to show.** The dashboard was a plain three-column table.

This page plans a version worth showing to utilities, municipalities and planners.

The removed code is in git history: commit `e9c2db7` on `riwaq-system` is the last commit that has it. It includes:
- `apps/worker/src/jobs/analytics-rollup.ts`, the monthly roll-up;
- `GET /v1/analytics/regions` in `apps/api/src/modules/services/index.ts`;
- `apps/web/src/routes/dashboard/Dashboard.tsx`;
- the `analytics_rollups` table, which migration `0004_drop_analytics` drops;
- an unused PostGIS view, `home_locations`.

## Goal

Utilities and planners see where cooling demand, savings potential and peak load come from across the UAE, without seeing any individual home.

**Example question:** "If homes in Al Ain adopted the recommended upgrades, how much peak load would that remove at 3 pm in August?"

## Principles

- **Aggregates only.** No addresses, coordinates finer than the preset city or a rounded grid cell, room details or user identifiers ever leave the database.
- **Minimum group size.** A region is published only when it has at least *k* distinct accounts, with *k* = 5 by default and configurable. Smaller groups are merged into "Other" or hidden.
- **Opt-in.** Users choose to contribute their anonymised project to regional statistics in their profile, and can withdraw. Consent is recorded in the existing `consents` table.
- **Modelled, labelled as modelled.** Figures come from the cooling model, not meters, unless measured readings are available. The UI says which.

## What to build

### 1. Data model
- **Table `region_rollups`.** Key: region, period and scenario. Measures: homes, rooms, annual kWh at baseline and plan, kWh saved, CO₂ avoided, peak kW at baseline and plan, mean AC age, share of rooms with shading, low-E glass, insulation or inverter AC, and condensate litres.
- **Regions.** Start with the 8 preset cities already in `packages/climate`. Optionally add rounded grid cells later. Only add PostGIS if real geometry queries are needed.
- **Consent.** A `consents` row with purpose `regional-statistics` per user.

### 2. Roll-up job
- **Schedule.** A nightly job in `apps/worker`, plus the in-process local runner when Redis is absent.
- **Inputs.** Opted-in homes only.
- **Calculation.** Group by region and evaluate baseline and plan with `House.evaluate`, as the old job did. Add peak hour and month from the hourly series, and an "if everyone adopted the recommended package" scenario using `Planning.packageFor`.
- **Privacy filter.** Apply the *k*-threshold inside the job, so unsafe groups are never written.

### 3. Access
- **Role.** Add an `analyst` role. It sees only the analytics endpoints and its own account pages.
- **Admin page.** Admins grant and revoke the analyst role. Today that would mean editing the database.
- **Demo account.** Add a seeded demo analyst account, enabled by an environment flag for the hackathon deployment.

### 4. API
- **`GET /v1/analytics/regions?period=&scenario=`** returns the published rows, analyst or admin only.
- **`GET /v1/analytics/summary`** returns UAE-wide totals and the top regions by savings potential.
- **Responses** have explicit schemas so they appear in the OpenAPI reference.

### 5. Dashboard (React)
- **Map.** A UAE map of the regions, shaded by kWh saved or peak reduction, using Leaflet, which the location picker already uses.
- **Per-region panel.** Homes, current versus plan demand, peak shift by hour, the most common upgrades and the adoption scenario.
- **Labels.** A privacy note ("only regions with at least *k* contributing homes are shown") and a modelled-estimate label.
- **Export.** CSV export of the aggregates.

### 6. Demo data
- **Seed script.** Generates realistic homes across the 8 cities, about 40 to 120 per city, with varied room sizes, orientations, AC age and upgrade mixes, owned by synthetic accounts flagged as demo data.
- **Visibility.** Marked as synthetic in the dashboard, and never mixed into real users' views.

### 7. Tests
- **Unit tests** for the roll-up maths and the *k*-threshold, including that groups of 4 accounts are never written.
- **API tests** for role access: residents get 403, and analysts see aggregates only.
- **A browser test** for the dashboard with seeded data.

## Effort

About 2 to 3 days for a demonstrable version: the data model, job, opt-in, analyst role, API, map dashboard, seed data and tests. A version suitable for a real utility pilot also needs:
- **A privacy review** of the threshold and the regions.
- **Validation** of the modelled figures against metered data.
- **A data-sharing agreement.**

## Documentation to update when it ships

- **Diagrams:** the "Utilities and planners" audience card in `docs/riwaq-overview.svg`, and the analytics box in `docs/architecture-status.svg`.
- **Guides:** `PRODUCT_GUIDE.md`, `IMPLEMENTATION_STATUS.md` and `CODE_GUIDE.md`.
- **The OpenAPI reference.**
