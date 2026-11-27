import { afterEach, expect, it, vi } from "vitest";
import { captureAudio } from "../apps/web/lib/audio/capture";

afterEach(() => vi.unstubAllGlobals());
it.each(["recording", "permission"])(
  "releases capture resources when the socket disconnects during %s",
  async (phase) => {
    const track = {
      readyState: "live",
      stop() {
        this.readyState = "ended";
      },
    };
    class FakeSocket {
      static OPEN = 1;
      static instances: FakeSocket[] = [];
      readyState = 1;
      bufferedAmount = 0;
      binaryType = "";
      onmessage: ((e: { data: string }) => void) | null = null;
      onclose: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor() {
        FakeSocket.instances.push(this);
        queueMicrotask(() =>
          this.onmessage?.({ data: JSON.stringify({ type: "ready" }) }),
        );
      }
      send() {}
      close() {
        if (this.readyState === 3) return;
        this.readyState = 3;
        this.onclose?.();
      }
    }
    class FakeContext {
      static instances: FakeContext[] = [];
      state = "running";
      sampleRate = 48000;
      audioWorklet = { addModule: async () => {} };
      constructor() {
        FakeContext.instances.push(this);
      }
      createMediaStreamSource() {
        return { connect() {} };
      }
      createGain() {
        return { gain: { value: 1 }, connect() {} };
      }
      destination = {};
      async resume() {}
      async close() {
        this.state = "closed";
      }
    }
    class FakeWorklet {
      port = { onmessage: null };
      connect() {}
      disconnect() {}
    }
    vi.stubGlobal("window", { setTimeout, clearTimeout });
    vi.stubGlobal("WebSocket", FakeSocket);
    vi.stubGlobal("AudioContext", FakeContext);
    vi.stubGlobal("AudioWorkletNode", FakeWorklet);
    vi.stubGlobal("MediaRecorder", undefined);
    vi.stubGlobal("navigator", {
      mediaDevices: {
        getUserMedia: async () => {
          if (phase === "permission") FakeSocket.instances[0].close();
          return { getTracks: () => [track] };
        },
      },
    });
    const gaps: string[] = [];
    const start = captureAudio(
      "ws://test",
      {
        onSegment: () => {},
        onGap: (m) => gaps.push(m),
        onLevel: () => {},
        onReplay: () => {},
      },
      new AbortController().signal,
    );
    if (phase === "permission") {
      await expect(start).rejects.toThrow("Recording cancelled");
      expect(track.readyState).toBe("ended");
      return;
    }
    await start;
    FakeSocket.instances[0].close();
    await Promise.resolve();
    expect(track.readyState).toBe("ended");
    expect(FakeContext.instances[0].state).toBe("closed");
    expect(gaps.length).toBeGreaterThan(0);
  },
);
it("pause stops sending audio and resume continues on the same connection", async () => {
  const sent: unknown[] = [];
  const track = { enabled: true, readyState: "live", stop() {} };
  class FakeSocket {
    static OPEN = 1;
    readyState = 1;
    bufferedAmount = 0;
    binaryType = "";
    onmessage: ((e: { data: string }) => void) | null = null;
    onclose: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor() {
      queueMicrotask(() =>
        this.onmessage?.({ data: JSON.stringify({ type: "ready" }) }),
      );
    }
    send(data: unknown) {
      sent.push(data);
    }
    close() {
      this.readyState = 3;
    }
  }
  const contexts: { state: string }[] = [];
  class FakeContext {
    state = "running";
    sampleRate = 48000;
    audioWorklet = { addModule: async () => {} };
    destination = {};
    constructor() {
      contexts.push(this);
    }
    createMediaStreamSource() {
      return { connect() {} };
    }
    createGain() {
      return { gain: { value: 1 }, connect() {} };
    }
    async resume() {
      this.state = "running";
    }
    async suspend() {
      this.state = "suspended";
    }
    async close() {
      this.state = "closed";
    }
  }
  const worklets: {
    port: { onmessage: ((e: { data: Float32Array }) => void) | null };
  }[] = [];
  class FakeWorklet {
    port = { onmessage: null };
    constructor() {
      worklets.push(this);
    }
    connect() {}
    disconnect() {}
  }
  vi.stubGlobal("window", { setTimeout, clearTimeout });
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal("AudioContext", FakeContext);
  vi.stubGlobal("AudioWorkletNode", FakeWorklet);
  vi.stubGlobal("MediaRecorder", undefined);
  vi.stubGlobal("navigator", {
    mediaDevices: {
      getUserMedia: async () => ({
        getTracks: () => [track],
        getAudioTracks: () => [track],
      }),
    },
  });
  const session = await captureAudio(
    "ws://test",
    { onSegment() {}, onGap() {}, onLevel() {}, onReplay() {} },
    new AbortController().signal,
  );
  const audio = () =>
    worklets[0].port.onmessage?.({ data: new Float32Array(4800) });
  audio();
  expect(sent).toHaveLength(1);
  await session.pause();
  expect(track.enabled).toBe(false);
  expect(contexts[0].state).toBe("suspended");
  const afterFlush = sent.length;
  expect(afterFlush).toBeGreaterThan(1); // trailing silence flush
  audio();
  expect(sent).toHaveLength(afterFlush);
  await session.resume();
  audio();
  expect(sent).toHaveLength(afterFlush + 1);
  expect(track.enabled).toBe(true);
});
