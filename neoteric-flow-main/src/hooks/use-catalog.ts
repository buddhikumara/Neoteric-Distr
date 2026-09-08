import { useEffect, useState } from "react";
import { readCatalog, type Catalog } from "@/lib/catalog";
import { readInvoices, type Invoice } from "@/lib/invoices";
export function useCatalog() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    try {
      const data = readCatalog();
      const sales = readInvoices();
      setCatalog(data);
      setInvoices(sales);
    } catch {
      setError(
        "Saved records could not be loaded. The database may be unavailable. Existing data has not been changed.",
      );
    }
  }, []);
  const run = async (action: () => void | Promise<void>) => {
    setError("");
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The record could not be saved.");
    }
  };
  return { catalog, setCatalog, invoices, error, setError, notice, setNotice, run };
}
