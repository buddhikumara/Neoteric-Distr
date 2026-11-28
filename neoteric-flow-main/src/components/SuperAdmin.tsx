import { useFeedback } from "@/hooks/use-feedback";
import { UsersPage } from "./UsersPage";
import { useAuth } from "@/hooks/use-auth";
import { useState } from "react";
import { ArrowLeft, ArrowRight, Building2, Plus, Search, Settings2 } from "lucide-react";
import { defaultCompany, readCompanies, selectCompany, type Company } from "@/lib/company";
import { CompanySettings } from "./CompanySettings";

export function SuperAdmin({ onOpen, onBack }: { onOpen: () => void; onBack?: () => void }) {
  const actor = useAuth();
  const [manageUsers, setManageUsers] = useState(false);
  const [companies, setCompanies] = useState(readCompanies);
  const [editing, setEditing] = useState<Company | null>(null);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  useFeedback(error, notice);
  if (actor.role !== "super_admin") return <p role="alert">Super Admin access required.</p>;
  if (manageUsers)
    return (
      <div className="space-y-5">
        <button className="text-sm font-bold underline" onClick={() => setManageUsers(false)}>
          Back to companies
        </button>
        <UsersPage />
      </div>
    );
  if (editing)
    return (
      <CompanySettings
        key={editing.id}
        initialCompany={editing}
        onCancel={() => setEditing(null)}
        onSaved={(saved) => {
          setCompanies(readCompanies());
          setEditing(null);
          setNotice(
            `${saved.name} saved. It is now available on the landing page and company selector.`,
          );
        }}
      />
    );
  const visible = companies.filter((c) =>
    `${c.name} ${c.code} ${c.email}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {onBack && (
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft size={16} />
          Back to landing page
        </button>
      )}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-[.2em] text-muted-foreground">
            Super Admin
          </p>
          <h1 className="text-3xl font-extrabold tracking-tight">Your companies, in one place.</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Register each business and configure its identity, invoice design and contact details.
          </p>
        </div>
        <button
          onClick={() => setManageUsers(true)}
          className="rounded-xl border border-border bg-card px-5 py-3 text-sm font-bold"
        >
          Users & Roles
        </button>
        <button
          onClick={() => {
            setNotice("");
            setEditing({
              ...defaultCompany,
              id: crypto.randomUUID(),
              code: "",
              name: "",
              address: "",
            });
          }}
          className="flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground"
        >
          <Plus size={18} />
          Add Company
        </button>
      </header>
      {notice && (
        <p
          role="status"
          className="rounded-xl border border-teal-200 bg-teal-50 p-4 text-sm text-teal-900"
        >
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card p-5">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-muted">
            <Building2 size={22} />
          </span>
          <div>
            <p className="text-xl font-extrabold">{companies.length}</p>
            <p className="text-xs text-muted-foreground">
              Registered {companies.length === 1 ? "company" : "companies"}
            </p>
          </div>
        </div>
        <label className="flex w-full items-center gap-2 rounded-xl border border-border bg-background px-3 sm:w-80">
          <Search size={17} className="text-muted-foreground" />
          <input
            aria-label="Search companies"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, code or email"
            className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
        </label>
      </div>
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {visible.map((company) => (
          <article
            key={company.id}
            className="flex flex-col overflow-hidden rounded-2xl border border-border bg-card"
          >
            <div className="h-1.5" style={{ backgroundColor: company.color }} />
            <div className="flex-1 p-5">
              <div className="mb-5 flex items-center justify-between gap-3">
                {company.logo ? (
                  <img
                    src={company.logo}
                    alt={`${company.name} logo`}
                    className="size-12 rounded-xl object-contain"
                  />
                ) : (
                  <span className="grid size-12 place-items-center rounded-xl bg-muted">
                    <Building2 size={24} />
                  </span>
                )}
                <span className="rounded-lg bg-muted px-2.5 py-1 text-xs font-semibold">
                  {company.code}
                </span>
              </div>
              <h2 className="text-lg font-bold">{company.name}</h2>
              <p className="mt-2 min-h-10 break-words text-sm text-muted-foreground">
                {company.address || "Address not set"}
              </p>
              <p className="mt-3 break-all text-xs text-muted-foreground">
                {company.email || "Email not set"}
              </p>
            </div>
            <div className="flex justify-between gap-2 border-t border-border p-4">
              <button
                onClick={() => {
                  setNotice("");
                  setEditing(company);
                }}
                className="flex items-center gap-2 rounded-lg px-2 py-2 text-xs font-bold hover:bg-muted"
              >
                <Settings2 size={15} />
                Edit settings
              </button>
              <button
                onClick={() => {
                  try {
                    selectCompany(company.id);
                    onOpen();
                  } catch (e) {
                    setError(e instanceof Error ? e.message : "Unable to open company");
                  }
                }}
                className="flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-xs font-bold text-primary-foreground"
              >
                Open workspace
                <ArrowRight size={14} />
              </button>
            </div>
          </article>
        ))}
      </div>
      {!visible.length && (
        <p className="rounded-2xl border border-dashed border-border p-10 text-center text-muted-foreground">
          No companies match your search.
        </p>
      )}
    </div>
  );
}
