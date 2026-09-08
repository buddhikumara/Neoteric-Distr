import type { Commands } from "./database.server";
import { configureStore } from "./storage";
import { activeCompanyId } from "./company";
type Snapshot = { data: Record<string, string>; revision: number; browserImported: boolean };
let snapshot: Snapshot | undefined;
let saving = false;
export function clearDatabaseCache() {
  snapshot = undefined;
}
export async function connectDatabase() {
  const response = await fetch("/api/database", { cache: "no-store" });
  const body = await response.json();
  if (response.status === 401) window.dispatchEvent(new Event("session-expired"));
  if (!response.ok) throw new Error(body.error || "Unable to connect to database.");
  snapshot = body;
  configureStore(() => ({
    getItem: (key) =>
      key === "neoteric-active-company-v1"
        ? sessionStorage.getItem(key)
        : (snapshot?.data[key] ?? null),
    setItem: (key, value) => {
      if (key === "neoteric-active-company-v1") sessionStorage.setItem(key, value);
      else throw new Error("Use the database save action to update records.");
    },
  }));
  const selected = sessionStorage.getItem("neoteric-active-company-v1");
  const companies = JSON.parse(body.data["neoteric-companies-v1"]) as { id: string }[];
  if (!companies.some((c) => c.id === selected))
    sessionStorage.setItem("neoteric-active-company-v1", companies[0]!.id);
  return body as Snapshot;
}
async function call<T>(command: string, args: unknown[]): Promise<T> {
  if (!snapshot) throw new Error("Database is still loading.");
  if (saving) throw new Error("A save is in progress. Please wait.");
  saving = true;
  try {
    const response = await fetch("/api/database", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Neoteric-Request": "1" },
      body: JSON.stringify({
        command,
        args,
        companyId: activeCompanyId(),
        revision: snapshot.revision,
      }),
    });
    const body = await response.json();
    if (response.status === 401) window.dispatchEvent(new Event("session-expired"));
    if (!response.ok) throw new Error(body.error || "Unable to save to database.");
    snapshot = body;
    if (command === "saveCompany" || command === "importBrowser")
      window.dispatchEvent(new Event("company-settings"));
    return body.result as T;
  } finally {
    saving = false;
  }
}
function command<K extends keyof Commands>(name: K) {
  return (...args: Parameters<Commands[K]>) => call<ReturnType<Commands[K]>>(name, args);
}
export const saveCompany = command("saveCompany");
export const saveItem = command("saveItem");
export const saveSupplier = command("saveSupplier");
export const saveCustomer = command("saveCustomer");
export const addReference = command("addReference");
export const renameCategory = command("renameCategory");
export const saveGoodsReceipt = command("saveGoodsReceipt");
export const saveInvoice = command("saveInvoice");
export const reviseInvoice = command("reviseInvoice");
export const recordSupplierPayment = command("recordSupplierPayment");
export const updateFinalized = command("updateFinalized");
export const logReminder = command("logReminder");
export function browserRecords() {
  const data: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && /^neoteric-(companies|catalog|customers|invoices|reminders)-v1(:.*)?$/.test(key))
      data[key] = localStorage.getItem(key)!;
  }
  return data;
}
export async function importBrowserRecords() {
  await call("importBrowser", [browserRecords()]);
}

export const recordReceipt = command("recordReceipt");
export const changeCheque = command("changeCheque");

export const bulkUpdateItems = command("bulkUpdateItems");
