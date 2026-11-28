import { recordStore } from "./storage.ts";
import { z } from "zod";

export const documentTemplateSchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().trim().min(1, "Enter a template name").max(80),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  documentStyle: z.enum(["Modern", "Classic"]),
  footer: z.string().max(250),
  terms: z.string().max(1000),
});

export const companySchema = z.object({
  id: z.string().min(1),
  code: z.string().trim().min(1).max(30),
  name: z.string().trim().min(1).max(100),
  address: z.string().trim().max(250),
  phone: z.string().max(50),
  email: z.union([z.literal(""), z.string().email()]),
  invoiceEmailEnabled: z.boolean().optional(),
  documentTemplates: z.array(documentTemplateSchema).max(50).optional(),
  selectedTemplateId: z.string().optional(),
  taxNumber: z.string().max(100),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  logo: z
    .string()
    .max(700000)
    .refine(
      (v) => !v || /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v),
      "Use a PNG or JPG logo",
    ),
  invoicePrefix: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{1,12}$/),
  footer: z.string().max(250),
  terms: z.string().max(1000),
  documentStyle: z.enum(["Modern", "Classic"]),
  defaultTax: z.number().finite().min(0).max(100),
  reminderSubject: z.string().min(1).max(200),
  reminderMessage: z.string().min(1).max(2000),
});
export type Company = z.infer<typeof companySchema>;
export const defaultCompany: Company = {
  id: "default",
  code: "JKD001",
  name: "JK Distributions",
  address: "Colombo, Sri Lanka",
  phone: "",
  email: "",
  taxNumber: "",
  color: "#234b69",
  logo: "",
  invoicePrefix: "INV",
  footer: "Thank you for your business.",
  terms: "",
  documentStyle: "Modern",
  defaultTax: 0,
  reminderSubject: "Payment reminder - {company}",
  reminderMessage:
    "Dear {customer},\n\nOur records show an overdue balance of {amount}.\n\n{invoices}\n\nPlease arrange payment or contact us if you have already paid.\n\nThank you,\n{company}",
};
const companyKey = "neoteric-companies-v1";
const activeKey = "neoteric-active-company-v1";
export function readCompanies(): Company[] {
  const raw = recordStore.getItem(companyKey);
  return raw
    ? z.array(companySchema).min(1).parse(JSON.parse(raw))
    : [structuredClone(defaultCompany)];
}
export function activeCompanyId() {
  if (typeof window !== "undefined") {
    const selected = sessionStorage.getItem(activeKey);
    if (selected) return selected;
    const initial = recordStore.getItem(activeKey) || "default";
    sessionStorage.setItem(activeKey, initial);
    return initial;
  }
  return recordStore.getItem(activeKey) || "default";
}
export function scopedKey(key: string) {
  const id = activeCompanyId();
  return id === "default" ? key : `${key}:${id}`;
}
export function readCompany() {
  const company = readCompanies().find((c) => c.id === activeCompanyId());
  if (!company) throw new Error("The selected company could not be found.");
  return company;
}
export function saveCompany(input: Company) {
  const result = companySchema.safeParse(input);
  if (!result.success)
    throw new Error(result.error.issues.map((i) => `${i.path.join(" ")}: ${i.message}`).join(". "));
  const company = result.data;
  const all = readCompanies();
  if (all.some((c) => c.id !== company.id && c.code.toLowerCase() === company.code.toLowerCase()))
    throw new Error("This company code is already registered.");
  recordStore.setItem(
    companyKey,
    JSON.stringify([...all.filter((c) => c.id !== company.id), company]),
  );
  if (typeof window !== "undefined") window.dispatchEvent(new Event("company-settings"));
  return company;
}
export function selectCompany(id: string) {
  if (!readCompanies().some((c) => c.id === id)) throw new Error("Company not found.");
  recordStore.setItem(activeKey, id);
  if (typeof window !== "undefined") sessionStorage.setItem(activeKey, id);
  if (typeof window !== "undefined") window.dispatchEvent(new Event("company-settings"));
}
export function todayDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function addDays(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function saveDocumentTemplate(company: Company, name: string, updateId?: string): Company {
  const templates = company.documentTemplates ?? [];
  if (updateId && !templates.some((template) => template.id === updateId))
    throw new Error("Template not found.");
  const template = documentTemplateSchema.parse({
    id: updateId ?? crypto.randomUUID(),
    name,
    color: company.color,
    documentStyle: company.documentStyle,
    footer: company.footer,
    terms: company.terms,
  });
  if (
    templates.some(
      (entry) =>
        entry.id !== template.id && entry.name.toLowerCase() === template.name.toLowerCase(),
    )
  )
    throw new Error("A template with this name already exists.");
  return companySchema.parse({
    ...company,
    documentTemplates: [...templates.filter((entry) => entry.id !== template.id), template],
    selectedTemplateId: template.id,
  });
}

export function applyDocumentTemplate(company: Company, id: string): Company {
  const template = company.documentTemplates?.find((entry) => entry.id === id);
  if (!template) throw new Error("Template not found.");
  return {
    ...company,
    color: template.color,
    documentStyle: template.documentStyle,
    footer: template.footer,
    terms: template.terms,
    selectedTemplateId: id,
  };
}
