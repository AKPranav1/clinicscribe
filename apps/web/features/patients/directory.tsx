"use client";
import { useState } from "react";
import {
  ArrowUpRight,
  Plus,
  Search,
  Users,
  Mic,
  FileCheck2,
  ArrowRight,
} from "lucide-react";
import { languages, type Patient } from "@clinicscribe/contracts";
import { formatDate } from "../../lib/api";

export function Directory({
  patients,
  onOpen,
  onAdd,
  onTrySample,
}: {
  patients: Patient[];
  onOpen: (patient: Patient) => void;
  onAdd: () => void;
  onTrySample: () => void;
}) {
  const [query, setQuery] = useState("");
  const filtered = patients.filter((p) =>
    `${p.name} ${p.id}`.toLowerCase().includes(query.toLowerCase()),
  );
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
          <Plus size={18} /> Add patient
        </button>
      </div>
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
              Patient directory <span className="count">{patients.length}</span>
            </h2>
            <span className="muted small">Clinical records</span>
          </div>
          <div className="search-box">
            <Search size={18} />
            <input
              aria-label="Search patients"
              placeholder="Search by patient name or ID"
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
            {!filtered.length ? (
              <div className="empty-inline">
                No patients match this search. Try another name or add a
                patient.
              </div>
            ) : null}
          </div>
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
