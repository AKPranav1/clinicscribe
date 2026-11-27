"use client";
import { useState } from "react";
import {
  Mic,
  Pause,
  Play,
  Square,
  FlaskConical,
  MessageSquare,
  AlertCircle,
  FilePenLine,
  Pencil,
} from "lucide-react";
import {
  assignSpeakers,
  editSegmentText,
  invalidateForTranscriptChange,
  type SpeakerBulkAction,
  type Draft,
  type TranscriptSegment,
} from "@clinicscribe/contracts";

export function TranscriptPanel({
  draft,
  onChange,
  onRecord,
  onPause,
  onFinish,
  onGenerate,
  onCancel,
  recording,
  paused,
  connecting,
  busy,
  speech,
  seconds,
  level,
  replays,
}: {
  draft: Draft;
  onChange: (d: Draft) => void;
  onRecord: () => void;
  onPause: () => void;
  onFinish: () => void;
  onGenerate: () => void;
  onCancel: () => void;
  recording: boolean;
  paused: boolean;
  connecting: boolean;
  busy: boolean;
  speech: boolean;
  seconds: number;
  level: number;
  replays: string[];
}) {
  const sample = draft.sourceMode === "sample";
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(
    null,
  );
  const status = connecting
    ? "Connecting microphone"
    : recording && paused
      ? "Paused — microphone off"
      : recording
        ? "Listening to consultation"
        : sample
          ? "Sample consultation"
          : draft.transcript.length
            ? "Transcript ready"
            : "Ready to capture";
  return (
    <section className="transcript-panel">
      <header className="panel-heading">
        <div>
          <span className="panel-icon">
            <MessageSquare size={19} />
          </span>
          <h2>Conversation</h2>
        </div>
        <span className="small muted">Original language</span>
      </header>
      <div
        className={`recording-card ${recording && !paused ? "is-recording" : ""}`}
      >
        <div className="recording-status">
          <span className="recording-symbol">
            {sample ? <FlaskConical size={21} /> : <Mic size={21} />}
          </span>
          <div>
            <strong>{status}</strong>
            <small>
              {sample
                ? "Prewritten example · not live transcription"
                : recording && paused
                  ? "No audio is captured while paused. Resume to continue."
                  : recording
                    ? "Speak naturally. The microphone is active."
                    : "Audio stays temporary. You control the record."}
            </small>
          </div>
          <span className="recording-time">
            {String(Math.floor(seconds / 60)).padStart(2, "0")}:
            {String(seconds % 60).padStart(2, "0")}
          </span>
        </div>
        {recording && !paused ? (
          <meter
            className="audio-meter"
            min={0}
            max={1}
            value={level}
            aria-label="Microphone level"
          />
        ) : null}
        {!sample && draft.sourceMode === "live" ? (
          <div className="recording-controls">
            {connecting ? (
              <button className="secondary" onClick={onCancel}>
                Cancel microphone
              </button>
            ) : null}
            {recording ? (
              <>
                <button className="secondary" onClick={onPause}>
                  {paused ? <Play size={15} /> : <Pause size={15} />}
                  {paused ? "Resume" : "Pause"}
                </button>
                <button className="primary" onClick={onFinish}>
                  <Square size={14} />
                  Finish recording
                </button>
              </>
            ) : (
              <button
                className="primary"
                onClick={onRecord}
                disabled={connecting || busy || !speech}
              >
                <Play size={15} />
                {connecting
                  ? "Connecting…"
                  : draft.transcript.length
                    ? "Resume recording"
                    : "Start microphone"}
              </button>
            )}
          </div>
        ) : null}
      </div>
      {sample ? (
        <div className="sample-caption">
          <FlaskConical size={15} />
          Fictional conversation. The sample form uses prepared example data.
        </div>
      ) : null}
      {draft.sourceMode === "manual" ? (
        <div className="manual-transcript">
          <label htmlFor="manual-transcript">Consultation transcript</label>
          <textarea
            id="manual-transcript"
            rows={12}
            placeholder="Paste the consultation transcript, or use Wispr Flow to dictate here."
            value={draft.transcript.map((s) => s.text).join("\n")}
            onChange={(e) => {
              const segment: TranscriptSegment = {
                id: `manual-${draft.id}`,
                sequence: 0,
                startMs: 0,
                endMs: 0,
                text: e.target.value,
                languageCode: draft.language,
                speakerId: null,
                speakerRole: "unknown",
                final: true,
              };
              onChange(
                invalidateForTranscriptChange({
                  ...draft,
                  transcript: e.target.value ? [segment] : [],
                }),
              );
            }}
          />
        </div>
      ) : (
        <div className="transcript-lines">
          {!sample && draft.transcript.some((s) => s.final) ? (
            <label className="speaker-bulk">
              <span>Label speakers</span>
              <select
                value=""
                aria-label="Label speakers in bulk"
                disabled={recording || connecting || busy}
                onChange={(e) => {
                  if (!e.target.value) return;
                  onChange(
                    invalidateForTranscriptChange({
                      ...draft,
                      transcript: assignSpeakers(
                        draft.transcript,
                        e.target.value as SpeakerBulkAction,
                      ),
                    }),
                  );
                }}
              >
                <option value="">Choose…</option>
                <option value="alternate-doctor-first">
                  Alternate, doctor speaks first
                </option>
                <option value="alternate-patient-first">
                  Alternate, patient speaks first
                </option>
                <option value="unknown-to-patient">
                  Mark unlabelled lines as patient
                </option>
                <option value="unknown-to-doctor">
                  Mark unlabelled lines as doctor
                </option>
              </select>
            </label>
          ) : null}
          {draft.transcript.length ? (
            draft.transcript.map((s, i) => (
              <article
                key={s.id}
                className={`transcript-line ${s.speakerRole === "doctor" ? "doctor-line" : ""} ${s.final ? "" : "interim"}`}
              >
                <div>
                  <span className="speaker-avatar">
                    {s.speakerRole === "doctor"
                      ? "Dr"
                      : s.speakerRole === "patient"
                        ? "Pt"
                        : "?"}
                  </span>
                  <span className="speaker-name">
                    {s.speakerRole === "unknown"
                      ? "Speaker needs review"
                      : s.speakerRole === "doctor"
                        ? "Doctor"
                        : "Patient"}
                  </span>
                  <time>
                    {String(Math.floor(s.startMs / 60000)).padStart(2, "0")}:
                    {String(Math.floor(s.startMs / 1000) % 60).padStart(2, "0")}
                  </time>
                </div>
                {editing?.id === s.id ? (
                  <div className="segment-edit">
                    <textarea
                      dir="auto"
                      rows={3}
                      aria-label={`Edit text of segment ${i + 1}`}
                      value={editing.text}
                      onChange={(e) =>
                        setEditing({ id: s.id, text: e.target.value })
                      }
                    />
                    <div>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => setEditing(null)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="primary"
                        disabled={!editing.text.trim()}
                        onClick={() => {
                          onChange(editSegmentText(draft, s.id, editing.text));
                          setEditing(null);
                        }}
                      >
                        Save correction
                      </button>
                    </div>
                  </div>
                ) : (
                  <p dir="auto">{s.text}</p>
                )}
                {s.originalText !== undefined && editing?.id !== s.id ? (
                  <details className="segment-original">
                    <summary>Edited by doctor · show recognised text</summary>
                    <p dir="auto">{s.originalText}</p>
                  </details>
                ) : null}
                {!sample && s.final && editing?.id !== s.id ? (
                  <button
                    type="button"
                    className="text-button segment-edit-button"
                    aria-label={`Correct text of segment ${i + 1}`}
                    disabled={recording || connecting || busy}
                    onClick={() => setEditing({ id: s.id, text: s.text })}
                  >
                    <Pencil size={13} />
                    Correct text
                  </button>
                ) : null}
                {!sample && s.final ? (
                  <select
                    aria-label={`Speaker for segment ${i + 1}`}
                    value={s.speakerRole}
                    disabled={recording || connecting || busy}
                    onChange={(e) =>
                      onChange(
                        invalidateForTranscriptChange({
                          ...draft,
                          transcript: draft.transcript.map((v) =>
                            v.id === s.id
                              ? {
                                  ...v,
                                  speakerRole: e.target
                                    .value as TranscriptSegment["speakerRole"],
                                }
                              : v,
                          ),
                        }),
                      )
                    }
                  >
                    <option value="unknown">Verify speaker</option>
                    <option value="doctor">Doctor</option>
                    <option value="patient">Patient</option>
                    <option value="other">Other</option>
                  </select>
                ) : null}
              </article>
            ))
          ) : (
            <div className="transcript-empty">
              <Mic size={30} />
              <strong>The conversation starts here.</strong>
              <p>
                Your transcript will appear as you speak. Review speaker roles
                after recording.
              </p>
            </div>
          )}
        </div>
      )}
      {replays.map((url, i) => (
        <div className="audio-replay" key={url}>
          <label>Temporary audio replay {i + 1}</label>
          <audio controls src={url} aria-label={`Audio replay ${i + 1}`} />
        </div>
      ))}
      {draft.captureGaps.length ? (
        <div className="inline-warning">
          <AlertCircle size={17} />
          <span>
            Some audio may be missing. Add a correction in the form before
            approval.
          </span>
        </div>
      ) : null}
      <div className="transcript-action">
        <button
          className="primary wide"
          onClick={onGenerate}
          disabled={
            busy ||
            connecting ||
            recording ||
            !draft.transcript.some((s) => s.final && s.text.trim())
          }
        >
          <FilePenLine size={17} />
          {busy ? "Preparing…" : "Prepare consultation form"}
        </button>
        <p>Suggested entries remain a draft until you review them.</p>
      </div>
    </section>
  );
}
