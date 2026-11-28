"use client";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Mic } from "lucide-react";
import {
  editField,
  fieldLabels,
  type Capabilities,
  type CorrectionProposal,
  type Draft,
  type FieldKey,
} from "@clinicscribe/contracts";
import { post, socketUrl } from "../../lib/api";
import { captureAudio, type CaptureSession } from "../../lib/audio/capture";
import { Modal } from "../../components/modal";

/**
 * Correcting a field by voice: say what to change (interpreted by the AI,
 * previewed before it applies), or replace a field directly, dictated
 * through Wispr Flow or the configured speech service.
 */
export function CorrectionDialog({
  draft,
  latest,
  change,
  persist,
  capabilities,
  onNotify,
  onClose,
}: {
  draft: Draft;
  /** The newest local draft, including edits not yet rendered. */
  latest: () => Draft;
  change: (d: Draft) => void;
  persist: () => Promise<Draft>;
  capabilities: Capabilities;
  onNotify: (message: string, error?: boolean) => void;
  onClose: () => void;
}) {
  const [correctField, setCorrectField] = useState<FieldKey>("followUp"),
    [replacement, setReplacement] = useState(""),
    [proposal, setProposal] = useState(false),
    [correctionRecording, setCorrectionRecording] = useState(false),
    [instruction, setInstruction] = useState(""),
    [proposed, setProposed] = useState<CorrectionProposal | null>(null),
    [spokenError, setSpokenError] = useState(""),
    [interpreting, setInterpreting] = useState(false);
  const correctionCapture = useRef<CaptureSession | null>(null),
    correctionAbort = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      correctionAbort.current?.abort();
      correctionCapture.current?.dispose();
    },
    [],
  );
  const interpret = async () => {
    setInterpreting(true);
    setSpokenError("");
    setProposed(null);
    try {
      const saved = await persist();
      setProposed(
        await post<CorrectionProposal>(
          `/drafts/${saved.id}/interpret-correction`,
          { revision: saved.revision, instruction },
        ),
      );
    } catch (error) {
      setSpokenError(
        error instanceof Error ? error.message : "Could not understand that.",
      );
    } finally {
      setInterpreting(false);
    }
  };
  const applySpoken = (p: CorrectionProposal) => {
    const d = latest();
    change(
      p.kind === "field"
        ? {
            ...d,
            fields: {
              ...d.fields,
              [p.field]: editField(d.fields[p.field], p.after ?? ""),
            },
            reviewComplete: false,
          }
        : {
            ...d,
            medications: d.medications.map((m) =>
              m.id === p.medicationId
                ? {
                    ...m,
                    [p.medicationField]: editField(
                      m[p.medicationField],
                      p.after ?? "",
                    ),
                    confirmed: false,
                  }
                : m,
            ),
            reviewComplete: false,
          },
    );
    onClose();
    setProposed(null);
    setInstruction("");
    onNotify(
      "Correction applied to the draft. Save and confirm the updated field.",
    );
  };
  const spokenTarget = (p: CorrectionProposal) =>
    p.kind === "field"
      ? fieldLabels[p.field]
      : `Medication ${draft.medications.findIndex((m) => m.id === p.medicationId) + 1} · ${p.medicationField}`;
  const recordCorrection = async () => {
    correctionAbort.current = new AbortController();
    setCorrectionRecording(true);
    setProposal(false);
    let text = "";
    try {
      const { ticket } = await post<{ ticket: string }>(
        `/consultations/${draft.id}/ticket`,
        { purpose: "correction" },
      );
      correctionCapture.current = await captureAudio(
        socketUrl(
          `/consultations/${draft.id}/stream?ticket=${encodeURIComponent(ticket)}`,
        ),
        {
          onSegment: (s) => {
            if (s.final) {
              text += `${text ? " " : ""}${s.text}`;
              setReplacement(text);
            }
          },
          onGap: (m) => onNotify(m, true),
          onLevel: () => {},
          onReplay: () => {},
        },
        correctionAbort.current.signal,
      );
    } catch (error) {
      setCorrectionRecording(false);
      onNotify(
        error instanceof Error
          ? error.message
          : "Correction microphone unavailable",
        true,
      );
    }
  };
  return (
    <Modal
      title="Correct a field by voice"
      onClose={() => {
        correctionAbort.current?.abort();
        correctionCapture.current?.dispose();
        setCorrectionRecording(false);
        onClose();
      }}
    >
      {capabilities.corrections ? (
        <div className="spoken-correction">
          <label>
            Say what to change
            <textarea
              rows={3}
              dir="auto"
              autoFocus
              value={instruction}
              onChange={(e) => {
                setInstruction(e.target.value);
                setProposed(null);
                setSpokenError("");
              }}
              placeholder="Dictate with Wispr Flow, for example: “Follow-up in ten days, not seven” or “Paracetamol dose is 500 mg”."
            />
          </label>
          {spokenError ? (
            <p className="field-error" role="alert">
              {spokenError}
            </p>
          ) : null}
          {proposed ? (
            <div className="correction-preview">
              <small>{spokenTarget(proposed)} · current</small>
              <p>{proposed.before ?? "Not mentioned"}</p>
              <small>Proposed</small>
              <p>{proposed.after ?? "Cleared"}</p>
              {proposed.note ? <small>{proposed.note}</small> : null}
            </div>
          ) : null}
          <div className="modal-actions">
            {proposed ? (
              <button className="primary" onClick={() => applySpoken(proposed)}>
                <CheckCircle2 size={16} />
                Apply correction
              </button>
            ) : (
              <button
                className="primary"
                disabled={instruction.trim().length < 3 || interpreting}
                onClick={() => void interpret()}
              >
                {interpreting ? "Understanding…" : "Preview change"}
              </button>
            )}
          </div>
          <p className="small muted">Or replace a field directly below.</p>
        </div>
      ) : null}
      <p className="muted">
        Choose a field, then speak or enter its replacement text. You’ll preview
        the change before applying it.
      </p>
      <label>
        Field
        <select
          value={correctField}
          onChange={(e) => {
            setCorrectField(e.target.value as FieldKey);
            setProposal(false);
          }}
        >
          {Object.entries(fieldLabels).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Replacement text
        <textarea
          rows={4}
          value={replacement}
          onChange={(e) => {
            setReplacement(e.target.value);
            setProposal(false);
          }}
          placeholder="Dictate the new field value here, including through Wispr Flow."
        />
      </label>
      <div className="correction-actions">
        {correctionRecording ? (
          <button
            className="secondary"
            onClick={() =>
              void correctionCapture.current
                ?.finish()
                .then(() => setCorrectionRecording(false))
            }
          >
            Finish correction
          </button>
        ) : (
          <button
            className="secondary"
            disabled={!capabilities.speech}
            onClick={() => void recordCorrection()}
          >
            <Mic size={16} />
            Record replacement
          </button>
        )}
        <span className="small muted">
          {capabilities.speech
            ? "Speak only the replacement value."
            : "Microphone transcription needs a configured speech service. Wispr Flow can dictate into the text box."}
        </span>
      </div>
      {proposal ? (
        <div className="correction-preview">
          <small>Current value</small>
          <p>{draft.fields[correctField].value ?? "Not mentioned"}</p>
          <small>Proposed replacement</small>
          <p>{replacement}</p>
        </div>
      ) : null}
      <div className="modal-actions">
        <button className="secondary" onClick={() => onClose()}>
          Cancel
        </button>
        <button
          className="primary"
          disabled={!replacement.trim() || correctionRecording}
          onClick={() => {
            if (!proposal) {
              setProposal(true);
              return;
            }
            change({
              ...latest(),
              fields: {
                ...latest().fields,
                [correctField]: editField(
                  latest().fields[correctField],
                  replacement,
                ),
              },
              reviewComplete: false,
            });
            onClose();
            onNotify(
              "Correction applied to the draft. Save and confirm the updated field.",
            );
          }}
        >
          {proposal ? (
            <>
              <CheckCircle2 size={16} />
              Apply correction
            </>
          ) : (
            "Preview correction"
          )}
        </button>
      </div>
    </Modal>
  );
}
