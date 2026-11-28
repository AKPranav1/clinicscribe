"use client";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Mic, Save, Info } from "lucide-react";
import {
  approvalBlockers,
  canApprove,
  describeBlockers,
  confirmationsOf,
  editField,
  invalidateForTranscriptChange,
  fieldLabels,
  mergeTranscript,
  type Capabilities,
  type Draft,
  type FieldKey,
  type Visit,
  type CorrectionProposal,
  carriedMedications,
  carryField,
} from "@clinicscribe/contracts";
import { api, ApiError, post, socketUrl } from "../../lib/api";
import { captureAudio, type CaptureSession } from "../../lib/audio/capture";
import { Modal } from "../../components/modal";
import { ConsultationForm } from "./consultation-form";
import { TranscriptPanel } from "./transcript-panel";
import { PreviousVisits } from "./previous-visits";
import { speakFeedback } from "../../lib/feedback";
import { forgetLocal, keepLocally, restorable } from "../../lib/offline";

export function ConsultationWorkspace({
  initial,
  capabilities,
  visits = [],
  onApproved,
  onNotify,
  onUnsavedChange,
}: {
  initial: Draft;
  capabilities: Capabilities;
  visits?: Visit[];
  onApproved: (v: Visit) => void;
  onNotify: (message: string, error?: boolean) => void;
  onUnsavedChange: (value: boolean) => void;
}) {
  const [spoken, setSpoken] = useState(false);
  const [draft, setDraft] = useState(initial),
    [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false),
    [recording, setRecording] = useState(false),
    [paused, setPaused] = useState(false),
    [connecting, setConnecting] = useState(false),
    [seconds, setSeconds] = useState(0),
    [level, setLevel] = useState(0),
    [replays, setReplays] = useState<string[]>([]);
  const [evidence, setEvidence] = useState<FieldKey | null>(null),
    [correction, setCorrection] = useState(false),
    [correctField, setCorrectField] = useState<FieldKey>("followUp"),
    [replacement, setReplacement] = useState(""),
    [proposal, setProposal] = useState(false),
    [correctionRecording, setCorrectionRecording] = useState(false),
    [instruction, setInstruction] = useState(""),
    [proposed, setProposed] = useState<CorrectionProposal | null>(null),
    [spokenError, setSpokenError] = useState(""),
    [interpreting, setInterpreting] = useState(false),
    [offerFallback, setOfferFallback] = useState(false),
    [attention, setAttention] = useState({
      fields: [] as string[],
      medications: [] as string[],
      nonce: 0,
    });
  const raiseAttention = (fields: string[], medications: string[]) =>
    setAttention((a) => ({ fields, medications, nonce: a.nonce + 1 }));
  const latest = useRef(initial),
    capture = useRef<CaptureSession | null>(null),
    abort = useRef<AbortController | null>(null),
    urls = useRef<string[]>([]),
    correctionCapture = useRef<CaptureSession | null>(null),
    correctionAbort = useRef<AbortController | null>(null);
  const [online, setOnline] = useState(
      () => typeof navigator === "undefined" || navigator.onLine,
    ),
    [restore, setRestore] = useState(() => restorable(initial));
  const [saveState, setSaveState] = useState<"idle" | "saving" | "error">(
    "idle",
  );
  // Counts local edits so a save can tell whether newer edits arrived while
  // it was in flight; queue serialises saves so revisions never race.
  const localVersion = useRef(0),
    queue = useRef<Promise<unknown>>(Promise.resolve()),
    pending = useRef(0),
    busyRef = useRef(false),
    dirtyRef = useRef(false);
  const change = (next: Draft) => {
    keepLocally(next);
    latest.current = next;
    localVersion.current++;
    dirtyRef.current = true;
    setDraft(next);
    setDirty(true);
    onUnsavedChange(true);
  };
  const acceptSaved = (next: Draft) => {
    forgetLocal(next.id);
    latest.current = next;
    dirtyRef.current = false;
    setSaveState("idle");
    setDraft(next);
    setDirty(false);
    onUnsavedChange(false);
    return next;
  };
  useEffect(
    () => () => {
      abort.current?.abort();
      capture.current?.dispose();
      correctionAbort.current?.abort();
      correctionCapture.current?.dispose();
      urls.current.forEach((url) => URL.revokeObjectURL(url));
    },
    [],
  );
  useEffect(() => {
    if (!recording || paused) return;
    const timer = setInterval(() => setSeconds((v) => v + 1), 1000);
    return () => clearInterval(timer);
  }, [recording, paused]);
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirty || recording || connecting) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty, recording, connecting]);
  const sendSave = async () => {
    const d = latest.current,
      version = localVersion.current;
    const saved = await api<Draft>(`/drafts/${d.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        revision: d.revision,
        patch: {
          fields: d.fields,
          medications: d.medications,
          transcript: d.transcript,
          captureGaps: d.captureGaps,
          gapResolution: d.gapResolution,
          gapsAcknowledged: d.gapsAcknowledged,
          reviewComplete: d.reviewComplete,
          unknownsAcknowledged: d.unknownsAcknowledged,
          confirmations: confirmationsOf(d),
        },
      }),
    });
    if (localVersion.current === version) return acceptSaved(saved);
    // Newer edits (such as live transcript segments) arrived during the save:
    // keep them locally on top of the new revision; the next save sends them.
    latest.current = { ...latest.current, revision: saved.revision };
    setDraft(latest.current);
    return saved;
  };
  const persist = (): Promise<Draft> => {
    pending.current++;
    const next = queue.current.catch(() => {}).then(sendSave);
    queue.current = next;
    return next.finally(() => {
      pending.current--;
    });
  };
  const autosave = () => {
    if (busyRef.current || pending.current || !navigator.onLine) return;
    setSaveState("saving");
    persist()
      .then(() => setSaveState("idle"))
      .catch(() => setSaveState("error"));
  };
  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);
  // Connection: pause autosave offline, save as soon as it returns.
  useEffect(() => {
    const up = () => {
      setOnline(true);
      if (dirtyRef.current) autosave();
    };
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
    // autosave reads refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Edits: save a few seconds after the doctor stops typing.
  useEffect(() => {
    if (!dirty || busy || connecting || recording) return;
    const timer = setTimeout(autosave, 4000);
    return () => clearTimeout(timer);
    // autosave reads refs; re-arm only when the draft or activity changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, dirty, busy, connecting, recording]);
  // Live capture: persist the transcript regularly so a crash loses little.
  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => {
      if (dirtyRef.current) autosave();
    }, 20000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording]);
  const perform = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch (error) {
      onNotify(
        error instanceof Error
          ? error.message
          : "Could not complete this action",
        true,
      );
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    void perform(async () => {
      await persist();
      onNotify("Draft saved. Your changes are available when you return.");
    });
  const generate = (useFallback = false) =>
    void perform(async () => {
      const saved = await persist();
      let result: Draft;
      try {
        result = await post<Draft>(`/consultations/${saved.id}/extract`, {
          revision: saved.revision,
          ...(useFallback ? { useFallback: true } : {}),
        });
      } catch (error) {
        // A provider failure: let the doctor choose the backup model.
        if (
          capabilities.fallback &&
          !useFallback &&
          error instanceof ApiError &&
          error.status >= 500
        )
          setOfferFallback(true);
        throw error;
      }
      setOfferFallback(false);
      acceptSaved(result);
      if (spoken)
        speakFeedback(
          "draft",
          result.language === "auto" ? "en-IN" : result.language,
        );
      onNotify("Your draft is ready. Please review the highlighted details.");
    });
  const submit = () =>
    void perform(async () => {
      const saved = await persist();
      if (!canApprove(saved)) {
        const b = approvalBlockers(saved);
        raiseAttention([...b.evidence, ...b.fields], b.medications);
        onNotify(
          `Draft saved. Before approval: ${describeBlockers(b, saved.medications).join(". ")}.`,
          true,
        );
        return;
      }
      let visit: Visit;
      try {
        visit = await post<Visit>(`/drafts/${saved.id}/submit`, {
          revision: saved.revision,
          idempotencyKey: `approve-${saved.id}`,
        });
      } catch (error) {
        if (error instanceof ApiError)
          raiseAttention(
            error.details.fields ?? [],
            error.details.medications ?? [],
          );
        throw error;
      }
      urls.current.forEach((url) => URL.revokeObjectURL(url));
      urls.current = [];
      setReplays([]);
      dirtyRef.current = false;
      setDirty(false);
      if (spoken)
        speakFeedback(
          "saved",
          saved.language === "auto" ? "en-IN" : saved.language,
        );
      onApproved(visit);
    });
  const addGap = (message: string) => {
    const d = latest.current;
    if (!d.captureGaps.includes(message))
      change({
        ...d,
        captureGaps: [...d.captureGaps, message],
        gapsAcknowledged: false,
        reviewComplete: false,
      });
  };
  const startRecording = async () => {
    setConnecting(true);
    abort.current = new AbortController();
    try {
      const { ticket } = await post<{ ticket: string }>(
        `/consultations/${draft.id}/ticket`,
      );
      const url = socketUrl(
        `/consultations/${draft.id}/stream?ticket=${encodeURIComponent(ticket)}`,
      );
      const offset = latest.current.transcript.length,
        session = crypto.randomUUID();
      capture.current = await captureAudio(
        url,
        {
          onSegment: (s) =>
            change(
              invalidateForTranscriptChange({
                ...latest.current,
                transcript: mergeTranscript(latest.current.transcript, {
                  ...s,
                  id: `${session}-${s.id}`,
                  sequence: offset + s.sequence,
                }),
              }),
            ),
          onGap: addGap,
          onLevel: setLevel,
          onStopped: () => {
            setRecording(false);
            setPaused(false);
            setConnecting(false);
          },
          onReplay: (blob) => {
            const url = URL.createObjectURL(blob);
            urls.current.push(url);
            setReplays((v) => [...v, url]);
          },
        },
        abort.current.signal,
      );
      setRecording(true);
    } catch (error) {
      onNotify(
        error instanceof Error
          ? error.message
          : "Microphone unavailable. Check your browser permissions.",
        true,
      );
    } finally {
      setConnecting(false);
    }
  };
  const togglePause = async () => {
    const session = capture.current;
    if (!session) return;
    try {
      if (paused) {
        await session.resume();
        setPaused(false);
      } else {
        await session.pause();
        setPaused(true);
        if (dirtyRef.current) autosave();
      }
    } catch {
      onNotify(
        "Could not change the microphone state. Finish and resume recording.",
        true,
      );
    }
  };
  const stopRecording = async () => {
    setConnecting(true);
    try {
      await capture.current?.finish();
      capture.current = null;
      setRecording(false);
      await persist();
      onNotify(
        "Recording stopped. Review the transcript before preparing the form.",
      );
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : "Recording could not be saved",
        true,
      );
    } finally {
      setConnecting(false);
      setRecording(false);
      setPaused(false);
    }
  };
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
    const d = latest.current;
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
    setCorrection(false);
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
    <>
      {draft.amendsVisitId ? (
        <div className="amendment-note">
          <Info size={15} />
          <span>
            Amending an approved record. The original stays unchanged. Reason:{" "}
            <em>{draft.amendmentReason}</em>
          </span>
        </div>
      ) : null}
      {restore ? (
        <div className="inline-warning restore-banner" role="alert">
          <span>
            Unsaved edits from{" "}
            {new Date(restore.savedAt).toLocaleTimeString("en-IN", {
              hour: "numeric",
              minute: "2-digit",
            })}{" "}
            were found in this tab.
          </span>
          <button
            className="secondary"
            onClick={() => {
              change(restore.draft);
              setRestore(null);
            }}
          >
            Restore them
          </button>
          <button
            className="text-button"
            onClick={() => {
              forgetLocal(restore.draft.id);
              setRestore(null);
            }}
          >
            Discard
          </button>
        </div>
      ) : null}
      <div className="workspace-note">
        <span>
          <Info size={15} />
          Your conversation is the source. Your approval makes the record.
        </span>
        <span className={dirty ? "unsaved-label" : "saved-label"}>
          <Save size={14} />
          {!online
            ? "Offline. Edits are kept in this tab and save when you reconnect."
            : !dirty
              ? "Draft saved"
              : saveState === "saving"
                ? "Saving…"
                : saveState === "error"
                  ? "Autosave failed. Use Save draft to retry."
                  : "Unsaved changes"}
        </span>
      </div>
      <label className="checkbox-row spoken-toggle">
        <input
          type="checkbox"
          checked={spoken}
          disabled={recording || connecting}
          onChange={(e) => {
            setSpoken(e.target.checked);
            if (
              e.target.checked &&
              !speakFeedback(
                "ready",
                draft.language === "auto" ? "en-IN" : draft.language,
              )
            )
              onNotify(
                "A spoken voice is not available for this language on this device. Updates will still appear as text.",
              );
          }}
        />
        Spoken updates after the consultation
      </label>
      <PreviousVisits
        visits={visits}
        currentValues={{
          pastHistory: draft.fields.pastHistory.value,
          allergies: draft.fields.allergies.value,
        }}
        onCarryField={(field, value) =>
          change({
            ...latest.current,
            fields: carryField(latest.current.fields, field, value),
            reviewComplete: false,
          })
        }
        onCarryMedications={(visit) => {
          const known = new Set(
            latest.current.medications.map((m) => m.name.value?.toLowerCase()),
          );
          const added = carriedMedications(visit).filter(
            (m) => !known.has(m.name.value?.toLowerCase()),
          );
          change({
            ...latest.current,
            medications: [...latest.current.medications, ...added],
            reviewComplete: false,
          });
          onNotify(
            added.length
              ? `Added ${added.length} earlier medicine${added.length > 1 ? "s" : ""} as patient-reported. Check whether the patient still takes them.`
              : "Those medicines are already listed.",
          );
        }}
      />
      <div className="consultation-grid">
        <TranscriptPanel
          draft={draft}
          onChange={change}
          onRecord={() => void startRecording()}
          onPause={() => void togglePause()}
          onFinish={() => void stopRecording()}
          onGenerate={() => generate()}
          fallback={
            offerFallback && capabilities.fallback
              ? {
                  label: capabilities.fallback,
                  onTry: () => generate(true),
                }
              : undefined
          }
          onCancel={() => {
            abort.current?.abort();
            capture.current?.dispose();
            setConnecting(false);
            setRecording(false);
          }}
          recording={recording}
          paused={paused}
          connecting={connecting}
          busy={busy}
          speech={capabilities.speech}
          seconds={seconds}
          level={level}
          replays={replays}
        />
        <ConsultationForm
          draft={draft}
          onChange={change}
          onSave={save}
          onSubmit={submit}
          onEvidence={setEvidence}
          onCorrection={() => {
            setCorrection(true);
            setProposal(false);
          }}
          busy={busy || connecting}
          recording={recording}
          attention={attention}
          priorAllergies={visits
            .filter((v) => !visits.some((x) => x.amendsVisitId === v.id))
            .map((v) => v.fields.allergies.value ?? "")
            .filter(Boolean)}
        />
      </div>
      {evidence ? (
        <Modal
          title={`Source: ${fieldLabels[evidence]}`}
          onClose={() => setEvidence(null)}
        >
          {draft.fields[evidence].evidence.map((ref, i) => (
            <blockquote key={i} dir="auto">
              {ref.quote}
              <footer>
                Transcript segment{" "}
                {draft.transcript.findIndex((s) => s.id === ref.segmentId) + 1}
              </footer>
            </blockquote>
          ))}
          <p className="small muted">
            Source links help you check the draft. They do not establish
            clinical correctness.
          </p>
        </Modal>
      ) : null}
      {correction ? (
        <Modal
          title="Correct a field by voice"
          onClose={() => {
            correctionAbort.current?.abort();
            correctionCapture.current?.dispose();
            setCorrectionRecording(false);
            setCorrection(false);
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
                  <button
                    className="primary"
                    onClick={() => applySpoken(proposed)}
                  >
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
            Choose a field, then speak or enter its replacement text. You’ll
            preview the change before applying it.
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
            <button className="secondary" onClick={() => setCorrection(false)}>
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
                  ...latest.current,
                  fields: {
                    ...latest.current.fields,
                    [correctField]: editField(
                      latest.current.fields[correctField],
                      replacement,
                    ),
                  },
                  reviewComplete: false,
                });
                setCorrection(false);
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
      ) : null}
    </>
  );
}
