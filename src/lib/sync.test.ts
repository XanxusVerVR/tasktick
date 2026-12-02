import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Settings, WorkEntry } from "../types";
import { DEFAULT_SETTINGS } from "../types";
import { fromGmt8 } from "./time";
import { makeEntry } from "../test/fixtures";
import { dataToSettings, pushEntry, pushSettings, rowToEntry, syncAll } from "./sync";

/**
 * Minimal in-memory stand-in for the supabase-js query builder.
 * Each `from(table)` chain records its operations; awaiting it resolves
 * against `db` and records what was written in `db.calls`.
 */
const db = vi.hoisted(() => {
  type Call = { table: string; ops: { name: string; args: unknown[] }[] };
  const state = {
    enabled: true,
    serverIso: "2026-12-03T04:00:00.000Z",
    entryRows: [] as Record<string, unknown>[],
    settingsRow: null as Record<string, unknown> | null,
    errors: {} as Partial<Record<"prune" | "pull" | "push" | "settingsPull" | "settingsPush", Error>>,
    calls: [] as Call[],
  };

  function resolve(call: Call) {
    const names = call.ops.map((op) => op.name);
    const has = (name: string) => names.includes(name);
    const arg = (name: string) => call.ops.find((op) => op.name === name)?.args[0];
    const err = (key: keyof typeof state.errors) => state.errors[key] ?? null;

    if (call.table === "entries") {
      if (has("delete")) return { data: null, error: err("prune") };
      if (has("upsert")) {
        const raw = arg("upsert") as Record<string, unknown> | Record<string, unknown>[];
        const rows = (Array.isArray(raw) ? raw : [raw]).map((row) => ({
          id: row.id,
          updated_at: state.serverIso,
        }));
        if (err("push")) return { data: null, error: err("push") };
        return { data: has("single") ? rows[0] : rows, error: null };
      }
      if (err("pull")) return { data: null, error: err("pull") };
      return { data: state.entryRows, error: null };
    }

    if (has("upsert")) {
      if (err("settingsPush")) return { data: null, error: err("settingsPush") };
      return { data: { updated_at: state.serverIso }, error: null };
    }
    if (err("settingsPull")) return { data: null, error: err("settingsPull") };
    return { data: state.settingsRow, error: null };
  }

  function from(table: string) {
    const call: Call = { table, ops: [] };
    state.calls.push(call);
    const builder: Record<string, unknown> = {};
    for (const name of ["select", "delete", "upsert", "eq", "lt", "single", "maybeSingle"]) {
      builder[name] = (...args: unknown[]) => {
        call.ops.push({ name, args });
        return builder;
      };
    }
    builder.then = (onFulfilled: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) =>
      Promise.resolve(resolve(call)).then(onFulfilled, onRejected);
    return builder;
  }

  return { state, client: { from } };
});

vi.mock("./supabase", () => ({
  get supabase() {
    return db.state.enabled ? db.client : null;
  },
  supabaseConfigured: true,
}));


const USER = "user-1";
const NOW = fromGmt8(2026, 12, 3, 12);
const SERVER_MS = Date.parse("2026-12-03T04:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();

function remoteRow(entry: WorkEntry) {
  return {
    id: entry.id,
    title: entry.title,
    category: entry.category ?? null,
    tags: entry.tags,
    start_at: iso(entry.start),
    end_at: iso(entry.end),
    note: entry.note ?? null,
    updated_at: iso(entry.updatedAt),
    deleted: Boolean(entry.deleted),
  };
}

function upserts(table: string) {
  return db.state.calls
    .filter((call) => call.table === table)
    .flatMap((call) => call.ops.filter((op) => op.name === "upsert"))
    .map((op) => op.args[0]);
}

function localSettings(partial: Partial<Settings> = {}): Settings {
  return { ...DEFAULT_SETTINGS, updatedAt: 100, pending: false, ...partial };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  db.state.enabled = true;
  db.state.entryRows = [];
  db.state.settingsRow = { data: {}, updated_at: iso(100) };
  db.state.errors = {};
  db.state.calls = [];
});

afterEach(() => {
  vi.useRealTimers();
});

describe("rowToEntry", () => {
  it("maps a database row to a confirmed WorkEntry", () => {
    expect(
      rowToEntry({
        id: "a",
        title: "Docs",
        category: null,
        tags: null,
        start_at: "2026-12-03T01:00:00.000Z",
        end_at: "2026-12-03T02:00:00.000Z",
        note: null,
        updated_at: "2026-12-03T03:00:00.000Z",
        deleted: false,
      })
    ).toEqual({
      id: "a",
      title: "Docs",
      category: undefined,
      tags: [],
      start: Date.parse("2026-12-03T01:00:00.000Z"),
      end: Date.parse("2026-12-03T02:00:00.000Z"),
      note: undefined,
      updatedAt: Date.parse("2026-12-03T03:00:00.000Z"),
      deleted: false,
      pending: false,
    });
  });
});

describe("dataToSettings", () => {
  it("fills missing fields from defaults and marks confirmed", () => {
    expect(dataToSettings({ theme: "light" }, 5)).toEqual({
      ...DEFAULT_SETTINGS,
      theme: "light",
      updatedAt: 5,
      pending: false,
    });
    expect(dataToSettings(null, 5)).toEqual({ ...DEFAULT_SETTINGS, updatedAt: 5, pending: false });
  });
});

describe("syncAll: entries", () => {
  it("takes the remote copy when it is newer", async () => {
    const local = makeEntry({ id: "a", title: "Local", updatedAt: 100 });
    const remote = makeEntry({ id: "a", title: "Remote", start: local.start, updatedAt: 200_000 });
    db.state.entryRows = [remoteRow(remote)];

    const result = await syncAll(USER, [local], localSettings());

    expect(result.entries).toHaveLength(1);
    expect(result.entries[0]).toMatchObject({ title: "Remote", pending: false });
    expect(upserts("entries")).toEqual([]);
  });

  it("pushes the local copy when it is newer and adopts the server timestamp", async () => {
    const remote = makeEntry({ id: "a", title: "Remote", updatedAt: 100_000 });
    const local = makeEntry({ id: "a", title: "Local", start: remote.start, updatedAt: 200_000, pending: true });
    db.state.entryRows = [remoteRow(remote)];

    const result = await syncAll(USER, [local], localSettings());

    expect(result.entries[0]).toMatchObject({ title: "Local", updatedAt: SERVER_MS, pending: false });
    const [pushed] = upserts("entries") as Record<string, unknown>[][];
    expect(pushed).toEqual([
      {
        id: "a",
        user_id: USER,
        title: "Local",
        category: null,
        tags: [],
        start_at: iso(local.start),
        end_at: iso(local.end),
        note: null,
        deleted: false,
      },
    ]);
  });

  it("does not push when timestamps are equal", async () => {
    const entry = makeEntry({ id: "a", updatedAt: 100_000 });
    db.state.entryRows = [remoteRow(entry)];

    await syncAll(USER, [entry], localSettings());

    expect(upserts("entries")).toEqual([]);
  });

  it("pushes local-only entries and adds remote-only entries", async () => {
    const localOnly = makeEntry({ id: "local", start: fromGmt8(2026, 12, 3, 9), pending: true });
    const remoteOnly = makeEntry({ id: "remote", start: fromGmt8(2026, 12, 3, 11), updatedAt: 1000 });
    db.state.entryRows = [remoteRow(remoteOnly)];

    const result = await syncAll(USER, [localOnly], localSettings());

    expect(result.entries.map((e) => e.id)).toEqual(["remote", "local"]); // newest start first
    expect(result.entries.find((e) => e.id === "local")).toMatchObject({
      updatedAt: SERVER_MS,
      pending: false,
    });
    expect((upserts("entries")[0] as { id: string }[]).map((r) => r.id)).toEqual(["local"]);
  });

  it("pushes soft-deleted entries with deleted: true", async () => {
    const deleted = makeEntry({ id: "d", deleted: true, pending: true });

    await syncAll(USER, [deleted], localSettings());

    expect(upserts("entries")[0]).toEqual([expect.objectContaining({ id: "d", deleted: true })]);
  });

  it("prunes remote rows older than the retention cutoff and drops them locally", async () => {
    const old = makeEntry({ id: "old", start: fromGmt8(2024, 12, 2, 23), pending: true });
    const kept = makeEntry({ id: "kept", start: fromGmt8(2024, 12, 3, 0), pending: true });

    const result = await syncAll(USER, [old, kept], localSettings());

    const prune = db.state.calls.find((call) => call.ops.some((op) => op.name === "delete"));
    expect(prune?.table).toBe("entries");
    expect(prune?.ops).toEqual(
      expect.arrayContaining([
        { name: "eq", args: ["user_id", USER] },
        { name: "lt", args: ["start_at", iso(fromGmt8(2024, 12, 3))] },
      ])
    );
    expect(result.entries.map((e) => e.id)).toEqual(["kept"]);
    expect((upserts("entries")[0] as { id: string }[]).map((r) => r.id)).toEqual(["kept"]);
  });

  it("reports success with a timestamp and zero pending", async () => {
    const result = await syncAll(USER, [makeEntry({ pending: true })], localSettings({ pending: true }));

    expect(result.sync).toEqual({ lastSyncedAt: NOW, pending: 0 });
  });

  // Known bug (see refactor review): syncAll writes the server timestamp
  // straight onto the caller's entry objects. Remove `.fails` once fixed.
  it.fails("does not mutate the entries passed in", async () => {
    const local = makeEntry({ id: "a", updatedAt: 5, pending: true });

    await syncAll(USER, [local], localSettings());

    expect(local).toMatchObject({ updatedAt: 5, pending: true });
  });
});

describe("syncAll: settings", () => {
  it("takes remote settings when they are newer", async () => {
    db.state.settingsRow = { data: { theme: "light", categoryName: "Client" }, updated_at: iso(500_000) };

    const result = await syncAll(USER, [], localSettings({ updatedAt: 100 }));

    expect(result.settings).toEqual({
      ...DEFAULT_SETTINGS,
      theme: "light",
      categoryName: "Client",
      updatedAt: 500_000,
      pending: false,
    });
    expect(upserts("settings")).toEqual([]);
  });

  it("pushes local settings when they are newer, without local-only fields", async () => {
    db.state.settingsRow = { data: {}, updated_at: iso(100) };
    const settings = localSettings({ theme: "light", updatedAt: 900_000, pending: true });

    const result = await syncAll(USER, [], settings);

    expect(upserts("settings")).toEqual([
      {
        user_id: USER,
        data: {
          categoryName: "Project",
          categoryOptions: [],
          theme: "light",
          mergeByCategory: false,
          includeNotes: false,
          includeTags: false,
        },
      },
    ]);
    expect(result.settings).toMatchObject({ theme: "light", updatedAt: SERVER_MS, pending: false });
  });

  it("pushes pending local settings even when timestamps are equal", async () => {
    db.state.settingsRow = { data: {}, updated_at: iso(100) };

    await syncAll(USER, [], localSettings({ updatedAt: 100, pending: true }));

    expect(upserts("settings")).toHaveLength(1);
  });

  it("leaves settings alone when equal and not pending", async () => {
    db.state.settingsRow = { data: {}, updated_at: iso(100) };
    const settings = localSettings({ updatedAt: 100 });

    const result = await syncAll(USER, [], settings);

    expect(upserts("settings")).toEqual([]);
    expect(result.settings).toBe(settings);
  });

  it("creates the settings row when none exists", async () => {
    db.state.settingsRow = null;

    const result = await syncAll(USER, [], localSettings());

    expect(upserts("settings")).toHaveLength(1);
    expect(result.settings).toMatchObject({ updatedAt: SERVER_MS, pending: false });
  });
});

describe("syncAll: failures", () => {
  const failsAt = async (step: "prune" | "pull" | "push" | "settingsPull" | "settingsPush") => {
    db.state.errors = { [step]: new Error(`${step} broke`) };
    db.state.settingsRow = step === "settingsPush" ? null : db.state.settingsRow;
    const old = makeEntry({ id: "old", start: fromGmt8(2020, 1, 1), pending: true });
    const fresh = makeEntry({ id: "fresh", pending: true });
    const settings = localSettings({ pending: true });

    const result = await syncAll(USER, [old, fresh], settings);

    // Note: on failure even entries past the retention cutoff are returned.
    expect(result.entries.map((e) => e.id)).toEqual(["old", "fresh"]);
    expect(result.settings).toBe(settings);
    expect(result.sync).toEqual({ lastSyncedAt: undefined, pending: 3, error: `${step} broke` });
  };

  it.each(["prune", "pull", "push"] as const)(
    "returns the local data unchanged when %s fails",
    failsAt
  );

  // Known bug: the entry push has already mutated the caller's entries to
  // pending: false, so a later settings failure under-reports pending.
  // Same root cause as "does not mutate the entries passed in".
  it.fails.each(["settingsPull", "settingsPush"] as const)(
    "returns the local data unchanged when %s fails",
    failsAt
  );

  it("reports a missing Supabase client", async () => {
    db.state.enabled = false;

    const result = await syncAll(USER, [], localSettings());

    expect(result.sync.error).toBe("Supabase not configured");
    expect(db.state.calls).toEqual([]);
  });
});

describe("pushEntry / pushSettings", () => {
  it("pushEntry upserts one row and returns the server time", async () => {
    const entry = makeEntry({ id: "a" });

    await expect(pushEntry(USER, entry)).resolves.toBe(SERVER_MS);
    expect(upserts("entries")).toEqual([expect.objectContaining({ id: "a", user_id: USER })]);
  });

  it("pushSettings upserts and returns the server time", async () => {
    await expect(pushSettings(USER, localSettings())).resolves.toBe(SERVER_MS);
    expect(upserts("settings")).toEqual([expect.objectContaining({ user_id: USER })]);
  });

  it("both throw the Supabase error", async () => {
    db.state.errors = { push: new Error("nope"), settingsPush: new Error("nope") };

    await expect(pushEntry(USER, makeEntry())).rejects.toMatchObject({ message: "nope" });
    await expect(pushSettings(USER, localSettings())).rejects.toMatchObject({ message: "nope" });
  });

  it("both return null without a Supabase client", async () => {
    db.state.enabled = false;

    await expect(pushEntry(USER, makeEntry())).resolves.toBeNull();
    await expect(pushSettings(USER, localSettings())).resolves.toBeNull();
  });
});
