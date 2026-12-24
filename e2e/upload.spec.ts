import { test, expect, openPdf, pdfFile, waitForPdf } from "./helpers";

test("首頁顯示上傳區與步驟說明", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "選擇檔案" })).toBeVisible();
  await expect(page.getByText("輕鬆幾步驟，完成您的簽署")).toBeVisible();
});

// react-dropzone 在 Chromium 會呼叫 showOpenFilePicker，其他瀏覽器則退回 <input>。
// Playwright 攔不到前者的系統視窗，所以用替身回傳檔案。
test("點按鈕選擇 PDF 後進入編輯頁（File System Access API）", async ({ page }) => {
  await page.addInitScript((b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const file = new File([bytes], "contract.pdf", { type: "application/pdf" });
    Object.assign(window, {
      showOpenFilePicker: async () => [{ kind: "file", name: file.name, getFile: async () => file }],
    });
  }, pdfFile().buffer.toString("base64"));
  await page.goto("/");
  await page.getByRole("button", { name: "選擇檔案" }).click();
  await waitForPdf(page);
  await expect(page.getByText("contract.pdf")).toBeVisible();
});

test("點按鈕選擇 PDF 後進入編輯頁（一般檔案選擇）", async ({ page }) => {
  await page.addInitScript(() => {
    delete (window as { showOpenFilePicker?: unknown }).showOpenFilePicker;
  });
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "選擇檔案" }).click();
  await (await chooser).setFiles(pdfFile());
  await waitForPdf(page);
});

test("拖曳 PDF 到上傳區後進入編輯頁", async ({ page }) => {
  await page.goto("/");
  const { name, mimeType, buffer } = pdfFile();
  const dataTransfer = await page.evaluateHandle(
    ({ name, mimeType, b64 }) => {
      const dt = new DataTransfer();
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      dt.items.add(new File([bytes], name, { type: mimeType }));
      return dt;
    },
    { name, mimeType, b64: buffer.toString("base64") }
  );
  await page.getByText("將檔案拖曳到這裡").dispatchEvent("drop", { dataTransfer });
  await waitForPdf(page);
});

test("上傳非 PDF 會顯示錯誤，並可重新上傳", async ({ page }) => {
  await page.goto("/");
  await page.locator("input[type=file]").setInputFiles({
    name: "note.txt", mimeType: "text/plain", buffer: Buffer.from("hi"),
  });
  await expect(page.getByText("您的檔案無法上傳")).toBeVisible();
  await page.getByRole("button", { name: "重新上傳" }).click();
  await page.locator("input[type=file]").setInputFiles(pdfFile());
  await waitForPdf(page);
});

test("在編輯頁重新整理，PDF 與檔名仍會還原", async ({ page }) => {
  await openPdf(page);
  await expect.poll(() => page.evaluate(() => !!localStorage.getItem("doc"))).toBe(true);
  await page.reload();
  await waitForPdf(page);
  await expect(page.getByText("contract.pdf")).toBeVisible();
});

test("不存在的路徑顯示 NotFound", async ({ page }) => {
  await page.goto("/#/no-such-page");
  await expect(page.getByText("NotFound")).toBeVisible();
});
