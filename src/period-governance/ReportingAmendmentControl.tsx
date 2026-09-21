import { useRef, useState } from "react";
import { reportingCalendar } from "./reporting-calendar";
import {
  browsePublicationLineage,
  BrowserReportingPersistence,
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
  const feedback = useRef<HTMLParagraphElement>(null);
  const calendar = reportingCalendar(state.periods);
  const lineage = browsePublicationLineage(state, lineageState === "outstanding" ? { audienceState: "outstanding" } : lineageState === "all" ? {} : { status: lineageState });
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
      <label>
        Publication lineage
        <select value={lineageState} onChange={(event) => { setLineageState(event.target.value as typeof lineageState); }}>
          <option value="all">All publications</option><option value="current">Current</option><option value="superseded">Superseded</option><option value="outstanding">Missing acknowledgement</option>
        </select>
      </label>
      <ol aria-label="Publication lineage results">
        {lineage.map((item) => <li key={item.publication.id}>{item.publication.reference} · {item.publication.status} · supersedes {item.publication.supersedes ?? "none"} · missing {item.outstandingAudiences.join(", ") || "none"}</li>)}
      </ol>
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
