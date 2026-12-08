import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import type { Session } from "@supabase/supabase-js";
import type { EditorDraft, Settings, WorkEntry } from "./types";
import { supabase } from "./lib/supabase";
import { loadReadOnly, persistReadOnly } from "./lib/db";
import { pushEntry, pushSettings, syncAll } from "./lib/sync";
import { subscribeRealtime } from "./lib/realtime";
import { createStore } from "./app/store";
import { createSyncController } from "./app/syncController";
import { browserPersistence, loadLocalState } from "./app/boot";
import { pastEntryDraft } from "./app/drafts";
import { useTimer } from "./app/useTimer";
import { TimerView } from "./features/Timer/TimerView";
import { TimerNotes } from "./features/Timer/TimerNotes";
import { EntryEditor } from "./features/Timer/EntryEditor";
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

/** Re-sync on focus only if the last sync is older than this. */
const STALE_SYNC_MS = 60_000;

export default function App() {
  const [store] = useState(() => createStore(browserPersistence));
  const [controller] = useState(() =>
    createSyncController(store, { syncAll, pushEntry, pushSettings })
  );
  const { entries, settings, sync, syncing } = useSyncExternalStore(
    store.subscribe,
    store.getState
  );

  const [booted, setBooted] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [tab, setTab] = useState<Tab>("today");
  const [summaryDay, setSummaryDay] = useState<string | null>(null);
  const [editor, setEditor] = useState<EditorDraft | null>(null);
  const [readOnly, setReadOnly] = useState(false);
  const { running, restore, start, pause, resume, setNotes, stop } = useTimer(setEditor);
  const userId = session?.user.id ?? null;

  const applySession = useCallback(
    (next: Session | null) => {
      setSession(next);
      controller.setUser(next?.user.id ?? null);
      if (next) void controller.runSync();
    },
    [controller]
  );

  // Load the local cache, then the saved session (which triggers a sync).
  useEffect(() => {
    let active = true;
    (async () => {
      const local = await loadLocalState();
      if (!active) return;
      store.hydrate(local);
      restore();
      setReadOnly(loadReadOnly());
      controller.setReady();
      setBooted(true);

      if (supabase) {
        const { data } = await supabase.auth.getSession();
        if (!active) return;
        applySession(data.session);
      }
    })();
    return () => {
      active = false;
    };
  }, [store, controller, restore, applySession]);

  useEffect(() => {
    if (!supabase) return;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, next) => applySession(next));
    return () => subscription.unsubscribe();
  }, [applySession]);

  useEffect(() => {
    if (!userId) return;
    return subscribeRealtime(userId, {
      onEntry: (entry) => void controller.applyRemoteEntry(entry),
      onEntryDeleted: (id) => void controller.applyRemoteDelete(id),
      onSettings: (remote) => void controller.applyRemoteSettings(remote),
    });
  }, [controller, userId]);

  useEffect(() => {
    const handleOnline = () => void controller.runSync();
    const handleVisible = () => {
      if (document.visibilityState === "visible") controller.syncIfStale(STALE_SYNC_MS);
    };
    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisible);
    return () => {
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisible);
    };
  }, [controller]);

  useEffect(() => () => controller.dispose(), [controller]);

  const addPastEntry = () => setEditor(pastEntryDraft(Date.now()));
  const editEntry = (entry: WorkEntry) => setEditor({ mode: "edit", entry });

  const saveEntry = (entry: WorkEntry) => {
    setEditor(null);
    void controller.saveEntry(entry);
  };

  const saveEntries = (saved: WorkEntry[]) => {
    setEditor(null);
    void controller.saveEntries(saved);
  };

  const deleteEntry = (entry: WorkEntry) => {
    setEditor(null);
    void controller.deleteEntry(entry);
  };

  const updateSettings = (patch: Partial<Settings>) => {
    void controller.updateSettings(patch);
  };

  const importEntries = (imported: WorkEntry[]) => {
    void controller.importEntries(imported);
  };

  const openDaySummary = (day: string) => {
    setSummaryDay(day);
    setTab("summary");
  };

  const changeReadOnly = (value: boolean) => {
    setReadOnly(value);
    persistReadOnly(value);
  };

  const signOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    applySession(null);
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
              onStart={start}
              onPause={pause}
              onResume={resume}
              onStop={stop}
            >
              {running && (
                <TimerNotes
                  key={running.startedAt}
                  running={running}
                  readOnly={readOnly}
                  onChange={setNotes}
                />
              )}
            </TimerView>
            <TodayView
              entries={entries}
              settings={settings}
              readOnly={readOnly}
              onEdit={editEntry}
              onAdd={addPastEntry}
            />
          </>
        )}
        {tab === "history" && (
          <HistoryView
            entries={entries}
            readOnly={readOnly}
            onEdit={editEntry}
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
            onSyncNow={() => void controller.runSync()}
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
          onSaveMany={saveEntries}
          onDelete={deleteEntry}
          onClose={() => setEditor(null)}
        />
      )}
    </div>
  );
}
