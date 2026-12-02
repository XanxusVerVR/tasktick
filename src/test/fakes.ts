import { vi } from "vitest";
import type { Persistence } from "../app/store";

/** Persistence that records writes instead of touching IndexedDB or the DOM. */
export function fakePersistence() {
  return {
    saveEntries: vi.fn(async () => {}),
    saveSettings: vi.fn(async () => {}),
    saveSync: vi.fn(async () => {}),
    applyTheme: vi.fn(),
  } satisfies Persistence;
}

/** A promise you resolve or reject by hand, to control async ordering. */
export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Let queued promise callbacks run (works with fake timers too). */
export async function flush(rounds = 20) {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
}
