import { chromium } from "playwright-core";

const email = `tasktick-live-${Date.now()}@example.com`;
const password = "TestTick!2345";
const browser = await chromium.launch({ channel: "chrome" });
const errors = [];

const watch = (page, label) => {
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${label} console: ${message.text()}`);
  });
  page.on("pageerror", (error) => errors.push(`${label} pageerror: ${error.message}`));
};

const ctx1 = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page1 = await ctx1.newPage();
watch(page1, "device1");
await page1.goto("https://xanxusvervr.github.io/tasktick/", { waitUntil: "networkidle" });
await page1.getByRole("button", { name: "Create account" }).first().click();
await page1.locator("form input[type=email]").fill(email);
await page1.locator("form input[type=password]").fill(password);
await page1.locator("form button[type=submit]").click();
await page1.waitForSelector(".app-head h1", { timeout: 20000 });
await page1.waitForTimeout(3000);

const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page2 = await ctx2.newPage();
watch(page2, "device2");
await page2.goto("https://xanxusvervr.github.io/tasktick/", { waitUntil: "networkidle" });
await page2.locator("form input[type=email]").fill(email);
await page2.locator("form input[type=password]").fill(password);
await page2.locator("form button[type=submit]").click();
await page2.waitForSelector(".app-head h1", { timeout: 20000 });
await page2.waitForTimeout(3500);
await page2.getByRole("button", { name: "History" }).click();
await page2.waitForTimeout(800);
const before = await page2.locator(".entry-row").count();

await page1.getByRole("button", { name: "+ Add past entry" }).click();
await page1.waitForSelector(".sheet");
await page1.locator(".combobox input").fill("Live realtime task");
await page1.getByRole("button", { name: "Save", exact: true }).click();
await page1.waitForTimeout(4000);
const after = await page2.locator(".entry-row").count();
console.log("realtime entries on device2:", before, "->", after);

await page1.getByRole("button", { name: "Settings" }).click();
await page1.getByRole("button", { name: "Light" }).click();
await page1.waitForTimeout(3500);
console.log(
  "realtime theme on device2:",
  await page2.evaluate(() => document.documentElement.getAttribute("data-theme"))
);
console.log(
  "live retention card:",
  await page1
    .locator(".card")
    .filter({ hasText: "Data retention" })
    .innerText()
    .then((text) => text.replace(/\n/g, " | "))
);

const gmt8 = new Date(Date.now() + 8 * 3600000);
const todayKey = `${gmt8.getUTCFullYear()}-${String(gmt8.getUTCMonth() + 1).padStart(2, "0")}-${String(gmt8.getUTCDate()).padStart(2, "0")}`;
const backup = {
  exportedAt: `${todayKey} 08:00:00`,
  entries: [
    {
      id: crypto.randomUUID(),
      title: "Live imported backup",
      category: "Project B",
      tags: [],
      start: `${todayKey} 08:00:00`,
      end: `${todayKey} 09:00:00`,
      note: null,
      deleted: false,
    },
    {
      id: crypto.randomUUID(),
      title: "Live old archived",
      category: "Archive",
      tags: [],
      start: "2023-01-01 08:00:00",
      end: "2023-01-01 09:00:00",
      note: null,
      deleted: false,
    },
  ],
};
await page1.locator("input[type=file]").setInputFiles({
  name: "tasktick-backup.json",
  mimeType: "application/json",
  buffer: Buffer.from(JSON.stringify(backup)),
});
await page1.waitForTimeout(1000);
console.log(
  "live import message:",
  await page1
    .locator(".card")
    .filter({ hasText: "Backup" })
    .locator(".muted.small")
    .innerText()
);
await page1.getByRole("button", { name: "History" }).click();
await page1.waitForTimeout(2500);
console.log(
  "live imported entry:",
  await page1.locator(".entry-row").filter({ hasText: "Live imported backup" }).count()
);
console.log(
  "live old entry pruned:",
  await page1.locator(".entry-row").filter({ hasText: "Live old archived" }).count()
);

await page1.locator(".tabs button").filter({ hasText: "Summary" }).click();
await page1.waitForTimeout(1200);
console.log("summary rows:", await page1.locator(".summary-row").count());
console.log("canvases:", await page1.locator("canvas").count());
console.log(
  "category share chart:",
  await page1.locator(".chart-title").filter({ hasText: "Category share" }).count()
);

await page1.evaluate(() => {
  localStorage.setItem(
    "tasktick-running",
    JSON.stringify({ startedAt: Date.now() - 8 * 3600000 - 60000 })
  );
});
await page1.reload({ waitUntil: "networkidle" });
await page1.waitForSelector(".sheet", { timeout: 15000 });
console.log(
  "live auto-stop hint:",
  await page1.locator(".sheet .hint").innerText()
);
const liveTimes = page1.locator(".sheet input[type=datetime-local]");
const liveGap = Math.round(
  (new Date(await liveTimes.nth(1).inputValue()).getTime() -
    new Date(await liveTimes.nth(0).inputValue()).getTime()) /
    60000
);
console.log("live auto-stop length (min):", liveGap);

console.log("errors:", errors.length ? errors.join("\n") : "none");
console.log("email:", email);
await browser.close();
