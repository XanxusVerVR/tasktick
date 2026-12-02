import { useEffect, useRef, useState, lazy, Suspense } from "react";
import type { Session } from "@supabase/supabase-js";
import { DEFAULT_SETTINGS } from "./types";
import type {
  Running,
  Settings,
  SyncState,
  WorkEntry,
} from "./types";
import { supabase } from "./lib/supabase";
import {
  applyTheme,
  loadEntries,
  loadReadOnly,
  loadRunning,
  loadSettings,
  loadSyncState,
  persistEntries,
  persistReadOnly,
  persistRunning,
  persistSettings,
  persistSyncState,
} from "./lib/db";
import { pushEntry, pushSettings, syncAll } from "./lib/sync";
import { subscribeRealtime } from "./lib/realtime";
import { AUTO_STOP_MS, retentionCutoffMs } from "./lib/time";
import { TimerView } from "./features/Timer/TimerView";
import { EntryEditor, type EditorDraft } from "./features/Timer/EntryEditor";
import { TodayView } from "./features/Today/TodayView";
import { HistoryView } from "./features/History/HistoryView";
import { SettingsView } from "./features/Settings/SettingsView";
import { LoginView } from "./features/Auth/LoginView";

const SummaryView = lazy(() =>
  import("./features/Summary/SummaryView").then((module) => ({
    default: module.SummaryView,
  }))
);

type Tab = "today" | "history" | "summary" | "settings";

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "today", label: "Today", icon: "⏱" },
  { id: "history", label: "History", icon: "🗂" },
  { id: "summary", label: "Summary", icon: "📊" },
  { id: "settings", label: "Settings", icon: "⚙" },
];

function countPending(entries: WorkEntry[], settings: Settings): number {
  return entries.filter((entry) => entry.pending).length + (settings.pending ? 1 : 0);
}

export default function App() {
  const [booted, setBooted] = useState(false);
  const [entries, setEntries] = useState<WorkEntry[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [running, setRunning] = useState<Running | null>(null);
  const [sync, setSync] = useState<SyncState>({ pending: 0 });
  const [session, setSession] = useState<Session | null>(null);
  const [tab, setTab] = useState<Tab>("today");
  const [summaryDay, setSummaryDay] = useState<string | null>(null);
  const [editor, setEditor] = useState<EditorDraft | null>(null);
  const [readOnly, setReadOnly] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const entriesRef = useRef<WorkEntry[]>([]);
  const settingsRef = useRef<Settings>(DEFAULT_SETTINGS);
  const runningRef = useRef<Running | null>(null);
  const lastSyncRef = useRef(0);
  const settingsPushTimer = useRef<number | undefined>(undefined);
  const bootedRef = useRef(false);
  const syncingRef = useRef(false);

  const commitEntries = async (next: WorkEntry[]) => {
    entriesRef.current = next;
    setEntries(next);
    await persistEntries(next);
  };

  const commitSettings = async (next: Settings) => {
    settingsRef.current = next;
    setSettings(next);
    await persistSettings(next);
    applyTheme(next.theme);
  };

  const refreshPending = () => {
    setSync((current) => {
      const next = {
        ...current,
        pending: countPending(entriesRef.current, settingsRef.current),
      };
      void persistSyncState(next);
      return next;
    });
  };

  const runSync = async (userId: string) => {
    if (!supabase || !bootedRef.current || syncingRef.current) return;
    syncingRef.current = true;
    setSyncing(true);
    try {
      const snapshotEntries = entriesRef.current;
      const snapshotSettings = settingsRef.current;
      const result = await syncAll(userId, snapshotEntries, snapshotSettings);

      const snapshotById = new Map(snapshotEntries.map((e) => [e.id, e]));
      const mergedById = new Map(result.entries.map((e) => [e.id, e]));
      for (const local of entriesRef.current) {
        const before = snapshotById.get(local.id);
        const changedDuringSync =
          !before ||
          before.updatedAt !== local.updatedAt ||
          before.pending !== local.pending ||
          before.deleted !== local.deleted;
        if (!changedDuringSync) continue;
        const synced = mergedById.get(local.id);
        if (local.pending || !synced || local.updatedAt >= synced.updatedAt) {
          mergedById.set(local.id, local);
        }
      }
      const merged = [...mergedById.values()].sort((a, b) => b.start - a.start);

      const currentSettings = settingsRef.current;
      const settingsChangedDuringSync =
        currentSettings.updatedAt !== snapshotSettings.updatedAt ||
        currentSettings.pending !== snapshotSettings.pending;
      const nextSettings =
        settingsChangedDuringSync &&
        (currentSettings.pending ||
          (currentSettings.updatedAt ?? 0) >= (result.settings.updatedAt ?? 0))
          ? currentSettings
          : result.settings;

      await commitEntries(merged);
      await commitSettings(nextSettings);
      const nextSync = {
        ...result.sync,
        pending: countPending(merged, nextSettings),
      };
      setSync(nextSync);
      await persistSyncState(nextSync);
      lastSyncRef.current = Date.now();
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      const [storedEntries, storedSettings, storedSync] = await Promise.all([
        loadEntries(),
        loadSettings(),
        loadSyncState(),
      ]);
      if (!active) return;
      const cutoff = retentionCutoffMs();
      const keptEntries = storedEntries.filter((entry) => entry.start >= cutoff);
      if (keptEntries.length !== storedEntries.length) {
        await persistEntries(keptEntries);
      }
      entriesRef.current = keptEntries;
      settingsRef.current = storedSettings;
      setEntries(keptEntries);
      setSettings(storedSettings);
      const storedRunning = loadRunning();
      if (storedRunning && Date.now() - storedRunning.startedAt >= AUTO_STOP_MS) {
        persistRunning(null);
        setEditor({
          mode: "new",
          autoStopped: true,
          entry: {
            id: "",
            title: "",
            tags: [],
            start: storedRunning.startedAt,
            end: storedRunning.startedAt + AUTO_STOP_MS,
            updatedAt: 0,
            pending: true,
          },
        });
      } else {
        runningRef.current = storedRunning;
        setRunning(storedRunning);
      }
      setReadOnly(loadReadOnly());
      setSync(storedSync);
      applyTheme(storedSettings.theme);
      bootedRef.current = true;
      setBooted(true);

      if (supabase) {
        const { data } = await supabase.auth.getSession();
        if (!active) return;
        setSession(data.session);
        if (data.session) void runSync(data.session.user.id);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!supabase) return;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession) void runSync(nextSession.user.id);
    });
    return () => subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!supabase || !session) return;
    return subscribeRealtime(session.user.id, {
      onEntry: (remote) => {
        const local = entriesRef.current.find((entry) => entry.id === remote.id);
        if (local) {
          const localNewer = local.pending
            ? local.updatedAt >= remote.updatedAt
            : local.updatedAt > remote.updatedAt;
          if (localNewer) return;
        }
        const next = [
          ...entriesRef.current.filter((entry) => entry.id !== remote.id),
          remote,
        ].sort((a, b) => b.start - a.start);
        void (async () => {
          await commitEntries(next);
          refreshPending();
        })();
      },
      onEntryDeleted: (id) => {
        if (!entriesRef.current.some((entry) => entry.id === id)) return;
        const next = entriesRef.current.filter((entry) => entry.id !== id);
        void (async () => {
          await commitEntries(next);
          refreshPending();
        })();
      },
      onSettings: (remote) => {
        const local = settingsRef.current;
        const localNewer = local.pending
          ? (local.updatedAt ?? 0) >= (remote.updatedAt ?? 0)
          : (local.updatedAt ?? 0) > (remote.updatedAt ?? 0);
        if (localNewer) return;
        void (async () => {
          await commitSettings(remote);
          refreshPending();
        })();
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  useEffect(() => {
    const handleOnline = () => {
      if (session) void runSync(session.user.id);
    };    const handleVisible = () => {
      if (document.visibilityState === "visible" && session) {
        if (Date.now() - lastSyncRef.current > 60_000) {
          void runSync(session.user.id);
        }
      }
    };
    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisible);
    return () => {
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  useEffect(() => {
    if (!running) return;
    const check = () => {
      const current = runningRef.current;
      if (!current) return;
      if (Date.now() - current.startedAt < AUTO_STOP_MS) return;
      runningRef.current = null;
      setRunning(null);
      persistRunning(null);
      setEditor({
        mode: "new",
        autoStopped: true,
        entry: {
          id: "",
          title: "",
          tags: [],
          start: current.startedAt,
          end: current.startedAt + AUTO_STOP_MS,
          updatedAt: 0,
          pending: true,
        },
      });
    };
    check();
    const id = window.setInterval(check, 30_000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  const startTimer = () => {
    const next = { startedAt: Date.now() };
    runningRef.current = next;
    setRunning(next);
    persistRunning(next);
  };

  const stopTimer = (endMs: number) => {
    const current = running;
    if (!current) return;
    runningRef.current = null;
    setRunning(null);
    persistRunning(null);
    setEditor({
      mode: "new",
      entry: {
        id: "",
        title: "",
        tags: [],
        start: current.startedAt,
        end: endMs,
        updatedAt: 0,
        pending: true,
      },
    });
  };

  const addPastEntry = () => {
    const end = Date.now();
    setEditor({
      mode: "new",
      entry: {
        id: "",
        title: "",
        tags: [],
        start: end - 60 * 60 * 1000,
        end,
        updatedAt: 0,
        pending: true,
      },
    });
  };

  const importEntries = async (imported: WorkEntry[]) => {
    const byId = new Map(entriesRef.current.map((entry) => [entry.id, entry]));
    for (const entry of imported) byId.set(entry.id, entry);
    const next = [...byId.values()].sort((a, b) => b.start - a.start);
    await commitEntries(next);
    refreshPending();
    if (session) void runSync(session.user.id);
  };

  const openDaySummary = (day: string) => {
    setSummaryDay(day);
    setTab("summary");
  };

  const changeReadOnly = (value: boolean) => {
    setReadOnly(value);
    persistReadOnly(value);
  };

  const afterEntryChange = async (next: WorkEntry[], changed: WorkEntry) => {
    await commitEntries(next);
    const pending = countPending(next, settingsRef.current);
    setSync((current) => ({ ...current, pending }));
    if (session) {
      try {
        const serverTime = await pushEntry(session.user.id, changed);
        if (serverTime !== null) {
          const confirmed = entriesRef.current.map((entry) =>
            entry.id === changed.id
              ? { ...entry, updatedAt: serverTime, pending: false }
              : entry
          );
          await commitEntries(confirmed);
          const nextSync = {
            ...sync,
            pending: countPending(confirmed, settingsRef.current),
          };
          setSync(nextSync);
          await persistSyncState(nextSync);
        }
      } catch (error) {
        const nextSync = {
          ...sync,
          pending,
          error: error instanceof Error ? error.message : "Upload failed",
        };
        setSync(nextSync);
        await persistSyncState(nextSync);
      }
    }
  };

  const saveEntry = async (entry: WorkEntry) => {
    const next = [...entriesRef.current.filter((e) => e.id !== entry.id), entry];
    setEditor(null);
    await afterEntryChange(next, entry);
  };

  const deleteEntry = async (entry: WorkEntry) => {
    const deleted = {
      ...entry,
      deleted: true,
      updatedAt: Date.now(),
      pending: true,
    };
    const next = entriesRef.current.map((e) => (e.id === entry.id ? deleted : e));
    setEditor(null);
    await afterEntryChange(next, deleted);
  };

  const updateSettings = async (patch: Partial<Settings>) => {
    const next = {
      ...settingsRef.current,
      ...patch,
      updatedAt: Date.now(),
      pending: true,
    };
    await commitSettings(next);
    const pending = countPending(entriesRef.current, next);
    setSync((current) => ({ ...current, pending }));
    if (session) {
      const userId = session.user.id;
      if (settingsPushTimer.current) {
        window.clearTimeout(settingsPushTimer.current);
      }
      settingsPushTimer.current = window.setTimeout(async () => {
        const latest = settingsRef.current;
        try {
          const serverTime = await pushSettings(userId, latest);
          if (serverTime !== null) {
            const confirmed = {
              ...latest,
              updatedAt: serverTime,
              pending: false,
            };
            await commitSettings(confirmed);
            const nextSync = {
              ...sync,
              pending: countPending(entriesRef.current, confirmed),
            };
            setSync(nextSync);
            await persistSyncState(nextSync);
          }
        } catch (error) {
          const nextSync = {
            ...sync,
            pending: countPending(entriesRef.current, latest),
            error: error instanceof Error ? error.message : "Settings upload failed",
          };
          setSync(nextSync);
          await persistSyncState(nextSync);
        }
      }, 800);
    }
  };

  const signOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setSession(null);
    setTab("today");
  };

  if (!booted) {
    return (
      <div className="app-shell">
        <div className="empty">Loading…</div>
      </div>
    );
  }

  if (!session) {
    return <LoginView />;
  }

  const pending = sync.pending;

  return (
    <div className="app-shell">
      <header className="app-head">
        <div>
          <h1>TaskTick</h1>
          <div className="muted small">{session.user.email}</div>
        </div>
        <div className="sync-badge">
          {syncing ? "Syncing…" : pending > 0 ? `${pending} pending` : "Logged in"}
        </div>
      </header>

      <main className="app-main">
        {tab === "today" && (
          <>
            <TimerView
              running={running}
              readOnly={readOnly}
              onStart={startTimer}
              onStop={stopTimer}
            />
            <TodayView
              entries={entries}
              settings={settings}
              readOnly={readOnly}
              onEdit={(entry) => setEditor({ mode: "edit", entry })}
              onAdd={addPastEntry}
            />
          </>
        )}
        {tab === "history" && (
          <HistoryView
            entries={entries}
            readOnly={readOnly}
            onEdit={(entry) => setEditor({ mode: "edit", entry })}
            onAdd={addPastEntry}
            onOpenDay={openDaySummary}
          />
        )}
        {tab === "summary" && (
          <Suspense fallback={<div className="empty">Loading charts…</div>}>
            <SummaryView
              key={summaryDay ?? "auto"}
              entries={entries}
              settings={settings}
              initialDay={summaryDay ?? undefined}
              onSettingsChange={updateSettings}
            />
          </Suspense>
        )}
        {tab === "settings" && (
          <SettingsView
            settings={settings}
            entries={entries}
            sync={sync}
            email={session.user.email ?? ""}
            readOnly={readOnly}
            onReadOnlyChange={changeReadOnly}
            onSettingsChange={updateSettings}
            onImport={importEntries}
            onSyncNow={() => void runSync(session.user.id)}
            onSignOut={signOut}
          />
        )}
      </main>

      <nav className="tabs">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={tab === item.id ? "active" : ""}
            onClick={() => {
              setSummaryDay(null);
              setTab(item.id);
            }}
          >
            <em>{item.icon}</em>
            {item.label}
          </button>
        ))}
      </nav>

      {editor && (
        <EntryEditor
          key={editor.entry.id}
          draft={editor}
          entries={entries}
          settings={settings}
          onSave={saveEntry}
          onDelete={deleteEntry}
          onClose={() => setEditor(null)}
        />
      )}
    </div>
  );
}
