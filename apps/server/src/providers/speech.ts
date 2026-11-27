import WebSocket from "ws";
import { randomUUID } from "node:crypto";
import type { TranscriptSegment } from "@clinicscribe/contracts";

export function connectSpeech(
  client: WebSocket,
  config: { key: string; language: string },
) {
  const params = new URLSearchParams({
    model: "saaras:v4",
    language_code: config.language,
    encoding: "linear16",
    sample_rate: "16000",
    mode: "codemix",
    return_timestamps: "true",
    stream_type: "balanced",
  });
  const upstream = new WebSocket(
    `wss://api.sarvam.ai/speech-to-text-realtime/ws?${params}`,
    {
      headers: { "Api-Subscription-Key": config.key },
      handshakeTimeout: 10000,
      maxPayload: 150000,
    },
  );
  let sequence = 0,
    segmentId = randomUUID(),
    ending = false,
    ended = false,
    totalBytes = 0;
  const send = (data: unknown) => {
    if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(data));
  };
  const timer = setTimeout(
    () => {
      send({
        type: "gap",
        message:
          "The 15-minute recording limit was reached. Finish and review this consultation.",
      });
      upstream.close();
      client.close();
    },
    15 * 60 * 1000,
  );
  const heartbeat = setInterval(() => {
    if (upstream.readyState === WebSocket.OPEN)
      upstream.send(JSON.stringify({ event: "ping" }));
  }, 20000);
  upstream.on("open", () => send({ type: "ready" }));
  upstream.on("message", (raw) => {
    try {
      const event = JSON.parse(raw.toString()) as Record<string, unknown>;
      if (
        event.event === "transcript.partial" ||
        event.event === "transcript.final"
      ) {
        const final = event.event === "transcript.final";
        const segment: TranscriptSegment = {
          id: segmentId,
          sequence,
          startMs: typeof event.start_s === "number" ? event.start_s * 1000 : 0,
          endMs: typeof event.end_s === "number" ? event.end_s * 1000 : 0,
          text: String(event.text ?? ""),
          languageCode: String(event.language ?? config.language),
          speakerId: null,
          speakerRole: "unknown",
          final,
        };
        send({ type: "transcript", segment });
        if (final) {
          sequence++;
          segmentId = randomUUID();
        }
      } else if (event.event === "session.end") {
        ended = true;
        send({ type: "finished" });
        client.close(1000);
      } else if (event.event === "error") {
        send({
          type: "gap",
          message:
            "Speech service could not process part of the recording. Review the transcript.",
        });
        if (event.is_fatal) {
          upstream.close();
          client.close(1011);
        }
      }
    } catch {
      send({
        type: "gap",
        message: "A speech response was unreadable. Review the captured text.",
      });
    }
  });
  client.on("message", (raw, isBinary) => {
    if (upstream.readyState !== WebSocket.OPEN) {
      send({
        type: "gap",
        message: "Audio arrived before the speech connection was ready.",
      });
      return;
    }
    if (isBinary) {
      const bytes = Array.isArray(raw)
        ? Buffer.concat(raw)
        : Buffer.isBuffer(raw)
          ? raw
          : Buffer.from(raw);
      totalBytes += bytes.length;
      if (totalBytes > 16000 * 2 * 15 * 60) {
        upstream.close();
        client.close(1009);
        return;
      }
      if (upstream.bufferedAmount > 160000) {
        send({
          type: "gap",
          message: "Connection too slow; some audio could not be sent.",
        });
        return;
      }
      upstream.send(
        JSON.stringify({
          event: "audio_input",
          audio: bytes.toString("base64"),
        }),
      );
    } else {
      try {
        const event = JSON.parse(raw.toString());
        if (event.type === "finish") {
          ending = true;
          upstream.send(JSON.stringify({ event: "end" }));
        }
      } catch {
        client.close(1003);
      }
    }
  });
  upstream.on("error", () => {
    send({
      type: "gap",
      message:
        "Speech service unavailable. Check configuration or use a sample.",
    });
    client.close(1011);
  });
  upstream.on("close", () => {
    if (!ended) {
      send({
        type: "gap",
        message: ending
          ? "Final transcription was not acknowledged. Review for missing speech."
          : "Speech connection ended. Resume to start a new recording segment.",
      });
      client.close();
    }
  });
  client.on("close", () => {
    clearTimeout(timer);
    clearInterval(heartbeat);
    upstream.close();
  });
}
