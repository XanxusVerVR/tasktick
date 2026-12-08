// End-to-end UI check against a fully mocked Supabase.
//
// Signs in with a fake session and answers every Supabase request from
// memory, so it needs no account, never touches the real project, and can
// run in CI. Every request to any host other than the local server is
// blocked and reported as a failure.
//
// Usage:
//   npm run build && npm run test:ui          # checks the production build
//   node scripts/ui-check.mjs --url http://127.0.0.1:5173/   # a running dev server
//
// Needs Google Chrome (as scripts/smoke.mjs does).
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { loadEnv } from "vite";

// ---------- options ----------

const args = process.argv.slice(2);
const urlArg = args.includes("--url") ? args[args.indexOf("--url") + 1] : null;
const mode = urlArg ? "development" : "production";
const env = loadEnv(mode, process.cwd(), "VITE_");
const ref = env.VITE_SUPABASE_URL?.match(/^https:\/\/([^.]+)\.supabase\.co/)?.[1];
if (!ref) {
  console.error(`VITE_SUPABASE_URL is not set for mode "${mode}"; the app would skip sign-in.`);
  process.exit(1);
}

// ---------- dates (the app works in GMT+8) ----------

const GMT8 = 8 * 3600e3;
const DAY = 86400e3;
const pad = (n) => String(n).padStart(2, "0");
const dayKey = (ms) => {
  const d = new Date(ms + GMT8);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
const now = new Date(Date.now() + GMT8);
const todayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - GMT8;
const at = (dayOffset, h, m = 0) => todayStart + dayOffset * DAY + (h * 60 + m) * 60e3;
const today = dayKey(todayStart);
const yesterday = dayKey(at(-1, 12));
const d90Start = dayKey(at(-89, 12));
const iso = (ms) => new Date(ms).toISOString();

// ---------- fake backend ----------

const user = {
  id: "00000000-0000-4000-8000-000000000001",
  aud: "authenticated",
  role: "authenticated",
  email: "ui-check@example.test",
  app_metadata: {},
  user_metadata: {},
  created_at: iso(Date.now()),
};
const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + DAY / 1000;
const session = {
  access_token: `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({
    sub: user.id,
    email: user.email,
    exp,
    role: "authenticated",
    aud: "authenticated",
  })}.fake-signature`,
  token_type: "bearer",
  expires_in: DAY / 1000,
  expires_at: exp,
  refresh_token: "fake-refresh-token",
  user,
};

const entryRow = (id, title, category, tags, start, end, note, details = {}) => ({
  id,
  title,
  category,
  tags,
  start_at: iso(start),
  end_at: iso(end),
  note,
  details,
  updated_at: iso(Date.now() - 3600e3),
  deleted: false,
});
const remoteEntries = [
  entryRow("e1", "Deck design", "Consulting", ["client", "deck", "review", "extra"], at(0, 9), at(0, 10, 30), "Reviewed with the client", { location: ["Office"], people: ["Amy", "Bob"] }),
  entryRow("e2", "Code review", null, [], at(0, 11), at(0, 11, 45), null),
  entryRow("e3", "Deck design", "Consulting", ["deck"], at(-1, 14), at(-1, 16), null),
  entryRow("e4", "Planning", "Internal", ["ops"], at(-3, 10), at(-3, 11), "Q1 plan"),
];
const remoteSettings = {
  data: { categoryName: "Project", categoryOptions: ["Consulting"], theme: "dark" },
  updated_at: iso(Date.now() - 7200e3),
};

// ---------- checks ----------

const failures = [];
let section = "";
const begin = (name) => {
  section = name;
  console.log(name);
};
function check(name, actual, expected) {
  const pass =
    expected instanceof RegExp
      ? expected.test(String(actual))
      : JSON.stringify(actual) === JSON.stringify(expected);
  if (pass) {
    console.log(`  ✓ ${name}`);
  } else {
    failures.push(name);
    console.log(`  ✗ ${name}\n      expected: ${expected instanceof RegExp ? expected : JSON.stringify(expected)}\n      actual:   ${JSON.stringify(actual)}`);
  }
}

// ---------- server ----------

let server;
let baseUrl = urlArg;
if (!baseUrl) {
  const port = 4317;
  // The build is made for /tasktick/; preview must serve it under the same base.
  // Run the vite binary directly (not via npx) so kill() stops the server.
  server = spawn(
    "node_modules/.bin/vite",
    ["preview", "--base", "/tasktick/", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
    { stdio: "ignore" }
  );
  baseUrl = `http://127.0.0.1:${port}/tasktick/`;
  const deadline = Date.now() + 20_000;
  for (;;) {
    try {
      if ((await fetch(baseUrl)).ok) break;
    } catch {
      // not up yet
    }
    if (Date.now() > deadline) throw new Error(`vite preview did not start at ${baseUrl}`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}
const local = new URL(baseUrl);

// ---------- browser ----------

const browser = await chromium.launch({ channel: "chrome" });
const pushes = [];
const blocked = [];
const errors = [];

try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: "block", // a service worker's requests would bypass routing
  });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: local.origin });
  await context.routeWebSocket(/./, () => {}); // Realtime: accept nothing, connect nowhere

  await context.route(
    (url) => url.host !== local.host,
    async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (!url.hostname.endsWith(".supabase.co")) {
        blocked.push(request.url());
        return route.abort();
      }
      const wantsObject = (request.headers()["accept"] ?? "").includes("vnd.pgrst.object");
      const json = (status, body) =>
        route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

      if (url.pathname.startsWith("/auth/v1/user")) return json(200, user);
      if (url.pathname.startsWith("/auth/v1/logout")) return route.fulfill({ status: 204 });
      if (url.pathname.startsWith("/auth/")) return json(200, session);

      const table = url.pathname.replace("/rest/v1/", "");
      const method = request.method();
      if (method === "DELETE") return json(200, []);
      if (method === "POST") {
        const body = JSON.parse(request.postData() ?? "null");
        const rows = Array.isArray(body) ? body : [body];
        pushes.push({ table, rows });
        const stamp = iso(Date.now());
        const reply =
          table === "entries"
            ? rows.map((row) => ({ id: row.id, updated_at: stamp }))
            : [{ updated_at: stamp }];
        return json(201, wantsObject ? reply[0] : reply);
      }
      if (table === "entries") return json(200, remoteEntries);
      if (table === "settings") return json(200, wantsObject ? remoteSettings : [remoteSettings]);
      blocked.push(`${method} ${request.url()}`);
      return route.abort();
    }
  );

  const page = await context.newPage();
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(
    ([key, value]) => {
      // Seed the session once; later reloads keep whatever the app stored.
      if (!sessionStorage.getItem("ui-check-seeded")) {
        localStorage.setItem(key, value);
        sessionStorage.setItem("ui-check-seeded", "1");
      }
    },
    [`sb-${ref}-auth-token`, JSON.stringify(session)]
  );

  const text = (selector) => page.locator(selector).first().innerText();
  const texts = (selector) => page.locator(selector).allInnerTexts();
  const openTab = (name) => page.locator(".tabs button", { hasText: name }).click();
  const settle = (ms = 400) => page.waitForTimeout(ms);
  const lastPush = (table) => pushes.filter((push) => push.table === table).at(-1)?.rows;

  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.waitForSelector(".app-head h1", { timeout: 15_000 });
  await page.waitForFunction(() => document.querySelectorAll(".entry-row").length === 2, null, {
    timeout: 15_000,
  });
  await settle();

  begin("Today");
  check("signed in with the fake session", await text(".app-head .muted"), user.email);
  check("synced, nothing pending", await text(".sync-badge"), "Logged in");
  check("today total", await text(".total-card"), "Today total\n2h 15m\n2 entries");
  const digest = [
    `Daily summary (${today})`,
    "Total: 2h 15m (2 entries)",
    "",
    "1. Consulting  1h 30m (1 entry)",
    "2. No category  45m (1 entry)",
  ].join("\n");
  check("today digest", await text(".summary-box"), digest);
  check("entry rows, newest first, with tags and note", await texts(".entry-row"), [
    "Code review\n11:00:00–11:45:00\n45m",
    "Consulting\n09:00:00–10:30:00 · Deck design\nclient\ndeck\nreview\n+1\n1h 30m\n📝",
  ]);

  begin("Editing an entry");
  await page.locator(".entry-row").first().click();
  check("edit sheet opens", await text(".sheet h3"), "Edit entry");
  const tagInput = page.locator('.sheet input[placeholder="New tag"]');
  await tagInput.fill("  urgent   fix ");
  await tagInput.press("Enter");
  await tagInput.fill("URGENT FIX");
  await page.locator(".sheet .inline-add button").click();
  check("tag input clears after adding", await tagInput.inputValue(), "");
  check("new tag cleaned; case-insensitive duplicate ignored", await page.locator(".sheet .chip.on", { hasText: /^urgent fix/ }).count(), 1);
  const editCategory = page.locator('.sheet select[aria-label="Category"]');
  check("an entry without a category is not given one", await editCategory.inputValue(), "");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  check("saving still needs a category", await text(".sheet .error"), "Category is required.");
  await editCategory.selectOption("Consulting");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await settle(800);
  check("save uploads the edited entry", lastPush("entries")?.map((row) => [row.title, row.tags]), [["Code review", ["urgent fix"]]]);
  check("upload confirmed, nothing pending", await text(".sync-badge"), "Logged in");

  begin("Timer");
  await page.locator(".timer-big").click();
  check("timer starts", await text(".timer-big small"), "Stop");
  check("auto-stop hint", await text(".timer-card .hint"), "Auto-stops after 8 hours.");
  const noteInput = page.getByLabel("New note");
  await noteInput.fill("first note");
  await noteInput.press("Enter");
  check("note added while running", await texts(".timer-note-text"), ["first note"]);
  check("note input clears after adding", await noteInput.inputValue(), "");
  await settle(1100);
  const runningElapsed = await text(".timer-big strong");
  await page.locator(".timer-pause").click();
  check("pause freezes the timer", await text(".timer-big small"), "Stop");
  check("pause label", await text(".timer-pause"), "Resume");
  check("paused hint", await text(".timer-card .hint"), "Paused. Elapsed time is frozen until you resume; auto-stops after 8 hours paused.");
  await settle(1100);
  check("elapsed does not tick while paused", await text(".timer-big strong"), runningElapsed);
  await page.locator(".timer-pause").click();
  check("resume label", await text(".timer-pause"), "Pause");
  await noteInput.fill("not added yet");
  await settle(50);
  await page.locator(".timer-big").click();
  check("stopping asks for a name", await text(".sheet h3"), "What were you working on?");
  check("stopping offers today's entries to continue", (await texts(".sheet .field > label"))[0], "Continue");
  check(
    "notes split over the paused timer's entries",
    await page.locator(".sheet textarea").evaluateAll((areas) => areas.map((area) => area.value.replace(/^\d\d:\d\d /, ""))),
    ["first note", "not added yet"]
  );
  await page.locator(".sheet .icon-btn").click();

  begin("Copy");
  await page.locator(".card .actions button", { hasText: "Copy" }).click();
  await settle();
  check("copy toast", await text(".toast"), "Copied");
  check(
    "clipboard holds the digest",
    await page.evaluate(() => navigator.clipboard.readText()),
    [
      `Daily summary (${today})`,
      "Total: 2h 15m (2 entries)",
      "",
      "1. Consulting  2h 15m (2 entries)",
    ].join("\n")
  );

  begin("History");
  await openTab("History");
  await settle();
  const days = await texts(".day-head");
  check("one block per day, newest first", days.map((day) => day.split(" ")[0]), [today, yesterday, dayKey(at(-3, 12))]);
  check("day total", days[0], `${today} ›\n2h 15m · 2 entries`);
  await page.locator(".history-search input").fill("deck");
  await settle();
  check("search summary", await text(".history-search ~ .muted.small"), '2 entries match "deck".');
  check("search results", await page.locator(".entry-row").count(), 2);
  await page.locator(".history-search button").click();
  await page.locator(".day-link").nth(1).click();
  await settle();
  check("day link opens that day's summary", await text(".range-nav .mid"), `Daily\n${yesterday}`);

  begin("Summary");
  check("day: quick option", await texts(".quick button.on"), ["Yesterday"]);
  check("day: totals", await texts(".summary-meta span"), ["Total: 2h 00m", "1 entry"]);
  for (const [button, name, quick] of [
    ["Week", "Weekly", "This week"],
    ["Month", "Monthly", "This month"],
  ]) {
    await page.getByRole("button", { name: button, exact: true }).click();
    await settle();
    check(`${button.toLowerCase()}: period name`, await text(".range-nav .mid"), new RegExp(`^${name}\\n`));
    check(`${button.toLowerCase()}: quick option`, await texts(".quick button.on"), [quick]);
  }
  await page.getByRole("button", { name: "90 days", exact: true }).click();
  await settle();
  check("90 days: range", await text(".range-nav .mid"), `90-day\n${d90Start} – ${today}`);
  check("90 days: quick option", await texts(".quick button.on"), ["Last 90 days"]);
  check(
    "90 days: summary text",
    await text(".summary-box"),
    [
      `90-day summary (${d90Start} – ${today})`,
      "Total: 5h 15m (4 entries)",
      "",
      "1. Consulting  4h 15m (3 entries)",
      "2. Internal  1h 00m (1 entry)",
    ].join("\n")
  );
  check("90 days: category chart legends", (await texts(".legend-row")).map((row) => row.split("\n")[0]), [
    "Consulting",
    "Internal",
  ]);
  await page.locator(".legend-row").first().click();
  const detail = await text(".sheet");
  check("legend opens a detail sheet", detail.split("\n").slice(0, 3), ["Consulting", "×", "4h 15m · 3 entries"]);
  check("detail lists entries with dates", detail, new RegExp(`${yesterday} 14:00:00–16:00:00 · Deck design`));
  await page.locator(".sheet .icon-btn").click();

  await page.locator(".summary-row").first().click();
  check("merged row expands into titles", await text(".group-subrow"), "Deck design\n3h 30m · 2 entries");
  await page.locator(".summary-card .switch").click();
  await settle();
  check("work item summary after toggling", (await text(".summary-box")).split("\n").slice(3), [
    "1. Consulting | Deck design | 3h 30m | 2 entries",
    "2. Internal | Planning | 1h 00m | 1 entry",
    "3. Consulting | Code review | 45m | 1 entry",
  ]);
  await page.locator('label:has-text("Include tags") input').check();
  await page.locator('label:has-text("Include notes") input').check();
  await settle();
  const withExtras = await text(".summary-box");
  check("summary includes tags", withExtras, /3\. Consulting \| Code review \| urgent fix \| 45m \| 1 entry/);
  check("summary includes notes", withExtras, /\nNotes:\n.* \| Internal \| Planning \| Q1 plan\n/);

  begin("Settings");
  await openTab("Settings");
  await settle(1000); // let the debounced settings upload finish
  check("switches are labelled", await texts(".switchline span"), ["Read-only on this device", "Merge by category"]);
  check("retention text", await page.locator(".card", { hasText: "Data retention" }).innerText(), /Keeps entries from the last 2 years/);
  const optionInput = page.locator('input[placeholder="Add option"]');
  await optionInput.fill("  Customer   Support ");
  await optionInput.press("Enter");
  await optionInput.fill("customer support");
  await optionInput.press("Enter");
  check("category option added once, cleaned", await page.locator(".card", { hasText: "Category options" }).locator(".chip").allInnerTexts(), ["Consulting ×", "Customer Support ×"]);
  await page.getByRole("button", { name: "Light" }).click();
  await settle();
  check("theme switches", await page.evaluate(() => document.documentElement.dataset.theme), "light");

  await page.locator(".switchline .switch").first().click();
  await openTab("Today");
  await settle();
  check("read-only disables the timer", await page.locator(".timer-big").isDisabled(), true);
  check("read-only label", await text(".timer-big small"), "View only");
  await openTab("Settings");
  await page.locator(".switchline .switch").first().click();
  await settle(1200);
  check("settings uploaded after edits", lastPush("settings")?.[0]?.data, {
    categoryName: "Project",
    categoryOptions: ["Consulting", "Customer Support"],
    theme: "light",
    mergeByCategory: false,
    includeNotes: true,
    includeTags: true,
    settingsVersion: 2,
  });
  check("nothing pending at the end", await text(".sync-badge"), "Logged in");

  begin("Adding a past entry");
  await openTab("Today");
  await settle();
  await page.getByRole("button", { name: "+ Add past entry" }).click();
  check("add sheet opens", await text(".sheet h3"), "What were you working on?");
  check("add sheet does not offer Continue", (await texts(".sheet .field > label")).includes("Continue"), false);
  const category = page.locator('.sheet select[aria-label="Category"]');
  check("category preselects the most recent use", await category.inputValue(), "Consulting");
  await category.selectOption("");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  check("a category is required", await text(".sheet .error"), "Category is required.");
  await category.selectOption("Consulting");
  const [startInput, endInput] = await page.locator('.sheet input[type="datetime-local"]').all();
  await page.locator(".combobox input").fill("Retro");
  await startInput.fill(`${today}T13:00:00`);
  await endInput.fill(`${today}T12:00:00`);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  check("end must be after start", await text(".sheet .error"), "End must be after start.");
  await endInput.fill(`${today}T13:30:00`);
  check("duration follows the times", await page.locator(".sheet .muted.small").innerText(), "Duration: 30m");
  check("details: the category's fields are shown", await texts(".sheet .detail-field > label"), ["Location", "People"]);
  await page.getByRole("button", { name: "Location: Office" }).click();
  await page.getByRole("button", { name: "People: Amy" }).click();
  await page.getByRole("button", { name: "People: Bob" }).click();
  await page.getByRole("button", { name: "More fields" }).click();
  const modeInput = page.locator('.sheet input[placeholder="New mode"]');
  await modeInput.fill("Remote");
  await modeInput.press("Enter");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await settle(800);
  check("new entry listed first, shown by category", (await texts(".entry-row .entry-title"))[0], "Consulting");
  check("new entry uploaded", lastPush("entries")?.map((row) => [row.title, row.deleted]), [["Retro", false]]);
  check("details uploaded", lastPush("entries")?.[0]?.details, { location: ["Office"], people: ["Amy", "Bob"], mode: ["Remote"] });
  await page.getByRole("button", { name: "+ Add past entry" }).click();
  check(
    "details: the next entry fills in the category's last values",
    await page.locator(".sheet .detail-chip.on").allInnerTexts(),
    ["Office", "Amy", "Bob", "Remote"]
  );
  await page.locator(".sheet .icon-btn").click();
  check("today total includes it", await text(".total-card .big"), "2h 45m");

  begin("Deleting an entry");
  await page.locator(".entry-row", { hasText: "Retro" }).click();
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("button", { name: "Delete" }).click();
  check("cancelled delete keeps the sheet open", await text(".sheet h3"), "Edit entry");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete" }).click();
  await settle(800);
  check("deleted entry disappears", await texts(".entry-row .entry-title"), ["Consulting", "Consulting"]);
  check("deletion uploaded as a tombstone", lastPush("entries")?.map((row) => [row.title, row.deleted]), [["Retro", true]]);
  check("today total back to before", await text(".total-card .big"), "2h 15m");

  begin("Export and import");
  await openTab("Settings");
  await settle();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export JSON" }).click(),
  ]);
  check("export file name", download.suggestedFilename(), /^tasktick-\d+\.json$/);
  const exported = JSON.parse(await readFile(await download.path(), "utf8"));
  check("export includes every entry, deleted ones flagged", exported.entries.map((e) => [e.title, e.deleted]).sort(), [
    ["Code review", false],
    ["Deck design", false],
    ["Deck design", false],
    ["Planning", false],
    ["Retro", true],
  ]);
  const pushesBeforeImport = pushes.length;
  await page.locator('input[type="file"]').setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        entries: [
          { id: "imported-1", title: "Imported task", category: "Consulting", tags: ["old"], start: `${dayKey(at(-5, 12))} 09:00:00`, end: `${dayKey(at(-5, 12))} 10:00:00` },
          { id: "bad", title: "", start: "nope", end: "nope" },
        ],
      })
    ),
  });
  await settle(1000);
  check("import reports what it kept", await page.locator(".card", { hasText: "Backup" }).locator(".muted.small").innerText(), "Imported 1 entry.");
  check(
    "imported entry is synced",
    pushes.slice(pushesBeforeImport).some((push) => push.table === "entries" && push.rows.some((row) => row.id === "imported-1")),
    true
  );
  await openTab("History");
  await page.locator(".history-search input").fill("imported");
  await settle();
  check("imported entry appears in History", await texts(".entry-row .entry-title"), ["Consulting"]);
  await page.locator(".history-search button").click();

  begin("Reload");
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector(".app-head h1");
  await settle();
  check("theme kept after reload", await page.evaluate(() => document.documentElement.dataset.theme), "light");
  check("entries kept after reload", await page.locator(".entry-row").count(), 2);

  begin("Sign out");
  await openTab("Settings");
  await page.getByRole("button", { name: "Sign out" }).click();
  await settle();
  check("signing out returns to the login screen", await page.getByRole("button", { name: "Create account" }).first().isVisible(), true);

  begin("Safety");
  check("no request left the machine", blocked, []);
  check("no console errors", errors, []);
} catch (error) {
  // A step that cannot continue (e.g. an element never appears) ends the run.
  failures.push(`aborted in "${section}"`);
  console.log(`  ✗ aborted in "${section}": ${error.message.split("\n")[0]}`);
} finally {
  await browser.close();
  server?.kill();
}

if (failures.length > 0) {
  console.log(`\n${failures.length} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll UI checks passed.");
