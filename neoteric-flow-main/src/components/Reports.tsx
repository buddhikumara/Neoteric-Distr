import { profitReport } from "@/lib/profit-report";
import { useEffect, useState } from "react";
import { readCatalog } from "@/lib/catalog";
import { readCustomers } from "@/lib/customers";
import { readInvoices, totals } from "@/lib/invoices";
import { customerBalance, stockSummary } from "@/lib/accounts";
import { todayDate } from "@/lib/company";
import { cashText, reportDocument } from "@/lib/documents";
import { exportRows } from "@/lib/csv";
import { Action, Feedback, Panel, SelectField, TextField } from "./CatalogUi";
import { DocumentActions } from "./DocumentActions";

export function Reports({ stockPage = false }: { stockPage?: boolean }) {
  const [data, setData] = useState<{
    catalog: ReturnType<typeof readCatalog>;
    customers: ReturnType<typeof readCustomers>;
    invoices: ReturnType<typeof readInvoices>;
  } | null>(null);
  const [error, setError] = useState("");
  const [type, setType] = useState(stockPage ? "Stock" : "Sales");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState(todayDate());
  const [warehouse, setWarehouse] = useState("");
  useEffect(() => {
    try {
      setData({ catalog: readCatalog(), customers: readCustomers(), invoices: readInvoices() });
    } catch {
      setError("Report records could not be loaded.");
    }
  }, []);
  if (!data)
    return (
      <>
        <Feedback error={error} notice="" />
        {!error && <p>Loading reports…</p>}
      </>
    );
  const dated = [
    "Sales",
    "Purchases",
    "Payments by invoice",
    "Profit & Loss",
    "Sales by customer",
    "Sales by payment method",
  ].includes(type);
  const valid = !dated || !from || !to || from <= to;
  const sales = data.invoices.filter(
    (i) => i.status === "Confirmed" && (!from || i.date >= from) && (!to || i.date <= to),
  );
  const receipts = data.catalog.receipts.filter(
    (r) => r.status === "Posted" && (!from || r.date >= from) && (!to || r.date <= to),
  );
  let columns: string[] = [];
  let rows: (string | number)[][] = [];
  let summary: [string, string][] = [];
  let explanation = "";
  if (type === "Stock" || type === "Low stock") {
    const stocks = stockSummary(data.catalog, data.invoices).filter(
      (s) =>
        (!warehouse || s.item.warehouse === warehouse) &&
        (type !== "Low stock" || s.available <= s.item.reorder),
    );
    columns = [
      "Code / item",
      "Warehouse",
      "Opening",
      "Received",
      "Sold",
      "Available",
      "Unit cost",
      "Stock value",
    ];
    rows = stocks.map((s) => [
      `${s.item.code} / ${s.item.name}`,
      s.item.warehouse,
      s.opening,
      s.received,
      s.sold,
      s.available,
      cashText(s.item.cost),
      cashText(s.value),
    ]);
    summary = [
      ["Product records", String(stocks.length)],
      ["Low / out of stock", String(stocks.filter((s) => s.available <= s.item.reorder).length)],
      ["Stock value", cashText(stocks.reduce((n, s) => n + s.value, 0))],
    ];
    explanation =
      "Available stock = opening + posted GRNs - confirmed sales. Drafts and void invoices do not consume stock. Receipt costs update the moving average cost of remaining stock.";
  } else if (type === "Profit & Loss") {
    const profit = profitReport(sales);
    columns = ["Description", "Amount"];
    rows = [
      ["Gross sales (before tax)", cashText(profit.grossSales)],
      ["Less: item and bill discounts", cashText(profit.discounts)],
      ["Net sales (excluding tax)", cashText(profit.netSales)],
      [
        "Cost of goods sold",
        profit.cost === null ? "Unavailable: missing historical costs" : cashText(profit.cost),
      ],
      [
        "Gross profit / loss",
        profit.profit === null ? "Unavailable: missing historical costs" : cashText(profit.profit),
      ],
      ["Operating expenses", "Not recorded in this system"],
      ["Net profit / loss", "Unavailable until operating expenses are recorded"],
    ];
    summary = [
      ["Net sales", cashText(profit.netSales)],
      ["Cost of goods sold", profit.cost === null ? "Unavailable" : cashText(profit.cost)],
      ["Gross profit / loss", profit.profit === null ? "Unavailable" : cashText(profit.profit)],
    ];
    explanation =
      "Gross profit uses confirmed invoice sales after discounts, excluding tax, less item costs saved when each invoice was confirmed. Operating expenses are not recorded, so this is a trading summary, not a complete net-profit statement." +
      (profit.missingCosts
        ? ` ${profit.missingCosts} item lines have no historical cost; profit is unavailable.`
        : "");
  } else if (type === "Sales by customer" || type === "Sales by payment method") {
    const groups = new Map<
      string,
      { label: string; count: number; sales: number; paid: number; balance: number }
    >();
    for (const invoice of sales) {
      const key =
        type === "Sales by customer"
          ? invoice.customerId
          : (invoice.paymentMethod ?? "Not recorded");
      const label =
        type === "Sales by customer"
          ? (invoice.customerSnapshot?.name ??
            data.customers.find((customer) => customer.id === key)?.name ??
            key)
          : key;
      const group = groups.get(key) ?? { label, count: 0, sales: 0, paid: 0, balance: 0 };
      const total = totals(invoice);
      group.count++;
      group.sales += total.total;
      group.paid += invoice.paid;
      group.balance += total.balance;
      groups.set(key, group);
    }
    columns = [
      type === "Sales by customer" ? "Customer" : "Invoice payment method",
      "Invoices",
      "Sales incl. tax",
      "Paid to date",
      "Outstanding",
    ];
    rows = [...groups.values()]
      .sort((a, b) => b.sales - a.sales)
      .map((group) => [
        group.label,
        group.count,
        cashText(group.sales),
        cashText(group.paid),
        cashText(group.balance),
      ]);
    explanation =
      "Confirmed invoices in the selected invoice-date range. Paid amounts include all payments recorded to date. Payment-method grouping uses the invoice's selected method, not the methods of subsequent collections.";
  } else if (type === "Sales" || type === "Payments by invoice") {
    columns = ["Invoice", "Date", "Customer", "Total", "Paid to date", "Balance"];
    rows = sales
      .filter((i) => type !== "Payments by invoice" || i.paid > 0)
      .map((i) => [
        i.number,
        i.date,
        i.customerSnapshot?.name ??
          data.customers.find((c) => c.id === i.customerId)?.name ??
          i.customerId,
        cashText(totals(i).total),
        cashText(i.paid),
        cashText(totals(i).balance),
      ]);
    summary = [
      ["Confirmed sales", cashText(sales.reduce((n, i) => n + totals(i).total, 0))],
      ["Paid to date", cashText(sales.reduce((n, i) => n + i.paid, 0))],
      ["Outstanding", cashText(sales.reduce((n, i) => n + totals(i).balance, 0))],
    ];
    explanation =
      "Confirmed invoices in the selected invoice-date range. Payments are cumulative amounts against those invoices, not a payment-date ledger.";
  } else if (type === "Purchases") {
    columns = ["GRN", "Date", "Supplier", "Supplier invoice", "Warehouse", "Total"];
    rows = receipts.map((r) => [
      r.number,
      r.date,
      data.catalog.suppliers.find((s) => s.id === r.supplierId)?.name ?? r.supplierId,
      r.supplierInvoice,
      r.warehouse,
      cashText(r.lines.reduce((n, l) => n + Math.round(l.quantity * l.cost * 100) / 100, 0)),
    ]);
    summary = [
      ["Posted receipts", String(receipts.length)],
      [
        "Purchase value",
        cashText(
          receipts
            .flatMap((r) => r.lines)
            .reduce((n, l) => n + Math.round(l.quantity * l.cost * 100) / 100, 0),
        ),
      ],
    ];
    explanation =
      "Posted goods receipts in the selected receipt-date range. Values are entered in LKR; supplier payments are not included.";
  } else if (type === "Suppliers") {
    columns = ["Supplier", "Contact", "Email", "Terms", "Currency", "Linked items", "Posted GRNs"];
    rows = data.catalog.suppliers.map((s) => [
      s.name,
      s.phone,
      s.email,
      s.paymentTerms,
      s.currency,
      data.catalog.items.filter((p) => p.supplierId === s.id).length,
      data.catalog.receipts.filter((r) => r.supplierId === s.id && r.status === "Posted").length,
    ]);
    explanation = "Current supplier directory and linked purchasing records.";
  } else {
    const accounts = data.customers
      .map((c) => ({ c, b: customerBalance(c, data.invoices) }))
      .filter(({ b }) => type !== "Overdue balances" || b.overdue > 0);
    columns = [
      "Customer",
      "Email",
      "Credit limit",
      "Credit days",
      "Outstanding",
      "Overdue",
      "Available credit",
    ];
    rows = accounts.map(({ c, b }) => [
      c.name,
      c.email,
      cashText(c.limit),
      c.creditDays,
      cashText(b.outstanding),
      cashText(b.overdue),
      cashText(b.availableCredit),
    ]);
    summary = [
      ["Customers", String(accounts.length)],
      ["Overdue", cashText(accounts.reduce((n, { b }) => n + b.overdue, 0))],
      ["Outstanding", cashText(accounts.reduce((n, { b }) => n + b.outstanding, 0))],
    ];
    explanation =
      "Current balances include opening balances and confirmed invoices less recorded payments. An opening balance is overdue only when its due date is specified and has passed.";
  }
  const scope = dated ? `${from || "Beginning"} to ${to || "Latest"}` : `As of ${todayDate()}`;
  const document = reportDocument(
    type === "Stock" ? "Stock Valuation" : type,
    columns,
    rows,
    [scope, ...(warehouse && (type === "Stock" || type === "Low stock") ? [warehouse] : [])],
    summary,
  );
  document.notes = explanation;
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-extrabold">{stockPage ? "Stock Overview" : "Report Center"}</h1>
      <Panel>
        <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {!stockPage && (
            <SelectField
              label="Report"
              value={type}
              onChange={setType}
              options={[
                "Sales",
                "Profit & Loss",
                "Sales by customer",
                "Sales by payment method",
                "Low stock",
                "Stock",
                "Purchases",
                "Customer balances",
                "Overdue balances",
                "Payments by invoice",
                "Suppliers",
              ]}
              required
            />
          )}
          {dated && (
            <>
              <TextField
                label="From date"
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
              <TextField
                label="To date"
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </>
          )}
          {(type === "Stock" || type === "Low stock") && (
            <SelectField
              label="Warehouse"
              value={warehouse}
              onChange={setWarehouse}
              options={data.catalog.references.warehouses}
              placeholder="All warehouses"
            />
          )}
        </div>
        <p className="text-xs text-muted-foreground">{explanation}</p>
      </Panel>
      {!valid ? (
        <p role="alert" className="text-destructive">
          From date must be before or equal to To date.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-3">
            <DocumentActions data={document} />
            <Action
              secondary
              onClick={() =>
                exportRows(`${type.toLowerCase().replaceAll(" ", "-")}.csv`, [columns, ...rows])
              }
            >
              Export CSV
            </Action>
          </div>
          {summary.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-3">
              {summary.map(([label, value]) => (
                <Panel key={label}>
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p className="text-xl font-extrabold">{value}</p>
                </Panel>
              ))}
            </div>
          )}
          <Panel title={`${type} · ${scope}`}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead>
                  <tr>
                    {columns.map((h) => (
                      <th key={h} className="p-3">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => (
                    <tr key={index} className="border-t border-border">
                      {row.map((v, j) => (
                        <td key={j} className="p-3">
                          {v}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {!rows.length && (
                <p className="p-6 text-center text-muted-foreground">No records for this report.</p>
              )}
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
