import type { Commands } from "./database.server";
import { configureStore } from "./storage";
import { activeCompanyId } from "./company";
type Snapshot = { data: Record<string, string>; revision: number; browserImported: boolean };
let snapshot: Snapshot | undefined;
let saving = false;
let saveUncertain = false;
async function databaseRequest(init: RequestInit = {}) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(
        new Error(
          "The server did not respond within 45 seconds. Reload and check the record before trying again; your save may have completed.",
        ),
      );
    }, 45_000);
  });
  try {
    return await Promise.race([
      deadline,
      (async () => {
        const response = await fetch("/api/database", {
          credentials: "same-origin",
          ...init,
          signal: controller.signal,
        });
        return { response, body: await responseBody(response) };
      })(),
    ]);
  } catch (error) {
    if (init.method === "POST") saveUncertain = true;
    if (controller.signal.aborted)
      throw new Error(
        "The server did not respond within 45 seconds. Your save may have completed. Reload and check the record before trying again.",
      );
    if (error instanceof TypeError)
      throw new Error(
        "The connection to the server was interrupted. Reload and check the record before trying again; your save may have completed.",
      );
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
async function responseBody(response: Response) {
  try {
    return await response.json();
  } catch {
    throw new Error(
      `The server returned an unexpected response (HTTP ${response.status}). Check your connection and reload records before retrying; a submitted save may already have completed.`,
    );
  }
}
export function clearDatabaseCache() {
  snapshot = undefined;
}
export async function connectDatabase() {
  const { response, body } = await databaseRequest({ cache: "no-store" });
  if (response.status === 401) window.dispatchEvent(new Event("session-expired"));
  if (!response.ok) throw new Error(body.error || "Unable to connect to database.");
  snapshot = body;
  saveUncertain = false;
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
  if (saveUncertain)
    throw new Error(
      "The previous save could not be verified. Reload and check the record before saving again.",
    );
  if (saving) throw new Error("A save is in progress. Please wait.");
  saving = true;
  try {
    const { response, body } = await databaseRequest({
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Neoteric-Request": "1" },
      body: JSON.stringify({
        command,
        args,
        companyId: activeCompanyId(),
        revision: snapshot.revision,
        responseMode: "changes",
      }),
    });
    if (response.status === 401) window.dispatchEvent(new Event("session-expired"));
    if (response.status === 409) {
      await connectDatabase();
      throw new Error(
        "Records changed in another session. Latest records have been loaded and your form is still open. Review your entries before saving again.",
      );
    }
    if (!response.ok) throw new Error(body.error || "Unable to save to database.");
    snapshot = body.partial ? { ...body, data: { ...snapshot.data, ...body.data } } : body;
    if (body.emailNotice)
      window.dispatchEvent(new CustomEvent("invoice-email-notice", { detail: body.emailNotice }));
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
export const recordGrnReturn = command("recordGrnReturn");
export const saveInvoice = command("saveInvoice");
export const cancelOrder = command("cancelOrder");
export const recordSalesReturn = command("recordSalesReturn");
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
