import { resamplePcm, type TranscriptSegment } from "@clinicscribe/contracts";
export type CaptureEvents = {
  onSegment: (s: TranscriptSegment) => void;
  onGap: (message: string) => void;
  onLevel: (level: number) => void;
  onReplay: (blob: Blob) => void;
  onStopped?: () => void;
};
export type CaptureSession = {
  finish: () => Promise<void>;
  dispose: () => void;
};
export async function captureAudio(
  url: string,
  events: CaptureEvents,
  signal: AbortSignal,
): Promise<CaptureSession> {
  let stream: MediaStream | null = null,
    context: AudioContext | null = null,
    recorder: MediaRecorder | null = null,
    node: AudioWorkletNode | null = null;
  const socket = new WebSocket(url);
  socket.binaryType = "arraybuffer";
  let finished = false,
    resolveFinish: () => void = () => {};
  const chunks: Blob[] = [];
  let bytes = 0;
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    node?.disconnect();
    stream?.getTracks().forEach((track) => track.stop());
    if (recorder?.state === "recording") recorder.stop();
    if (context && context.state !== "closed") void context.close();
    socket.close();
    events.onStopped?.();
  };
  signal.addEventListener("abort", dispose, { once: true });
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(
        () =>
          reject(
            new Error(
              "Speech connection timed out. Try again or use a sample.",
            ),
          ),
        12000,
      );
      const abort = () => reject(new Error("Recording cancelled"));
      signal.addEventListener("abort", abort, { once: true });
      socket.onmessage = (e) => {
        try {
          const message = JSON.parse(e.data);
          if (message.type === "ready") {
            clearTimeout(timeout);
            signal.removeEventListener("abort", abort);
            resolve();
          } else if (message.type === "gap") {
            events.onGap(message.message);
            clearTimeout(timeout);
            reject(new Error(message.message));
          }
        } catch {
          reject(new Error("Speech service returned an unreadable response"));
        }
      };
      socket.onerror = () => {
        clearTimeout(timeout);
        reject(new Error("Cannot connect to the speech service"));
      };
      socket.onclose = () => {
        clearTimeout(timeout);
        reject(new Error("Speech connection closed before recording started"));
      };
    });
    socket.onclose = () => {
      if (!signal.aborted)
        events.onGap(
          "The speech connection closed before microphone setup finished.",
        );
      dispose();
    };
    if (signal.aborted || disposed) throw new Error("Recording cancelled");
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    });
    if (signal.aborted || disposed) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error("Recording cancelled");
    }
    context = new AudioContext();
    await context.audioWorklet.addModule("/audio-worklet.js");
    if (signal.aborted || disposed) throw new Error("Recording cancelled");
    node = new AudioWorkletNode(context, "clinicscribe-capture");
    const source = context.createMediaStreamSource(stream);
    const mute = context.createGain();
    mute.gain.value = 0;
    source.connect(node);
    node.connect(mute);
    mute.connect(context.destination);
    node.port.onmessage = (e: MessageEvent<Float32Array>) => {
      if (signal.aborted) return;
      const samples = e.data;
      let energy = 0;
      for (const value of samples) energy += value * value;
      events.onLevel(Math.min(1, Math.sqrt(energy / samples.length) * 6));
      if (
        socket.readyState !== WebSocket.OPEN ||
        socket.bufferedAmount > 160000
      ) {
        events.onGap(
          "The connection could not keep up. Review the transcript for missing speech.",
        );
        return;
      }
      const pcm = resamplePcm(samples, context!.sampleRate);
      socket.send(pcm.buffer);
    };
    if (typeof MediaRecorder !== "undefined") {
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => {
        if (e.data.size) {
          bytes += e.data.size;
          if (bytes <= 32 * 1024 * 1024) chunks.push(e.data);
          else {
            events.onGap("Replay memory limit reached. Recording was stopped.");
            dispose();
          }
        }
      };
      recorder.onstop = () => {
        if (chunks.length && !signal.aborted)
          events.onReplay(new Blob(chunks, { type: recorder!.mimeType }));
      };
      recorder.start(1000);
    }
    socket.onmessage = (e) => {
      try {
        const message = JSON.parse(e.data);
        if (message.type === "transcript") events.onSegment(message.segment);
        if (message.type === "gap") events.onGap(message.message);
        if (message.type === "finished") {
          finished = true;
          resolveFinish();
        }
      } catch {
        events.onGap("An unreadable transcription event was received.");
      }
    };
    socket.onclose = () => {
      if (!finished && !signal.aborted)
        events.onGap(
          "Recording connection ended without final confirmation. Review for missing speech.",
        );
      resolveFinish();
      dispose();
    };
    socket.onerror = () =>
      events.onGap("Recording connection failed. Review for missing speech.");
    await context.resume();
    return {
      dispose,
      finish: async () => {
        node?.disconnect();
        stream?.getTracks().forEach((t) => t.stop());
        if (recorder?.state === "recording") recorder.stop();
        if (context && context.state !== "closed") await context.close();
        await new Promise<void>((resolve) => {
          const timer = window.setTimeout(() => {
            if (!finished)
              events.onGap(
                "Final transcription timed out. Review for missing speech.",
              );
            resolve();
          }, 8000);
          resolveFinish = () => {
            clearTimeout(timer);
            resolve();
          };
          if (socket.readyState === WebSocket.OPEN)
            socket.send(JSON.stringify({ type: "finish" }));
          else resolveFinish();
        });
        socket.close();
      },
    };
  } catch (error) {
    dispose();
    throw error;
  } finally {
    if (signal.aborted) dispose();
  }
}
