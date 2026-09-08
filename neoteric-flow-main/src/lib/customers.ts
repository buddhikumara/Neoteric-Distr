import { recordStore } from "./storage.ts";
import { z } from "zod";
import { activeCompanyId, scopedKey } from "./company.ts";

export const customerSchema = z.object({
  id: z.string().min(1),
  code: z.string().trim().min(1).max(50),
  name: z.string().trim().min(1).max(150),
  contact: z.string().trim().max(150),
  address: z.string().trim().max(300),
  phone: z.string().max(50),
  email: z.union([z.literal(""), z.string().trim().email()]),
  limit: z.number().finite().min(0).max(1e10),
  creditDays: z.number().finite().int().min(0).max(365),
  opening: z.number().finite().min(0).max(1e10),
  openingDueDate: z
    .string()
    .refine(
      (v) =>
        !v ||
        (/^\d{4}-\d{2}-\d{2}$/.test(v) &&
          !Number.isNaN(Date.parse(v)) &&
          new Date(v).toISOString().slice(0, 10) === v),
    ),
  status: z.enum(["Active", "Inactive"]),
  reminders: z.boolean(),
  notes: z.string().max(2000),
});
export type Customer = z.infer<typeof customerSchema>;
export const seedCustomers: Customer[] = [
  {
    id: "CUS-001",
    name: "ABC Traders",
    address: "Colombo 05",
    phone: "077 452 1188",
    limit: 500000,
    opening: 250000,
  },
  {
    id: "CUS-002",
    name: "City Mobile",
    address: "Pettah",
    phone: "071 774 3002",
    limit: 350000,
    opening: 187500,
  },
  {
    id: "CUS-003",
    name: "New Lanka Stores",
    address: "Nugegoda",
    phone: "076 221 8477",
    limit: 250000,
    opening: 268000,
  },
  {
    id: "CUS-004",
    name: "Visse Kade",
    address: "Moratuwa",
    phone: "075 632 8871",
    limit: 200000,
    opening: 95200,
  },
].map((c) => ({
  ...c,
  code: c.id,
  contact: "",
  email: "",
  creditDays: 30,
  openingDueDate: "",
  status: "Active",
  reminders: true,
  notes: "",
}));
export function readCustomers(): Customer[] {
  const raw = recordStore.getItem(scopedKey("neoteric-customers-v1"));
  return raw
    ? z.array(customerSchema).parse(JSON.parse(raw))
    : activeCompanyId() === "default"
      ? structuredClone(seedCustomers)
      : [];
}
export function saveCustomer(input: Customer) {
  const result = customerSchema.safeParse(input);
  if (!result.success)
    throw new Error(result.error.issues.map((i) => `${i.path.join(" ")}: ${i.message}`).join(". "));
  const customer = result.data;
  const all = readCustomers();
  if (all.some((c) => c.id !== customer.id && c.code.toLowerCase() === customer.code.toLowerCase()))
    throw new Error("Customer code already exists.");
  recordStore.setItem(
    scopedKey("neoteric-customers-v1"),
    JSON.stringify([...all.filter((c) => c.id !== customer.id), customer]),
  );
  return customer;
}
