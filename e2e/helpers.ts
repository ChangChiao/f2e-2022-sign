import { readFile } from "node:fs/promises";
import { test as base, expect, type Locator, type Page } from "@playwright/test";
import { jsPDF } from "jspdf";

/** 每個測試都會檢查沒有未捕捉的例外（React 崩潰也會被抓到）。 */
export const test = base.extend<{ pageErrors: Error[] }>({
  pageErrors: [
    async ({ page }, use) => {
      const errors: Error[] = [];
      page.on("pageerror", (e) => errors.push(e));
      // 不依賴外部字型
      await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
      await use(errors);
      expect(errors.map((e) => e.message)).toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

export type Box = { x: number; y: number; w: number; h: number };
export type Ink = { count: number; red: number; box: Box | null };

/** 文字、日期、簽名都會加在 y=400 附近；測試 PDF 在這一帶是空白的。 */
export const CONTENT_AREA: Box = { x: 0, y: 330, w: 590, h: 250 };

export function makePdf(pages = 2): Buffer {
  const pdf = new jsPDF();
  for (let i = 1; i <= pages; i++) {
    if (i > 1) pdf.addPage();
    pdf.text(`Page ${i}`, 20, 20);
  }
  return Buffer.from(pdf.output("arraybuffer"));
}

export const pdfFile = (name = "contract.pdf", pages = 2) => ({
  name,
  mimeType: "application/pdf",
  buffer: makePdf(pages),
});

/** 計算 canvas 上的非空白像素，座標以 CSS px 表示。 */
export function ink(canvas: Locator, area?: Box): Promise<Ink> {
  return canvas.evaluate((el, area) => {
    const c = el as HTMLCanvasElement;
    // 隱藏頁面沒有 layout 尺寸，改讀 fabric 設定的 style
    const cssWidth = parseFloat(c.style.width) || c.clientWidth || c.width;
    const k = c.width / cssWidth;
    const a = area ?? { x: 0, y: 0, w: c.width / k, h: c.height / k };
    const x0 = Math.round(a.x * k);
    const y0 = Math.round(a.y * k);
    const w = Math.min(Math.round(a.w * k), c.width - x0);
    const h = Math.min(Math.round(a.h * k), c.height - y0);
    const { data } = c.getContext("2d")!.getImageData(x0, y0, w, h);
    let count = 0, red = 0, l = Infinity, t = Infinity, r = -1, b = -1;
    for (let i = 0; i < data.length; i += 4) {
      const [R, G, B, A] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
      if (A < 100 || (R > 200 && G > 200 && B > 200)) continue;
      count++;
      if (R > 150 && G < 100 && B < 100) red++;
      const x = (i / 4) % w, y = Math.floor(i / 4 / w);
      l = Math.min(l, x); r = Math.max(r, x);
      t = Math.min(t, y); b = Math.max(b, y);
    }
    return {
      count,
      red,
      box: count
        ? { x: (x0 + l) / k, y: (y0 + t) / k, w: (r - l + 1) / k, h: (b - t + 1) / k }
        : null,
    };
  }, area);
}

export const pdfPage = (page: Page, n: number) => page.locator(`#canvasPDF_${n - 1}`);
export const contentInk = async (page: Page, n = 1) =>
  (await ink(pdfPage(page, n), CONTENT_AREA)).count;

export async function expectContent(page: Page, n = 1) {
  await expect.poll(() => contentInk(page, n)).toBeGreaterThan(50);
}

/** 上傳 PDF，並等到每一頁都畫到 canvas 上。 */
export async function openPdf(page: Page, file = pdfFile(), pages = 2) {
  await page.goto("/");
  await page.locator("input[type=file]").setInputFiles(file);
  await waitForPdf(page, pages);
}

export async function waitForPdf(page: Page, pages = 2) {
  await expect(page).toHaveURL(/#\/manufacture$/);
  await expect(page.getByText(`1 / ${pages} 頁`)).toBeVisible();
  for (let n = 1; n <= pages; n++) {
    await expect.poll(async () => (await ink(pdfPage(page, n))).count).toBeGreaterThan(20);
  }
}

/** 開啟右側的彈窗，等開場動畫結束。 */
export async function openModal(page: Page, button: "加入簽名" | "加入文字" | "加入日期") {
  await page.getByRole("button", { name: button }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect
    .poll(() => dialog.evaluate((el) => {
      const s = getComputedStyle(el);
      return s.opacity === "1" && (s.transform === "none" || s.transform === "matrix(1, 0, 0, 1, 0, 0)");
    }))
    .toBe(true);
  return dialog;
}

export async function addText(page: Page, text: string) {
  const dialog = await openModal(page, "加入文字");
  await dialog.getByPlaceholder("請輸入內容").fill(text);
  await dialog.getByRole("button", { name: "新增文字" }).click();
  await expect(dialog).toBeHidden();
}

/** 用滑鼠在簽名板畫線，座標相對於簽名板左上角。 */
export async function drawStroke(page: Page, pad: Locator, from: [number, number], to: [number, number]) {
  const b = (await pad.boundingBox())!;
  await page.mouse.move(b.x + from[0], b.y + from[1]);
  await page.mouse.down();
  await page.mouse.move(b.x + to[0], b.y + to[1], { steps: 15 });
  await page.mouse.up();
}

export async function makePng(page: Page): Promise<Buffer> {
  const url = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 200;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "red";
    ctx.fillRect(0, 0, 200, 200);
    return c.toDataURL("image/png");
  });
  return Buffer.from(url.split(",")[1], "base64");
}

export async function finish(page: Page) {
  await page.getByRole("button", { name: "下一步" }).click();
  await expect(page.getByText("請確認您的檔案")).toBeVisible();
  await page.getByRole("button", { name: "確認", exact: true }).click();
  await expect(page.getByText("恭喜您！檔案已就緒")).toBeVisible();
}

export async function download(page: Page) {
  const event = page.waitForEvent("download");
  await page.getByRole("button", { name: "下載檔案" }).click();
  const file = await event;
  return { name: file.suggestedFilename(), buffer: await readFile(await file.path()) };
}
