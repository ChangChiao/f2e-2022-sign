import { test, expect, download, drawStroke, finish, ink, openModal, openPdf } from "./helpers";

// 已知但尚未修正的 bug，React 18 時就存在。
// test.fail 表示「預期會失敗」：修好之後測試會轉紅，提醒把 .fail 拿掉。

test.fail("沒選日期就按確認，不應該拋出例外", async ({ page, pageErrors }) => {
  await openPdf(page);
  const dialog = await openModal(page, "加入日期");
  await dialog.getByRole("button", { name: "確認" }).click();
  await page.waitForTimeout(200);
  const messages = pageErrors.splice(0).map((e) => e.message);
  expect(messages).toEqual([]);
});

test.fail("手寫簽名的筆跡應該落在游標位置", async ({ page }) => {
  await openPdf(page);
  const dialog = await openModal(page, "加入簽名");
  const pad = dialog.locator("canvas#canvas");
  await drawStroke(page, pad, [50, 50], [200, 120]);
  const box = (await ink(pad)).box!;
  expect(Math.abs(box.x - 50)).toBeLessThan(10);
  expect(Math.abs(box.x + box.w - 200)).toBeLessThan(10);
});

test.fail("連續下載兩次，頁數應該相同", async ({ page }) => {
  await openPdf(page);
  await finish(page);
  await download(page);
  const { buffer } = await download(page);
  const pages = buffer.toString("latin1").match(/\/Type \/Page\b/g) ?? [];
  expect(pages.length).toBe(2);
});
