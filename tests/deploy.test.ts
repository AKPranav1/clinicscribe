import { afterEach, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { createApp, type AppOptions } from "../apps/server/src/app";

const origin = "http://127.0.0.1:3000";
const apps: FastifyInstance[] = [],
  dirs: string[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((a) => a.close()));
  await Promise.all(
    dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })),
  );
});
async function setup(dir: string, extra: Partial<AppOptions> = {}) {
  const app = await createApp({
    mode: "demo",
    dataFile: join(dir, "db.json"),
    webOrigin: origin,
    ...extra,
  });
  apps.push(app);
  return app;
}
const tempDir = async () => {
  const dir = await mkdtemp(join(tmpdir(), "cs-deploy-"));
  dirs.push(dir);
  return dir;
};
const demoLogin = (app: FastifyInstance, visitor: string) =>
  app.inject({
    method: "POST",
    url: "/auth/demo",
    headers: { origin, "x-forwarded-for": visitor },
  });

it("rate-limits each visitor separately behind a trusted proxy", async () => {
  const app = await setup(await tempDir(), {
    trustProxy: (_address, hop) => hop < 1,
  });
  for (let i = 0; i < 20; i++)
    expect((await demoLogin(app, "203.0.113.1")).statusCode).toBe(200);
  expect((await demoLogin(app, "203.0.113.1")).statusCode).toBe(429);
  expect((await demoLogin(app, "203.0.113.2")).statusCode).toBe(200);
});

it("without proxy trust, every visitor shares the proxy's limit", async () => {
  const app = await setup(await tempDir());
  for (let i = 0; i < 20; i++) await demoLogin(app, "203.0.113.1");
  expect((await demoLogin(app, "203.0.113.2")).statusCode).toBe(429);
});

it("restores the fictional starting records when a demo reset is set", async () => {
  const dir = await tempDir();
  const first = await setup(dir);
  const cookie = String(
    (await demoLogin(first, "x")).headers["set-cookie"],
  ).split(";")[0];
  const added = await first.inject({
    method: "POST",
    url: "/patients",
    headers: { origin, cookie },
    payload: { name: "Test Visitor", age: 30, sex: "Other", language: "en-IN" },
  });
  expect(added.statusCode).toBe(200);
  await first.close();
  const second = await setup(dir, { demoResetHours: 6 });
  const again = String(
    (await demoLogin(second, "x")).headers["set-cookie"],
  ).split(";")[0];
  const names = (
    await second.inject({ url: "/patients", headers: { cookie: again } })
  )
    .json()
    .map((p: { name: string }) => p.name);
  expect(names).not.toContain("Test Visitor");
  expect(names).toContain("Meera Krishnan");
});

it("finds approved visits by the words in their record", async () => {
  const app = await setup(await tempDir());
  const cookie = String(
    (await demoLogin(app, "x")).headers["set-cookie"],
  ).split(";")[0];
  const search = async (q: string) =>
    (
      await app.inject({
        url: `/search?q=${encodeURIComponent(q)}`,
        headers: { cookie },
      })
    ).json();
  const hits = await search("SCHEDULED review");
  expect(hits).toHaveLength(1);
  expect(hits[0]).toMatchObject({
    visitId: "visit-demo-1",
    patientName: "Meera Krishnan",
    where: "Follow-up instructions",
  });
  expect(await search("re")).toEqual([]);
  expect(await search("nothing like this")).toEqual([]);
});

it("summarises the day: open drafts and visits approved since midnight", async () => {
  const app = await setup(await tempDir());
  const cookie = String(
    (await demoLogin(app, "x")).headers["set-cookie"],
  ).split(";")[0];
  await app.inject({
    method: "POST",
    url: "/consultations",
    headers: { origin, cookie },
    payload: {
      patientId: "pt-arjun",
      consent: true,
      language: "en-IN",
      noteLanguage: "en-IN",
      sourceMode: "manual",
    },
  });
  const day = (
    await app.inject({
      url: `/today?since=${encodeURIComponent("2026-11-21T00:00:00.000Z")}`,
      headers: { cookie },
    })
  ).json();
  expect(day.drafts.map((d: { patientName: string }) => d.patientName)).toEqual(
    ["Arjun Desai"],
  );
  expect(day.approved).toEqual([]);
  const bad = await app.inject({
    url: "/today?since=yesterday",
    headers: { cookie },
  });
  expect(bad.statusCode).toBe(400);
});

it("logs record access and exports a patient's records", async () => {
  const app = await setup(await tempDir());
  const cookie = String(
    (await demoLogin(app, "x")).headers["set-cookie"],
  ).split(";")[0];
  const get = (url: string) => app.inject({ url, headers: { cookie } });
  expect((await get("/visits/visit-demo-1")).statusCode).toBe(200);
  expect((await get("/visits/visit-demo-1/fhir")).statusCode).toBe(200);
  const exported = await get("/patients/pt-meera/export");
  expect(exported.headers["content-disposition"]).toContain("attachment");
  const body = exported.json();
  expect(body.patient.name).toBe("Meera Krishnan");
  expect(body.visits).toHaveLength(1);
  expect(body.fhir[0].resourceType).toBe("Bundle");
  const log = (await get("/audit?limit=10")).json();
  expect(log.map((e: { action: string }) => e.action)).toEqual([
    "export-patient",
    "export-fhir",
    "view-visit",
  ]);
  expect(log[0]).toMatchObject({
    doctorId: "doctor-demo",
    targetId: "pt-meera",
    patientId: "pt-meera",
  });
});
