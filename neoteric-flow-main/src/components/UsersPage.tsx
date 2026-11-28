import { useFeedback } from "@/hooks/use-feedback";
import { useEffect, useState } from "react";
import { Plus, Search, ShieldCheck, Users, Pencil, X } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { readCompanies } from "@/lib/company";
import { roleLabels, type Role } from "@/lib/permissions";
type UserRecord = {
  id?: number;
  username: string;
  name: string;
  email: string;
  role: Role;
  companyId: string | null;
  active: boolean;
  password?: string;
};
async function requestUsers(input?: UserRecord) {
  const response = await fetch(
    "/api/users",
    input
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Neoteric-Request": "1" },
          body: JSON.stringify(input),
        }
      : { cache: "no-store" },
  );
  const body = await response.json();
  if (response.status === 401) window.dispatchEvent(new Event("session-expired"));
  if (!response.ok) throw new Error(body.error || "Unable to load users.");
  return body;
}
export function UsersPage() {
  const actor = useAuth();
  const companies = readCompanies();
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [editing, setEditing] = useState<UserRecord | null>(null);
  const [tab, setTab] = useState<"users" | "roles">("users");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useFeedback(error, notice);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const roles = (Object.keys(roleLabels) as Role[]).filter(
    (r) => actor.role === "super_admin" || r !== "super_admin",
  );
  useEffect(() => {
    requestUsers()
      .then((data) => {
        setUsers(data.users);
        setLoaded(true);
      })
      .catch((e) => setError(e.message));
  }, []);
  const field = "mt-2 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm";
  const update = (patch: Partial<UserRecord>) =>
    setEditing((previous) => (previous ? { ...previous, ...patch } : null));
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Users & Roles</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {actor.role === "super_admin"
              ? "Manage accounts and company access across the system."
              : "Manage user accounts within your company."}
          </p>
        </div>
        <button
          disabled={!loaded || busy}
          onClick={() => {
            setEditing({
              username: "",
              name: "",
              email: "",
              role: "staff",
              companyId: actor.companyId ?? companies[0]?.id ?? null,
              active: true,
              password: "",
            });
            setError("");
            setNotice("");
            setTab("users");
          }}
          className="flex items-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50"
        >
          <Plus size={17} />
          Add User
        </button>
      </header>
      <div className="flex gap-2">
        {(["users", "roles"] as const).map((value) => (
          <button
            key={value}
            onClick={() => setTab(value)}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold ${tab === value ? "bg-primary text-primary-foreground" : "border border-border bg-card"}`}
          >
            {value === "users" ? <Users size={16} /> : <ShieldCheck size={16} />}{" "}
            {value === "users" ? "Users" : "Roles & permissions"}
          </button>
        ))}
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-destructive p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="rounded-xl border border-teal-200 bg-teal-50 p-3 text-sm text-teal-900"
        >
          {notice}
        </p>
      )}
      {tab === "roles" ? (
        <div className="overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted">
              <tr>
                {["Role", "Company access", "Business records", "Users & company settings"].map(
                  (h) => (
                    <th key={h} className="p-4">
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {[
                [
                  "Super Admin",
                  "All companies",
                  "Create and update",
                  "Create companies; manage all users and roles",
                ],
                [
                  "Company Admin",
                  "Assigned company only",
                  "Create and update",
                  "Manage own company users and settings; cannot grant Super Admin",
                ],
                [
                  "Staff",
                  "Assigned company only",
                  "Create and update",
                  "No user or company administration",
                ],
                [
                  "Viewer",
                  "Assigned company only",
                  "View and export only",
                  "No user or company administration",
                ],
              ].map((row) => (
                <tr key={row[0]} className="border-t border-border">
                  {row.map((cell, i) => (
                    <td key={i} className="p-4">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-border p-4 text-xs text-muted-foreground">
            Assign these roles when adding or editing a user. Permissions are enforced by the
            server.
          </p>
        </div>
      ) : (
        <>
          {editing && (
            <form
              className="space-y-5 rounded-2xl border border-border bg-card p-5"
              onSubmit={async (e) => {
                e.preventDefault();
                if (busy) return;
                setBusy(true);
                setError("");
                try {
                  await requestUsers(editing);
                  if (editing.id === actor.id) {
                    window.dispatchEvent(new Event("session-expired"));
                    return;
                  }
                  setUsers((await requestUsers()).users);
                  setEditing(null);
                  setNotice(
                    "User saved. Updated accounts must sign in again; disabled accounts cannot sign in.",
                  );
                } catch (e) {
                  setError(e instanceof Error ? e.message : "Unable to save user.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">{editing.id ? "Edit user" : "Create user"}</h2>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setEditing(null)}
                  aria-label="Close user form"
                >
                  <X size={20} />
                </button>
              </div>
              <fieldset disabled={busy} className="grid gap-5 sm:grid-cols-2">
                <label className="text-xs font-bold">
                  Full name
                  <input
                    className={field}
                    required
                    maxLength={100}
                    value={editing.name}
                    onChange={(e) => update({ name: e.target.value })}
                  />
                </label>
                <label className="text-xs font-bold">
                  Username
                  <input
                    className={field}
                    autoComplete="off"
                    required
                    minLength={3}
                    maxLength={100}
                    value={editing.username}
                    onChange={(e) => update({ username: e.target.value })}
                  />
                </label>
                <label className="text-xs font-bold">
                  Email
                  <input
                    className={field}
                    type="email"
                    maxLength={320}
                    value={editing.email}
                    onChange={(e) => update({ email: e.target.value })}
                  />
                </label>
                <label className="text-xs font-bold">
                  Role
                  <select
                    className={field}
                    disabled={editing.id === actor.id}
                    value={editing.role}
                    onChange={(e) =>
                      update({
                        role: e.target.value as Role,
                        companyId:
                          e.target.value === "super_admin"
                            ? null
                            : (actor.companyId ?? companies[0]?.id ?? null),
                      })
                    }
                  >
                    {roles.map((r) => (
                      <option key={r} value={r}>
                        {roleLabels[r]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-bold">
                  Company
                  <select
                    className={field}
                    required={editing.role !== "super_admin"}
                    disabled={
                      actor.role !== "super_admin" ||
                      editing.role === "super_admin" ||
                      editing.id === actor.id
                    }
                    value={editing.companyId ?? ""}
                    onChange={(e) => update({ companyId: e.target.value || null })}
                  >
                    <option value="">
                      {editing.role === "super_admin" ? "All companies" : "Select company"}
                    </option>
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} · {c.code}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-bold">
                  {editing.id ? "New password (leave blank to keep current)" : "Password"}
                  <input
                    className={field}
                    type="password"
                    autoComplete="new-password"
                    required={!editing.id}
                    minLength={12}
                    maxLength={128}
                    value={editing.password ?? ""}
                    onChange={(e) => update({ password: e.target.value })}
                  />
                  <span className="mt-1 block font-normal text-muted-foreground">
                    At least 12 characters. Share credentials with the user privately.
                  </span>
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    disabled={editing.id === actor.id}
                    checked={editing.active}
                    onChange={(e) => update({ active: e.target.checked })}
                  />
                  Account active
                </label>
              </fieldset>
              <button
                disabled={busy}
                className="rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50"
              >
                {busy ? "Saving…" : "Save user"}
              </button>
            </form>
          )}
          <label className="flex max-w-md items-center gap-2 rounded-xl border border-border bg-card px-3">
            <Search size={17} />
            <input
              className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none"
              aria-label="Search users"
              placeholder="Search name, username or email"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className="overflow-x-auto rounded-2xl border border-border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted">
                <tr>
                  {["User", "Company", "Role", "Status", "Actions"].map((h) => (
                    <th key={h} className="p-4">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {users
                  .filter((u) =>
                    `${u.name} ${u.username} ${u.email}`
                      .toLowerCase()
                      .includes(query.toLowerCase()),
                  )
                  .map((u) => (
                    <tr key={u.id} className="border-t border-border">
                      <td className="p-4">
                        <p className="font-bold">{u.name || u.username}</p>
                        <p className="text-xs text-muted-foreground">
                          {u.username}
                          {u.email ? ` · ${u.email}` : ""}
                        </p>
                      </td>
                      <td className="p-4">
                        {u.role === "super_admin"
                          ? "All companies"
                          : (companies.find((c) => c.id === u.companyId)?.name ?? "Unassigned")}
                      </td>
                      <td className="p-4">{roleLabels[u.role]}</td>
                      <td className="p-4">{u.active ? "Active" : "Disabled"}</td>
                      <td className="p-4">
                        <button
                          onClick={() => {
                            setEditing({ ...u, password: "" });
                            setError("");
                            setNotice("");
                          }}
                          className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-bold"
                        >
                          <Pencil size={14} />
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            {!loaded ? (
              <p className="p-5 text-sm">Loading users…</p>
            ) : (
              !users.filter((u) =>
                `${u.name} ${u.username} ${u.email}`.toLowerCase().includes(query.toLowerCase()),
              ).length && <p className="p-5 text-sm">No users match your search.</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
