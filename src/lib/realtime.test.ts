import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../types";

/** A stand-in for supabase.channel(): records handlers so tests can fire events. */
const fake = vi.hoisted(() => {
  type Handler = (payload: Record<string, unknown>) => void;
  const state = {
    enabled: true,
    channels: [] as {
      name: string;
      subscriptions: { filter: Record<string, string>; handler: Handler }[];
      subscribed: boolean;
    }[],
    removed: [] as unknown[],
  };
  const client = {
    channel(name: string) {
      const channel = {
        name,
        subscriptions: [] as { filter: Record<string, string>; handler: Handler }[],
        subscribed: false,
        on(_type: string, filter: Record<string, string>, handler: Handler) {
          channel.subscriptions.push({ filter, handler });
          return channel;
        },
        subscribe() {
          channel.subscribed = true;
          return channel;
        },
      };
      state.channels.push(channel);
      return channel;
    },
    removeChannel: async (channel: unknown) => {
      state.removed.push(channel);
    },
  };
  return { state, client };
});

vi.mock("./supabase", () => ({
  get supabase() {
    return fake.state.enabled ? fake.client : null;
  },
}));

import { subscribeRealtime } from "./realtime";

const USER = "user-1";

function setup() {
  const handlers = { onEntry: vi.fn(), onEntryDeleted: vi.fn(), onSettings: vi.fn() };
  const unsubscribe = subscribeRealtime(USER, handlers);
  const channel = fake.state.channels.at(-1)!;
  const fire = (table: string, payload: Record<string, unknown>) =>
    channel.subscriptions.find((s) => s.filter.table === table)!.handler(payload);
  return { handlers, unsubscribe, channel, fire };
}

const row = {
  id: "a",
  title: "Docs",
  category: "Proj",
  tags: ["x"],
  start_at: "2026-12-03T01:00:00.000Z",
  end_at: "2026-12-03T02:00:00.000Z",
  note: null,
  updated_at: "2026-12-03T03:00:00.000Z",
  deleted: false,
};

beforeEach(() => {
  fake.state.enabled = true;
  fake.state.channels = [];
  fake.state.removed = [];
});

describe("subscribeRealtime", () => {
  it("opens one per-user channel filtered to this user's rows", () => {
    const { channel } = setup();
    expect(channel.name).toBe(`tasktick:${USER}`);
    expect(channel.subscribed).toBe(true);
    expect(channel.subscriptions.map((s) => s.filter)).toEqual([
      { event: "*", schema: "public", table: "entries", filter: `user_id=eq.${USER}` },
      { event: "*", schema: "public", table: "settings", filter: `user_id=eq.${USER}` },
    ]);
  });

  it("turns entry inserts and updates into WorkEntries", () => {
    const { fire, handlers } = setup();
    fire("entries", { eventType: "INSERT", new: row });
    fire("entries", { eventType: "UPDATE", new: { ...row, title: "Edited" } });
    expect(handlers.onEntry).toHaveBeenCalledTimes(2);
    expect(handlers.onEntry.mock.calls[0][0]).toMatchObject({
      id: "a",
      title: "Docs",
      start: Date.parse(row.start_at),
      updatedAt: Date.parse(row.updated_at),
      note: undefined,
      pending: false,
    });
    expect(handlers.onEntry.mock.calls[1][0].title).toBe("Edited");
  });

  it("reports hard deletes by id", () => {
    const { fire, handlers } = setup();
    fire("entries", { eventType: "DELETE", old: { id: "a" } });
    expect(handlers.onEntryDeleted).toHaveBeenCalledWith("a");
    expect(handlers.onEntry).not.toHaveBeenCalled();
  });

  it("ignores payloads without an id", () => {
    const { fire, handlers } = setup();
    fire("entries", { eventType: "DELETE", old: {} });
    fire("entries", { eventType: "UPDATE", new: {} });
    expect(handlers.onEntryDeleted).not.toHaveBeenCalled();
    expect(handlers.onEntry).not.toHaveBeenCalled();
  });

  it("turns settings changes into Settings with defaults filled in", () => {
    const { fire, handlers } = setup();
    fire("settings", {
      eventType: "UPDATE",
      new: { data: { theme: "light" }, updated_at: "2026-12-03T03:00:00.000Z" },
    });
    expect(handlers.onSettings).toHaveBeenCalledWith({
      ...DEFAULT_SETTINGS,
      theme: "light",
      updatedAt: Date.parse("2026-12-03T03:00:00.000Z"),
      pending: false,
    });
  });

  it("ignores settings deletes and rows without a timestamp", () => {
    const { fire, handlers } = setup();
    fire("settings", { eventType: "DELETE", old: {} });
    fire("settings", { eventType: "UPDATE", new: { data: {} } });
    expect(handlers.onSettings).not.toHaveBeenCalled();
  });

  it("unsubscribing removes the channel", () => {
    const { unsubscribe, channel } = setup();
    unsubscribe();
    expect(fake.state.removed).toEqual([channel]);
  });

  it("is a no-op without a Supabase client", () => {
    fake.state.enabled = false;
    const unsubscribe = subscribeRealtime(USER, {
      onEntry: vi.fn(),
      onEntryDeleted: vi.fn(),
      onSettings: vi.fn(),
    });
    expect(fake.state.channels).toEqual([]);
    expect(() => unsubscribe()).not.toThrow();
  });
});
