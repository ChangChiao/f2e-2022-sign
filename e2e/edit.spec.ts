import {
  test, expect, addText, contentInk, CONTENT_AREA, drawStroke, expectContent,
  ink, makePng, openModal, openPdf, pdfPage,
} from "./helpers";

test.beforeEach(async ({ page }) => {
  await openPdf(page);
  expect(await contentInk(page)).toBe(0);
});

test("切換頁面，且不會超出頭尾頁", async ({ page }) => {
  const arrows = page.getByText(/\d \/ 2 頁/).locator("..").locator("svg");
  await arrows.nth(0).click();
  await expect(page.getByText("1 / 2 頁")).toBeVisible();
  await arrows.nth(1).click();
  await expect(page.getByText("2 / 2 頁")).toBeVisible();
  await expect(pdfPage(page, 2)).toBeVisible();
  await expect(pdfPage(page, 1)).toBeHidden();
  await arrows.nth(1).click();
  await expect(page.getByText("2 / 2 頁")).toBeVisible();
});

test("重新命名檔案", async ({ page }) => {
  await page.locator("header svg").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByPlaceholder("請輸入檔案名稱")).toHaveValue("contract.pdf");
  await dialog.getByPlaceholder("請輸入檔案名稱").fill("renamed.pdf");
  await dialog.getByRole("button", { name: "儲存" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("header")).toContainText("renamed.pdf");
});

test("加入文字", async ({ page }) => {
  await addText(page, "Hello");
  await expectContent(page);
});

test("文字留空時顯示錯誤", async ({ page }) => {
  const dialog = await openModal(page, "加入文字");
  await dialog.getByRole("button", { name: "新增文字" }).click();
  await expect(dialog.getByText("內容不得為空")).toBeVisible();
  expect(await contentInk(page)).toBe(0);
});

test("在第 2 頁加入的文字只出現在第 2 頁", async ({ page }) => {
  await page.getByText("1 / 2 頁").locator("..").locator("svg").nth(1).click();
  await expect(page.getByText("2 / 2 頁")).toBeVisible();
  await addText(page, "Hello");
  await expectContent(page, 2);
  expect(await contentInk(page, 1)).toBe(0);
});

test("拖曳移動文字，再用刪除鈕移除", async ({ page }) => {
  await addText(page, "HHHH");
  await expectContent(page);
  const canvas = pdfPage(page, 1);
  const origin = (await canvas.boundingBox())!;
  const start = (await ink(canvas, CONTENT_AREA)).box!;
  const cx = origin.x + start.x + start.w / 2;
  const cy = origin.y + start.y + start.h / 2;

  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 200, cy, { steps: 10 });
  await page.mouse.up();
  // 點空白處取消選取。選取框要等下一幀才消失，寬度回到原本文字的寬度才算數
  await page.mouse.click(origin.x + 500, origin.y + 250);
  await expect
    .poll(async () => Math.abs((await ink(canvas, CONTENT_AREA)).box!.w - start.w))
    .toBeLessThan(3);
  const moved = (await ink(canvas, CONTENT_AREA)).box!;
  expect(Math.abs(moved.x - start.x - 200)).toBeLessThan(5);

  // 選取後，刪除鈕在物件右上角（物件頂端是 y=400）
  await page.mouse.click(cx + 200, cy);
  await page.mouse.click(origin.x + moved.x + moved.w + 2, origin.y + 400);
  await expect.poll(() => contentInk(page)).toBe(0);
});

test("選擇日期後加入 PDF", async ({ page }) => {
  const dialog = await openModal(page, "加入日期");
  const confirm = dialog.getByRole("button", { name: "確認" });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("gridcell").getByRole("button").filter({ hasText: /^15$/ }).click();
  await expect(dialog.getByText(/您選擇的日期為 .*15/)).toBeVisible();
  await confirm.click();
  await expect(dialog).toBeHidden();
  await expectContent(page);
});

test("手寫簽名的筆跡落在游標位置", async ({ page }) => {
  const dialog = await openModal(page, "加入簽名");
  const pad = dialog.locator("canvas#canvas");
  await drawStroke(page, pad, [50, 60], [200, 60]);
  const box = (await ink(pad)).box!;
  expect(Math.abs(box.x - 50)).toBeLessThan(10);
  expect(Math.abs(box.x + box.w - 200)).toBeLessThan(6);
  expect(Math.abs(box.y + box.h / 2 - 60)).toBeLessThan(4);
  // 筆畫粗細為 4px
  expect(box.h).toBeGreaterThan(2);
});

test("手寫簽名：換顏色後加入 PDF", async ({ page }) => {
  const dialog = await openModal(page, "加入簽名");
  const pad = dialog.locator("canvas#canvas");
  // 色塊沒有文字或 role，依序是黑、藍、紅
  await pad.locator("xpath=following-sibling::div[1]/div[3]").click();
  await drawStroke(page, pad, [40, 40], [200, 120]);
  await expect.poll(async () => (await ink(pad)).red).toBeGreaterThan(50);
  await dialog.getByRole("button", { name: "儲存" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await ink(pdfPage(page, 1), CONTENT_AREA)).red).toBeGreaterThan(10);
});

test("手寫簽名：回上一步與清除", async ({ page }) => {
  const dialog = await openModal(page, "加入簽名");
  const pad = dialog.locator("canvas#canvas");
  const count = async () => (await ink(pad)).count;

  await drawStroke(page, pad, [40, 40], [180, 40]);
  const one = await count();
  expect(one).toBeGreaterThan(50);
  await drawStroke(page, pad, [40, 100], [180, 100]);
  expect(await count()).toBeGreaterThan(one * 1.5);

  await dialog.getByText("回上一步").click();
  await expect.poll(count).toBeLessThan(one * 1.2);
  expect(await count()).toBeGreaterThan(one * 0.8);

  await dialog.getByRole("button", { name: "清除" }).click();
  await expect.poll(count).toBe(0);
});

test("輸入姓名當簽名", async ({ page }) => {
  const dialog = await openModal(page, "加入簽名");
  await dialog.getByRole("tab", { name: "輸入" }).click();
  await dialog.getByRole("button", { name: "新增" }).click();
  await expect(dialog.getByText("內容不得為空")).toBeVisible();
  await dialog.getByRole("button", { name: "思源宋體" }).click();
  await dialog.getByPlaceholder("請輸入姓名").fill("王小明");
  await dialog.getByRole("button", { name: "新增" }).click();
  await expect(dialog).toBeHidden();
  await expectContent(page);
});

test("上傳圖片當簽名", async ({ page }) => {
  const dialog = await openModal(page, "加入簽名");
  await dialog.getByRole("tab", { name: "上傳" }).click();
  await dialog.locator("input[type=file]").setInputFiles({
    name: "sign.png", mimeType: "image/png", buffer: await makePng(page),
  });
  await dialog.getByRole("button", { name: "儲存" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await ink(pdfPage(page, 1), CONTENT_AREA)).red).toBeGreaterThan(1000);
});

// react-toastify 9 在 React 19 會在這裡讓整頁變空白
for (const { name, file, message } of [
  {
    name: "格式不符",
    file: { name: "bad.txt", mimeType: "text/plain", buffer: Buffer.from("hi") },
    message: "檔案類型不符，請重新上傳",
  },
  {
    name: "超過 10MB",
    file: { name: "big.png", mimeType: "image/png", buffer: Buffer.alloc(10 * 1024 * 1024 + 1) },
    message: "尺寸超過10MB!請壓縮檔案再重新上傳",
  },
]) {
  test(`簽名圖${name}時跳出提示，頁面仍可操作`, async ({ page }) => {
    const dialog = await openModal(page, "加入簽名");
    await dialog.getByRole("tab", { name: "上傳" }).click();
    await dialog.locator("input[type=file]").setInputFiles(file);
    await expect(page.getByText(message)).toBeVisible();
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();
    await addText(page, "still works");
    await expectContent(page);
  });
}

test("上一步回到首頁", async ({ page }) => {
  await page.getByRole("button", { name: "上一步" }).click();
  await expect(page.getByRole("button", { name: "選擇檔案" })).toBeVisible();
});
