"use client";
import { useEffect, useState } from "react";
import type { AuditEvent } from "@clinicscribe/contracts";
import { api } from "../../lib/api";

const labels: Record<AuditEvent["action"], string> = {
  "view-draft": "Opened draft",
  "view-visit": "Opened record",
  approve: "Approved",
  amend: "Started amendment",
  "export-fhir": "Exported FHIR",
  "export-patient": "Exported patient records",
  handout: "Wrote handout",
};

/** The clinic's most recent record accesses, newest first. */
export function AccessLog() {
  const [events, setEvents] = useState<AuditEvent[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    api<AuditEvent[]>("/audit?limit=20", { signal: controller.signal })
      .then(setEvents)
      .catch(() => setEvents([]));
    return () => controller.abort();
  }, []);
  return (
    <>
      <h3>Access log</h3>
      <p className="small muted">
        Append-only. Every opened, approved, amended or exported record is
        listed.
      </p>
      {events === null ? (
        <p className="small muted">Loading…</p>
      ) : events.length ? (
        <ol className="access-log">
          {events.map((e, i) => (
            <li key={`${e.at}-${i}`}>
              <time>
                {new Date(e.at).toLocaleString("en-IN", {
                  day: "numeric",
                  month: "short",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </time>
              <span>
                {labels[e.action]} ·{" "}
                {e.targetId.replace(/^patient:/, "patient ")}
              </span>
              <small>{e.doctorId}</small>
            </li>
          ))}
        </ol>
      ) : (
        <p className="small muted">No record access yet.</p>
      )}
    </>
  );
}
