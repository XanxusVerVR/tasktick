import { chromium } from "playwright-core";

const email = `tasktick-ui-${Date.now()}@example.com`;
const password = "TestTick!2345";
const gmt8 = new Date(Date.now() + 8 * 3600000);
const todayKey = `${gmt8.getUTCFullYear()}-${String(gmt8.getUTCMonth() + 1).padStart(2, "0")}-${String(gmt8.getUTCDate()).padStart(2, "0")}`;

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
});
const errors = [];
page.on("console", (message) => {
  if (message.type() === "error") errors.push(`console: ${message.text()}`);
});
page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
page.on("response", (response) => {
  if (response.status() >= 400) {
    console.log("bad response:", response.status(), response.url());
  }
});

await page.goto("http://127.0.0.1:5173/", { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Create account" }).first().click();
await page.locator("form input[type=email]").fill(email);
await page.locator("form input[type=password]").fill(password);
await page.locator("form button[type=submit]").click();
await page.waitForSelector(".app-head h1", { timeout: 15000 });

// Wait for the first cloud sync before seeding local data, otherwise that sync
// can overwrite the seeded IndexedDB entries with the pre-seed (empty) state.
await page.waitForFunction(
  async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("keyval-store", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("keyval");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const state = await new Promise((resolve, reject) => {
      const tx = db.transaction("keyval", "readonly");
      const request = tx.objectStore("keyval").get("tasktick:sync");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return typeof state?.lastSyncedAt === "number";
  },
  { timeout: 20000 }
);

const seeded = await page.evaluate(() => {
  const GMT8 = 8 * 3600000;
  const dayMs = 86400000;
  const now = Date.now();
  const p = new Date(now + GMT8);
  const todayUtc = Date.UTC(p.getUTCFullYear(), p.getUTCMonth(), p.getUTCDate());
  const todayStart = todayUtc - GMT8;
  const rows = [
    [0, 1.33, "Deck design", "Consulting", ["client", "deck"], "Reviewed with the client"],
    [0, 0.75, "Internal meetings", "Internal", ["meeting"], "Weekly sync"],
    [1, 2, "Deck design", "Consulting", ["client"], ""],
    [1, 1.5, "Requirements interview", "Internal", ["interview"], ""],
    [2, 3, "Development", "Project B", ["build"], ""],
    [2, 1, "Admin tasks", "Internal", [], ""],
    [5, 1, "Deck design", "Consulting", ["client"], ""],
    [10, 2, "Deck design", "Customer Support", ["client"], ""],
    [15, 2, "Development", "Project B", [], ""],
    [20, 1.5, "QA review", "Project B", [], ""],
    [25, 0.75, "Client call", "Consulting", ["call"], ""],
    [30, 4, "Research", "Internal", [], ""],
    [40, 3, "Deck design", "Consulting", ["deck"], ""],
    [50, 2, "Admin tasks", "Internal", [], ""],
    [60, 2.5, "Prototype", "Project C", [], ""],
    [70, 3, "Research", "Internal", [], ""],
    [80, 1, "Retro", "Internal", [], ""],
    [85, 2, "Admin tasks", "Internal", [], ""],
    [89, 1, "Deck design", "Consulting", [], ""],
    [100, 2, "Legacy migration", "Project B", [], ""],
    [120, 1.5, "Client call", "Consulting", [], ""],
    [150, 3, "Prototype", "Project C", [], ""],
  ];
  return rows.map(([offset, hours, title, category, tags, note]) => {
    const start =
      offset === 0
        ? todayStart + 9 * 3600000
        : todayStart - offset * dayMs + 9 * 3600000;
    const end = start + hours * 3600000;
    return {
      id: crypto.randomUUID(),
      title,
      category,
      tags,
      start,
      end,
      note: note || undefined,
      updatedAt: Date.now(),
      deleted: false,
      pending: true,
    };
  });
});

const storedCount = await page.evaluate(async (entries) => {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("keyval-store", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("keyval");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  await new Promise((resolve, reject) => {
    const tx = db.transaction("keyval", "readwrite");
    tx.objectStore("keyval").put(entries, "tasktick:entries");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  const read = await new Promise((resolve, reject) => {
    const tx = db.transaction("keyval", "readonly");
    const request = tx.objectStore("keyval").get("tasktick:entries");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return read?.length ?? 0;
}, seeded);
console.log("seeded entries in IndexedDB:", storedCount);

await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(5000);
console.log("today entries:", await page.locator(".entry-row").count());
console.log("today total:", await page.locator(".total-card .big").innerText());

await page.getByRole("button", { name: "+ Add past entry" }).click();
await page.waitForSelector(".sheet");
await page.locator(".combobox input").fill("Backfilled task");
await page.locator('.sheet select[aria-label="Category"]').selectOption("Consulting");
const backfillTimes = page.locator(".sheet input[type=datetime-local]");
await backfillTimes.nth(0).fill(`${todayKey}T09:00:00`);
await backfillTimes.nth(1).fill(`${todayKey}T10:00:00`);
await page.getByRole("button", { name: "Save", exact: true }).click();
await page.waitForTimeout(1500);
const backfillMinutes = await page.evaluate(async () => {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("keyval-store", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("keyval");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const list = await new Promise((resolve, reject) => {
    const tx = db.transaction("keyval", "readonly");
    const request = tx.objectStore("keyval").get("tasktick:entries");
    request.onsuccess = () => resolve(request.result ?? []);
    request.onerror = () => reject(request.error);
  });
  const entry = list.find((item) => item.title === "Backfilled task");
  return entry ? Math.round((entry.end - entry.start) / 60000) : 0;
});
console.log("backfill saved duration (min):", backfillMinutes);
console.log("after backfill entries:", await page.locator(".entry-row").count());
console.log("after backfill total:", await page.locator(".total-card .big").innerText());

await page.locator(".timer-big").click();
await page.waitForTimeout(1500);
await page.reload({ waitUntil: "networkidle" });
await page.waitForSelector(".app-head h1", { timeout: 15000 });
await page.waitForTimeout(2500);
console.log(
  "running timer restored:",
  (await page.locator(".timer-big small").innerText()) === "Stop"
);
await page.locator(".timer-big").click();
await page.waitForSelector(".sheet");
await page.locator(".combobox input").fill("Recovered timer");
await page.getByRole("button", { name: "Save", exact: true }).click();
await page.waitForTimeout(1500);
console.log("after recovered save entries:", await page.locator(".entry-row").count());
console.log(
  "today digest title:",
  await page
    .locator(".card")
    .filter({ hasText: "Today's digest" })
    .locator(".summary-box")
    .innerText()
    .then((text) => text.split("\n")[0])
);

await page.evaluate(() => {
  localStorage.setItem(
    "tasktick-running",
    JSON.stringify({ startedAt: Date.now() - 8 * 3600000 - 60000 })
  );
});
await page.reload({ waitUntil: "networkidle" });
await page.waitForSelector(".sheet", { timeout: 15000 });
console.log(
  "auto-stop hint:",
  await page.locator(".sheet .hint").innerText()
);
const timeInputs = page.locator(".sheet input[type=datetime-local]");
const autoStart = await timeInputs.nth(0).inputValue();
const autoEnd = await timeInputs.nth(1).inputValue();
console.log(
  "auto-stop length (min):",
  Math.round(
    (new Date(autoEnd).getTime() - new Date(autoStart).getTime()) / 60000
  )
);
await page.locator(".sheet .icon-btn").click();
await page.waitForTimeout(300);
console.log(
  "auto-stop timer idle:",
  (await page.locator(".timer-big small").innerText()) === "Start"
);

await page.locator(".tabs button").filter({ hasText: "Summary" }).click();
await page.waitForTimeout(1200);
console.log("day summary rows:", await page.locator(".summary-row").count());
console.log(
  "day summary has Other:",
  (await page.locator(".summary-box").innerText()).includes("Other")
);
console.log("canvases:", await page.locator("canvas").count());
console.log(
  "category share chart:",
  await page.locator(".chart-title").filter({ hasText: "Category share" }).count()
);

const pie = page.locator("canvas").first();
const pieBox = await pie.boundingBox();
await page.mouse.click(
  pieBox.x + pieBox.width * 0.82,
  pieBox.y + pieBox.height * 0.5
);
await page.waitForTimeout(500);
const pieOpened = await page.locator(".overlay .sheet h3").count();
console.log("pie click opens detail:", pieOpened > 0);
if (pieOpened) await page.locator(".sheet .icon-btn").click();

await page.getByRole("button", { name: "90 days", exact: true }).click();
await page.waitForTimeout(700);
const bar = page.locator("canvas").nth(1);
const barBox = await bar.boundingBox();
await page.mouse.click(barBox.x + barBox.width / 2, barBox.y + barBox.height * 0.78);
await page.waitForTimeout(500);
const barOpened = await page.locator(".overlay .sheet h3").count();
console.log("bar click opens detail:", barOpened > 0);
if (barOpened) {
  console.log("bar detail title:", await page.locator(".sheet h3").innerText());
  await page.locator(".sheet .icon-btn").click();
}

await page.waitForTimeout(300);
console.log(
  "90 bars:",
  await page.locator("canvas").count(),
  "subtitle:",
  await page.locator(".chart-sub").innerText()
);
console.log(
  "90 title:",
  await page
    .locator(".summary-box")
    .innerText()
    .then((text) => text.split("\n")[0])
);
console.log(
  "90 next disabled:",
  await page.locator(".range-nav .arrow").last().isDisabled()
);
await page.getByRole("button", { name: "Previous 90 days" }).click();
await page.waitForTimeout(500);
console.log(
  "90 prev title:",
  await page
    .locator(".summary-box")
    .innerText()
    .then((text) => text.split("\n")[0])
);
console.log(
  "90 next enabled after prev:",
  !(await page.locator(".range-nav .arrow").last().isDisabled())
);

await page.getByRole("button", { name: "Last 90 days" }).click();
await page.waitForTimeout(500);
await page.locator('label:has-text("Include tags") input').check();
await page.locator('label:has-text("Include notes") input').check();
await page.waitForTimeout(600);
const withNotes = await page.locator(".summary-box").innerText();
console.log(
  "full rows when notes on:",
  !withNotes.includes("Other"),
  "rows in table:",
  await page.locator(".summary-row").count()
);
console.log(
  "has tags:",
  withNotes.includes("| client, deck |"),
  "has notes block:",
  withNotes.includes("Notes:")
);
console.log(
  "notes line sample:",
  withNotes
    .split("\n")
    .filter((line) => line.includes("Notes:") || line.includes("Reviewed with"))
    .slice(0, 3)
    .join(" | ")
);

await page.locator(".switch").first().click();
await page.waitForTimeout(600);
const categoryRow = await page.locator(".summary-row-label").first().innerText();
console.log("merge row:", categoryRow);
await page.locator(".summary-row").first().click();
await page.waitForTimeout(300);
console.log("subrows after expand:", await page.locator(".group-subrow").count());
console.log(
  "subrow first:",
  await page
    .locator(".group-subrow")
    .first()
    .innerText()
    .then((text) => text.replace(/\n/g, " | "))
);

await page.getByRole("button", { name: "Settings" }).click();
await page.getByRole("button", { name: "Light" }).click();
await page.waitForTimeout(700);
console.log(
  "theme:",
  await page.evaluate(() => document.documentElement.getAttribute("data-theme"))
);
await page.waitForTimeout(1200);
console.log(
  "sync:",
  (await page.locator(".sync").innerText()).replace(/\n/g, " | ")
);
await page.screenshot({
  path: "/private/var/folders/rc/330nryrd4rvd3z09cmv0r1vm0000gn/T/opencode/tasktick-settings.png",
  fullPage: true,
});
console.log(
  "retention card:",
  await page
    .locator(".card")
    .filter({ hasText: "Data retention" })
    .innerText()
    .then((text) => text.replace(/\n/g, " | "))
);

const backup = {
  exportedAt: `${todayKey} 08:00:00`,
  entries: [
    {
      id: crypto.randomUUID(),
      title: "Imported backup task",
      category: "Project B",
      tags: [],
      start: `${todayKey} 08:00:00`,
      end: `${todayKey} 09:30:00`,
      note: "Restored from JSON",
      deleted: false,
    },
  ],
};
await page.locator("input[type=file]").setInputFiles({
  name: "tasktick-backup.json",
  mimeType: "application/json",
  buffer: Buffer.from(JSON.stringify(backup)),
});
await page.waitForTimeout(800);
console.log(
  "import message:",
  await page
    .locator(".card")
    .filter({ hasText: "Backup" })
    .locator(".muted.small")
    .innerText()
);

const oldBackup = {
  exportedAt: "2023-01-01 09:00:00",
  entries: [
    {
      id: crypto.randomUUID(),
      title: "Old archived task",
      category: "Archive",
      tags: [],
      start: "2023-01-01 08:00:00",
      end: "2023-01-01 09:00:00",
      deleted: false,
    },
  ],
};
await page.locator("input[type=file]").setInputFiles({
  name: "tasktick-old-backup.json",
  mimeType: "application/json",
  buffer: Buffer.from(JSON.stringify(oldBackup)),
});
await page.waitForTimeout(1500);
await page.getByRole("button", { name: "Sync now" }).click();
await page.waitForTimeout(2500);

await page
  .locator(".switchline")
  .filter({ hasText: "Read-only" })
  .locator(".switch")
  .click();
await page.getByRole("button", { name: "Today" }).click();
await page.waitForTimeout(300);
console.log("read-only timer disabled:", await page.locator(".timer-big").isDisabled());
console.log(
  "read-only add disabled:",
  await page.getByRole("button", { name: "+ Add past entry" }).isDisabled()
);
await page.getByRole("button", { name: "Settings" }).click();
await page
  .locator(".switchline")
  .filter({ hasText: "Read-only" })
  .locator(".switch")
  .click();

await page.getByRole("button", { name: "History" }).click();
await page.waitForTimeout(400);
console.log(
  "imported entry visible:",
  await page.locator(".entry-row").filter({ hasText: "Imported backup task" }).count()
);
console.log(
  "old entry pruned:",
  await page.locator(".entry-row").filter({ hasText: "Old archived task" }).count()
);

await page.locator(".tabs button").filter({ hasText: "Summary" }).click();
await page.waitForTimeout(900);
await page.screenshot({
  path: "/private/var/folders/rc/330nryrd4rvd3z09cmv0r1vm0000gn/T/opencode/tasktick-summary.png",
  fullPage: true,
});
const metrics = await page.evaluate(() => ({
  body: document.body.scrollWidth,
  doc: document.documentElement.scrollWidth,
  win: window.innerWidth,
}));
console.log("overflow:", JSON.stringify(metrics));

const desktop = await browser.newPage({
  viewport: { width: 1280, height: 900 },
  deviceScaleFactor: 1,
});
await desktop.goto("http://127.0.0.1:5173/", { waitUntil: "networkidle" });
await desktop.waitForTimeout(2500);
await desktop.screenshot({
  path: "/private/var/folders/rc/330nryrd4rvd3z09cmv0r1vm0000gn/T/opencode/tasktick-desktop.png",
  fullPage: true,
});
console.log("desktop width:", await desktop.evaluate(() => document.body.scrollWidth));

const second = await browser.newPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
});
await second.goto("http://127.0.0.1:5173/", { waitUntil: "networkidle" });
await second.locator("form input[type=email]").fill(email);
await second.locator("form input[type=password]").fill(password);
await second.locator("form button[type=submit]").click();
await second.waitForSelector(".app-head h1", { timeout: 15000 });
await second.waitForTimeout(4000);
console.log(
  "second device theme:",
  await second.evaluate(() => document.documentElement.getAttribute("data-theme"))
);
await second.getByRole("button", { name: "History" }).click();
await second.waitForTimeout(500);
console.log(
  "second device history entries:",
  await second.locator(".entry-row").count()
);
const historyAll = await second.locator(".entry-row").count();
await second.locator(".history-search input").fill("deck");
await second.waitForTimeout(300);
const historyFiltered = await second.locator(".entry-row").count();
console.log("history search deck:", historyAll, "->", historyFiltered);
await second.locator(".history-search input").fill("");
await second.waitForTimeout(300);
console.log(
  "history search cleared:",
  await second.locator(".entry-row").count()
);

const firstDayLabel = (await second.locator(".day-link").first().innerText())
  .replace("›", "")
  .trim();
await second.locator(".day-link").first().click();
await second.waitForTimeout(1000);
console.log(
  "day link summary:",
  firstDayLabel,
  "->",
  await second.locator(".range-nav .mid small").innerText()
);
await second.getByRole("button", { name: "History" }).click();
await second.waitForTimeout(400);

await page.locator(".tabs button").filter({ hasText: "Today" }).click();
await page.getByRole("button", { name: "+ Add past entry" }).click();
await page.waitForSelector(".sheet");
await page.locator(".combobox input").fill("Realtime sync task");
await page.getByRole("button", { name: "Save", exact: true }).click();
await page.waitForTimeout(4000);
console.log(
  "realtime history entries on second device:",
  await second.locator(".entry-row").count()
);
console.log(
  "second device sync:",
  (await second.locator(".sync-badge").innerText())
);

await second.context().setOffline(true);
await second.getByRole("button", { name: "Today" }).click();
await second.locator(".timer-big").click();
await second.waitForTimeout(1200);
await second.locator(".timer-big").click();
await second.waitForSelector(".sheet");
await second.locator(".combobox input").fill("Offline task");
await second.getByRole("button", { name: "Save", exact: true }).click();
await second.waitForTimeout(1500);
console.log(
  "offline pending badge:",
  await second.locator(".sync-badge").innerText()
);
await second.context().setOffline(false);
await second.waitForTimeout(4000);
console.log(
  "after reconnect badge:",
  await second.locator(".sync-badge").innerText()
);
await second.getByRole("button", { name: "History" }).click();
await second.waitForTimeout(500);
console.log(
  "history entries after offline sync:",
  await second.locator(".entry-row").count()
);

console.log("email:", email);
console.log("errors:", errors.length ? errors.join("\n") : "none");
await browser.close();
