# LedgerSpring task calibration report

LedgerSpring combines maker/checker rules, reconciliation confidence, ledger immutability, and time-bound approvals. The new reconciliation preview distinguishes exact references from amount-only candidates without posting changes.

| Workflow group | Why it is medium | React/state concepts | Hidden-test determinism | Likely future patch |
|---|---|---|---|---|
| Reconciliation | Account, amount, direction, reference, and selection interact | derived candidates, stable selection | High | 1–3 existing files |
| Payment approval | Actor, thresholds, duplicates, and delegation combine | permission state, optimistic rollback | High with fixed clock | 2–4 files |
| Forecast scenarios | Drafts and async calculations must remain scenario-owned | keyed drafts, stale-result ownership | High | 2–4 files |
| Import and reporting | Mapping and export must preserve financial meaning safely | parsing, row errors, derived output | High | 1–3 files |

## Calibration

- **Medium majority:** exact versus partial reconciliation; filtered statement selection; duplicate payment preview; maker/checker actor switch; dated approval delegation; stale payment retry; scenario-scoped forecast drafts; out-of-order forecast results; import mapping conflicts; safe ledger CSV; cursor paging of entries; activity filters; recurring settlement schedules; partial bulk approval; comment mentions on exceptions; attachment validation; webhook retry state; notification snooze; cross-tab refresh preserving edits; reversal history presentation.
- **Reject as Too Easy:** rename Debit; format one amount; hide one control; add one required field.
- **Reject as Too Hard:** replace double-entry storage; migrate every ledger record; add bank orchestration; rebuild all treasury screens.

The 20 Medium directions above are grounded in deterministic amounts, actors, references, and dates and should fit 1–4 existing files each.
