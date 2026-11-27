"use client";
import { AlertTriangle, History } from "lucide-react";
import type { Visit } from "@clinicscribe/contracts";
import { formatDate } from "../../lib/api";

/**
 * Context from earlier approved visits, shown while the doctor reviews the
 * current draft. Superseded originals are hidden in favour of their
 * amendments, and recorded allergies are surfaced first.
 */
export function PreviousVisits({
  visits,
  excludeVisitId,
}: {
  visits: Visit[];
  excludeVisitId?: string;
}) {
  const current = visits
    .filter(
      (v) =>
        v.id !== excludeVisitId &&
        !visits.some((x) => x.amendsVisitId === v.id),
    )
    .sort((a, b) => b.approvedAt.localeCompare(a.approvedAt));
  if (!current.length) return null;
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
