import { useRef, useState } from "react";
import { reportingCalendar } from "./reporting-calendar";
import {
  browsePublicationLineage,
  BrowserReportingPersistence,
  compareStatementPublications,
  getReportingPublicationView,
  ReportingCalendarRepository,
  type ReportingControlRole,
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
  const [lineageState, setLineageState] = useState<"all" | "current" | "superseded" | "outstanding">("all");
  const [selectedPeriod, setSelectedPeriod] = useState("2026-07");
  const [selectedPackageId, setSelectedPackageId] = useState<string | null>(null);
  const feedback = useRef<HTMLParagraphElement>(null);
  const calendar = reportingCalendar(state.periods);
  const lineage = browsePublicationLineage(state, lineageState === "outstanding" ? { audienceState: "outstanding" } : lineageState === "all" ? {} : { status: lineageState });
  const selectedView = getReportingPublicationView(state, selectedPeriod);
  const currentPublication = selectedView.current?.publication;
  const precedingPublication = currentPublication?.supersedes ? state.publications.find((item) => item.reference === currentPublication.supersedes) : undefined;
  const comparison = precedingPublication && currentPublication ? compareStatementPublications(state, precedingPublication.reference, currentPublication.reference) : null;
  const selectedPackage = state.distributionPackages.find((item) => item.id === selectedPackageId) ?? state.distributionPackages.at(-1);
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
