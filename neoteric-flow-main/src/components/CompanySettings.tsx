import { saveCompany } from "@/lib/database-client";
import { EmailSettings } from "./EmailSettings";
import { useState } from "react";
import {
  defaultCompany,
  readCompany,
  selectCompany,
  saveDocumentTemplate,
  applyDocumentTemplate,
  type Company,
} from "@/lib/company";
import { Action, Feedback, NotesField, Panel, SelectField, TextField } from "./CatalogUi";
import { DocumentActions } from "./DocumentActions";
import { useEffect } from "react";

export function CompanySettings({
  initialCompany,
  onSaved,
  onCancel,
}: {
  initialCompany?: Company;
  onSaved?: (company: Company) => void;
  onCancel?: () => void;
}) {
  const [company, setCompany] = useState<Company>(defaultCompany);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [uploading, setUploading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const selectedTemplate = company.documentTemplates?.find(
    (entry) => entry.id === company.selectedTemplateId,
  );
  const persistTemplate = async (update = false) => {
    if (saving || !loaded) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const next = saveDocumentTemplate(
        company,
        templateName,
        update ? selectedTemplate?.id : undefined,
      );
      const saved = await saveCompany(next);
      setCompany(saved);
      setTemplateName(
        saved.documentTemplates?.find((entry) => entry.id === saved.selectedTemplateId)?.name ?? "",
      );
      setNotice("Template and company settings saved. This template is now active.");
      if (onSaved) onSaved(saved);
      else selectCompany(saved.id);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to save template.");
    } finally {
      setSaving(false);
    }
  };
  useEffect(() => {
    try {
      const loadedCompany = initialCompany ?? readCompany();
      setCompany(loadedCompany);
      setTemplateName(
        loadedCompany.documentTemplates?.find(
          (entry) => entry.id === loadedCompany.selectedTemplateId,
        )?.name ?? "",
      );
      setLoaded(true);
    } catch {
      setError("Unable to load company settings.");
    }
  }, [initialCompany]);
  const change = (patch: Partial<Company>) => setCompany((c) => ({ ...c, ...patch }));
  const upload = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    setError("");
    try {
      if (!["image/png", "image/jpeg"].includes(file.type) || file.size > 500 * 1024)
        throw new Error("Select a PNG or JPG logo up to 500 KB.");
      const logo = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Unable to read logo."));
        reader.readAsDataURL(file);
      });
      const image = new Image();
      image.src = logo;
      await image.decode();
      change({ logo });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load logo.");
    } finally {
      setUploading(false);
    }
  };
  return (
    <div className="space-y-5">
      <EmailSettings />
      <label className="flex items-center gap-3 rounded-xl border p-4 text-sm">
        <input
          type="checkbox"
          checked={company.invoiceEmailEnabled ?? false}
          onChange={(event) => change({ invoiceEmailEnabled: event.target.checked })}
        />
        Automatically email customers when invoices are confirmed (save settings to apply).
      </label>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Company & document settings</h1>
          <p className="text-sm text-muted-foreground">
            Branding, invoice configuration and reminder templates for each company.
          </p>
        </div>
        {onCancel && (
          <Action secondary disabled={saving} onClick={onCancel}>
            Back to companies
          </Action>
        )}
      </header>
      <Feedback error={error} notice={notice} />
      <form
        className="space-y-5"
        onSubmit={async (e) => {
          e.preventDefault();
          if (saving) return;
          setSaving(true);
          try {
            const saved = await saveCompany(company);
            setCompany(saved);
            if (onSaved) onSaved(saved);
            else selectCompany(company.id);
            setNotice("Company settings saved.");
            setError("");
          } catch (e) {
            setError(e instanceof Error ? e.message : "Unable to save company.");
          } finally {
            setSaving(false);
          }
        }}
      >
        <fieldset disabled={saving || !loaded} className="space-y-5">
          <Panel title="Saved document templates">
            <p className="text-sm text-muted-foreground">
              Save the current document design, color, footer and payment terms as a reusable
              template for this company. Select a template to preview it, then save company settings
              to use it on your documents.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                label="Select template"
                value={company.selectedTemplateId ?? ""}
                placeholder="Custom design"
                options={(company.documentTemplates ?? []).map((entry) => ({
                  value: entry.id,
                  label: entry.name,
                }))}
                onChange={(id) => {
                  if (!id) {
                    change({ selectedTemplateId: undefined });
                    return;
                  }
                  try {
                    setCompany(applyDocumentTemplate(company, id));
                    setTemplateName(
                      company.documentTemplates?.find((entry) => entry.id === id)?.name ?? "",
                    );
                    setError("");
                    setNotice("Template selected. Save company settings to apply it.");
                  } catch (error) {
                    setError(error instanceof Error ? error.message : "Unable to select template.");
                  }
                }}
              />
              <TextField
                label="Template name"
                value={templateName}
                maxLength={80}
                placeholder="e.g. Standard invoice"
                onChange={(event) => setTemplateName(event.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-3">
              <Action
                disabled={uploading || saving || !loaded || !templateName.trim()}
                onClick={() => void persistTemplate()}
              >
                Save as new template
              </Action>
              <Action
                secondary
                disabled={
                  uploading || saving || !loaded || !selectedTemplate || !templateName.trim()
                }
                onClick={() => void persistTemplate(true)}
              >
                Update selected template
              </Action>
            </div>
            <p className="text-xs text-muted-foreground">
              Template buttons also save your current company settings. Company identity, logo,
              invoice numbering and tax rate belong to the company.
            </p>
          </Panel>
          <div className="grid gap-5 lg:grid-cols-2">
            <Panel title="Company identity">
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  label="Company code"
                  value={company.code}
                  onChange={(e) => change({ code: e.target.value })}
                  required
                />
                <TextField
                  label="Company name"
                  value={company.name}
                  onChange={(e) => change({ name: e.target.value })}
                  required
                />
                <TextField
                  label="Phone"
                  value={company.phone}
                  onChange={(e) => change({ phone: e.target.value })}
                />
                <TextField
                  label="Email"
                  type="email"
                  value={company.email}
                  onChange={(e) => change({ email: e.target.value })}
                />
                <TextField
                  label="Address"
                  value={company.address}
                  onChange={(e) => change({ address: e.target.value })}
                />
                <TextField
                  label="Tax / VAT number"
                  value={company.taxNumber}
                  onChange={(e) => change({ taxNumber: e.target.value })}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Switch companies in the top bar. Each company has a separate catalog, customer list,
                invoices and GRNs in this browser.
              </p>
            </Panel>
            <Panel title="Logo & theme">
              {company.logo && (
                <img
                  src={company.logo}
                  alt="Company logo preview"
                  className="h-24 max-w-full object-contain"
                />
              )}
              <TextField
                label="Company logo (PNG or JPG, up to 500 KB)"
                type="file"
                accept="image/png,image/jpeg"
                disabled={uploading}
                onChange={(e) => void upload(e.target.files?.[0])}
              />
              {company.logo && (
                <Action secondary onClick={() => change({ logo: "" })}>
                  Remove logo
                </Action>
              )}
              <TextField
                label="Theme and document color"
                type="color"
                value={company.color}
                onChange={(e) => change({ color: e.target.value })}
              />
              <SelectField
                label="Document design"
                value={company.documentStyle}
                onChange={(v) => change({ documentStyle: v as Company["documentStyle"] })}
                options={["Modern", "Classic"]}
                required
              />
              <div
                className="rounded-lg p-4"
                style={{
                  borderLeft: `6px solid ${company.color}`,
                  background: "#f1f5f9",
                  color: "#17324c",
                }}
              >
                <strong>{company.name || "Your company"}</strong>
                <p className="text-sm">Invoice · GRN · Statement · Reports</p>
              </div>
            </Panel>
            <Panel title="Invoice configuration">
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  label="Invoice prefix"
                  value={company.invoicePrefix}
                  maxLength={12}
                  onChange={(e) => change({ invoicePrefix: e.target.value })}
                  required
                />
                <TextField
                  label="Default tax (%)"
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  value={company.defaultTax}
                  onChange={(e) =>
                    change({ defaultTax: e.target.value === "" ? NaN : Number(e.target.value) })
                  }
                  required
                />
              </div>
              <TextField
                label="Document footer"
                value={company.footer}
                maxLength={250}
                onChange={(e) => change({ footer: e.target.value })}
              />
              <NotesField
                label="Payment instructions / terms"
                value={company.terms}
                onChange={(terms) => change({ terms })}
              />
              <p className="text-xs text-muted-foreground">
                New invoices use this prefix and tax rate. Existing invoice numbers and totals
                remain unchanged.
              </p>
            </Panel>
            <Panel title="Overdue reminder template">
              <TextField
                label="Subject"
                value={company.reminderSubject}
                onChange={(e) => change({ reminderSubject: e.target.value })}
                required
              />
              <NotesField
                label="Message"
                value={company.reminderMessage}
                onChange={(reminderMessage) => change({ reminderMessage })}
              />
              <p className="text-xs text-muted-foreground">
                Available fields: {"{customer}, {company}, {amount}, {invoices}"}. Reminders can be
                reviewed and opened in your email app. Automatic delivery is not configured.
              </p>
            </Panel>
          </div>
          <div className="flex justify-end">
            <Action type="submit" disabled={uploading || !loaded || saving}>
              {saving ? "Saving company…" : "Save Company Settings"}
            </Action>
          </div>
        </fieldset>
      </form>
      <Panel title="Preview your PDF design">
        <DocumentActions
          company={company}
          data={{
            title: "Invoice",
            number: `${company.invoicePrefix}-PREVIEW`,
            date: new Date().toISOString().slice(0, 10),
            status: "SAMPLE",
            partyTitle: "BILL TO",
            party: ["Example Customer", "Sample address"],
            details: ["Due date: per customer terms"],
            columns: ["Description", "Qty", "Unit price", "Amount"],
            rows: [["Sample product", 2, "LKR 2,650.00", "LKR 5,300.00"]],
            summary: [
              ["Subtotal", "LKR 5,300.00"],
              ["Total", "LKR 5,300.00"],
            ],
          }}
        />
      </Panel>
    </div>
  );
}
