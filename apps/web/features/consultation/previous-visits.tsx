"use client";
import { AlertTriangle, CornerDownRight, History } from "lucide-react";
import {
  carryFields,
  currentVisits,
  fieldLabels,
  lastRecorded,
  type CarryField,
  type Visit,
} from "@clinicscribe/contracts";
import { formatDate } from "../../lib/api";

/**
 * Context from earlier approved visits, shown while the doctor reviews the
 * current draft. Superseded originals are hidden in favour of their
 * amendments, and recorded allergies are surfaced first.
 */
export function PreviousVisits({
  visits,
  excludeVisitId,
  currentValues,
  onCarryField,
  onCarryMedications,
}: {
  visits: Visit[];
  excludeVisitId?: string;
  /** This draft's values, to offer only what differs. */
  currentValues?: Partial<Record<CarryField, string | null>>;
  onCarryField?: (field: CarryField, value: string) => void;
  onCarryMedications?: (visit: Visit) => void;
}) {
  const current = currentVisits(visits, excludeVisitId);
  if (!current.length) return null;
  const carry = onCarryField
    ? carryFields
        .map((field) => ({ field, last: lastRecorded(current, field) }))
        .filter(
          ({ field, last }) =>
            last && last.value.trim() !== (currentValues?.[field] ?? "").trim(),
        )
    : [];
  const lastPrescribed = current.find((v) =>
    v.medications.some((m) => m.category === "doctor-prescribed"),
  );
  const allergies = current.filter((v) => v.fields.allergies.value?.trim());
  return (
    <details className="previous-visits" open>
      <summary>
        <History size={16} />
        Previous visits ({current.length})
      </summary>
      {allergies.length ? (
        <p className="previous-allergies">
          <AlertTriangle size={15} />
          <span>
            Recorded allergies:{" "}
            {allergies
              .map(
                (v) =>
                  `${v.fields.allergies.value} (${formatDate(v.approvedAt)})`,
              )
              .join("; ")}
          </span>
        </p>
      ) : null}
      {carry.length || (onCarryMedications && lastPrescribed) ? (
        <div className="carry-forward">
          <strong>Carry forward</strong>
          {carry.map(({ field, last }) => (
            <button
              key={field}
              type="button"
              className="text-button"
              onClick={() => onCarryField!(field, last!.value)}
            >
              <CornerDownRight size={13} />
              {fieldLabels[field]}: <span dir="auto">{last!.value}</span>
            </button>
          ))}
          {onCarryMedications && lastPrescribed ? (
            <button
              type="button"
              className="text-button"
              onClick={() => onCarryMedications(lastPrescribed)}
            >
              <CornerDownRight size={13} />
              Medicines prescribed on {formatDate(
                lastPrescribed.approvedAt,
              )}{" "}
              (as patient-reported)
            </button>
          ) : null}
          <small>Carried values count as your entries; confirm them.</small>
        </div>
      ) : null}
      <ol>
        {current.slice(0, 3).map((v) => {
          const meds = v.medications
            .map((m) => m.name.value)
            .filter(Boolean)
            .join(", ");
          return (
            <li key={v.id}>
              <strong>{formatDate(v.approvedAt)}</strong>
              <span dir="auto">
                {v.fields.complaint.value ?? "No complaint recorded"}
              </span>
              {v.fields.assessment.value ? (
                <small dir="auto">
                  Assessment: {v.fields.assessment.value}
                </small>
              ) : null}
              {meds ? <small dir="auto">Medications: {meds}</small> : null}
              {v.fields.followUp.value ? (
                <small dir="auto">Follow-up: {v.fields.followUp.value}</small>
              ) : null}
            </li>
          );
        })}
      </ol>
      {current.length > 3 ? (
        <p className="small muted">
          Older visits are listed in the patient history.
        </p>
      ) : null}
    </details>
  );
}
