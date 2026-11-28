"use client";
import {
  Check,
  FileText,
  Link2,
  Plus,
  Trash2,
  Mic,
  ArrowRight,
  ShieldCheck,
  AlertTriangle,
} from "lucide-react";
import { useEffect } from "react";
import {
  allergyWarnings,
  approvalBlockers,
  blankField,
  describeAllergyWarning,
  canApprove,
  closeReviewReasons,
  describeBlockers,
  editField,
  fieldKeys,
  fieldLabels,
  medicationKeys,
  readDuration,
  readFrequency,
  vitalsWarnings,
  type Draft,
  type FieldKey,
  type Medication,
} from "@clinicscribe/contracts";
import { useT } from "../../lib/i18n";

export function ConsultationForm({
  draft,
  onChange,
  onSave,
  onSubmit,
  onEvidence,
  onCorrection,
  busy,
  recording,
  attention,
  priorAllergies = [],
}: {
  draft: Draft;
  onChange: (d: Draft) => void;
  onSave: () => void;
  onSubmit: () => void;
  onEvidence: (field: FieldKey) => void;
  onCorrection: () => void;
  busy: boolean;
  recording: boolean;
  attention: { fields: string[]; medications: string[]; nonce: number };
  /** Allergies recorded at earlier approved visits. */
  priorAllergies?: string[];
}) {
  const t = useT();
  const reviewReasons = Object.fromEntries(
    fieldKeys.map((k) => [
      k,
      closeReviewReasons(draft.fields[k], draft.transcript),
    ]),
  ) as Record<FieldKey, string[]>;
  const checkFirst = fieldKeys.filter((k) => reviewReasons[k].length);
  const allergyChecks = new Map(
    allergyWarnings(
      [draft.fields.allergies.value ?? "", ...priorAllergies],
      draft.medications,
    ).map((w) => [w.medicationId, w]),
  );
  const blockers = approvalBlockers(draft),
    remaining = describeBlockers(blockers, draft.medications),
    blockedFields = new Set([...blockers.evidence, ...blockers.fields]),
    blockedMeds = new Set(blockers.medications),
    flagged = (key: string) =>
      attention.fields.includes(key) && blockedFields.has(key as FieldKey),
    flaggedMed = (id: string) =>
      attention.medications.includes(id) && blockedMeds.has(id);
  const focusFirst = (fields: string[], meds: string[]) => {
    const key = fieldKeys.find(
      (k) => fields.includes(k) && blockedFields.has(k),
    );
    const target = key
      ? document.getElementById(`field-${key}`)
      : draft.medications.find(
            (m) => meds.includes(m.id) && blockedMeds.has(m.id),
          )
        ? document.querySelector<HTMLElement>(
            `[data-medication="${meds.find((id) => blockedMeds.has(id))}"] input`,
          )
        : null;
    target?.scrollIntoView({ block: "center", behavior: "smooth" });
    target?.focus({ preventScroll: true });
  };
  const confirmField = (key: FieldKey) =>
    onChange({
      ...draft,
      fields: {
        ...draft.fields,
        [key]: { ...draft.fields[key], review: "confirmed", flags: [] },
      },
    });
  /** Focuses the next item needing review after `after`, wrapping around. */
  const focusNext = (after?: FieldKey, skip?: FieldKey) => {
    const start = after ? fieldKeys.indexOf(after) + 1 : 0;
    const ordered = [...fieldKeys.slice(start), ...fieldKeys.slice(0, start)];
    const key = ordered.find((k) => k !== skip && blockedFields.has(k));
    if (key) return focusFirst([key], []);
    if (blockers.medications.length)
      return focusFirst([], blockers.medications);
    const check = document.querySelector<HTMLElement>(".review-checks input");
    check?.scrollIntoView({ block: "center", behavior: "smooth" });
    check?.focus({ preventScroll: true });
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const id = (e.target as HTMLElement).id ?? "";
    const current = id.startsWith("field-")
      ? (id.slice(6) as FieldKey)
      : undefined;
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && current) {
      e.preventDefault();
      confirmField(current);
      focusNext(current, current);
    } else if (e.altKey && e.key.toLowerCase() === "n") {
      e.preventDefault();
      focusNext(current);
    }
  };
  useEffect(() => {
    if (attention.nonce) focusFirst(attention.fields, attention.medications);
    // Focus only when the workspace raises a new attention request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attention.nonce]);
  const change = (key: FieldKey, value: string) =>
    onChange({
      ...draft,
      fields: { ...draft.fields, [key]: editField(draft.fields[key], value) },
      reviewComplete: false,
    });
  const updateMedication = (
    id: string,
    key: (typeof medicationKeys)[number],
    value: string,
  ) =>
    onChange({
      ...draft,
      reviewComplete: false,
      medications: draft.medications.map((m) =>
        m.id === id
          ? { ...m, [key]: editField(m[key], value), confirmed: false }
          : m,
      ),
    });
  const confirmMedication = (id: string, confirmed: boolean) =>
    onChange({
      ...draft,
      medications: draft.medications.map((m) =>
        m.id === id
          ? {
              ...m,
              confirmed,
              ...Object.fromEntries(
                medicationKeys.map((k) => [
                  k,
                  {
                    ...m[k],
                    review: confirmed ? "confirmed" : "pending",
                    flags: confirmed ? [] : m[k].flags,
                  },
                ]),
              ),
            }
          : m,
      ),
    });
  return (
    <section className="form-panel" onKeyDown={onKeyDown}>
      <header className="panel-heading">
        <div>
          <span className="panel-icon">
            <FileText size={19} />
          </span>
          <h2>{t("Consultation form")}</h2>
        </div>
        <span className="badge amber">Draft</span>
      </header>
      <div className="form-intro">
        <strong>Draft — awaiting doctor review</strong>
        <p>
          Check each field against the conversation. Nothing is final until you
          approve.
        </p>
        {checkFirst.length ? (
          <p className="check-first-summary">
            Check first: {checkFirst.map((k) => fieldLabels[k]).join(", ")}
          </p>
        ) : null}
      </div>
      <fieldset className="clinical-fields" disabled={busy || recording}>
        {fieldKeys.map((key) => {
          const f = draft.fields[key];
          return (
            <div
              className={`clinical-field ${f.review === "confirmed" ? "reviewed" : ""} ${flagged(key) ? "needs-attention" : ""}`}
              key={key}
            >
              <div className="field-heading">
                <label htmlFor={`field-${key}`}>
                  {t(fieldLabels[key])}
                  {reviewReasons[key].length ? (
                    <span
                      className="check-first"
                      title={reviewReasons[key].join("; ")}
                    >
                      Check first: {reviewReasons[key].join(", ")}
                    </span>
                  ) : null}
                </label>
                <div>
                  {f.evidence.length ? (
                    <button
                      type="button"
                      className="text-button source-button"
                      aria-label={`View source for ${t(fieldLabels[key])}`}
                      onClick={() => onEvidence(key)}
                    >
                      <Link2 size={13} />
                      Source
                    </button>
                  ) : null}
                  <button
                    type="button"
                    aria-label={`Confirm ${fieldLabels[key]}`}
                    className={
                      f.review === "confirmed"
                        ? "confirm-field confirmed"
                        : "confirm-field"
                    }
                    onClick={() => confirmField(key)}
                  >
                    <Check size={14} />
                    <span>
                      {f.review === "confirmed" ? "Checked" : "Confirm"}
                    </span>
                  </button>
                </div>
              </div>
              <textarea
                id={`field-${key}`}
                rows={key === "history" ? 3 : 2}
                placeholder="Not mentioned"
                dir="auto"
                value={f.value ?? ""}
                onChange={(e) => change(key, e.target.value)}
              />
              {f.flags.length ? (
                <span className="field-warning">{f.flags.join(" · ")}</span>
              ) : null}
              {key === "vitals"
                ? vitalsWarnings(f.value).map((w) => (
                    <span className="field-warning" key={w}>
                      {w}
                    </span>
                  ))
                : null}
              {blockers.evidence.includes(key) ? (
                <span className="field-warning">
                  Its source quote is no longer in the transcript. Correct or
                  re-enter this value.
                </span>
              ) : null}
              {f.origin === "doctor" && f.value ? (
                <small className="field-origin">Edited by doctor</small>
              ) : null}
            </div>
          );
        })}
        <div className="medications-heading">
          <h3>Medications</h3>
          <button
            type="button"
            className="text-button"
            onClick={() => {
              const med = {
                id: crypto.randomUUID(),
                category: "unclear",
                confirmed: false,
                ...Object.fromEntries(
                  medicationKeys.map((k) => [k, blankField(k)]),
                ),
              } as Medication;
              onChange({
                ...draft,
                medications: [...draft.medications, med],
                reviewComplete: false,
              });
            }}
          >
            <Plus size={15} />
            Add medication
          </button>
        </div>
        {draft.medications.length ? (
          draft.medications.map((m, i) => (
            <div
              className={`medication ${flaggedMed(m.id) ? "needs-attention" : ""}`}
              key={m.id}
              data-medication={m.id}
            >
              <div className="medication-title">
                <strong>Medication {i + 1}</strong>
                <button
                  className="icon-button"
                  type="button"
                  aria-label={`Remove medication ${i + 1}`}
                  onClick={() =>
                    onChange({
                      ...draft,
                      medications: draft.medications.filter(
                        (v) => v.id !== m.id,
                      ),
                      reviewComplete: false,
                    })
                  }
                >
                  <Trash2 size={16} />
                </button>
              </div>
              {allergyChecks.has(m.id) && m.category !== "historical" ? (
                <p className="allergy-warning" role="alert">
                  <AlertTriangle size={15} />
                  <span>
                    {describeAllergyWarning(allergyChecks.get(m.id)!)}
                  </span>
                </p>
              ) : null}
              <label>
                Medication context
                <select
                  aria-label={`Medication ${i + 1} context`}
                  value={m.category}
                  onChange={(e) =>
                    onChange({
                      ...draft,
                      reviewComplete: false,
                      medications: draft.medications.map((v) =>
                        v.id === m.id
                          ? {
                              ...v,
                              category: e.target
                                .value as Medication["category"],
                              confirmed: false,
                            }
                          : v,
                      ),
                    })
                  }
                >
                  <option value="historical">
                    Patient-reported / historical
                  </option>
                  <option value="doctor-prescribed">
                    Doctor-prescribed this visit
                  </option>
                  <option value="unclear">Context needs review</option>
                </select>
              </label>
              <div className="medication-grid">
                {medicationKeys.map((k) => (
                  <label key={k}>
                    {k[0].toUpperCase() + k.slice(1)}
                    <input
                      aria-label={`Medication ${i + 1} ${k}`}
                      value={m[k].value ?? ""}
                      placeholder="Not mentioned"
                      dir="auto"
                      onChange={(e) =>
                        updateMedication(m.id, k, e.target.value)
                      }
                    />
                    {k === "frequency" && readFrequency(m[k].value) ? (
                      <small className="notation-hint">
                        = {readFrequency(m[k].value)!.code}
                        {readFrequency(m[k].value)!.pattern
                          ? ` (${readFrequency(m[k].value)!.pattern})`
                          : ""}
                      </small>
                    ) : null}
                    {k === "duration" &&
                    readDuration(m[k].value) &&
                    readDuration(m[k].value) !== m[k].value?.trim() ? (
                      <small className="notation-hint">
                        = {readDuration(m[k].value)}
                      </small>
                    ) : null}
                  </label>
                ))}
              </div>
              {medicationKeys.some((k) => m[k].flags.length) ? (
                <p className="field-warning">
                  {medicationKeys.flatMap((k) => m[k].flags).join(" · ")}
                </p>
              ) : null}
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={m.confirmed}
                  onChange={(e) => confirmMedication(m.id, e.target.checked)}
                />
                I have checked this medication, including missing details.
              </label>
            </div>
          ))
        ) : (
          <p className="empty-medication">No medication has been documented.</p>
        )}
        {draft.captureGaps.length ? (
          <div className="gap-review">
            <h3>Recording needs your attention</h3>
            <ul>
              {draft.captureGaps.map((g, i) => (
                <li key={i}>{g}</li>
              ))}
            </ul>
            <label>
              Correction for missing audio
              <textarea
                value={draft.gapResolution ?? ""}
                onChange={(e) =>
                  onChange({
                    ...draft,
                    gapResolution: e.target.value,
                    gapsAcknowledged: false,
                    reviewComplete: false,
                  })
                }
                placeholder="Document what was missed, or explicitly state that it could not be established."
              />
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={draft.gapsAcknowledged}
                onChange={(e) =>
                  onChange({ ...draft, gapsAcknowledged: e.target.checked })
                }
              />
              I have corrected or explicitly documented the missing information.
            </label>
          </div>
        ) : null}
        <button
          type="button"
          className="secondary voice-correction"
          onClick={onCorrection}
        >
          <Mic size={16} />
          Correct a field by voice
        </button>
        <p className="small muted dictation-hint">
          Every field accepts Wispr Flow: click into it and speak. Dictated
          edits count as your own entries.
        </p>
        <div className="review-checks">
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={draft.unknownsAcknowledged}
              onChange={(e) =>
                onChange({ ...draft, unknownsAcknowledged: e.target.checked })
              }
            />
            I acknowledge information marked as not mentioned.
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={draft.reviewComplete}
              onChange={(e) =>
                onChange({ ...draft, reviewComplete: e.target.checked })
              }
            />
            I have reviewed this consultation and its source transcript.
          </label>
        </div>
      </fieldset>
      {remaining.length ? (
        <div className="approval-remaining" aria-live="polite">
          <strong>Before approval</strong>
          <ul>
            {remaining.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <button
            type="button"
            className="text-button"
            onClick={() => focusNext()}
          >
            Go to the next item
          </button>
          <p className="keyboard-hint">
            Keyboard: <kbd>Ctrl</kbd>+<kbd>Enter</kbd> confirms the field you
            are in and moves on. <kbd>Alt</kbd>+<kbd>N</kbd> jumps to the next
            item.
          </p>
        </div>
      ) : null}
      <footer className="approval-footer">
        <span>
          <ShieldCheck size={16} />
          Doctor approval required
        </span>
        <div>
          <button
            className="secondary"
            onClick={onSave}
            disabled={busy || recording}
          >
            {t("Save draft")}
          </button>
          <button
            className="primary"
            onClick={onSubmit}
            disabled={busy || recording || !canApprove(draft)}
          >
            {t("Approve and submit")} <ArrowRight size={16} />
          </button>
        </div>
      </footer>
    </section>
  );
}
