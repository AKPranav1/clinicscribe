"use client";
import { useState } from "react";
import {
  CheckCircle2,
  FilePenLine,
  FileText,
  History,
  Languages,
  Printer,
} from "lucide-react";
import {
  fieldKeys,
  fieldLabels,
  medicationKeys,
  languages,
  readDuration,
  readFrequency,
  type Patient,
  type PatientHandout,
  type Visit,
} from "@clinicscribe/contracts";
import { API_URL, formatDate, post } from "../../lib/api";
import { Modal } from "../../components/modal";
export function VisitView({
  visit,
  visits,
  patient,
  busy,
  handouts,
  onAmend,
  onOpenVisit,
}: {
  visit: Visit;
  visits: Visit[];
  patient: Patient;
  busy: boolean;
  handouts: boolean;
  onAmend: (reason: string) => void;
  onOpenVisit: (v: Visit) => void;
}) {
  const [amending, setAmending] = useState(false),
    [reason, setReason] = useState("");
  const [handoutLanguage, setHandoutLanguage] = useState(
      patient.language && patient.language !== "auto"
        ? patient.language
        : "en-IN",
    ),
    [handout, setHandout] = useState<PatientHandout | null>(null),
    [handoutBusy, setHandoutBusy] = useState(false),
    [handoutError, setHandoutError] = useState("");
  const writeHandout = async () => {
    setHandoutBusy(true);
    setHandoutError("");
    try {
      setHandout(
        await post<PatientHandout>(`/visits/${visit.id}/handout`, {
          language: handoutLanguage,
        }),
      );
    } catch (error) {
      setHandoutError(
        error instanceof Error ? error.message : "Could not write the handout",
      );
    } finally {
      setHandoutBusy(false);
    }
  };
  const printHandout = () => {
    document.body.classList.add("print-handout");
    window.addEventListener(
      "afterprint",
      () => document.body.classList.remove("print-handout"),
      { once: true },
    );
    window.print();
  };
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
        <span>
          Visit {visit.id.slice(0, 8)}
          {visit.model && visit.model !== "manual" ? (
            <small className="visit-model" title="What prepared the draft">
              {" "}
              · Drafted by {visit.model}
            </small>
          ) : null}
        </span>
      </div>
      <dl className="approved-fields">
        {fieldKeys.map((k) => (
          <div key={k}>
            <dt>{fieldLabels[k]}</dt>
            <dd dir="auto">{visit.fields[k].value ?? "Not mentioned"}</dd>
          </div>
        ))}
      </dl>
      {visit.medications.some(
        (m) => m.category === "doctor-prescribed" && m.name.value,
      ) ? (
        <table className="prescription-table">
          <caption>℞ Prescription</caption>
          <thead>
            <tr>
              <th scope="col">Medicine</th>
              <th scope="col">Dose</th>
              <th scope="col">When</th>
              <th scope="col">For</th>
            </tr>
          </thead>
          <tbody>
            {visit.medications
              .filter((m) => m.category === "doctor-prescribed" && m.name.value)
              .map((m) => {
                const f = readFrequency(m.frequency.value);
                return (
                  <tr key={m.id}>
                    <td dir="auto">
                      {m.name.value}
                      {m.route.value ? ` (${m.route.value})` : ""}
                    </td>
                    <td dir="auto">
                      {[m.dose.value, m.unit.value].filter(Boolean).join(" ") ||
                        "—"}
                    </td>
                    <td dir="auto">
                      {f
                        ? `${f.pattern ?? f.code} · ${f.label}`
                        : (m.frequency.value ?? "—")}
                    </td>
                    <td dir="auto">
                      {readDuration(m.duration.value) ??
                        m.duration.value ??
                        "—"}
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      ) : null}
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
        <a
          className="secondary button-link"
          href={`${API_URL}/visits/${visit.id}/fhir`}
          download
          title="FHIR R4 document bundle, shaped like ABDM's OP consultation record. Not validated against ABDM profiles."
        >
          <FileText size={16} />
          Export FHIR (JSON)
        </a>
      </div>
      {handouts && !supersededBy ? (
        <section className="handout" aria-labelledby="handout-title">
          <div className="visit-actions handout-controls">
            <h3 id="handout-title">
              <Languages size={17} /> Patient handout
            </h3>
            <label>
              Language
              <select
                value={handoutLanguage}
                onChange={(e) => {
                  setHandoutLanguage(e.target.value);
                  setHandout(null);
                }}
              >
                {languages
                  .filter((l) => l[0] !== "auto")
                  .map((l) => (
                    <option key={l[0]} value={l[0]}>
                      {l[1]} / {l[2]}
                    </option>
                  ))}
              </select>
            </label>
            <button
              className="secondary"
              disabled={handoutBusy}
              onClick={() => void writeHandout()}
            >
              {handoutBusy
                ? "Writing…"
                : handout
                  ? "Write again"
                  : "Write handout"}
            </button>
            {handout ? (
              <button className="primary" onClick={printHandout}>
                <Printer size={16} />
                Print handout
              </button>
            ) : null}
          </div>
          {handoutError ? (
            <p className="field-error" role="alert">
              {handoutError}
            </p>
          ) : null}
          {handout ? (
            <article
              className="handout-sheet"
              lang={handout.language}
              dir="auto"
            >
              <header>
                <strong>{patient.name}</strong>
                <span>{formatDate(visit.approvedAt)}</span>
              </header>
              <p>{handout.summary}</p>
              {handout.medicines.length ? (
                <ul className="handout-medicines">
                  {handout.medicines.map((m, i) => (
                    <li key={i}>
                      <strong>
                        {m.name}
                        {m.dose ? ` ${m.dose}` : ""}
                      </strong>
                      {m.instructions ? <span>{m.instructions}</span> : null}
                    </li>
                  ))}
                </ul>
              ) : null}
              {handout.allergies ? <p>⚠ {handout.allergies}</p> : null}
              {handout.tests ? <p>{handout.tests}</p> : null}
              {handout.followUp ? (
                <p>
                  <strong>{handout.followUp}</strong>
                </p>
              ) : null}
              <footer className="small muted">
                Written from the record approved by your doctor. Medicine names
                and doses are copied exactly from it. Ask your doctor if
                anything is unclear.
              </footer>
            </article>
          ) : (
            <p className="small muted">
              A short note in the patient&apos;s language, written only from
              this approved record. Medicine names and doses are copied from the
              record, not rewritten. Check it before giving it out.
            </p>
          )}
        </section>
      ) : null}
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
