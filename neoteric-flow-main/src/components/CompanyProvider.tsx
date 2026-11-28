import { useFeedback } from "@/hooks/use-feedback";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Building2 } from "lucide-react";
import {
  defaultCompany,
  readCompany,
  readCompanies,
  selectCompany,
  type Company,
} from "@/lib/company";

const Context = createContext<{ company: Company; companies: Company[] }>({
  company: defaultCompany,
  companies: [defaultCompany],
});
export function CompanyProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState({ company: defaultCompany, companies: [defaultCompany] });
  const [error, setError] = useState("");
  useFeedback(error);
  useEffect(() => {
    const reload = () => {
      try {
        setState({ company: readCompany(), companies: readCompanies() });
        setError("");
      } catch {
        setError("Company settings could not be loaded. Existing records have not been changed.");
      }
    };
    reload();
    window.addEventListener("company-settings", reload);
    return () => window.removeEventListener("company-settings", reload);
  }, []);
  useEffect(() => {
    const existing = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    const icon = existing ?? document.createElement("link");
    const originalHref = icon.getAttribute("href");
    const originalType = icon.getAttribute("type");
    icon.rel = "icon";
    if (!existing) document.head.appendChild(icon);
    let cancelled = false;
    if (state.company.logo) {
      const logo = new Image();
      logo.onload = () => {
        if (cancelled || !logo.naturalWidth || !logo.naturalHeight) return;
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 64;
        const context = canvas.getContext("2d");
        if (!context) return;
        const scale = 64 / Math.max(logo.naturalWidth, logo.naturalHeight);
        const width = logo.naturalWidth * scale;
        const height = logo.naturalHeight * scale;
        context.drawImage(logo, (64 - width) / 2, (64 - height) / 2, width, height);
        icon.href = canvas.toDataURL("image/png");
        icon.type = "image/png";
      };
      logo.src = state.company.logo;
    }
    return () => {
      cancelled = true;
      if (!existing) icon.remove();
      else {
        if (originalHref === null) icon.removeAttribute("href");
        else icon.setAttribute("href", originalHref);
        if (originalType === null) icon.removeAttribute("type");
        else icon.setAttribute("type", originalType);
      }
    };
  }, [state.company.id, state.company.logo]);
  const color = state.company.color;
  const dark =
    (parseInt(color.slice(1, 3), 16) * 299 +
      parseInt(color.slice(3, 5), 16) * 587 +
      parseInt(color.slice(5, 7), 16) * 114) /
      1000 <
    155;
  const style = {
    "--company-primary": color,
    "--company-primary-foreground": dark ? "#ffffff" : "#14283d",
    "--primary": color,
    "--primary-foreground": dark ? "#ffffff" : "#14283d",
    "--ring": color,
    "--sidebar-primary": color,
    "--sidebar-primary-foreground": dark ? "#ffffff" : "#14283d",
  } as CSSProperties;
  return (
    <Context.Provider value={state}>
      <div style={style}>
        {error ? (
          <p role="alert" className="p-6 text-destructive">
            {error}
          </p>
        ) : (
          children
        )}
      </div>
    </Context.Provider>
  );
}
export function CompanySwitcher() {
  const { company, companies } = useContext(Context);
  const [error, setError] = useState("");
  return (
    <div>
      <select
        aria-label="Active company"
        value={company.id}
        className="h-10 max-w-52 rounded-md border border-border bg-card px-3 text-xs font-bold"
        onChange={(e) => {
          try {
            selectCompany(e.target.value);
            setError("");
          } catch {
            setError("Could not switch company.");
          }
        }}
      >
        {companies.map((c) => (
          <option key={c.id} value={c.id}>
            {c.code} · {c.name}
          </option>
        ))}
      </select>
      {error && <span role="alert">{error}</span>}
    </div>
  );
}
export function CompanyName() {
  return <>{useContext(Context).company.name}</>;
}
export function CompanyLogo({ className = "size-9" }: { className?: string }) {
  const { company } = useContext(Context);
  return (
    <div
      className={`grid shrink-0 place-items-center overflow-hidden rounded-lg ${company.logo ? "bg-white" : "bg-primary text-primary-foreground"} ${className}`}
    >
      {company.logo ? (
        <img
          src={company.logo}
          alt={`${company.name} logo`}
          className="size-full object-contain p-0.5"
        />
      ) : (
        <Building2 size={18} aria-hidden="true" />
      )}
    </div>
  );
}
export function CompanyWorkspace({ children }: { children: ReactNode }) {
  const { company } = useContext(Context);
  return <div key={company.id}>{children}</div>;
}
