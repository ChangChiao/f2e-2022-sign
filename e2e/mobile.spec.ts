import { test, expect, CONTENT_AREA, ink, openModal, openPdf, pdfPage } from "./helpers";

test("手機：觸控簽名後加入 PDF", async ({ page }) => {
  await openPdf(page);
  const dialog = await openModal(page, "加入簽名");
  const pad = dialog.locator("canvas#canvas");
  const b = (await pad.boundingBox())!;
  // 用 CDP 送出真正的觸控事件
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x?: number, y?: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: x === undefined ? [] : [{ x: b.x + x, y: b.y + y! }],
    });
  await touch("touchStart", 40, 60);
  for (let i = 1; i <= 15; i++) await touch("touchMove", 40 + i * 10, 60 + i * 4);
  await touch("touchEnd");
  await expect.poll(async () => (await ink(pad)).count).toBeGreaterThan(100);
  await dialog.getByRole("button", { name: "儲存" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await ink(pdfPage(page, 1), CONTENT_AREA)).count).toBeGreaterThan(20);
});

// 不用 click 加入簽名來判斷：Playwright 會自動把畫面外的按鈕捲進來，真人做不到。
for (const width of [412, 600]) {
  test(`寬 ${width}px：點把手可以打開與收合側邊選單`, async ({ page }) => {
    await page.setViewportSize({ width, height: 839 });
    await openPdf(page);
    const button = page.getByRole("button", { name: "加入簽名" });
    const handle = button.locator("xpath=preceding-sibling::div[1]");
    await expect(button).not.toBeInViewport({ ratio: 0.5 });
    await handle.tap({ position: { x: 8, y: 300 } });
    await expect(button).toBeInViewport({ ratio: 0.9 });
    await handle.tap({ position: { x: 8, y: 300 } });
    await expect(button).not.toBeInViewport({ ratio: 0.5 });
  });
}
