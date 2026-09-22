import { useRef, useState } from "react";
import { reportingCalendar } from "./reporting-calendar";
import {
  browsePublicationLineage,
  BrowserReportingPersistence,
  compareStatementPublications,
  distributionAudienceStatus,
  distributionCompletion,
  distributionFollowUpWorklist,
  exportReportingState,
  parseReportingStateArchive,
  previewReportingStateImport,
  currentManualFollowUpOwner,
  getReportingPublicationView,
  ReportingCalendarRepository,
  type ReportingControlRole,
  type ReportingStateArchive,
} from "./reporting-amendment-domain";

export function ReportingAmendmentControl() {
  const [repository] = useState(
    () =>
      new ReportingCalendarRepository(
        new BrowserReportingPersistence(localStorage),
      ),
  );
  const [state, setState] = useState(() => repository.read());
  const [role, setRole] = useState<ReportingControlRole>("Reporting Analyst");
  const [message, setMessage] = useState("");
  const [reportingArchive, setReportingArchive] = useState<ReportingStateArchive | null>(() => { try { const saved = localStorage.getItem('ledgerspring:reporting-archive:v1'); return saved ? parseReportingStateArchive(saved) : null; } catch { return null; } });
  const [lineageState, setLineageState] = useState<"all" | "current" | "superseded" | "outstanding">("all");
  const [selectedPeriod, setSelectedPeriod] = useState("2026-07");
  const [selectedPackageId, setSelectedPackageId] = useState<string | null>(null);
  const [handoffAudience, setHandoffAudience] = useState("Regulator");
  const [handoffEvidence, setHandoffEvidence] = useState("HANDOFF-REG-101");
  const [failureReason, setFailureReason] = useState("Recipient desk unavailable at scheduled review.");
  const [receiptReference, setReceiptReference] = useState("ACK-REG-101");
  const [replacementRecipient, setReplacementRecipient] = useState("Regulatory reporting delegate");
  const [manualEvidence, setManualEvidence] = useState("SIGNED-MINUTES-2026-07");
  const [receivingAuthority, setReceivingAuthority] = useState("Audit Committee secretary");
  const [auditEvidence, setAuditEvidence] = useState("AUDIT-MINUTES-2026-07");
  const [auditReason, setAuditReason] = useState("Signed minutes could not be independently verified.");
  const [correctiveOwner, setCorrectiveOwner] = useState('Reporting analyst');
  const [followUpDueOn, setFollowUpDueOn] = useState('2026-11-03');
  const feedback = useRef<HTMLParagraphElement>(null);
  const calendar = reportingCalendar(state.periods);
  const lineage = browsePublicationLineage(state, lineageState === "outstanding" ? { audienceState: "outstanding" } : lineageState === "all" ? {} : { status: lineageState });
  const selectedView = getReportingPublicationView(state, selectedPeriod);
  const importPreview = reportingArchive ? previewReportingStateImport(state, reportingArchive, selectedPeriod) : null;
  const captureArchive = () => { try { const archive = exportReportingState(state, { id: crypto.randomUUID(), periodId: selectedPeriod, role, createdOn: '2026-10-29' }); localStorage.setItem('ledgerspring:reporting-archive:v1', JSON.stringify(archive)); setReportingArchive(archive); setMessage('Reporting archive captured with publication and audience delivery lineage.'); } catch (error) { setMessage(error instanceof Error ? error.message : 'Reporting export failed.'); } queueMicrotask(() => feedback.current?.focus()); };
  const loadArchive = async (file: File | undefined) => { if (!file) return; try { setReportingArchive(parseReportingStateArchive(await file.text())); setMessage('Reporting archive loaded for preview; publication state remains unchanged.'); } catch (error) { setMessage(error instanceof Error ? error.message : 'Reporting archive import failed.'); } queueMicrotask(() => feedback.current?.focus()); };
  const applyArchive = () => { if (!reportingArchive) return; try { setState(repository.importArchive(reportingArchive, { id: crypto.randomUUID(), expectedRevision: state.revision, role, periodId: selectedPeriod, importedBy: 'Finance controller', importedOn: '2026-10-29' })); setMessage('Verified reporting evidence imported without rewriting publication history.'); } catch (error) { setMessage(error instanceof Error ? error.message : 'Reporting import failed.'); } queueMicrotask(() => feedback.current?.focus()); };
  const currentPublication = selectedView.current?.publication;
  const precedingPublication = currentPublication?.supersedes ? state.publications.find((item) => item.reference === currentPublication.supersedes) : undefined;
  const comparison = precedingPublication && currentPublication ? compareStatementPublications(state, precedingPublication.reference, currentPublication.reference) : null;
  const selectedPackage = state.distributionPackages.find((item) => item.id === selectedPackageId) ?? state.distributionPackages.at(-1);
  const audienceStatus = selectedPackage ? distributionAudienceStatus(state, selectedPackage.id, handoffAudience) : null;
  const completion = selectedPackage ? distributionCompletion(state, selectedPackage.id) : null;
  const followUpWorklist = distributionFollowUpWorklist(state, '2026-10-31');
  const reassignFollowUp = () => { if (!audienceStatus?.followUp) return; try { setState(repository.dispatch({ id: crypto.randomUUID(), expectedRevision: state.revision, role, followUpId: audienceStatus.followUp.id, owner: correctiveOwner, dueOn: followUpDueOn, reason: 'Corrective signed-minutes evidence requires the newly assigned reporting owner.', assignedBy: 'Finance controller', assignedOn: '2026-10-31' })); setMessage('Rejected receipt follow-up reassigned; original responsibility remains in history.'); } catch (error) { setMessage(error instanceof Error ? error.message : 'Follow-up reassignment failed.'); } queueMicrotask(() => feedback.current?.focus()); };
  const recordHandoff = (outcome: "failed" | "received") => { if (!selectedPackage) return; try { setState(repository.dispatch({ id: crypto.randomUUID(), expectedRevision: state.revision, role, packageId: selectedPackage.id, audience: handoffAudience, outcome, evidenceReference: handoffEvidence, failureReason: outcome === "failed" ? failureReason : null, retryOf: audienceStatus?.attempts.at(-1)?.outcome === "failed" ? audienceStatus.attempts.at(-1)?.id ?? null : null, attemptedBy: "Finance controller", attemptedOn: audienceStatus?.status === 'recipient reassigned' ? '2026-10-28' : '2026-10-26' })); setMessage(outcome === "failed" ? "Manual handoff failure recorded for retry." : "Manual recipient handoff recorded; acknowledgement remains pending."); } catch (error) { setMessage(error instanceof Error ? error.message : "Handoff evidence failed."); } queueMicrotask(() => feedback.current?.focus()); };
  const reassignRecipient = () => { const failed = audienceStatus?.attempts.at(-1); if (!selectedPackage || failed?.outcome !== 'failed') return; try { setState(repository.dispatch({ id: crypto.randomUUID(), expectedRevision: state.revision, role, packageId: selectedPackage.id, audience: handoffAudience, failedAttemptId: failed.id, replacementRecipient, reason: failureReason, authorityEvidence: 'AUDIENCE-CHANGE-REG-101', authorizedBy: 'Finance controller', authorizedOn: '2026-10-27' })); setMessage('Audience recipient reassigned with the failed handoff retained.'); } catch (error) { setMessage(error instanceof Error ? error.message : 'Recipient reassignment failed.'); } queueMicrotask(() => feedback.current?.focus()); };
  const recordManualReceipt = () => { const failed = audienceStatus?.attempts.at(-1); if (!selectedPackage || failed?.outcome !== 'failed') return; try { setState(repository.dispatch({ id: crypto.randomUUID(), expectedRevision: state.revision, role, packageId: selectedPackage.id, audience: handoffAudience, failedAttemptId: failed.id, evidenceType: 'signed committee minutes', evidenceReference: manualEvidence, receivingAuthority, policyBasis: 'committee closed-session receipt', recordedBy: correctiveOwner, approvedBy: 'Finance controller', recordedOn: audienceStatus?.status === 'manual receipt rejected' ? '2026-11-01' : '2026-10-27' })); setMessage('Policy manual receipt approved against the current publication; failed attempts remain historical.'); } catch (error) { setMessage(error instanceof Error ? error.message : 'Manual receipt approval failed.'); } queueMicrotask(() => feedback.current?.focus()); };
  const reviewManualReceipt = (decision: "accepted" | "rejected") => { if (!audienceStatus?.manualReceipt) return; try { setState(repository.dispatch({ id: crypto.randomUUID(), expectedRevision: state.revision, role, manualReceiptId: audienceStatus.manualReceipt.id, decision, evidenceReference: auditEvidence, reason: decision === "rejected" ? auditReason : "", reviewedBy: "Independent audit controller", reviewedOn: audienceStatus.manualReceipt.recordedOn > '2026-10-30' ? '2026-11-02' : audienceStatus.manualReceipt.recordedOn > '2026-10-28' ? '2026-10-30' : '2026-10-28' })); setMessage(decision === "accepted" ? "Independent audit accepted the governed receipt." : "Independent audit rejected the receipt; replacement evidence is required."); } catch (error) { setMessage(error instanceof Error ? error.message : "Audit review failed."); } queueMicrotask(() => feedback.current?.focus()); };
  const acknowledgeReceipt = () => { const attempt = audienceStatus?.attempts.find((item) => item.outcome === "received"); if (!attempt) return; try { setState(repository.dispatch({ id: crypto.randomUUID(), expectedRevision: state.revision, role, attemptId: attempt.id, reference: receiptReference, acknowledgedBy: attempt.recipientIdentity ?? handoffAudience, acknowledgedOn: attempt.attemptedOn > '2026-10-27' ? '2026-10-29' : '2026-10-27' })); setMessage("Recipient acknowledgement recorded against the exact distribution attempt."); } catch (error) { setMessage(error instanceof Error ? error.message : "Acknowledgement failed."); } queueMicrotask(() => feedback.current?.focus()); };
  const preparePackage = () => { if (!currentPublication) return; try { const id = crypto.randomUUID(); setState(repository.dispatch({ id, expectedRevision: state.revision, role, publicationReference: currentPublication.reference, preparedBy: "Finance controller", preparedOn: "2026-10-26" })); setSelectedPackageId(id); setMessage("Distribution package prepared against the selected publication revision."); } catch (error) { setMessage(error instanceof Error ? error.message : "Distribution package failed."); } queueMicrotask(() => feedback.current?.focus()); };
  const request = () => {
    try {
      setState(
        repository.dispatch({
          id: crypto.randomUUID(),
          expectedRevision: state.revision,
          role,
          periodId: "2026-07",
          proposedReference: "FS-2026-07-R02",
          affectedAudiences: ["Regulator"],
          reason:
            "Regulatory classification requires corrected statement disclosure.",
          reviewOn: "2026-10-22",
          publicationOn: "2026-10-24",
          asOf: "2026-10-20",
        }),
      );
      setMessage("Statement amendment review and redistribution scheduled.");
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Statement amendment failed.",
      );
    }
    queueMicrotask(() => feedback.current?.focus());
  };
  const deliver = () => {
    const amendment = state.amendments[0];
    if (!amendment) return;
    try {
      setState(
        repository.dispatch({
          id: crypto.randomUUID(),
          expectedRevision: state.revision,
          role,
          amendmentId: amendment.id,
          publicationReference: amendment.proposedReference,
          audience: "Regulator",
          status: "delivered",
          deliveryEvidence: "DELIVERY-REG-77",
          acknowledgement: "ACK-REG-77",
          failureReason: null,
          attemptedOn: "2026-10-24T10:00:00Z",
          retryOf: null,
        }),
      );
      setMessage(
        "Replacement statement delivered and acknowledged by the regulator.",
      );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Statement delivery failed.",
      );
    }
    queueMicrotask(() => feedback.current?.focus());
  };
  const close = () => {
    const amendment = state.amendments[0];
    if (!amendment) return;
    try {
      setState(
        repository.dispatch({
          id: crypto.randomUUID(),
          expectedRevision: state.revision,
          role,
          amendmentId: amendment.id,
          approvalReference: "APPROVAL-CONTROLLER-77",
          deliveryEvidence: { Regulator: "DELIVERY-REG-77" },
          acknowledgementEvidence: { Regulator: "ACK-REG-77" },
          closedBy: "Finance controller",
          closedOn: "2026-10-25",
        }),
      );
      setMessage(
        "Amendment published, acknowledged, and closed without changing the original publication.",
      );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Amendment closure failed.",
      );
    }
    queueMicrotask(() => feedback.current?.focus());
  };
  return (
    <section className="card" aria-label="Reporting calendar">
      <h2>Multi-period reporting calendar</h2>
      <label>
        Reporting role
        <select
          value={role}
          onChange={(event) => {
            setRole(event.target.value as ReportingControlRole);
          }}
        >
          <option>Reporting Analyst</option>
          <option>Finance Controller</option>
        </select>
      </label>
      {calendar.map((item) => (
        <p key={item.periodId}>
          {item.periodId} ·{" "}
          {Math.round(
            (item.deliveredAudiences.length / item.requiredAudiences.length) *
              100,
          )}
          % complete ·{" "}
          {item.missingAudiences.length
            ? `missing ${item.missingAudiences.join(", ")}`
            : "all audiences delivered"}
        </p>
      ))}
      <div className="cards"><section aria-label="Reporting periods"><h3>Reporting periods</h3><ol>{calendar.map((item) => <li key={item.periodId}><button aria-pressed={selectedPeriod === item.periodId} onClick={() => { setSelectedPeriod(item.periodId); }}>{item.periodId}</button> · {item.missingAudiences.length ? `missing ${item.missingAudiences.join(", ")}` : "distribution complete"}</li>)}</ol></section><section aria-label="Selected publication detail"><h3>{selectedPeriod} publication detail</h3><p>Current {currentPublication?.reference ?? "none"} · account revision {currentPublication?.accountRevision ?? "none"} · unresolved amendments {selectedView.unresolvedAmendments.length}</p><ol>{selectedView.history.map((item) => <li key={item.publication.id}>{item.publication.reference} · {item.publication.status} · deliveries {item.deliveries.length} · acknowledgements {item.acknowledgements.length}</li>)}</ol>{comparison && <p aria-label="Publication comparison">Original {comparison.original.reference} ({comparison.original.status}) → corrected {comparison.corrected.reference} ({comparison.corrected.status}) · account revision {comparison.sameAccountRevision ? "unchanged" : "changed"} · amendment {comparison.amendmentReason ?? "none"} · delivery outstanding {comparison.outstandingAudienceDelivery.join(", ") || "none"}</p>}</section></div>
      <section aria-label="Reporting archive recovery"><h3>Publication evidence recovery</h3><button disabled={role !== 'Finance Controller'} onClick={captureArchive}>Export selected reporting state</button><label>Import reporting archive<input type="file" accept="application/json,.json" onChange={(event) => { void loadArchive(event.target.files?.[0]); }} /></label>{reportingArchive && <><p aria-label="Reporting import preview">Archive {reportingArchive.id} · period {reportingArchive.periodId} · source revision {String(reportingArchive.sourceRevision)} · current revision {String(state.revision)} · {importPreview?.ready ? 'verified for import' : 'import blocked'}</p>{importPreview?.reasons.map((reason) => <p role="alert" key={reason}>{reason}</p>)}<a download={`reporting-${reportingArchive.periodId}-${reportingArchive.id}.json`} href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(reportingArchive, null, 2))}`}>Download reporting archive</a><button disabled={role !== 'Finance Controller' || !importPreview?.ready} onClick={applyArchive}>Import verified reporting evidence</button></>}<ol aria-label="Reporting archive import history">{state.archiveImports.map((item) => <li key={item.id}>{item.archiveId} · {item.periodId} · revision {String(item.sourceRevision)} · {item.importedBy}</li>)}</ol></section>
      <label>
        Publication lineage
        <select value={lineageState} onChange={(event) => { setLineageState(event.target.value as typeof lineageState); }}>
          <option value="all">All publications</option><option value="current">Current</option><option value="superseded">Superseded</option><option value="outstanding">Missing acknowledgement</option>
        </select>
      </label>
      <ol aria-label="Publication lineage results">
        {lineage.map((item) => <li key={item.publication.id}>{item.publication.reference} · {item.publication.status} · supersedes {item.publication.supersedes ?? "none"} · missing {item.outstandingAudiences.join(", ") || "none"}</li>)}
      </ol>
      <button disabled={role !== "Finance Controller" || !currentPublication} onClick={preparePackage}>Prepare selected publication distribution</button>
      {selectedPackage && <section aria-label="Distribution package preview"><h3>{selectedPackage.publicationReference} distribution</h3><p>Period {selectedPackage.periodId} · account revision {selectedPackage.accountRevision} · source revision {selectedPackage.sourceRevision} · supersedes {selectedPackage.supersedes ?? "none"}</p><p>Delivered {selectedPackage.deliveredAudiences.join(", ") || "none"} · acknowledged {selectedPackage.acknowledgedAudiences.join(", ") || "none"} · outstanding {selectedPackage.outstandingAudiences.join(", ") || "none"}</p><a download={`distribution-${selectedPackage.id}.json`} href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(selectedPackage, null, 2))}`}>Export distribution manifest</a></section>}
      {selectedPackage && <section aria-label="Manual distribution handoff"><h3>Recipient handoff evidence</h3><p>Record an observed manual handoff. No external network delivery is performed here.</p><label>Distribution audience<select value={handoffAudience} onChange={(event) => { setHandoffAudience(event.target.value); }}>{selectedPackage.requiredAudiences.map((item) => <option key={item}>{item}</option>)}</select></label><p aria-label="Audience handoff status">{handoffAudience} · {audienceStatus?.status}</p><label>Handoff evidence reference<input value={handoffEvidence} onChange={(event) => { setHandoffEvidence(event.target.value); }} /></label><label>Failure reason<input value={failureReason} onChange={(event) => { setFailureReason(event.target.value); }} /></label><button disabled={role !== "Finance Controller" || !["not attempted", "delivery failed"].includes(audienceStatus?.status ?? "")} onClick={() => { recordHandoff("failed"); }}>Record failed handoff</button><button disabled={role !== "Finance Controller" || !["not attempted", "delivery failed"].includes(audienceStatus?.status ?? "")} onClick={() => { recordHandoff("received"); }}>Record received handoff</button><label>Recipient acknowledgement reference<input value={receiptReference} onChange={(event) => { setReceiptReference(event.target.value); }} /></label><button disabled={role !== "Finance Controller" || audienceStatus?.status !== "acknowledgement pending"} onClick={acknowledgeReceipt}>Record recipient acknowledgement</button><ol aria-label="Distribution handoff attempts">{audienceStatus?.attempts.map((item) => <li key={item.id}>{item.audience} · {item.outcome} · {item.evidenceReference} · retry of {item.retryOf ?? "none"}</li>)}</ol></section>}
      {selectedPackage && <section aria-label="Audience delivery exceptions"><h3>Audience recipient exception</h3><label>Replacement recipient identity<input value={replacementRecipient} onChange={(event) => { setReplacementRecipient(event.target.value); }} /></label><button disabled={role !== 'Finance Controller' || audienceStatus?.status !== 'delivery failed'} onClick={reassignRecipient}>Authorize replacement recipient</button><button disabled={role !== 'Finance Controller' || audienceStatus?.status !== 'recipient reassigned'} onClick={() => { recordHandoff('received'); }}>Record replacement recipient handoff</button><p>{audienceStatus?.exception ? `${audienceStatus.exception.audience} reassigned to ${audienceStatus.exception.replacementRecipient} · original failed attempt ${audienceStatus.exception.failedAttemptId}` : 'No recipient exception recorded'}</p><ol aria-label="Recipient exception history">{state.recipientExceptions.filter((item) => item.packageId === selectedPackage.id).map((item) => <li key={item.id}>{item.audience} · {item.replacementRecipient} · failed attempt {item.failedAttemptId} · {item.reason}</li>)}</ol></section>}
      {selectedPackage && <section aria-label="Policy manual receipt"><h3>Governed receipt exception</h3><p>Signed minutes for a failed Audit Committee handoff require a separate audit review before distribution completes.</p><label>Signed minutes reference<input value={manualEvidence} onChange={(event) => { setManualEvidence(event.target.value); }} /></label><label>Receiving authority<input value={receivingAuthority} onChange={(event) => { setReceivingAuthority(event.target.value); }} /></label><button disabled={role !== 'Finance Controller' || handoffAudience !== 'Audit Committee' || !['delivery failed', 'manual receipt rejected'].includes(audienceStatus?.status ?? '')} onClick={recordManualReceipt}>Record policy manual receipt</button>{audienceStatus?.status === 'manual receipt audit pending' && <div aria-label="Independent audit review"><label>Audit evidence reference<input value={auditEvidence} onChange={(event) => { setAuditEvidence(event.target.value); }} /></label><label>Rejection reason<input value={auditReason} onChange={(event) => { setAuditReason(event.target.value); }} /></label><button disabled={role !== 'Finance Controller'} onClick={() => { reviewManualReceipt('accepted'); }}>Accept audited receipt</button><button disabled={role !== 'Finance Controller'} onClick={() => { reviewManualReceipt('rejected'); }}>Reject audited receipt</button></div>}<p aria-label="Manual receipt follow-up">{audienceStatus?.followUp ? `${audienceStatus.followUpStatus ?? 'awaiting corrective evidence'} · owner ${audienceStatus.followUp.owner} · due ${audienceStatus.followUp.dueOn} · missing ${audienceStatus.followUp.missingEvidence} · publication ${audienceStatus.followUp.publicationReference}` : 'No rejected manual receipt follow-up'}</p><ol aria-label="Manual receipt follow-up history">{state.manualReceiptFollowUps.filter((item) => item.packageId === selectedPackage.id).map((item) => <li key={item.id}>{item.audience} · rejected {item.rejectedReceiptId} · owner {item.owner} · due {item.dueOn} · {item.missingEvidence}</li>)}</ol><p aria-label="Distribution completion">Normal receipts {completion?.normal ?? 0} · governed receipts {completion?.governed ?? 0} · outstanding {completion?.outstanding ?? 0}</p><ol aria-label="Policy receipt history">{state.manualReceipts.filter((item) => item.packageId === selectedPackage.id).map((item) => { const review = state.manualReceiptReviews.find((entry) => entry.manualReceiptId === item.id); return <li key={item.id}>{item.audience} · {item.policyBasis} · {item.evidenceReference} · failed attempt {item.failedAttemptId} · audit {review?.decision ?? 'pending'} {review?.evidenceReference}</li> })}</ol></section>}
      <section aria-label="Distribution follow-up workload"><h3>Audience follow-up workload</h3><ol>{followUpWorklist.map((item) => <li key={`${item.packageId}:${item.audience}`}><button onClick={() => { setSelectedPackageId(item.packageId); setHandoffAudience(item.audience); }}>{item.publicationReference} · {item.audience}</button> · {item.status} · {item.overdue ? 'overdue' : 'due'} {item.dueOn} · owner {item.owner} · attempts {item.attemptCount} · missing {item.missingEvidence}</li>)}</ol>{followUpWorklist.length === 0 && <p>No current distribution follow-ups.</p>}</section>
      {audienceStatus?.followUp && <section aria-label="Rejected receipt follow-up assignment"><h3>Corrective receipt owner</h3><p>Current {currentManualFollowUpOwner(state, audienceStatus.followUp).owner} · due {currentManualFollowUpOwner(state, audienceStatus.followUp).dueOn}</p><label>Corrective evidence owner<input value={correctiveOwner} onChange={(event) => { setCorrectiveOwner(event.target.value); }} /></label><label>Corrective evidence due date<input type="date" value={followUpDueOn} onChange={(event) => { setFollowUpDueOn(event.target.value); }} /></label><button disabled={role !== 'Finance Controller' || audienceStatus.followUpStatus !== 'awaiting corrective evidence'} onClick={reassignFollowUp}>Reassign rejected receipt follow-up</button><ol aria-label="Corrective assignment history">{state.manualReceiptAssignments.filter((item) => item.followUpId === audienceStatus.followUp?.id).map((item) => <li key={item.id}>{item.previousOwner} to {item.owner} · due {item.dueOn} · {item.reason}</li>)}</ol></section>}
      <ol aria-label="Distribution package history">{state.distributionPackages.map((item) => <li key={item.id}><button onClick={() => { setSelectedPackageId(item.id); }}>{item.publicationReference} · {item.preparedOn} · {item.outstandingAudiences.length} outstanding</button></li>)}</ol>
      <button
        disabled={role !== "Finance Controller" || state.amendments.length > 0}
        onClick={request}
      >
        Request July statement amendment
      </button>
      <button
        disabled={
          role !== "Finance Controller" ||
          state.amendments.length === 0 ||
          state.deliveryAttempts.length > 0
        }
        onClick={deliver}
      >
        Deliver corrected statement
      </button>
      <button
        disabled={
          role !== "Finance Controller" ||
          !state.deliveryAttempts.some((item) => item.status === "delivered") ||
          state.closures.length > 0
        }
        onClick={close}
      >
        Publish and close acknowledged amendment
      </button>
      {message && (
        <p ref={feedback} tabIndex={-1} role="status">
          {message}
        </p>
      )}
      <ol aria-label="Statement delivery history">
        {state.deliveryAttempts.map((item) => (
          <li key={item.id}>
            {item.audience} · {item.status} · attempt {item.attemptNumber}
          </li>
        ))}
      </ol>
      <ol aria-label="Statement amendment history">
        {state.amendments.map((item) => (
          <li key={item.id}>
            {item.periodId} · {item.supersededReference} to{" "}
            {item.proposedReference} · {item.status} · redeliver{" "}
            {item.affectedAudiences.join(", ")}
          </li>
        ))}
      </ol>
      <ol aria-label="Amendment closure history">
        {state.closures.map((item) => (
          <li key={item.id}>
            {item.originalReference} superseded by {item.replacementReference} ·
            approval {item.approvalReference} · closed {item.closedOn}
          </li>
        ))}
      </ol>
    </section>
  );
}
