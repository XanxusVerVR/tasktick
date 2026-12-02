import { useRef, useState } from "react";
import type { Settings, SyncState, WorkEntry } from "../../types";
import { buildTagPool } from "../../lib/suggestions";
import { entryCountLabel } from "../../lib/summary";
import { downloadFile, parseJSONBackup, toCSV, toJSON } from "../../lib/export";
import { fmtDate, fmtDateTime, retentionCutoffMs } from "../../lib/time";

type Props = {
  settings: Settings;
  entries: WorkEntry[];
  sync: SyncState;
  email: string;
  readOnly: boolean;
  onReadOnlyChange: (value: boolean) => void;
  onSettingsChange: (patch: Partial<Settings>) => void;
  onImport: (entries: WorkEntry[]) => void;
  onSyncNow: () => void;
  onSignOut: () => void;
};

export function SettingsView({
  settings,
  entries,
  sync,
  email,
  readOnly,
  onReadOnlyChange,
  onSettingsChange,
  onImport,
  onSyncNow,
  onSignOut,
}: Props) {
  const [optionInput, setOptionInput] = useState("");
  const [importMessage, setImportMessage] = useState("");
  const fileInput = useRef<HTMLInputElement | null>(null);
  const tagPool = buildTagPool(entries);

  const addOption = () => {
    const clean = optionInput.trim().replace(/\s+/g, " ");
    if (!clean) return;
    if (settings.categoryOptions.some((o) => o.toLowerCase() === clean.toLowerCase())) {
      setOptionInput("");
      return;
    }
    onSettingsChange({
      categoryOptions: [...settings.categoryOptions, clean],
    });
    setOptionInput("");
  };

  const removeOption = (option: string) => {
    onSettingsChange({
      categoryOptions: settings.categoryOptions.filter((o) => o !== option),
    });
  };

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      const imported = parseJSONBackup(text);
      onImport(imported);
      setImportMessage(`Imported ${entryCountLabel(imported.length)}.`);
    } catch (error) {
      setImportMessage(
        error instanceof Error ? `Import failed: ${error.message}` : "Import failed."
      );
    }
    if (fileInput.current) fileInput.current.value = "";
  };

  return (
    <div className="stack">
      <div className="card">
        <div className="chart-title">Device</div>
        <div className="switchline">
          <span>Read-only on this device</span>
          <button
            type="button"
            className={`switch${readOnly ? " on" : ""}`}
            aria-pressed={readOnly}
            onClick={() => onReadOnlyChange(!readOnly)}
          />
        </div>
        <div className="muted small">
          Local to this device; not synced. Viewing, copying and exporting still work.
        </div>
      </div>

      <div className="card">
        <div className="chart-title">Category: {settings.categoryName}</div>
        <div className="field">
          <label>Category name</label>
          <input
            className="input"
            type="text"
            value={settings.categoryName}
            onChange={(event) =>
              onSettingsChange({ categoryName: event.target.value })
            }
          />
        </div>
        <div className="field">
          <label>Category options</label>
          {settings.categoryOptions.length > 0 && (
            <div className="chips">
              {settings.categoryOptions.map((option) => (
                <button
                  key={option}
                  type="button"
                  className="chip gray"
                  onClick={() => removeOption(option)}
                >
                  {option} ×
                </button>
              ))}
            </div>
          )}
          <div className="inline-add">
            <input
              className="input"
              type="text"
              value={optionInput}
              placeholder="Add option"
              onChange={(event) => setOptionInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  addOption();
                }
              }}
            />
            <button type="button" className="btn ghost small" onClick={addOption}>
              Add
            </button>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="chart-title">Tags</div>
        {tagPool.length === 0 ? (
          <div className="muted small">No tags yet. Add one when saving an entry.</div>
        ) : (
          <div className="chips">
            {tagPool.map((item) => (
              <span key={item.tag} className="chip gray">
                {item.tag} · {item.count}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <div className="chart-title">Theme</div>
        <div className="seg">
          <button
            type="button"
            className={settings.theme === "dark" ? "on" : ""}
            onClick={() => onSettingsChange({ theme: "dark" })}
          >
            Dark
          </button>
          <button
            type="button"
            className={settings.theme === "light" ? "on" : ""}
            onClick={() => onSettingsChange({ theme: "light" })}
          >
            Light
          </button>
        </div>
        <div className="switchline">
          <span>Merge by category</span>
          <button
            type="button"
            className={`switch${settings.mergeByCategory ? " on" : ""}`}
            aria-pressed={settings.mergeByCategory}
            onClick={() =>
              onSettingsChange({ mergeByCategory: !settings.mergeByCategory })
            }
          />
        </div>
      </div>

      <div className="card">
        <div className="chart-title">Account</div>
        <div className="sync-line">Logged in as {email}</div>
        <button type="button" className="btn ghost" onClick={onSignOut}>
          Sign out
        </button>
      </div>

      <div className="card">
        <div className="chart-title">Sync</div>
        <div className="sync">
          <div>Last synced: {sync.lastSyncedAt ? fmtDateTime(sync.lastSyncedAt) : "Not synced yet"}</div>
          <div>Pending uploads: {sync.pending}</div>
          {sync.error && <div className="error">{sync.error}</div>}
        </div>
        <button type="button" className="btn ghost" onClick={onSyncNow}>
          Sync now
        </button>
      </div>

      <div className="card">
        <div className="chart-title">Data retention</div>
        <div className="sync-line">
          Keeps entries from the last 2 years (since {fmtDate(retentionCutoffMs())}).
          Older entries are removed on sync and by a daily database job.
        </div>
        <button type="button" className="btn ghost" onClick={onSyncNow}>
          Clean up now
        </button>
      </div>

      <div className="card">
        <div className="chart-title">Backup</div>
        <div className="actions">
          <button
            type="button"
            className="btn ghost"
            onClick={() =>
              downloadFile(
                `tasktick-${Date.now()}.json`,
                toJSON(entries),
                "application/json"
              )
            }
          >
            Export JSON
          </button>
          <button
            type="button"
            className="btn ghost"
            onClick={() =>
              downloadFile(`tasktick-${Date.now()}.csv`, toCSV(entries), "text/csv")
            }
          >
            Export CSV
          </button>
          <button
            type="button"
            className="btn ghost"
            onClick={() => fileInput.current?.click()}
            disabled={readOnly}
          >
            Import JSON
          </button>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void handleImportFile(file);
          }}
        />
        {importMessage && <div className="muted small">{importMessage}</div>}
      </div>
    </div>
  );
}
