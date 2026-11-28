"use client";
import { useState } from "react";
import {
  Mic,
  FlaskConical,
  FileText,
  ShieldCheck,
  Users,
  NotebookPen,
} from "lucide-react";
import {
  languages,
  type Capabilities,
  type Patient,
  type StartInput,
} from "@clinicscribe/contracts";
import { fixtureLanguages } from "@clinicscribe/contracts/fixtures";
import { Modal } from "../../components/modal";
import { useT } from "../../lib/i18n";

export function StartDialog({
  patient,
  capabilities,
  onClose,
  onStart,
  busy,
}: {
  patient: Patient;
  capabilities: Capabilities;
  onClose: () => void;
  onStart: (input: StartInput) => void;
  busy: boolean;
}) {
  const t = useT();
  const [consent, setConsent] = useState(false),
    [mode, setMode] = useState<StartInput["sourceMode"]>(
      capabilities.extraction ? "conversation" : "sample",
    );
  const textMode =
    mode === "manual" || mode === "conversation" || mode === "dictation";
  const [language, setLanguage] = useState("en-IN"),
    [noteLanguage, setNoteLanguage] = useState("en-IN");
  const sampleAvailable = fixtureLanguages.includes(language);
  return (
    <Modal title={t("New consultation")} onClose={onClose}>
      <p className="muted">
        Start a new visit for <strong>{patient.name}</strong>.
      </p>
      <div className="mode-options">
        <button
          className={
            mode === "conversation" ? "mode-option selected" : "mode-option"
          }
          onClick={() => setMode("conversation")}
        >
          <Users size={20} />
          <span>
            <strong>{t("Hands-free conversation")}</strong>
            <small>
              {t(
                "Wispr Flow types both voices; speakers are identified for you",
              )}
            </small>
          </span>
        </button>
        <button
          className={
            mode === "dictation" ? "mode-option selected" : "mode-option"
          }
          onClick={() => setMode("dictation")}
        >
          <NotebookPen size={20} />
          <span>
            <strong>{t("Dictate your note")}</strong>
            <small>{t("Speak your own summary through Wispr Flow")}</small>
          </span>
        </button>
        <button
          className={mode === "sample" ? "mode-option selected" : "mode-option"}
          onClick={() => {
            setMode("sample");
            if (!fixtureLanguages.includes(language)) setLanguage("en-IN");
            setNoteLanguage("en-IN");
          }}
        >
          <FlaskConical size={20} />
          <span>
            <strong>{t("Sample consultation")}</strong>
            <small>{t("Explore a fictional conversation")}</small>
          </span>
        </button>
        <button
          className={mode === "live" ? "mode-option selected" : "mode-option"}
          disabled={!capabilities.speech}
          onClick={() => setMode("live")}
        >
          <Mic size={20} />
          <span>
            <strong>{t("Live microphone")}</strong>
            <small>
              {capabilities.speech
                ? "Record a consented consultation"
                : "Speech service not configured"}
            </small>
          </span>
        </button>
        <button
          className={mode === "manual" ? "mode-option selected" : "mode-option"}
          onClick={() => setMode("manual")}
        >
          <FileText size={20} />
          <span>
            <strong>{t("Paste a transcript")}</strong>
            <small>{t("From another app or a typed record")}</small>
          </span>
        </button>
      </div>
      <div className="form-columns">
        <label>
          Conversation language
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
          >
            {languages
              .filter(
                (l) => mode !== "sample" || fixtureLanguages.includes(l[0]),
              )
              .map((l) => (
                <option key={l[0]} value={l[0]}>
                  {l[1]} {l[0] !== "auto" ? ` / ${l[2]}` : ""}
                </option>
              ))}
          </select>
        </label>
        <label>
          Record language
          <select
            value={noteLanguage}
            onChange={(e) => setNoteLanguage(e.target.value)}
          >
            {languages
              .filter(
                (l) =>
                  l[0] !== "auto" && (mode !== "sample" || l[0] === "en-IN"),
              )
              .map((l) => (
                <option key={l[0]} value={l[0]}>
                  {l[1]}
                </option>
              ))}
          </select>
        </label>
      </div>
      <p className="small muted">
        All 22 scheduled Indian languages and English are listed for the
        configured speech provider. Samples cover four languages. Live accuracy
        has not yet been clinically validated.
      </p>
      <div className="consent-note">
        <ShieldCheck size={22} />
        <div>
          <strong>Permission before recording</strong>
          <p>
            {mode === "sample"
              ? "This sample uses fictional speech and patient details. No microphone is accessed."
              : textMode
                ? "ClinicScribe records no audio. Wispr Flow turns speech into text under its own privacy policy; the text is sent to the AI service when you prepare the form."
                : "Live audio is processed by the configured speech service; text is sent to the AI service when you prepare the form. Audio replay stays in this browser until submission, discard, or closing the page. Provider retention depends on their policy."}
          </p>
        </div>
      </div>
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
        />
        The patient has agreed to recording and processing.
      </label>
      <div className="modal-actions">
        <button className="secondary" onClick={onClose} disabled={busy}>
          {t("Cancel")}
        </button>
        <button
          className="primary"
          disabled={!consent || busy || (mode === "sample" && !sampleAvailable)}
          onClick={() =>
            onStart({
              patientId: patient.id,
              consent,
              language,
              noteLanguage,
              sourceMode: mode,
            })
          }
        >
          {busy
            ? "Starting…"
            : mode === "sample"
              ? t("Start sample consultation")
              : mode === "live"
                ? t("Start recording")
                : mode === "conversation"
                  ? t("Start hands-free capture")
                  : mode === "dictation"
                    ? t("Start dictating")
                    : t("Open consultation form")}
        </button>
      </div>
    </Modal>
  );
}
