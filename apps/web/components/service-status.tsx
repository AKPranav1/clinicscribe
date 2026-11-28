"use client";
import { FileText, Mic, ShieldCheck } from "lucide-react";
import { languages, type Capabilities } from "@clinicscribe/contracts";
import { Modal } from "./modal";
import { AccessLog } from "../features/patients/access-log";

/** Which services this deployment has configured, and the access log. */
export function ServiceStatus({
  capabilities,
  signedIn,
  onClose,
}: {
  capabilities: Capabilities;
  signedIn: boolean;
  onClose: () => void;
}) {
  return (
    <Modal title="Service status" onClose={onClose}>
      <p className="muted">
        The sample workflow works without provider credentials. Live services
        use server-side configuration.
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
        22 Indian languages and English are listed from the speech provider. No
        live language has been clinically validated in this build. Sample
        transcripts are available in English, Hindi, Tamil, and Kannada.
      </p>
      <div className="language-chips">
        {languages
          .filter((l) => l[0] !== "auto")
          .map((l) => (
            <span key={l[0]}>{l[1]}</span>
          ))}
      </div>
      {signedIn ? <AccessLog /> : null}
    </Modal>
  );
}
