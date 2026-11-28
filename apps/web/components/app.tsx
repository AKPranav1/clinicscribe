"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  FileText,
  FlaskConical,
  HeartPulse,
  Languages,
  LogOut,
  Mic,
  Plus,
  Settings2,
  ShieldCheck,
  Users,
  X,
  AlertCircle,
} from "lucide-react";
import {
  languages,
  type Capabilities,
  type DoctorContext,
  type Draft,
  type Patient,
  type StartInput,
  type Visit,
} from "@clinicscribe/contracts";
import { API_URL, api, formatDate, navigateQuery, post } from "../lib/api";
import { forgetAllLocal } from "../lib/offline";
import { AccessLog } from "../features/patients/access-log";
import { Modal } from "./modal";
import { Directory } from "../features/patients/directory";
import { StartDialog } from "../features/consultation/start-dialog";
import { ConsultationWorkspace } from "../features/consultation/workspace";
import { VisitView } from "../features/patients/visit-view";

export default function ClinicApp() {
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null),
    [session, setSession] = useState<DoctorContext | null>(null),
    [loading, setLoading] = useState(true),
    [patients, setPatients] = useState<Patient[]>([]),
    [patient, setPatient] = useState<Patient | null>(null),
    [visits, setVisits] = useState<Visit[]>([]),
    [drafts, setDrafts] = useState<Draft[]>([]),
    [draft, setDraft] = useState<Draft | null>(null),
    [visit, setVisit] = useState<Visit | null>(null),
    [unsaved, setUnsaved] = useState(false);
  const [start, setStart] = useState(false),
    [add, setAdd] = useState(false),
    [settings, setSettings] = useState(false),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState<{ message: string; error: boolean } | null>(
      null,
    ),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState("");
  const notify = (message: string, error = false) =>
    setNotice({ message, error });
  const refreshPatient = async (p: Patient) => {
    const [history, pending] = await Promise.all([
      api<Visit[]>(`/patients/${p.id}/visits`),
      api<Draft[]>(`/patients/${p.id}/drafts`),
    ]);
    setPatient(p);
    setVisits(history);
    setDrafts(pending);
  };
  useEffect(() => {
    let active = true;
    void Promise.all([
      api<Capabilities>("/capabilities"),
      api<DoctorContext>("/auth/me").catch(() => null),
    ])
      .then(async ([caps, ctx]) => {
        if (!active) return;
        setCapabilities(caps);
        if (!ctx) return;
        setSession(ctx);
        const list = await api<Patient[]>("/patients");
        if (!active) return;
        setPatients(list);
        const params = new URLSearchParams(window.location.search),
          p = list.find((p) => p.id === params.get("patient"));
        if (!p) return;
        const [history, pending, loadedDraft, loadedVisit] = await Promise.all([
          api<Visit[]>(`/patients/${p.id}/visits`),
          api<Draft[]>(`/patients/${p.id}/drafts`),
          params.get("draft")
            ? api<Draft>(`/drafts/${params.get("draft")}`)
            : null,
          params.get("visit")
            ? api<Visit>(`/visits/${params.get("visit")}`)
            : null,
        ]);
        if (!active) return;
        if (
          (loadedDraft && loadedDraft.patientId !== p.id) ||
          (loadedVisit && loadedVisit.patientId !== p.id)
        )
          throw new Error(
            "This consultation belongs to a different patient. Open it from that patient’s history.",
          );
        setPatient(p);
        setVisits(history);
        setDrafts(pending);
        setDraft(loadedDraft);
        setVisit(loadedVisit);
      })
      .catch((error) => {
        if (active) setNotice({ message: error.message, error: true });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []); // Initial session restoration; subsequent navigation is explicit.
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "Could not complete this action",
        true,
      );
    } finally {
      setBusy(false);
    }
  };
  const openPatient = (p: Patient) =>
    void run(async () => {
      if (
        unsaved &&
        !window.confirm(
          "Leave this consultation? Unsaved changes will be lost.",
        )
      )
        return;
      setUnsaved(false);
      setDraft(null);
      setVisit(null);
      await refreshPatient(p);
      navigateQuery({ patient: p.id });
    });
  const goDirectory = () => {
    if (
      unsaved &&
      !window.confirm("Leave this consultation? Unsaved changes will be lost.")
    )
      return;
    setUnsaved(false);
    setPatient(null);
    setDraft(null);
    setVisit(null);
    navigateQuery({});
  };
  const openDraft = (d: Draft, fromCreation = false) => {
    if (draft?.id === d.id) return;
    if (
      unsaved &&
      !window.confirm("Leave this consultation? Unsaved changes will be lost.")
    )
      return;
    setUnsaved(false);
    if (fromCreation) {
      setDraft(d);
      setVisit(null);
      navigateQuery({ patient: d.patientId, draft: d.id });
      return;
    }
    void run(async () => {
      const current = await api<Draft>(`/drafts/${d.id}`);
      if (current.patientId !== patient?.id)
        throw new Error("This draft belongs to another patient.");
      setDraft(current);
      setVisit(null);
      navigateQuery({ patient: current.patientId, draft: current.id });
    });
  };
  const openVisit = (v: Visit, bypass = false) => {
    if (
      !bypass &&
      unsaved &&
      !window.confirm("Leave this consultation? Unsaved changes will be lost.")
    )
      return;
    setUnsaved(false);
    setVisit(v);
    setDraft(null);
    navigateQuery({ patient: v.patientId, visit: v.id });
  };
  /** Opens a patient's draft or approved visit from the directory. */
  const openRecord = (patientId: string, kind: "draft" | "visit", id: string) =>
    void run(async () => {
      const p = patients.find((x) => x.id === patientId);
      if (!p) return;
      await refreshPatient(p);
      if (kind === "visit") {
        openVisit(await api<Visit>(`/visits/${id}`), true);
        return;
      }
      const current = await api<Draft>(`/drafts/${id}`);
      setUnsaved(false);
      setDraft(current);
      setVisit(null);
      navigateQuery({ patient: patientId, draft: id });
    });
  const amendVisit = (v: Visit, reason: string) =>
    void run(async () => {
      const d = await post<Draft>(`/visits/${v.id}/amend`, { reason });
      openDraft(d, true);
      if (patient) await refreshPatient(patient);
      notify(
        "Amendment draft opened from the approved record. Review and approve it to add the amended version.",
      );
    });
  const startConsultation = (input: StartInput) =>
    void run(async () => {
      let d = await post<Draft>("/consultations", input);
      if (input.sourceMode === "sample")
        d = await post<Draft>(`/consultations/${d.id}/sample`, {
          revision: d.revision,
          language: input.language,
        });
      setStart(false);
      openDraft(d, true);
      if (patient) await refreshPatient(patient);
      notify(
        input.sourceMode === "sample"
          ? "Sample consultation loaded. Prepare the form to explore autofill."
          : "Consultation ready. You can capture the conversation or enter notes.",
      );
    });
  if (loading)
    return (
      <main className="loading-screen">
        <div className="brand-mark">
          <Activity />
        </div>
        <h1>ClinicScribe</h1>
        <p>Opening your workspace…</p>
      </main>
    );
  if (!session)
    return (
      <main className="login-page">
        <div className="login-story">
          <div className="brand">
            <span className="brand-mark">
              <Activity size={26} />
            </span>
            <span>ClinicScribe</span>
          </div>
          <div>
            <span className="login-icon">
              <Mic size={36} />
            </span>
            <h1>
              Be present.
              <br />
              We’ll take the notes.
            </h1>
            <p>
              A consultation workspace that turns spoken conversations into
              records you review and approve.
            </p>
            <div className="login-points">
              <span>
                <Languages size={20} />
                Built for India’s languages
              </span>
              <span>
                <ShieldCheck size={20} />
                Your review. Your final word.
              </span>
            </div>
          </div>
          <small>Designed around the doctor’s working day.</small>
        </div>
        <section className="login-form">
          <span className="small muted">Your clinical workspace</span>
          <h2>Welcome to ClinicScribe</h2>
          <p className="muted">
            More time listening. Less time entering notes.
          </p>
          {notice ? (
            <div role="alert" className="inline-warning">
              {notice.message}
            </div>
          ) : null}
          {capabilities?.mode === "demo" ? (
            <>
              <div className="demo-entry-note">
                <FlaskConical size={23} />
                <div>
                  <strong>Explore the working prototype</strong>
                  <p>
                    This workspace contains fictional patients and example
                    consultations.
                  </p>
                </div>
              </div>
              <button
                className="primary wide"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    setSession(await post<DoctorContext>("/auth/demo"));
                    setPatients(await api<Patient[]>("/patients"));
                    setNotice(null);
                  })
                }
              >
                Enter demo workspace <ArrowRight size={17} />
              </button>
              <p className="small muted">
                No account or microphone required for the sample flow.
              </p>
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  setSession(
                    await post<DoctorContext>("/auth/login", {
                      email,
                      password,
                    }),
                  );
                  setPatients(await api<Patient[]>("/patients"));
                  setPassword("");
                  setNotice(null);
                });
              }}
            >
              <label>
                Work email
                <input
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label>
                Password
                <input
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <button className="primary wide" disabled={busy}>
                Sign in
              </button>
            </form>
          )}
          <div className="login-footer">
            <HeartPulse size={18} />
            Documentation support, with the doctor in control.
          </div>
        </section>
      </main>
    );
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <aside className="sidebar">
        <Link
          href="/"
          className="brand"
          onClick={(e) => {
            e.preventDefault();
            goDirectory();
          }}
        >
          <span className="brand-mark">
            <Activity size={24} />
          </span>
          <span>
            ClinicScribe<small>Consultation workspace</small>
          </span>
        </Link>
        <div className="clinic-name">
          <span className="clinic-avatar">
            <HeartPulse size={21} />
          </span>
          <div>
            <strong>
              {session.mode === "demo" ? "Banyan Family Clinic" : "Your clinic"}
            </strong>
            <small>
              {session.mode === "demo"
                ? "Fictional demonstration"
                : "Doctor workspace"}
            </small>
          </div>
        </div>
        <nav aria-label="Main navigation">
          <button
            className={!settings ? "nav-item active" : "nav-item"}
            onClick={goDirectory}
          >
            <Users size={19} />
            Patients
            <ChevronRight size={16} />
          </button>
          <button
            className={settings ? "nav-item active" : "nav-item"}
            onClick={() => setSettings(true)}
          >
            <Settings2 size={19} />
            Service status
          </button>
        </nav>
        <div className="sidebar-note">
          <ShieldCheck size={19} />
          <p>
            You review every note.
            <br />
            You approve every record.
          </p>
        </div>
        <div className="doctor-profile">
          <span className="avatar">Dr</span>
          <div>
            <strong>
              {session.mode === "demo" ? "Demo doctor" : "Doctor"}
            </strong>
            <small>
              {session.mode === "demo" ? "Fictional-data session" : "Signed in"}
            </small>
          </div>
          <button
            className="icon-button"
            aria-label="Sign out"
            onClick={() =>
              void run(async () => {
                if (
                  unsaved &&
                  !window.confirm(
                    "Sign out? Unsaved consultation changes will be lost.",
                  )
                )
                  return;
                setUnsaved(false);
                forgetAllLocal();
                await post("/auth/logout");
                setSession(null);
                setPatient(null);
                setDraft(null);
                setVisit(null);
                navigateQuery({});
              })
            }
          >
            <LogOut size={17} />
          </button>
        </div>
      </aside>
      <div className="main-column">
        <header className="topbar">
          <div className="breadcrumbs">
            <span>Workspace</span>
            <ChevronRight size={14} />
            <span>{patient ? patient.name : "Patients"}</span>
            {draft ? (
              <>
                <ChevronRight size={14} />
                <strong>
                  {draft.amendsVisitId ? "Amendment" : "New consultation"}
                </strong>
              </>
            ) : null}
            {visit ? (
              <>
                <ChevronRight size={14} />
                <strong>Visit record</strong>
              </>
            ) : null}
          </div>
          <span className="workspace-badge">
            {session.mode === "demo" ? (
              <FlaskConical size={14} />
            ) : (
              <ShieldCheck size={14} />
            )}{" "}
            {session.mode === "demo"
              ? "Fictional-data demo"
              : "Clinic workspace"}
          </span>
        </header>
        <main id="main-content">
          {notice ? (
            <div
              className={`notice ${notice.error ? "error" : ""}`}
              role="status"
            >
              <span>
                {notice.error ? (
                  <AlertCircle size={18} />
                ) : (
                  <CheckCircle2 size={18} />
                )}
              </span>
              <p>{notice.message}</p>
              <button
                className="icon-button"
                aria-label="Dismiss message"
                onClick={() => setNotice(null)}
              >
                <X size={16} />
              </button>
            </div>
          ) : (
            <div role="status" className="sr-only" />
          )}
          {!patient ? (
            <Directory
              patients={patients}
              onOpen={openPatient}
              onOpenHit={(hit) =>
                openRecord(hit.patientId, "visit", hit.visitId)
              }
              onOpenDraft={(patientId, id) =>
                openRecord(patientId, "draft", id)
              }
              onOpenVisit={(patientId, id) =>
                openRecord(patientId, "visit", id)
              }
              onAdd={() => setAdd(true)}
              onTrySample={() =>
                void run(async () => {
                  const p = patients[0];
                  if (!p) {
                    setAdd(true);
                    return;
                  }
                  await refreshPatient(p);
                  setDraft(null);
                  setVisit(null);
                  setStart(true);
                  navigateQuery({ patient: p.id });
                })
              }
            />
          ) : (
            <div className="patient-workspace">
              <div className="patient-heading">
                <button className="back-button" onClick={goDirectory}>
                  <ArrowLeft size={17} />
                  Patients
                </button>
                <div className="patient-heading-main">
                  <span className="avatar large">{patient.initials}</span>
                  <div>
                    <h1>{patient.name}</h1>
                    <div className="patient-details">
                      <span>{patient.age} years</span>
                      <span>{patient.sex}</span>
                      <span>
                        {languages.find((l) => l[0] === patient.language)?.[1]}
                      </span>
                      <span className="patient-id">
                        ID {patient.id.slice(-8).toUpperCase()}
                      </span>
                    </div>
                  </div>
                  <a
                    className="secondary button-link export-records"
                    href={`${API_URL}/patients/${patient.id}/export`}
                    download
                    title="All approved records for this patient, with FHIR bundles. The export is recorded in the access log."
                  >
                    Export records
                  </a>
                  {!draft ? (
                    <button className="primary" onClick={() => setStart(true)}>
                      <Plus size={16} />
                      New consultation
                    </button>
                  ) : (
                    <span className="badge">In progress</span>
                  )}
                </div>
              </div>
              <div className="patient-layout">
                <aside className="history-rail">
                  <div className="section-heading">
                    <h2>Patient history</h2>
                    <span className="count">{visits.length}</span>
                  </div>
                  {drafts.length ? (
                    <div className="draft-list">
                      <h3>Draft consultations</h3>
                      {drafts.map((d) => (
                        <button
                          key={d.id}
                          data-testid={`history-draft-${d.id}`}
                          className={
                            draft?.id === d.id
                              ? "history-entry selected"
                              : "history-entry"
                          }
                          onClick={() => openDraft(d)}
                        >
                          <FileText size={16} />
                          <span>
                            <strong>
                              {d.amendsVisitId
                                ? "Unsubmitted amendment"
                                : "Unsubmitted draft"}
                            </strong>
                            <small>{formatDate(d.createdAt)}</small>
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                  <div className="history-list">
                    {visits.map((v) => (
                      <button
                        key={v.id}
                        className={
                          visit?.id === v.id
                            ? "history-entry selected"
                            : "history-entry"
                        }
                        onClick={() => openVisit(v)}
                      >
                        <span className="timeline-dot" />
                        <span>
                          <strong>{formatDate(v.approvedAt)}</strong>
                          <small>
                            {v.fields.complaint.value ?? "Consultation"}
                          </small>
                          <span className="history-status">
                            <CheckCircle2 size={11} />
                            {visits.some((x) => x.amendsVisitId === v.id)
                              ? "Approved · amended later"
                              : v.amendsVisitId
                                ? "Approved amendment"
                                : "Approved"}
                          </span>
                        </span>
                      </button>
                    ))}
                    {!visits.length ? (
                      <p className="small muted">
                        No previous visits. Start a consultation to create this
                        patient’s first record.
                      </p>
                    ) : null}
                  </div>
                  <div className="history-bottom">
                    <ShieldCheck size={15} />
                    <span>Approved visits stay unchanged.</span>
                  </div>
                </aside>
                <div className="consultation-content">
                  {draft && capabilities ? (
                    <ConsultationWorkspace
                      key={draft.id}
                      initial={draft}
                      capabilities={capabilities}
                      visits={visits}
                      onNotify={notify}
                      onApproved={(v) => {
                        openVisit(v, true);
                        notify("Consultation submitted successfully.");
                        void refreshPatient(patient);
                      }}
                      onUnsavedChange={setUnsaved}
                    />
                  ) : visit ? (
                    <VisitView
                      key={visit.id}
                      visit={visit}
                      visits={visits}
                      patient={patient}
                      busy={busy}
                      handouts={Boolean(capabilities?.handouts)}
                      onAmend={(reason) => amendVisit(visit, reason)}
                      onOpenVisit={(v) => openVisit(v)}
                    />
                  ) : (
                    <section className="patient-overview">
                      <span className="overview-illustration">
                        <ClipboardList size={44} />
                      </span>
                      <h2>Every visit adds to the story.</h2>
                      <p>
                        Start a consultation to capture the conversation,
                        prepare your notes, and add an approved record to{" "}
                        {patient.name.split(" ")[0]}’s history.
                      </p>
                      <button
                        className="primary"
                        onClick={() => setStart(true)}
                      >
                        <Mic size={17} />
                        Start a consultation
                      </button>
                      {visits[0] ? (
                        <button
                          className="text-button"
                          onClick={() => openVisit(visits[0])}
                        >
                          View latest approved visit <ArrowRight size={15} />
                        </button>
                      ) : null}
                    </section>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
        <footer className="app-footer">
          <span>ClinicScribe</span>
          <span>Built for conversations. Reviewed by doctors.</span>
        </footer>
      </div>
      {start && patient && capabilities ? (
        <StartDialog
          patient={patient}
          capabilities={capabilities}
          busy={busy}
          onClose={() => setStart(false)}
          onStart={startConsultation}
        />
      ) : null}
      {add ? (
        <Modal title="Add a patient" onClose={() => setAdd(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              void run(async () => {
                const p = await post<Patient>("/patients", {
                  name: String(form.get("name")),
                  age: Number(form.get("age")),
                  sex: String(form.get("sex")),
                  language: String(form.get("language")),
                });
                setPatients(await api<Patient[]>("/patients"));
                setAdd(false);
                await refreshPatient(p);
                navigateQuery({ patient: p.id });
                notify("Patient profile created.");
              });
            }}
          >
            <p className="small muted">
              Use fictional details in this prototype.
            </p>
            <label>
              Patient name
              <input name="name" required minLength={2} maxLength={100} />
            </label>
            <div className="form-columns">
              <label>
                Age
                <input name="age" type="number" min={0} max={125} required />
              </label>
              <label>
                Sex
                <select name="sex">
                  <option>Female</option>
                  <option>Male</option>
                  <option>Other</option>
                  <option>Not specified</option>
                </select>
              </label>
            </div>
            <label>
              Preferred language
              <select name="language" defaultValue="en-IN">
                {languages
                  .filter((l) => l[0] !== "auto")
                  .map((l) => (
                    <option key={l[0]} value={l[0]}>
                      {l[1]}
                    </option>
                  ))}
              </select>
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="secondary"
                onClick={() => setAdd(false)}
              >
                Cancel
              </button>
              <button className="primary" disabled={busy}>
                Create patient
              </button>
            </div>
          </form>
        </Modal>
      ) : null}
      {settings && capabilities ? (
        <Modal title="Service status" onClose={() => setSettings(false)}>
          <p className="muted">
            The sample workflow works without provider credentials. Live
            services use server-side configuration.
          </p>
          <div className="service-row">
            <span>
              <Mic size={20} />
              Live transcription
            </span>
            <strong className={capabilities.speech ? "text-teal" : "muted"}>
              {capabilities.speech ? "Configured" : "Not configured"}
            </strong>
          </div>
          <div className="service-row">
            <span>
              <FileText size={20} />
              AI form extraction
            </span>
            <strong className={capabilities.extraction ? "text-teal" : "muted"}>
              {capabilities.extraction
                ? capabilities.extractionProvider === "ollama"
                  ? "Local Ollama"
                  : capabilities.extractionProvider === "openai"
                    ? "OpenAI configured"
                    : "Gemini configured"
                : "Sample only"}
            </strong>
          </div>
          <div className="service-row">
            <span>
              <ShieldCheck size={20} />
              Record storage
            </span>
            <strong>
              {capabilities.mode === "demo"
                ? "Local demo file"
                : "Supabase clinic storage"}
            </strong>
          </div>
          <h3>Language coverage</h3>
          <p className="small muted">
            22 Indian languages and English are listed from the speech provider.
            No live language has been clinically validated in this build. Sample
            transcripts are available in English, Hindi, Tamil, and Kannada.
          </p>
          <div className="language-chips">
            {languages
              .filter((l) => l[0] !== "auto")
              .map((l) => (
                <span key={l[0]}>{l[1]}</span>
              ))}
          </div>
          {session ? <AccessLog /> : null}
        </Modal>
      ) : null}
    </div>
  );
}
