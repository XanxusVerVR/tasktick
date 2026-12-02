import type { Settings, WorkEntry } from "../types";
import { supabase } from "./supabase";
import {
  dataToSettings,
  rowToEntry,
  type EntryRow,
  type SettingsRow,
} from "./sync";

export type RealtimeHandlers = {
  onEntry: (entry: WorkEntry) => void;
  onEntryDeleted: (id: string) => void;
  onSettings: (settings: Settings) => void;
};

/** Subscribe to this user's rows; returns an unsubscribe function. */
export function subscribeRealtime(
  userId: string,
  handlers: RealtimeHandlers
): () => void {
  if (!supabase) return () => {};
  const client = supabase;

  const channel = client
    .channel(`tasktick:${userId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "entries",
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        if (payload.eventType === "DELETE") {
          const old = payload.old as Partial<EntryRow>;
          if (old.id) handlers.onEntryDeleted(old.id);
          return;
        }
        const row = payload.new as EntryRow;
        if (row?.id) handlers.onEntry(rowToEntry(row));
      }
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "settings",
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        if (payload.eventType === "DELETE") return;
        const row = payload.new as SettingsRow;
        if (row?.updated_at) {
          handlers.onSettings(
            dataToSettings(row.data ?? null, Date.parse(row.updated_at))
          );
        }
      }
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}
