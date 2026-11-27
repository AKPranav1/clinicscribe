import { CheckCircle2, FileText } from "lucide-react";
import {
  fieldKeys,
  fieldLabels,
  medicationKeys,
  type Visit,
} from "@clinicscribe/contracts";
import { formatDate } from "../../lib/api";
export function VisitView({ visit }: { visit: Visit }) {
  return (
    <section className="approved-visit">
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
    </section>
  );
}
