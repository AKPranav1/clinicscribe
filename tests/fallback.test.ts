import { afterEach, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { createApp } from "../apps/server/src/app";
import { extractFixture } from "../apps/server/src/providers/extraction";
import { sampleSegments } from "../packages/contracts/src/fixtures";

const origin = "http://127.0.0.1:3000";
let app: FastifyInstance | undefined;
let dir = "";
afterEach(async () => {
  vi.unstubAllGlobals();
  await app?.close();
  if (dir) await rm(dir, { recursive: true, force: true });
});

it("uses the backup model only when the doctor asks, and labels it", async () => {
  const segments = sampleSegments("en-IN");
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(String(url));
    if (String(url).includes("openai.com"))
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify(extractFixture(segments)),
              },
            },
          ],
        }),
      );
    throw new TypeError("fetch failed"); // Ollama is not running
  });
  dir = await mkdtemp(join(tmpdir(), "cs-fallback-"));
  app = await createApp({
    mode: "demo",
    dataFile: join(dir, "db.json"),
    webOrigin: origin,
    extractionProvider: "ollama",
    extractionFallback: "openai",
    openaiKey: "test-key",
  });
  expect((await app.inject("/capabilities")).json().fallback).toBe("openai");
  const login = await app.inject({
    method: "POST",
    url: "/auth/demo",
    headers: { origin },
  });
  const headers = {
    origin,
    cookie: String(login.headers["set-cookie"]).split(";")[0],
  };
  const d = (
    await app.inject({
      method: "POST",
      url: "/consultations",
      headers,
      payload: {
        patientId: "pt-meera",
        consent: true,
        language: "en-IN",
        noteLanguage: "en-IN",
        sourceMode: "manual",
      },
    })
  ).json();
  const saved = (
    await app.inject({
      method: "PATCH",
      url: `/drafts/${d.id}`,
      headers,
      payload: { revision: d.revision, patch: { transcript: segments } },
    })
  ).json();
  const first = await app.inject({
    method: "POST",
    url: `/consultations/${d.id}/extract`,
    headers,
    payload: { revision: saved.revision },
  });
  expect(first.statusCode).toBe(503);
  expect(calls.some((u) => u.includes("openai.com"))).toBe(false);
  const backup = await app.inject({
    method: "POST",
    url: `/consultations/${d.id}/extract`,
    headers,
    payload: { revision: saved.revision, useFallback: true },
  });
  expect(backup.statusCode).toBe(200);
  expect(backup.json().model).toMatch(/^openai:gpt-6-luna \(backup\) · prompt/);
});
