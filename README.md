# LedgerSpring · CoralPoint

LedgerSpring treasury workflows with exception navigation and focused action feedback.

**React · TypeScript · Vite** · [Open the independent demo](https://akrambadr99.github.io/CoralPoint/) · Sample data only

![Review cash before reconciliation, desktop](docs/frontend/1360.png)

[Tablet capture](docs/frontend/820.png) · [Mobile capture](docs/frontend/390.png)

## Review cash before reconciliation

Open Review liquidity, return home and choose Reconcile. In the control ledger follow an exception to its section and inspect action feedback.

## My earlier contribution

I linked the exception queue to journal, restriction and dispute sections. Role-specific actions direct focus to the outcome so a failure remains visible. See 9a8ad12 in the repository history.

## Interface improvements

Liquidity, reconciliation and period controls appear in operational order. The shortcuts favor frequent actions. The updated regression test checks both states of the architecture disclosure and the primary destination.

The dashboard uses shared page titles, statistics and cards backed by a read model. Native links and a disclosure preserve keyboard behavior. Two-column mobile statistics keep related totals together.
Changed files: src/App.test.tsx, src/features/dashboard/DashboardPage.tsx, src/design-system.css.

## Reproduce the browser checks

Use the setup instructions below and run the development server at the repository root. Install Chromium with `npx playwright install chromium`. Run `node portfolio-check.cjs http://localhost:5173` with your development origin. The hosted build uses a separate Vite base path. The keyboard checks cover 390, 820 and 1360 px in Chromium. They do not certify screen reader support. Portfolio changes were developed with AI assistance.

---

<p align="center">
  <img src="docs/media/project-banner.svg" alt="LedgerSpring — Controlled payments, immutable ledger entries and reconciliation" width="100%">
</p>

<p align="center"><strong>Controlled payments, immutable ledger entries and reconciliation</strong></p>

<p align="center"><a href="#overview">Overview</a> · <a href="#explore">Explore</a> · <a href="#getting-started">Getting started</a></p>

<p align="center"><code>React</code> · <code>TypeScript</code> · <code>Vite</code></p>

## Overview

**LedgerSpring** is a React and TypeScript application for controlled payments, immutable ledger entries and reconciliation. Explore its records, workflows, and operational views from the local workspace.

**Repository:** `CoralPoint` · **Application name:** LedgerSpring. The application branding and code are unchanged.

This project belongs to a related operations-application portfolio and shares foundation code and conventions with sibling repositories.

![LedgerSpring: actual local application overview with fixture data](docs/media/overview.png)

*Actual application capture using local fixture data.*

## Explore

- Cash accounts
- Payment batches
- Ledger entries
- Bank statement lines
- Settlement recoveries
- Reconciliation closes

## AI code evaluation and regression engineering

I use LedgerSpring in my work evaluating and correcting AI-generated JavaScript and TypeScript code. My contributions include implementing reconciliation workflows, reproducing data-integrity bugs, reviewing proposed patches, and designing regression tests for benchmark-style debugging tasks.

The evaluation focus is whether a patch preserves exact monetary matching, independent approval, atomic state changes, and the relationship between records and their evidence.

| Engineering focus | Published test evidence |
| --- | --- |
| Exact ledger matching, duplicate statement rejection, independent adjustment posting, and atomic reconciliation | [Reconciliation-control tests](src/reconciliation-control/reconciliation-control.test.ts) |
| Idempotent archive recovery, conflicting history, schema compatibility, and receipt-to-publication/audience lineage | [Reporting archive regression tests](src/period-governance/reporting-archive.test.ts) |
| Reporting archive workflows through the application interface | [Playwright reporting archive journey](e2e/reporting-archive.spec.ts) |

### Reproduce and review a change

After the setup below, run focused regressions, then the broader repository and browser checks:

```bash
npm test -- src/reconciliation-control/reconciliation-control.test.ts src/period-governance/reporting-archive.test.ts
npm run check
npm run test:e2e
```

For code evaluation, I examine the patch and its tests together, including failure paths. A correction must reject invalid inputs without partial writes and preserve existing authorization, revision, and audit-history behavior.

## Getting started

Node.js requirement: `>=20.19 <21`. Use the package manager specified in [package.json](package.json).

```bash
git clone https://github.com/Akrambadr99/CoralPoint.git
cd CoralPoint
npm ci
npm run dev
```

Open the URL printed by the development server.

### Development commands

| Command | Script defined by this project |
| --- | --- |
| `npm run dev` | `vite` |
| `npm run typecheck` | `tsc -b` |
| `npm run lint` | `eslint . --max-warnings 0` |
| `npm run test` | `vitest run` |
| `npm run test:e2e` | `playwright test` |
| `npm run build` | `npm run typecheck && vite build && node scripts/check-entry-budget.mjs` |

See the project guide below for browser installation and any service-specific setup.

## Project notes

The preview uses local fixture data. Workflow and role controls demonstrate application behavior; this page does not imply a certified, hosted, or production-integrated service.

<details>
<summary><strong>Project guide, technical details, and existing documentation</strong></summary>

# LedgerSpring

A domain-specific React application rebuilt as part of a ten-product engineering portfolio. See the source domain engine and its tests for the core invariants.

</details>

---

<p align="center"><a href="https://github.com/Akrambadr99?tab=repositories">Explore the portfolio</a></p>
