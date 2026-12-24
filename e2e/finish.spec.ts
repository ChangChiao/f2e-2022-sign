import { test, expect, addText, contentInk, download, expectContent, finish, openPdf } from "./helpers";

test("確認視窗可以返回繼續編輯", async ({ page }) => {
  await openPdf(page);
  await page.getByRole("button", { name: "下一步" }).click();
  await page.getByRole("button", { name: "返回" }).click();
  await expect(page.getByText("請確認您的檔案")).toBeHidden();
  await addText(page, "Hello");
  await expectContent(page);
});

test("下載的 PDF 頁數正確，且含有加入的內容", async ({ page }) => {
  await openPdf(page);
  await addText(page, "Signed");
  await expectContent(page);
  await finish(page);
  const { name, buffer } = await download(page);
  expect(name).toBe("contract.pdf");
  expect(buffer.subarray(0, 5).toString()).toBe("%PDF-");

  // 把下載的檔案重新上傳，直接檢查畫出來的內容
  await openPdf(page, { name, mimeType: "application/pdf", buffer }, 2);
  expect(await contentInk(page, 1)).toBeGreaterThan(50);
  expect(await contentInk(page, 2)).toBe(0);
});

test("完成後可重新上傳", async ({ page }) => {
  await openPdf(page);
  await finish(page);
  await page.getByText("重新上傳", { exact: true }).click();
  await expect(page.getByRole("button", { name: "選擇檔案" })).toBeVisible();
});

test("連續下載兩次，頁數相同", async ({ page }) => {
  await openPdf(page);
  await finish(page);
  for (let i = 0; i < 2; i++) {
    const { buffer } = await download(page);
    const pages = buffer.toString("latin1").match(/\/Type \/Page\b/g) ?? [];
    expect(pages.length).toBe(2);
  }
});
