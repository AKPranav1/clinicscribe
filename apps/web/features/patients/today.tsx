"use client";
import { useEffect, useState } from "react";
import { CalendarCheck, FilePenLine } from "lucide-react";
import type { DaySummary } from "@clinicscribe/contracts";
import { api } from "../../lib/api";
import { useT } from "../../lib/i18n";

const time = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));

/** Today at a glance: drafts still to approve, and visits approved today. */
export function Today({
  onOpenDraft,
  onOpenVisit,
}: {
  onOpenDraft: (patientId: string, draftId: string) => void;
  onOpenVisit: (patientId: string, visitId: string) => void;
}) {
  const [day, setDay] = useState<DaySummary | null>(null);
  const t = useT();
  useEffect(() => {
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    const controller = new AbortController();
    api<DaySummary>(
      `/today?since=${encodeURIComponent(midnight.toISOString())}`,
      { signal: controller.signal },
    )
      .then(setDay)
      .catch(() => {});
    return () => controller.abort();
  }, []);
  if (!day || (!day.drafts.length && !day.approved.length)) return null;
  return (
    <section className="today" aria-labelledby="today-title">
      <h2 id="today-title">{t("Today")}</h2>
      <div className="today-columns">
        <div>
          <h3>
            <FilePenLine size={15} /> {t("Waiting for your approval")} (
            {day.drafts.length})
          </h3>
          {day.drafts.length ? (
            day.drafts.slice(0, 6).map((d) => (
              <button
                key={d.id}
                className="today-item"
                onClick={() => onOpenDraft(d.patientId, d.id)}
              >
                <strong>{d.patientName}</strong>
                <small>
                  {d.amendment ? "Amendment · " : ""}
                  {d.complaint ?? "No complaint yet"} · edited{" "}
                  {time(d.updatedAt)}
                </small>
              </button>
            ))
          ) : (
            <p className="small muted">{t("Nothing waiting.")}</p>
          )}
        </div>
        <div>
          <h3>
            <CalendarCheck size={15} /> {t("Approved today")} (
            {day.approved.length})
          </h3>
          {day.approved.length ? (
            day.approved.slice(0, 6).map((v) => (
              <button
                key={v.id}
                className="today-item"
                onClick={() => onOpenVisit(v.patientId, v.id)}
              >
                <strong>{v.patientName}</strong>
                <small>
                  {v.complaint ?? "No complaint recorded"} ·{" "}
                  {time(v.approvedAt)}
                </small>
              </button>
            ))
          ) : (
            <p className="small muted">{t("None yet.")}</p>
          )}
        </div>
      </div>
    </section>
  );
}
