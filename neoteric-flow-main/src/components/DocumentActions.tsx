import { useFeedback } from "@/hooks/use-feedback";
import { useState } from "react";
import { readCompany, type Company } from "@/lib/company";
import { type DocumentData } from "@/lib/documents";
import { Action } from "./CatalogUi";

export function DocumentActions({
  data,
  company,
  printLabel = "Print / Preview",
  downloadLabel = "Download PDF",
}: {
  data: DocumentData;
  company?: Company;
  printLabel?: string;
  downloadLabel?: string;
}) {
  const [error, setError] = useState("");
  useFeedback(error);
  const [busy, setBusy] = useState(false);
  const output = async (print: boolean) => {
    if (busy) return;
    let opened: Window | null = null;
    try {
      setError("");
      setBusy(true);
      const selectedCompany = company ?? readCompany();
      if (print) {
        opened = window.open("about:blank", "_blank");
        if (!opened) throw new Error("Allow popups for print preview, or use Download PDF.");
      }
      const { buildPdf } = await import("@/lib/pdf-renderer");
      const doc = buildPdf(selectedCompany, data);
      if (print) {
        doc.autoPrint();
        const url = URL.createObjectURL(doc.output("blob"));
        opened!.location.replace(url);
        setTimeout(() => URL.revokeObjectURL(url), 120000);
      } else
        doc.save(
          `${data.number.replace(/[^a-z0-9_-]/gi, "-")}-${data.title.replace(/[^a-z0-9_-]/gi, "-")}.pdf`,
        );
    } catch (e) {
      opened?.close();
      setError(e instanceof Error ? e.message : "Unable to generate PDF.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-nowrap items-center gap-2 [&_button]:shrink-0 [&_button]:whitespace-nowrap">
      <Action secondary disabled={busy} onClick={() => void output(true)}>
        {printLabel}
      </Action>
      <Action disabled={busy} onClick={() => void output(false)}>
        {busy ? "Preparing PDF…" : downloadLabel}
      </Action>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
