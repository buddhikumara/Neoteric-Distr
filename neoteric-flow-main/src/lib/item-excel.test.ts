import { test } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { itemWorkbook, parseItemWorkbook } from "./item-excel.ts";
import { defaultCatalog } from "./catalog.ts";
test("Excel export/import preserves text codes and detects edits and invalid formulas", async () => {
  const items = defaultCatalog().items;
  items[0]!.barcode = "00123456";
  const buffer = await itemWorkbook(items);
  assert.deepEqual(await parseItemWorkbook(new Uint8Array(buffer).buffer, items), []);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(buffer);
  const sheet = book.getWorksheet("Items")!;
  sheet.getCell("K2").value = 3200;
  let edited = await book.xlsx.writeBuffer();
  assert.deepEqual(await parseItemWorkbook(new Uint8Array(edited).buffer, items), [
    { code: items[0]!.code, changes: { price: 3200 } },
  ]);
  sheet.getCell("K2").value = { formula: "1+2", result: 3 };
  edited = await book.xlsx.writeBuffer();
  await assert.rejects(() => parseItemWorkbook(new Uint8Array(edited).buffer, items), /formulas/);
});
