"use client";
import { useState } from "react";
import {
  CheckCircle2,
  FilePenLine,
  FileText,
  History,
  Printer,
} from "lucide-react";
import {
  fieldKeys,
  fieldLabels,
  medicationKeys,
  languages,
  type Patient,
  type Visit,
} from "@clinicscribe/contracts";
import { formatDate } from "../../lib/api";
import { Modal } from "../../components/modal";
export function VisitView({
  visit,
  visits,
  patient,
  busy,
  onAmend,
  onOpenVisit,
}: {
  visit: Visit;
  visits: Visit[];
  patient: Patient;
  busy: boolean;
  onAmend: (reason: string) => void;
  onOpenVisit: (v: Visit) => void;
}) {
  const [amending, setAmending] = useState(false),
    [reason, setReason] = useState("");
  const supersededBy = visits.find((v) => v.amendsVisitId === visit.id),
    amends = visit.amendsVisitId
      ? visits.find((v) => v.id === visit.amendsVisitId)
      : undefined;
  return (
    <section className="approved-visit">
      <header className="print-only print-header">
        <h1>Consultation record</h1>
        <dl>
          <div>
            <dt>Patient</dt>
            <dd>{patient.name}</dd>
          </div>
          <div>
            <dt>Age / sex</dt>
            <dd>
              {patient.age} years · {patient.sex}
            </dd>
          </div>
          <div>
            <dt>Patient ID</dt>
            <dd>{patient.id.slice(-8).toUpperCase()}</dd>
          </div>
          <div>
            <dt>Approved</dt>
            <dd>{formatDate(visit.approvedAt)}</dd>
          </div>
          <div>
            <dt>Record language</dt>
            <dd>
              {languages.find((l) => l[0] === visit.noteLanguage)?.[1] ??
                visit.noteLanguage}
            </dd>
          </div>
          <div>
            <dt>Record ID</dt>
            <dd>{visit.id.slice(0, 8)}</dd>
          </div>
        </dl>
        {visit.sourceMode === "sample" ? (
          <p>Fictional sample record. Not for clinical use.</p>
        ) : null}
      </header>
      {supersededBy ? (
        <div className="inline-warning amendment-banner">
          <History size={17} />
          <span>
            This record was amended on {formatDate(supersededBy.approvedAt)}. It
            is kept unchanged for the history.{" "}
            <button
              className="text-button"
              onClick={() => onOpenVisit(supersededBy)}
            >
              View the amended record
            </button>
          </span>
        </div>
      ) : null}
      {visit.amendsVisitId ? (
        <div className="amendment-note">
          <FilePenLine size={17} />
          <span>
            Amendment
            {amends
              ? ` of the record from ${formatDate(amends.approvedAt)}`
              : ""}
            . Reason: <em>{visit.amendmentReason}</em>
            {amends ? (
              <>
                {" "}
                <button
                  className="text-button"
                  onClick={() => onOpenVisit(amends)}
                >
                  View the original
                </button>
              </>
            ) : null}
          </span>
        </div>
      ) : null}
      <div className="approved-heading">
        <span>
          <CheckCircle2 size={26} />
        </span>
        <div>
          <h2>Approved consultation</h2>
          <p>
            Approved on {formatDate(visit.approvedAt)}. This saved record is
            read-only.
          </p>
        </div>
      </div>
      <div className="visit-meta">
        <span>
          <FileText size={15} />
          {visit.sourceMode === "sample"
            ? "Fictional sample record"
            : "Consultation record"}
        </span>
        <span>Visit {visit.id.slice(0, 8)}</span>
      </div>
      <dl className="approved-fields">
        {fieldKeys.map((k) => (
          <div key={k}>
            <dt>{fieldLabels[k]}</dt>
            <dd dir="auto">{visit.fields[k].value ?? "Not mentioned"}</dd>
          </div>
        ))}
      </dl>
      {visit.medications.map((m, i) => (
        <div className="approved-medication" key={m.id}>
          <h3>
            Medication {i + 1} ·{" "}
            {m.category === "historical"
              ? "Historical medication"
              : m.category === "doctor-prescribed"
                ? "Doctor-prescribed"
                : "Context not established"}
          </h3>
          <dl>
            {medicationKeys.map((k) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{m[k].value ?? "Not mentioned"}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
      {visit.gapResolution ? (
        <div className="visit-gap">
          <h3>Doctor’s recording correction</h3>
          <p>{visit.gapResolution}</p>
        </div>
      ) : null}
      <div className="record-end">
        <CheckCircle2 size={15} />
        Reviewed and approved by the doctor
      </div>
      <p className="print-only print-footer">
        Reviewed and approved by the treating doctor in ClinicScribe on{" "}
        {formatDate(visit.approvedAt)}. Printed{" "}
        {formatDate(new Date().toISOString())}.
        {supersededBy
          ? " This version has since been amended. Check the latest record."
          : ""}
      </p>
      <div className="visit-actions">
        <button className="secondary" onClick={() => window.print()}>
          <Printer size={16} />
          Print or save as PDF
        </button>
      </div>
      {!supersededBy ? (
        <div className="visit-actions">
          <button
            className="secondary"
            disabled={busy}
            onClick={() => setAmending(true)}
          >
            <FilePenLine size={16} />
            Amend this record
          </button>
        </div>
      ) : null}
      {amending ? (
        <Modal title="Amend this record" onClose={() => setAmending(false)}>
          <p className="muted">
            The approved record stays unchanged. Your amendment opens as a new
            draft, prefilled from this record. Once you review and approve it,
            it is saved as a new visit linked to this one.
          </p>
          <label>
            Reason for the amendment
            <textarea
              rows={3}
              value={reason}
              maxLength={1000}
              onChange={(e) => setReason(e.target.value)}
              placeholder="For example: allergy reported by phone after the visit."
            />
          </label>
          <div className="modal-actions">
            <button className="secondary" onClick={() => setAmending(false)}>
              Cancel
            </button>
            <button
              className="primary"
              disabled={busy || reason.trim().length < 5}
              onClick={() => {
                onAmend(reason.trim());
                setAmending(false);
              }}
            >
              Start amendment
            </button>
          </div>
        </Modal>
      ) : null}
    </section>
  );
}
