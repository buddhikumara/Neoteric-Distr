export type Role = "super_admin" | "company_admin" | "staff" | "viewer";
export type SessionUser = { id: number; username: string; role: Role; companyId: string | null };
export const roleLabels: Record<Role, string> = {
  super_admin: "Super Admin",
  company_admin: "Company Admin",
  staff: "Staff",
  viewer: "Viewer",
};
export const canManageUsers = (user: SessionUser) =>
  user.role === "super_admin" || user.role === "company_admin";
export function authorizeCommand(
  user: SessionUser,
  command: { companyId: string; command: string; args: unknown[] },
) {
  if (user.role === "super_admin") return;
  if (!user.companyId || command.companyId !== user.companyId)
    throw new Error("Access denied: company is outside your account.");
  if (user.role === "viewer")
    throw new Error("Access denied: Viewer accounts cannot change records.");
  if (command.command === "importBrowser")
    throw new Error("Access denied: only Super Admin can import companies.");
  if (command.command === "saveCompany") {
    const company = command.args[0] as { id?: unknown } | undefined;
    if (user.role !== "company_admin" || company?.id !== user.companyId)
      throw new Error("Access denied: you cannot create or edit this company.");
  }
}
export function scopeSnapshot(data: Record<string, string>, user: SessionUser) {
  if (user.role === "super_admin") return data;
  const companies = JSON.parse(data["neoteric-companies-v1"] || "[]") as { id: string }[];
  const own = companies.filter((c) => c.id === user.companyId);
  if (!own.length) throw new Error("Access denied: no company is assigned to your account.");
  const filtered: Record<string, string> = { "neoteric-companies-v1": JSON.stringify(own) };
  for (const name of ["catalog", "customers", "invoices", "reminders"]) {
    const key = `neoteric-${name}-v1${user.companyId === "default" ? "" : `:${user.companyId}`}`;
    if (data[key] !== undefined) filtered[key] = data[key];
  }
  return filtered;
}
