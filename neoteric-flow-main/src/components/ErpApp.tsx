// @ts-nocheck
import { UsersPage } from "./UsersPage";
import { canManageUsers } from "@/lib/permissions";
import { AuthProvider } from "./AuthProvider";
import { useAuth } from "@/hooks/use-auth";
import { DatabaseProvider } from "./DatabaseProvider";
import { useMemo, useState, type ReactNode } from "react";
import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  BarChart3,
  Bell,
  Boxes,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDollarSign,
  ClipboardList,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  FileBarChart,
  FileText,
  Filter,
  LayoutDashboard,
  LockKeyhole,
  Menu,
  MessageCircle,
  Moon,
  MoreHorizontal,
  PackageCheck,
  PackagePlus,
  PanelLeftClose,
  PanelLeftOpen,
  Phone,
  Plus,
  Printer,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Store,
  Truck,
  Upload,
  UserRound,
  Users,
  WalletCards,
  Warehouse,
  X,
} from "lucide-react";

import { Invoices } from "./Invoices";
import { Receipts } from "./Receipts";
import { SupplierPayments } from "./SupplierPayments";
import { OrderCollection } from "./OrderCollection";
import { MobileWorkspace } from "./MobileWorkspace";
import { DeliveryNotes } from "./DeliveryNotes";
import { CatalogPage } from "./CatalogPage";
import { SuppliersPage } from "./SuppliersPage";
import { GoodsReceipts } from "./GoodsReceipts";
import { Customers } from "./Customers";
import { Reports } from "./Reports";
import { BusinessDashboard } from "./BusinessDashboard";
import { CompanySettings } from "./CompanySettings";
import { CompanyProvider, CompanyWorkspace, CompanySwitcher, CompanyName, CompanyLogo } from "./CompanyProvider";
import { LandingPage } from "./LandingPage";
import { SuperAdmin } from "./SuperAdmin";

type IconType = typeof LayoutDashboard;
type PageKey =
  | "dashboard"
  | "items"
  | "add-item"
  | "customers"
  | "customer-profile"
  | "suppliers"
  | "grns"
  | "new-grn"
  | "stock"
  | "transfers"
  | "invoices"
  | "new-invoice"
  | "deliveries"
  | "receipts"
  | "cheques"
  | "overdue"
  | "ledger"
  | "reports"
  | "users"
  | "settings"
  | "admin"
  | "collector"
  | "supplier-payments"
  | "supplier-outstanding"
  | "collection-orders"
  | "collector-mobile";

const cx = (...parts: Array<string | false | undefined>) => parts.filter(Boolean).join(" ");

const nav: Array<{ section: string; items: Array<{ id: PageKey; label: string; icon: IconType }> }> = [
  { section: "Workspace", items: [{ id: "dashboard", label: "Dashboard", icon: LayoutDashboard }] },
  { section: "Sales", items: [{ id: "invoices", label: "Invoices", icon: FileText }, { id: "deliveries", label: "Delivery Notes", icon: Truck }] },
  { section: "Purchasing", items: [{ id: "suppliers", label: "Suppliers", icon: Store }, { id: "grns", label: "GRNs", icon: PackagePlus }] },
  { section: "Inventory", items: [{ id: "items", label: "Items", icon: Boxes }, { id: "stock", label: "Stock", icon: Warehouse }, { id: "transfers", label: "Transfers", icon: Archive }] },
  { section: "Customers", items: [{ id: "overdue", label: "Overdue Payments", icon: Bell }, { id: "customers", label: "Customer List", icon: Users }, { id: "ledger", label: "Customer Ledger", icon: ClipboardList }] },
  { section: "Collections", items: [{ id: "supplier-payments", label: "Supplier Payments", icon: Banknote }, { id: "supplier-outstanding", label: "Supplier Outstanding", icon: WalletCards }, { id: "receipts", label: "Receipts", icon: Receipt }, { id: "cheques", label: "Cheques", icon: CreditCard }, { id: "collection-orders", label: "Collection Orders", icon: Banknote }, { id: "collector-mobile", label: "Collector App", icon: Smartphone }] },
  { section: "Insights", items: [{ id: "reports", label: "Report Center", icon: FileBarChart }] },
  { section: "Administration", items: [{ id: "users", label: "Users & Roles", icon: ShieldCheck }, { id: "settings", label: "Company Settings", icon: Settings }, { id: "admin", label: "Super Admin", icon: Building2 }, { id: "collector", label: "Collector Mobile", icon: Smartphone }] },
];

const labels: Record<PageKey, string> = {
  dashboard: "Dashboard",
  items: "Items",
  "add-item": "Add Item",
  customers: "Customers",
  "customer-profile": "Customer Profile",
  suppliers: "Suppliers",
  grns: "GRNs",
  "new-grn": "New GRN",
  stock: "Stock Overview",
  transfers: "Stock Transfer",
  invoices: "Invoices",
  "new-invoice": "New Invoice",
  deliveries: "Delivery Notes",
  receipts: "Receipts & Collections",
  cheques: "Cheque Management",
  overdue: "Overdue Payments",
  ledger: "Customer Ledger",
  reports: "Report Center",
  users: "Users & Roles",
  settings: "Company Settings",
  admin: "Super Admin",
  collector: "Collector Mobile",
  "supplier-payments": "Supplier Payments",
  "supplier-outstanding": "Supplier Outstanding",
  "collection-orders": "Collection Orders",
  "collector-mobile": "Collector App",
};

const productRows = [
  ["ITM-1001", "USB-C 20W Charger", "Chargers", "Anker", "PCS", "Rs. 1,850", "Rs. 2,650", "248", "Active"],
  ["ITM-1002", "Lightning Cable", "Cables", "Baseus", "PCS", "Rs. 780", "Rs. 1,250", "42", "Low Stock"],
  ["ITM-1003", "Bluetooth Speaker", "Audio", "JBL", "PCS", "Rs. 4,200", "Rs. 5,990", "86", "Active"],
  ["ITM-1004", "Power Bank 10000mAh", "Power", "Xiaomi", "PCS", "Rs. 3,450", "Rs. 4,850", "0", "Out of Stock"],
  ["ITM-1005", "Wireless Earbuds", "Audio", "SoundPEATS", "PCS", "Rs. 5,100", "Rs. 7,450", "119", "Active"],
  ["ITM-1006", "Phone Holder", "Accessories", "Baseus", "PCS", "Rs. 1,100", "Rs. 1,750", "64", "Active"],
];

const customerRows = [
  ["CUS-001", "ABC Traders", "A. Bandara", "Colombo 05", "077 452 1188", "Rs. 500,000", "Rs. 250,000", "Rs. 42,000", "N. Perera", "Active"],
  ["CUS-002", "City Mobile", "S. Faizal", "Pettah", "071 774 3002", "Rs. 350,000", "Rs. 187,500", "Rs. 0", "K. Silva", "Active"],
  ["CUS-003", "New Lanka Stores", "D. Kumara", "Nugegoda", "076 221 8477", "Rs. 250,000", "Rs. 268,000", "Rs. 68,000", "N. Perera", "Limit Exceeded"],
  ["CUS-004", "Visse Kade", "R. Fernando", "Moratuwa", "075 632 8871", "Rs. 200,000", "Rs. 95,200", "Rs. 12,500", "K. Silva", "Active"],
];

const collectionRows = [
  ["CO-2026-0148", "ABC Traders", "Rs. 250,000", "Due in 2 days", "Ruwan Silva", "Pending"],
  ["CO-2026-0150", "City Mobile", "Rs. 187,500", "Due today", "Nimal Perera", "Ready"],
  ["CO-2026-0152", "Metro Electronics", "Rs. 84,500", "Due in 5 days", "Ruwan Silva", "In Transit"],
  ["CO-2026-0153", "New Lanka Stores", "Rs. 68,000", "Overdue", "Kasun Silva", "Urgent"],
];

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <CompanyLogo />
      {!compact && (
        <div className="min-w-0">
          <div className="truncate text-sm font-extrabold"><CompanyName /></div>
          <div className="truncate text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            Distribution intelligence
          </div>
        </div>
      )}
    </div>
  );
}

function Button({
  children,
  icon: Icon,
  variant = "primary",
  onClick,
  type = "button",
  className = "",
}: {
  children?: ReactNode;
  icon?: IconType;
  variant?: "primary" | "outline" | "ghost" | "danger";
  onClick?: () => void;
  type?: "button" | "submit";
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      className={cx(
        "inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-md px-3 text-xs font-bold transition active:scale-[0.98]",
        variant === "primary" && "bg-primary text-primary-foreground shadow-soft hover:opacity-90",
        variant === "outline" && "border border-border bg-card text-foreground hover:bg-muted",
        variant === "ghost" && "text-muted-foreground hover:bg-muted hover:text-foreground",
        variant === "danger" && "bg-destructive text-destructive-foreground",
        className,
      )}
    >
      {Icon && <Icon size={15} />}
      {children}
    </button>
  );
}

function IconButton({ icon: Icon, label, onClick }: { icon: IconType; label: string; onClick?: () => void }) {
  return (
    <button
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid size-9 shrink-0 place-items-center rounded-md border border-border bg-card text-muted-foreground transition hover:bg-muted hover:text-foreground"
    >
      <Icon size={17} />
    </button>
  );
}

function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "success" | "warning" | "danger" | "info" | "neutral" }) {
  return (
    <span
      className={cx(
        "inline-flex items-center rounded-full px-2 py-1 text-[10px] font-extrabold",
        tone === "success" && "bg-success-soft text-success",
        tone === "warning" && "bg-warning-soft text-warning",
        tone === "danger" && "bg-destructive/10 text-destructive",
        tone === "info" && "bg-info-soft text-info",
        tone === "neutral" && "bg-muted text-muted-foreground",
      )}
    >
      {children}
    </span>
  );
}

function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={cx("rounded-lg border border-border bg-card shadow-soft", className)}>{children}</div>;
}

function PageHead({ title, subtitle, actions }: { title: string; subtitle: string; actions?: ReactNode }) {
  return (
    <header className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4">
      <div className="min-w-0">
        <h1 className="truncate text-2xl font-extrabold tracking-normal text-foreground">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
      </div>
      {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
    </header>
  );
}

function Stat({
  label,
  value,
  trend,
  icon: Icon,
  tone = "info",
}: {
  label: string;
  value: string;
  trend?: string;
  icon?: IconType;
  tone?: "info" | "success" | "warning" | "danger";
}) {
  const positive = !trend || !trend.startsWith("-");

  return (
    <Card className="relative overflow-hidden p-4">
      <div className="flex items-start justify-between">
        <div
          className={cx(
            "grid size-9 place-items-center rounded-md",
            tone === "info" && "bg-info-soft text-info",
            tone === "success" && "bg-success-soft text-success",
            tone === "warning" && "bg-warning-soft text-warning",
            tone === "danger" && "bg-destructive/10 text-destructive",
          )}
        >
          {Icon && <Icon size={18} />}
        </div>
        {trend && (
          <span className={cx("flex items-center text-[11px] font-bold", positive ? "text-success" : "text-destructive")}>
            {positive ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />} {trend}
          </span>
        )}
      </div>
      <div className="mt-4 text-[11px] font-semibold text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-extrabold">{value}</div>
    </Card>
  );
}

function FilterBar({ action, onAction }: { action: string; onAction?: () => void }) {
  return (
    <Card className="flex flex-wrap items-center gap-2 p-3">
      <div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-md border border-input bg-background px-3">
        <Search size={15} className="text-muted-foreground" />
        <input aria-label="Search" className="h-9 w-full bg-transparent text-xs outline-none" placeholder="Search records..." />
      </div>
      <Button variant="outline" icon={Filter}>Filters</Button>
      <Button variant="outline" icon={Download}>Export</Button>
      <Button icon={Plus} onClick={onAction}>{action}</Button>
    </Card>
  );
}

function Table({ columns, rows, onRow }: { columns: string[]; rows: (string | ReactNode)[][]; onRow?: (index: number) => void }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] border-collapse text-left">
        <thead>
          <tr className="border-b border-border bg-muted/50">
            {columns.map((column) => (
              <th key={column} className="whitespace-nowrap px-4 py-3 text-[10px] font-extrabold uppercase tracking-[0.2em] text-muted-foreground">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => (
            <tr key={idx} onClick={() => onRow?.(idx)} className={cx("border-b border-border/70 last:border-0", onRow && "cursor-pointer hover:bg-muted/40")}>
              {row.map((value, j) => (
                <td key={`${idx}-${j}`} className={cx("whitespace-nowrap px-4 py-3 text-xs", j === 0 && "font-bold text-foreground", j > 0 && "text-muted-foreground")}>
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Field({ label, value, onChange, placeholder }: { label: string; value?: string; onChange?: (value: string) => void; placeholder?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-bold">{label}</span>
      <input
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
        className="h-10 w-full rounded-md border border-input bg-background px-3 text-xs outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/10"
      />
    </label>
  );
}


function Dashboard({ go }: { go: (page: PageKey) => void }) {
  return (
    <div className="space-y-5 animate-enter">
      <PageHead
        title="Dashboard"
        subtitle="Overview of todayÃ¢â‚¬â„¢s business performance and operations."
        actions={
          <>
            <Button variant="outline" icon={CalendarDays}>Today</Button>
            <Button icon={Plus} onClick={() => go("new-invoice")}>Quick Create</Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          ["Today's Sales", "Rs. 1,285,450", "+12.5%", CircleDollarSign, "success"],
          ["Today's Collections", "Rs. 875,250", "+8.2%", WalletCards, "info"],
          ["Customer Outstanding", "Rs. 8,450,000", "-4.2%", Users, "warning"],
          ["Supplier Outstanding", "Rs. 3,210,000", "+2.8%", Truck, "info"],
          ["Stock Value", "Rs. 18,750,000", "+6.4%", Boxes, "info"],
          ["Pending Deliveries", "24", "-3.1%", PackageCheck, "warning"],
          ["Cheques on Hand", "Rs. 1,420,000", "+5.5%", CreditCard, "success"],
          ["Low Stock Items", "18", "+3", AlertTriangle, "danger"],
        ].map(([label, value, trend, Icon, tone], index) => (
          <Stat
            key={String(label) + index}
            label={String(label)}
            value={String(value)}
            trend={String(trend)}
            icon={Icon as IconType}
            tone={tone as "info" | "success" | "warning" | "danger"}
          />
        ))}
      </div>

      <div>
        <div className="mb-3 text-sm font-extrabold">Quick actions</div>
        <div className="grid grid-cols-3 gap-2 lg:grid-cols-6">
          {[
            ["New Invoice", FileText, "new-invoice"],
            ["New GRN", PackagePlus, "new-grn"],
            ["New Customer", UserRound, "customers"],
            ["Collect Payment", Banknote, "collection-orders"],
            ["Stock Transfer", Archive, "transfers"],
            ["Delivery Note", Truck, "deliveries"],
          ].map(([label, Icon, pageKey]) => (
            <button
              key={String(label)}
              onClick={() => go(pageKey as PageKey)}
              className="flex h-20 flex-col items-center justify-center gap-2 rounded-lg border border-border bg-card text-xs font-bold shadow-soft transition hover:border-primary hover:text-primary"
            >
              <Icon size={19} />
              {String(label)}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.55fr_1fr]">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold">Sales vs Collections</h3>
            <Badge tone="info">This month</Badge>
          </div>
          <div className="mt-5 flex h-44 items-end gap-3">
            {[38, 55, 44, 70, 62, 83, 74, 92, 88, 110, 104, 128].map((height, index) => (
              <div key={index} className="flex-1 rounded-t-md bg-primary/75" style={{ height: `${height}%` }} />
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold">Route update</h3>
            <Badge tone="success">On schedule</Badge>
          </div>
          <div className="mt-5 space-y-3">
            {[
              ["Colombo North", "18 stops", "04:30 PM"],
              ["Kandy", "7 stops", "06:15 PM"],
              ["Galle", "5 stops", "Tomorrow"],
            ].map(([route, stops, eta]) => (
              <div key={String(route)} className="flex items-center justify-between rounded-md border border-border p-3 text-xs">
                <div>
                  <div className="font-bold text-foreground">{String(route)}</div>
                  <div className="text-muted-foreground">{String(stops)}</div>
                </div>
                <span className="font-bold text-primary">{String(eta)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

function GenericPage({
  title,
  subtitle,
  stats,
  columns,
  rows,
  actionLabel,
  onAction,
  onRow,
}: {
  title: string;
  subtitle: string;
  stats: string[][];
  columns: string[];
  rows: (string | ReactNode)[][];
  actionLabel: string;
  onAction?: () => void;
  onRow?: (index: number) => void;
}) {
  return (
    <div className="space-y-5 animate-enter">
      <PageHead title={title} subtitle={subtitle} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {stats.map(([label, value], index) => (
          <Stat
            key={`${label}-${index}`}
            label={label}
            value={value}
            icon={[Activity, CheckCircle2, AlertTriangle, X, CircleDollarSign][index % 5] as IconType}
          />
        ))}
      </div>
      <FilterBar action={actionLabel} onAction={onAction} />
      <Card>
        <Table columns={columns} rows={rows} onRow={onRow} />
        <div className="flex items-center justify-between border-t border-border p-4 text-xs text-muted-foreground">
          <span>Showing 1Ã¢â‚¬â€œ6 of 1,284</span>
          <div className="flex gap-1">
            <Button variant="outline">Previous</Button>
            <Button variant="outline">Next</Button>
          </div>
        </div>
      </Card>
    </div>
  );
}

function Shell({ onHome }: { onHome: () => void }) {
  const user=useAuth();
  const [page, setPage] = useState<PageKey>("dashboard");
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [dark, setDark] = useState(false);

  const pageContent = useMemo(() => {
    if (page === "dashboard") return <BusinessDashboard go={setPage} />;
    if (page === "items" || page === "add-item") return <CatalogPage key={page} create={page === "add-item"} />;
    if (page === "stock") return <Reports stockPage />;
    if (page === "suppliers") return <SuppliersPage />;
    if (page === "customers" || page === "customer-profile" || page === "ledger") return <Customers key={page} />;
    if (page === "overdue") return <Customers key={page} overdueOnly />;

    if (page === "grns" || page === "new-grn") return <GoodsReceipts key={page} create={page === "new-grn"} />;
    if (page === "transfers")
      return (
        <GenericPage
          title="Stock Transfers"
          subtitle="Control stock movement between branches and warehouses."
          stats={[["Draft", "4"], ["Requested", "8"], ["In Transit", "5"], ["Completed Today", "12"], ["Vehicles", "6"]]}
          columns={["Transfer", "Date", "From", "To", "Items", "Vehicle", "Status", "Actions"]}
          rows={[
            ["TRF-2026-00117", "05 Sep 2026", "Main Warehouse", "Dispatch Warehouse", "12", "WP CA-4821", <Badge tone="info">Dispatched</Badge>, <MoreHorizontal size={16} />],
            ["TRF-2026-00116", "04 Sep 2026", "Colombo Main", "Kandy", "18", "WP ND-7824", <Badge tone="warning">Requested</Badge>, <MoreHorizontal size={16} />],
          ]}
          actionLabel="New Transfer"
        />
      );
    if (page === "invoices" || page === "new-invoice") return <Invoices create={page === "new-invoice"} go={setPage} />;
    if (page === "deliveries") return <DeliveryNotes onInvoices={() => setPage("invoices")} />;
    if (page === "receipts" || page === "cheques") return <Receipts key={page} chequesOnly={page === "cheques"} />;
    if (page === "reports") return <Reports />;
    if (page === "users") return canManageUsers(user) ? <UsersPage /> : <p>Access denied.</p>;
    if (page === "settings") return canManageUsers(user) ? <CompanySettings /> : <p>Access denied.</p>;
    if (page === "admin" && user.role === "super_admin") return <SuperAdmin onOpen={() => setPage("dashboard")} />;
    if (page === "supplier-payments" || page === "supplier-outstanding") return <SupplierPayments key={page} outstandingOnly={page === "supplier-outstanding"} />;
    if (page === "collection-orders") return <OrderCollection />;
    if (page === "collector-mobile") return <MobileWorkspace go={setPage} />;
    if (page === "collector") return <MobileWorkspace go={setPage} />;

    return <BusinessDashboard go={setPage} />;
  }, [page, user]);

  return (
    <div className={dark ? "dark" : ""}>
      <div className="min-h-screen bg-background text-foreground">
        <aside className={cx("fixed inset-y-0 left-0 z-40 flex flex-col border-r border-sidebar-border bg-sidebar transition-all", collapsed ? "w-[72px]" : "w-[250px]", drawer ? "translate-x-0" : "-translate-x-full lg:translate-x-0")}>
          <div className="flex h-16 items-center justify-between border-b border-sidebar-border px-4">
            <Brand compact={collapsed} />
            {!collapsed && <IconButton icon={PanelLeftClose} label="Collapse sidebar" onClick={() => setCollapsed(true)} />}
            {collapsed && (
              <button title="Expand sidebar" onClick={() => setCollapsed(false)} className="absolute -right-3 top-20 grid size-6 place-items-center rounded-full border border-border bg-card">
                <PanelLeftOpen size={12} />
              </button>
            )}
          </div>

          <div className="border-b border-sidebar-border p-3">
            <div className={cx("flex items-center gap-3 rounded-md bg-sidebar-accent p-2", collapsed && "justify-center")}>
              <CompanyLogo className="size-8" />
              {!collapsed && (
                <div className="min-w-0">
                  <div className="truncate text-xs font-extrabold"><CompanyName /></div>
                  <div className="truncate text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Company workspace</div>
                </div>
              )}
            </div>
          </div>

          <nav className="flex-1 space-y-5 overflow-y-auto p-3">
            {nav.map((group) => (
              <div key={group.section}>
                {!collapsed && <div className="mb-2 px-2 text-[10px] font-extrabold uppercase tracking-[0.22em] text-muted-foreground">{group.section}</div>}
                <div className="space-y-1">
                  {group.items.filter(item => item.id === "admin" ? user.role === "super_admin" : ["users", "settings"].includes(item.id) ? canManageUsers(user) : true).map((item) => {
                    const Icon = item.icon;
                    const active = page === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => {
                          setPage(item.id);
                          setDrawer(false);
                        }}
                        className={cx(
                          "flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left text-sm font-semibold transition",
                          active ? "bg-primary text-primary-foreground shadow-soft" : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground",
                          collapsed && "justify-center px-2",
                        )}
                      >
                        <Icon size={16} />
                        {!collapsed && <span>{item.label}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          <div className="border-t border-sidebar-border p-3">
            <button onClick={() => setDark((value) => !value)} className={cx("flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left text-sm font-semibold text-sidebar-foreground hover:bg-sidebar-accent", collapsed && "justify-center px-2")}>
              {dark ? <span className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-current text-[10px]">Ã¢Ëœâ‚¬</span> : <Moon size={16} />}
              {!collapsed && <span>{dark ? "Light mode" : "Dark mode"}</span>}
            </button>
          </div>
        </aside>

        <div className={cx("min-h-screen transition-all", collapsed ? "lg:pl-[72px]" : "lg:pl-[250px]")}>
          <header className="sticky top-12 z-30 border-b border-border bg-background/90 backdrop-blur">
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="flex items-center gap-3">
                <button onClick={() => setDrawer(true)} className="grid size-9 place-items-center rounded-md border border-border bg-card text-foreground lg:hidden">
                  <Menu size={17} />
                </button>
                <div className="min-w-0">
                  <div className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-muted-foreground">Workspace</div>
                  <div className="truncate text-sm font-extrabold">{labels[page]}</div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {user.role === "super_admin" && <IconButton icon={Building2} label="Back to company landing page" onClick={onHome} />}
                {canManageUsers(user) && <IconButton icon={Settings} label="Company settings" onClick={() => setPage("settings")} />}
                {user.role === "super_admin" ? <CompanySwitcher /> : <span className="max-w-48 truncate text-xs font-bold"><CompanyName /></span>}
              </div>
            </div>
          </header>

          <main className="p-4 md:p-5 xl:p-6">{pageContent}</main>
        </div>
      </div>
    </div>
  );
}

function AuthenticatedApp() {
  const user = useAuth();
  const [screen, setScreen] = useState<"landing" | "workspace" | "admin">(() => user.role === "super_admin" ? "landing" : "workspace");
  return <DatabaseProvider><CompanyProvider>{user.role !== "super_admin" || screen === "workspace" ? <CompanyWorkspace><Shell onHome={() => setScreen("landing")} /></CompanyWorkspace> : screen === "admin" ? <main className="min-h-screen bg-background p-5 text-foreground md:p-10"><SuperAdmin onBack={() => setScreen("landing")} onOpen={() => setScreen("workspace")} /></main> : <LandingPage onEnter={() => setScreen("workspace")} onAdmin={() => setScreen("admin")} />}</CompanyProvider></DatabaseProvider>;
}

export function ErpApp() { return <AuthProvider><AuthenticatedApp /></AuthProvider>; }
