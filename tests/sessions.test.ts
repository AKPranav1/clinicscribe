import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../apps/server/src/app";
import {
  ABSOLUTE_TIMEOUT_MS,
  expired,
  FileSessionStore,
  IDLE_TIMEOUT_MS,
} from "../apps/server/src/sessions";

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(
    dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })),
  );
});
const ctx = { doctorId: "d", clinicId: "c", mode: "demo" as const };

describe("doctor sessions", () => {
  it("expire after inactivity or the absolute limit, and slide with activity", () => {
    const now = Date.now();
    expect(expired({ ctx, createdAt: now, lastSeen: now }, now + 1000)).toBe(
      false,
    );
    expect(
      expired(
        { ctx, createdAt: now, lastSeen: now },
        now + IDLE_TIMEOUT_MS + 1,
      ),
    ).toBe(true);
    const active = now + ABSOLUTE_TIMEOUT_MS - 1000;
    expect(expired({ ctx, createdAt: now, lastSeen: active }, active)).toBe(
      false,
    );
    expect(
      expired({ ctx, createdAt: now, lastSeen: active }, active + 2000),
    ).toBe(true);
  });
  it("persist without storing the raw cookie value", async () => {
    const dir = await mkdtemp(join(tmpdir(), "cs-sessions-"));
    dirs.push(dir);
    const file = join(dir, "sessions.json");
    await new FileSessionStore(file).set("secret-cookie", {
      ctx,
      createdAt: Date.now(),
      lastSeen: Date.now(),
    });
    expect(await readFile(file, "utf8")).not.toContain("secret-cookie");
    expect(await new FileSessionStore(file).get("secret-cookie")).toBeDefined();
  });
  it("keep a doctor signed in across a server restart", async () => {
    const dir = await mkdtemp(join(tmpdir(), "cs-sessions-"));
    dirs.push(dir);
    const options = {
      mode: "demo" as const,
      dataFile: join(dir, "db.json"),
      webOrigin: "http://127.0.0.1:3000",
      sessionFile: join(dir, "sessions.json"),
    };
    const first = await createApp(options);
    const login = await first.inject({ method: "POST", url: "/auth/demo" });
    const cookie = login.headers["set-cookie"]!.toString().split(";")[0];
    await first.close();
    const second = await createApp(options);
    const res = await second.inject({ url: "/patients", headers: { cookie } });
    expect(res.statusCode).toBe(200);
    await second.inject({
      method: "POST",
      url: "/auth/logout",
      headers: { cookie },
    });
    expect(
      (await second.inject({ url: "/patients", headers: { cookie } }))
        .statusCode,
    ).toBe(401);
    await second.close();
  });
});
