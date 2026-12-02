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

await page1.getByRole("button", { name: "Summary" }).click();
await page1.waitForTimeout(1200);
console.log("summary rows:", await page1.locator(".summary-row").count());
console.log("canvases:", await page1.locator("canvas").count());
console.log("errors:", errors.length ? errors.join("\n") : "none");
console.log("email:", email);
await browser.close();
