# LedgerSpring taskability audit

## Audit

Reconciliation combines account, amount, direction, reference, selection, and confidence; payments add maker/checker, thresholds, duplicates, delegation, and conflicts; forecasts add scenario-owned drafts and stale results; import/reporting add row identity and safe output. Fixtures fix amounts, actors, references, and dates. Outcomes are visible and normally touch 1–4 files. Static balance cards are weak; banking orchestration and ledger replacement are too broad.

## 30 classified directions

**Strong candidate · Medium/Medium-Hard (19):** 1 exact-reference reconciliation; 2 amount-only confidence; 3 filtered statement selection; 4 prune removed lines; 5 partial bulk match preview; 6 optimistic match rollback; 7 maker/checker actor switch; 8 duplicate-payment refresh; 9 threshold permission change; 10 dated delegation; 11 stale payment retry retaining edits; 12 scenario-scoped forecasts; 13 ignore older forecast results; 14 cross-tab merge preserving drafts; 15 import errors by row; 16 safe CSV formulas; 17 entry cursor recovery; 18 reversal audit presentation; 19 recurring settlement edits.

**Medium (4):** 20 activity filters; 21 exception mentions; 22 evidence attachments; 23 notification snooze.

**Poor hidden-test candidate (2):** 24 bank-file picker cancellation; 25 locale-specific accounting print layout.

**Too Easy (2):** 26 rename Debit; 27 recolor an approval badge.

**Too Hard (3):** 28 replace double-entry storage; 29 migrate every ledger record; 30 orchestrate live banks.

Strong count: **19**. Each strong direction combines at least two state or policy concerns with a deterministic financial outcome and focused patch scope.
