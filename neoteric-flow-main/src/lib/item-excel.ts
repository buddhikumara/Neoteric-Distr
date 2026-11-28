import ExcelJS from "exceljs";
import { bulkItemPatchSchema, type Item } from "./catalog.ts";
export const fields = [
  "code",
  "name",
  "sku",
  "barcode",
  "description",
  "category",
  "subcategory",
  "brand",
  "unit",
  "cost",
  "price",
  "wholesale",
  "reseller",
  "reorder",
  "status",
] as const;
export async function itemWorkbook(items: Item[]) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Items");
  sheet.columns = fields.map((field) => ({
    header: field,
    key: field,
    width: field === "description" ? 45 : 22,
  }));
  sheet.addRows(
    items.map((item) => Object.fromEntries(fields.map((field) => [field, item[field]]))),
  );
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF173B57" } };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  for (const field of ["code", "sku", "barcode"]) sheet.getColumn(field).numFmt = "@";
  for (const field of ["cost", "price", "wholesale", "reseller"]) sheet.getColumn(field).numFmt = "0.00";
  const help = book.addWorksheet("Instructions");
  help.getColumn(1).width = 110;
  [
    "Edit Items, then upload the workbook in Items > Excel bulk update.",
    "code identifies an existing item; do not change it. Maximum 1000 rows per upload.",
    "Blank cells leave existing values unchanged. Use [CLEAR] to clear barcode, description or subcategory.",
    "price is retail price. Numeric values must use at most two decimal places; reorder is a whole number.",
    "Categories, subcategories, brands and units must already exist. Keep code, SKU and barcode cells as text.",
    "Stock, warehouse, supplier, images and item IDs are not changed by this updater.",
    "Formulas are not accepted. Paste calculated values before uploading.",
  ].forEach((line) => help.addRow([line]));
  return book.xlsx.writeBuffer();
}
export async function parseItemWorkbook(buffer: ArrayBuffer, items: Item[]) {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(buffer);
  const sheet = book.getWorksheet("Items");
  if (!sheet)
    throw new Error("The workbook must contain an Items sheet. Download the template first.");
  if (sheet.rowCount > 1001) throw new Error("Maximum 1000 item rows per upload.");
  const headers: string[] = [];
  sheet.getRow(1).eachCell((cell, index) => {
    headers[index] = cell.text.trim().toLowerCase();
  });
  if (!headers.includes("code")) throw new Error("Missing code column.");
  const seenHeaders = new Set<string>();
  for (const header of headers.filter(Boolean)) {
    if (!fields.includes(header as (typeof fields)[number]) || seenHeaders.has(header))
      throw new Error(`Unknown or duplicate column: ${header}`);
    seenHeaders.add(header);
  }
  const patches: ReturnType<typeof bulkItemPatchSchema.parse>[] = [];
  const seen = new Set<string>();
  for (let index = 2; index <= sheet.rowCount; index++) {
    const row = sheet.getRow(index);
    if (!row.hasValues) continue;
    const changes: Record<string, unknown> = {};
    let code = "";
    row.eachCell((cell, column) => {
      const field = headers[column];
      if (!field) throw new Error(`Row ${index}: value in an unlabeled column.`);
      if (cell.type === ExcelJS.ValueType.Formula || typeof cell.value === "object")
        throw new Error(`Row ${index}: use plain values, not formulas or objects.`);
      const value = cell.text.trim();
      if (!value) return;
      if (field === "code") {
        code = value;
        return;
      }
      if (["cost", "price", "wholesale", "reseller", "reorder"].includes(field)) {
        if (!/^\d+(\.\d+)?$/.test(value)) throw new Error(`Row ${index}: invalid ${field}.`);
        changes[field] = Number(value);
      } else
        changes[field] =
          value === "[CLEAR]" && ["barcode", "description", "subcategory"].includes(field)
            ? ""
            : value;
    });
    if (!code && !Object.keys(changes).length) continue;
    const item = items.find((entry) => entry.code.toLowerCase() === code.toLowerCase());
    if (!item) throw new Error(`Row ${index}: unknown item code ${code || "(blank)"}.`);
    if (seen.has(item.id)) throw new Error(`Row ${index}: duplicate code ${code}.`);
    seen.add(item.id);
    const parsed = bulkItemPatchSchema.safeParse({ code: item.code, changes });
    if (!parsed.success)
      throw new Error(
        `Row ${index}: ${parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")}`,
      );
    const changed = Object.fromEntries(
      Object.entries(parsed.data.changes).filter(
        ([field, value]) => item[field as keyof Item] !== value,
      ),
    );
    if (Object.keys(changed).length)
      patches.push(bulkItemPatchSchema.parse({ code: item.code, changes: changed }));
  }
  return patches;
}
