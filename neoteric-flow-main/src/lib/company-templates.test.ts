import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  defaultCompany,
  companySchema,
  saveCompany,
  readCompanies,
  saveDocumentTemplate,
  applyDocumentTemplate,
} from "./company.ts";
const data = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  },
});
beforeEach(() => data.clear());

test("templates persist and selection restores document settings without changing company identity", () => {
  const original = { ...defaultCompany, footer: "Original footer", terms: "Pay in 14 days" };
  const first = saveDocumentTemplate(original, "Standard");
  const second = saveDocumentTemplate(
    { ...first, color: "#112233", documentStyle: "Classic", footer: "Alternative" },
    "Classic",
  );
  saveCompany(second);
  const loaded = readCompanies()[0]!;
  assert.equal(loaded.documentTemplates?.length, 2);
  assert.equal(loaded.selectedTemplateId, second.selectedTemplateId);
  const applied = applyDocumentTemplate(
    { ...loaded, name: "Updated company", defaultTax: 15 },
    first.selectedTemplateId!,
  );
  assert.equal(applied.footer, "Original footer");
  assert.equal(applied.terms, "Pay in 14 days");
  assert.equal(applied.documentStyle, "Modern");
  assert.equal(applied.name, "Updated company");
  assert.equal(applied.defaultTax, 15);
  saveCompany(applied);
  assert.equal(readCompanies()[0]!.selectedTemplateId, first.selectedTemplateId);
});

test("template updates keep their ID, reject duplicate or invalid names and stay company scoped", () => {
  const first = saveDocumentTemplate(defaultCompany, "Standard");
  const updated = saveDocumentTemplate(
    { ...first, footer: "Updated" },
    "Renamed",
    first.selectedTemplateId,
  );
  assert.equal(updated.documentTemplates?.length, 1);
  assert.equal(updated.selectedTemplateId, first.selectedTemplateId);
  assert.equal(updated.documentTemplates?.[0]?.footer, "Updated");
  assert.throws(() => saveDocumentTemplate(updated, " renamed "), /already exists/);
  assert.throws(() => saveDocumentTemplate(updated, " "));
  assert.throws(
    () => applyDocumentTemplate(defaultCompany, first.selectedTemplateId!),
    /not found/,
  );
  saveCompany(updated);
  saveCompany({ ...defaultCompany, id: "second", code: "SECOND" });
  assert.equal(
    readCompanies().find((entry) => entry.id === "second")?.documentTemplates,
    undefined,
  );
  assert.equal(companySchema.parse(defaultCompany).documentTemplates, undefined);
});
