"use client";
import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Plus,
  Search,
  Users,
  Mic,
  FileCheck2,
  ArrowRight,
} from "lucide-react";
import {
  languages,
  type Patient,
  type VisitSearchHit,
} from "@clinicscribe/contracts";
import { api, formatDate } from "../../lib/api";
import { Today } from "./today";
import { useT } from "../../lib/i18n";

export function Directory({
  patients,
  onOpen,
  onAdd,
  onTrySample,
  onOpenHit,
  onOpenDraft,
  onOpenVisit,
}: {
  patients: Patient[];
  onOpen: (patient: Patient) => void;
  onOpenHit: (hit: VisitSearchHit) => void;
  onOpenDraft: (patientId: string, draftId: string) => void;
  onOpenVisit: (patientId: string, visitId: string) => void;
  onAdd: () => void;
  onTrySample: () => void;
}) {
  const [query, setQuery] = useState("");
  const t = useT();
  const filtered = patients.filter((p) =>
    `${p.name} ${p.id}`.toLowerCase().includes(query.toLowerCase()),
  );
  const [hits, setHits] = useState<VisitSearchHit[]>([]);
  useEffect(() => {
    const term = query.trim();
    if (term.length < 3) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api<VisitSearchHit[]>(`/search?q=${encodeURIComponent(term)}`, {
        signal: controller.signal,
      })
        .then(setHits)
        .catch(() => {});
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);
  const visitHits = query.trim().length >= 3 ? hits : [];
  return (
    <div className="directory">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Patient workspace</p>
          <h1>
            More conversation.
            <br />
            Less documentation.
          </h1>
          <p className="muted">
            Your patients and their stories, all in one place.
          </p>
        </div>
        <button className="primary" onClick={onAdd}>
          <Plus size={18} /> {t("Add patient")}
        </button>
      </div>
      <Today onOpenDraft={onOpenDraft} onOpenVisit={onOpenVisit} />
      <div className="overview-strip">
        <div>
          <span className="metric-icon">
            <Users size={20} />
          </span>
          <div>
            <strong>{patients.length}</strong>
            <span>Patients in your clinic</span>
          </div>
        </div>
        <div>
          <span className="metric-icon">
            <Mic size={20} />
          </span>
          <div>
            <strong>Voice first</strong>
            <span>Speak in your patient’s language</span>
          </div>
        </div>
        <div>
          <span className="metric-icon">
            <FileCheck2 size={20} />
          </span>
          <div>
            <strong>You’re in control</strong>
            <span>Every record needs your approval</span>
          </div>
        </div>
      </div>
      <div className="directory-grid">
        <section className="patient-table-panel">
          <div className="section-heading">
            <h2>
              {t("Patient directory")}{" "}
              <span className="count">{patients.length}</span>
            </h2>
            <span className="muted small">Clinical records</span>
          </div>
          <div className="search-box">
            <Search size={18} />
            <input
              aria-label="Search patients"
              placeholder={t("Search by name, ID, symptom or medicine")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="table-header">
            <span>Patient</span>
            <span>Preferred language</span>
            <span>Last visit</span>
            <span />
          </div>
          <div className="patient-list">
            {filtered.map((p) => (
              <button
                className="patient-row"
                key={p.id}
                onClick={() => onOpen(p)}
                aria-label={`Open ${p.name}`}
              >
                <span className="patient-name-cell">
                  <span className="avatar">{p.initials}</span>
                  <span>
                    <strong>{p.name}</strong>
                    <small>
                      {p.age} years · {p.sex}
                    </small>
                  </span>
                </span>
                <span className="language-cell">
                  {languages.find((l) => l[0] === p.language)?.[1] ??
                    p.language}
                </span>
                <span className="date-cell">{formatDate(p.lastVisit)}</span>
                <ArrowUpRight size={18} />
              </button>
            ))}
            {!filtered.length && !visitHits.length ? (
              <div className="empty-inline">
                No patients or visits match this search. Try another name,
                symptom or medicine, or add a patient.
              </div>
            ) : null}
          </div>
          {visitHits.length ? (
            <div className="visit-hits">
              <h3>{t("In visit records")}</h3>
              {visitHits.map((h) => (
                <button
                  key={h.visitId}
                  className="visit-hit"
                  onClick={() => onOpenHit(h)}
                >
                  <strong>{h.patientName}</strong>
                  <small>
                    {formatDate(h.approvedAt)} · {h.where}
                  </small>
                  <span dir="auto">{h.snippet}</span>
                </button>
              ))}
            </div>
          ) : null}
        </section>
        <aside className="getting-started">
          <span className="feature-icon">
            <Mic size={26} />
          </span>
          <h2>
            A conversation becomes
            <br />a clinical record.
          </h2>
          <p>
            Listen to a sample consultation, see the form fill itself, and make
            it yours before saving.
          </p>
          <ol>
            <li>Capture the conversation</li>
            <li>Review the suggested notes</li>
            <li>Approve the patient record</li>
          </ol>
          <button className="light-button" onClick={onTrySample}>
            Try a sample <ArrowRight size={17} />
          </button>
          <small>Fictional patient. No microphone needed.</small>
        </aside>
      </div>
    </div>
  );
}
