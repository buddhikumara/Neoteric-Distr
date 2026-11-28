import { useFeedback } from "@/hooks/use-feedback";
import { useAuth } from "@/hooks/use-auth";
import { useState } from "react";
import {
  ArrowRight,
  Boxes,
  Building2,
  Check,
  FileText,
  Layers3,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { readCompanies, selectCompany } from "@/lib/company";

export function LandingPage({ onEnter, onAdmin }: { onEnter: () => void; onAdmin: () => void }) {
  const user = useAuth();
  const [companies] = useState(readCompanies);
  const [selected, setSelected] = useState(companies[0]?.id ?? "");
  const [error, setError] = useState("");
  useFeedback(error);
  const company = companies.find((c) => c.id === selected);
  return (
    <main className="min-h-screen bg-[#f5f7fb] text-[#16253c]">
      <header className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-6 lg:px-10">
        <a href="/" className="flex items-center gap-3" aria-label="Neoteric home">
          <span className="grid size-11 place-items-center rounded-2xl bg-[#172f50] text-white">
            <Layers3 size={23} />
          </span>
          <span className="text-xl font-extrabold tracking-tight">
            neoteric
            <span className="block text-[10px] font-semibold uppercase tracking-[.23em] text-slate-500">
              Distribution suite
            </span>
          </span>
        </a>
        {user.role === "super_admin" && (
          <button
            onClick={onAdmin}
            title="Settings — Super Admin"
            aria-label="Open settings and Super Admin"
            className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-3 text-sm font-semibold shadow-sm transition hover:border-slate-400 focus-visible:outline-2 focus-visible:outline-offset-4"
          >
            <Settings size={18} />
            <span className="hidden sm:inline">Settings</span>
          </button>
        )}
      </header>
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-6 pb-12 pt-8 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:px-10 lg:pt-16">
        <section>
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-4 py-2 text-xs font-bold text-teal-800">
            <Sparkles size={14} /> A clearer way to run your business
          </div>
          <h1 className="max-w-xl text-5xl font-extrabold leading-[1.08] tracking-[-.045em] sm:text-6xl lg:text-7xl">
            Every company.
            <br />
            Every order.
            <br />
            <span className="text-teal-700">One workspace.</span>
          </h1>
          <p className="mt-6 max-w-lg text-base leading-7 text-slate-600">
            Keep your inventory, invoices and customer accounts connected. Choose your company and
            get straight to work.
          </p>
          <div className="mt-9 grid max-w-lg grid-cols-3 gap-3">
            {[
              [Boxes, "Inventory", "Know your stock"],
              [FileText, "Invoicing", "From sale to PDF"],
              [Users, "Customers", "Stay on top of credit"],
            ].map(([Icon, title, description]) => {
              const Symbol = Icon as typeof Boxes;
              return (
                <div
                  key={String(title)}
                  className="rounded-2xl border border-white bg-white/80 p-3 sm:p-4"
                >
                  <Symbol size={21} className="mb-4 text-teal-700" />
                  <p className="text-sm font-bold">{String(title)}</p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">{String(description)}</p>
                </div>
              );
            })}
          </div>
          <div className="mt-8 flex items-center gap-2 text-xs text-slate-500">
            <Check size={16} className="text-teal-700" /> Company-specific stock, accounts and
            document branding
          </div>
        </section>
        <section className="relative">
          <div
            aria-hidden="true"
            className="absolute -inset-5 rounded-[3rem] bg-gradient-to-br from-teal-100/80 via-sky-100/70 to-indigo-100/80 blur-2xl"
          />
          <div className="relative overflow-hidden rounded-3xl border border-white bg-white shadow-[0_24px_80px_-30px_rgba(23,47,80,.3)]">
            <div className="border-b border-slate-100 px-7 pb-6 pt-8 sm:px-9">
              <div className="mb-5 flex items-center justify-between">
                <span className="grid size-12 place-items-center rounded-2xl bg-slate-100">
                  <Building2 size={23} />
                </span>
                <span className="rounded-full bg-teal-50 px-3 py-1.5 text-[11px] font-semibold text-teal-800">
                  {companies.length} {companies.length === 1 ? "company" : "companies"} available
                </span>
              </div>
              <h2 className="text-2xl font-bold tracking-tight">Welcome to your workspace</h2>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                Select the company you want to work with today.
              </p>
            </div>
            <form
              className="space-y-5 px-7 py-7 sm:px-9"
              onSubmit={(e) => {
                e.preventDefault();
                try {
                  selectCompany(selected);
                  onEnter();
                } catch (e) {
                  setError(e instanceof Error ? e.message : "Unable to open company");
                }
              }}
            >
              <label className="block text-xs font-bold text-slate-600">
                Company
                <select
                  value={selected}
                  onChange={(e) => {
                    setSelected(e.target.value);
                    setError("");
                  }}
                  required
                  className="mt-2 h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-100"
                >
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {c.code}
                    </option>
                  ))}
                </select>
              </label>
              {company && (
                <div className="flex items-center gap-3 rounded-2xl border border-slate-100 p-4">
                  {company.logo ? (
                    <img
                      src={company.logo}
                      alt={`${company.name} logo`}
                      className="size-11 rounded-xl object-contain"
                    />
                  ) : (
                    <span
                      style={{ backgroundColor: company.color }}
                      className="grid size-11 shrink-0 place-items-center rounded-xl"
                    >
                      <Building2 size={21} className="text-white" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">{company.name}</p>
                    <p className="mt-1 truncate text-xs text-slate-500">
                      {company.address || `Company code: ${company.code}`}
                    </p>
                  </div>
                </div>
              )}
              {error && (
                <p role="alert" className="text-sm text-red-700">
                  {error}
                </p>
              )}
              <button
                disabled={!company}
                type="submit"
                className="flex h-12 w-full items-center justify-between rounded-xl bg-[#172f50] px-5 text-sm font-bold text-white transition hover:bg-[#24476e] disabled:opacity-50"
              >
                Open workspace
                <ArrowRight size={18} />
              </button>
              <p className="text-center text-xs leading-5 text-slate-500">
                Your company records are saved as you work.
              </p>
            </form>
            {user.role === "super_admin" && (
              <button
                onClick={onAdmin}
                className="flex w-full items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-7 py-5 text-left text-sm transition hover:bg-slate-100 sm:px-9"
              >
                <span className="flex items-center gap-3">
                  <ShieldCheck size={19} className="text-slate-500" />
                  <span>
                    <span className="block font-bold">Super Admin</span>
                    <span className="text-xs text-slate-500">
                      Add companies & manage their settings
                    </span>
                  </span>
                </span>
                <ArrowRight size={17} />
              </button>
            )}
          </div>
        </section>
      </div>
      <footer className="mx-auto flex max-w-7xl flex-wrap justify-between gap-3 px-6 py-8 text-xs text-slate-500 lg:px-10">
        <span>© {new Date().getFullYear()} Neoteric Solutions</span>
        <span>Local workspace · Company administration</span>
      </footer>
    </main>
  );
}
