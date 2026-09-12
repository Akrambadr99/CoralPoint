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

## Depth expansion directions 31–40

31. **Strong candidate · Medium-Hard:** period close combines unmatched statements and unsettled batches. 32. **Strong candidate · Medium:** account switching recomputes signed posted balance. 33. **Strong candidate · Medium-Hard:** a late statement import revokes closability. 34. **Strong candidate · Medium:** settled and reversed batches stop blocking close. 35. **Strong candidate · Medium-Hard:** permission changes preserve close evidence while disabling approval. 36. **Strong candidate · Medium:** debit/credit events derive one visible net. 37. **Strong candidate · Medium-Hard:** cross-tab settlement refresh updates blockers without replacing filters. 38. **Strong candidate · Medium:** an empty account has deterministic zero balance. 39. **Too Easy:** rename Closable. 40. **Too Hard:** post close entries to live banks.

Expanded strong count: **27**.

## Strongest 15 candidates

Directions **1, 3, 5, 6, 7, 9, 10, 11, 12, 13, 14, 31, 33, 35, and 37** are the final shortlist. Their React judgment is respectively: exact-reference match derivation; filtered selection ownership; partial match planning; optimistic reconciliation rollback; maker/checker actor rules; live threshold permission changes; dated delegation; conflict-safe payment drafts; scenario-keyed forecast drafts; stale forecast rejection; cross-tab merge boundaries; multi-entity close derivation; close revocation after import; permission-safe close review; and settlement refresh without losing local filters.

## Settlement recovery directions 41–50

41. **Strong candidate · Medium-Hard:** reversal readiness combines settled batch state with immutable posted evidence. 42. **Strong candidate · Medium:** switching recovery actions preserves the selected payment. 43. **Strong candidate · Medium-Hard:** reversed or missing ledger evidence revokes a staged reversal. 44. **Strong candidate · Medium:** settlement retry is limited to released payments. 45. **Strong candidate · Medium-Hard:** high-value escalation derives from amount and approval state. 46. **Strong candidate · Medium:** low-value payments show a distinct escalation reason. 47. **Strong candidate · Medium-Hard:** batch navigation cannot reuse another payment's entry. 48. **Strong candidate · Medium:** duplicate evidence is counted without changing eligibility. 49. **Too Easy:** rename Retry settlement. 50. **Too Hard:** retry against a live payment rail.

Current strong count: **35**. Revised strongest 15: **1, 3, 5, 6, 7, 9, 10, 11, 14, 31, 33, 35, 37, 41, and 45**.
