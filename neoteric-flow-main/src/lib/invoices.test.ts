import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  available,
  cancelOrder,
  readInvoices,
  saveInvoice,
  storageKey,
  totals,
  lineTotal,
  updateFinalized,
  validateInvoice,
  reviseInvoice,
  recordReceipt,
  changeCheque,
  type Invoice,
} from "./invoices.ts";

const data = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  },
  configurable: true,
});
beforeEach(() => data.clear());
test("cancelling preserves history, releases stock and cannot be reopened or paid", () => {
  const saved = saveInvoice(invoice({ paid: 0 }), true);
  assert.equal(available("ITM-1001", readInvoices()), 246);
  const cancelled = cancelOrder(saved.id, " Customer changed their mind ");
  assert.equal(cancelled.status, "Void");
  assert.equal(cancelled.cancellation?.reason, "Customer changed their mind");
  assert.equal(available("ITM-1001", readInvoices()), 248);
  assert.equal(readInvoices().length, 1);
  assert.throws(() => saveInvoice(cancelled, true), /finalized/);
  assert.throws(() => cancelOrder(saved.id, "Again"), /already cancelled/);
  assert.throws(() => updateFinalized(saved.id, "payment", 1, "Cash"), /confirmed/);
});
test("draft cancellation and paid invoice protection", () => {
  const draft = saveInvoice(invoice({ paid: 0 }), false);
  assert.throws(() => cancelOrder(draft.id, " "));
  cancelOrder(draft.id, "Duplicate order");
  assert.equal(available("ITM-1001", readInvoices()), 248);
  const paid = saveInvoice(invoice({ paid: 100, paymentMethod: "Cash" }), true);
  assert.throws(() => cancelOrder(paid.id, "Cancel"), /payments/);
});
function invoice(patch: Partial<Invoice> = {}): Invoice {
  return {
    id: crypto.randomUUID(),
    number: "Pending",
    customerId: "CUS-001",
    date: "2026-09-07",
    dueDate: "2026-09-21",
    status: "Draft",
    lines: [{ id: "1", productId: "ITM-1001", quantity: 2, price: 2650, discount: 10 }],
    tax: 8,
    paid: 1000,
    notes: "",
    ...patch,
  };
}
test("calculates rounded discount, tax, total and outstanding", () => {
  assert.deepEqual(totals(invoice()), {
    subtotal: 5300,
    discount: 530,
    lineDiscount: 530,
    billDiscount: 0,
    tax: 381.6,
    total: 5151.6,
    balance: 4151.6,
  });
});
test("bill discounts apply after item discounts and before tax without changing line amounts", () => {
  const fixed = invoice({ billDiscountType: "Amount", billDiscount: 500 });
  assert.deepEqual(totals(fixed), {
    subtotal: 5300,
    lineDiscount: 530,
    billDiscount: 500,
    discount: 1030,
    tax: 341.6,
    total: 4611.6,
    balance: 3611.6,
  });
  assert.equal(lineTotal(fixed.lines[0]!), 4770);
  const percent = invoice({ billDiscountType: "Percent", billDiscount: 10 });
  assert.equal(totals(percent).billDiscount, 477);
  assert.equal(totals(percent).total, 4636.44);
  assert.throws(() => saveInvoice(invoice({ billDiscount: 4771, paid: 0 }), true), /Bill discount/);
  assert.throws(
    () => saveInvoice(invoice({ billDiscountType: "Percent", billDiscount: 101, paid: 0 }), true),
    /Bill discount/,
  );
});
test("payment method and bill discount survive reload and credit cannot record an upfront payment", () => {
  const saved = saveInvoice(
    invoice({
      paymentMethod: "Card",
      paymentReference: "TX-123",
      billDiscountType: "Percent",
      billDiscount: 10,
    }),
    true,
  );
  assert.equal(readInvoices()[0]?.paymentMethod, "Card");
  assert.equal(readInvoices()[0]?.paymentReference, "TX-123");
  assert.equal(totals(readInvoices()[0]!).total, 4636.44);
  assert.throws(() => saveInvoice(invoice({ paymentMethod: "Credit" }), true), /upfront payment/);
  assert.throws(
    () => updateFinalized(saved.id, "payment", 10, "Credit"),
    /received payment method/,
  );
  assert.equal(updateFinalized(saved.id, "payment", 10, "Cash").paid, 1010);
});
test("drafts persist without reserving stock and retain their number on confirmation", () => {
  const draft = saveInvoice(invoice(), false);
  assert.equal(readInvoices().length, 1);
  assert.equal(available("ITM-1001", readInvoices()), 248);
  const confirmed = saveInvoice(draft, true);
  assert.equal(confirmed.number, draft.number);
  assert.equal(readInvoices().length, 1);
  assert.equal(available("ITM-1001", readInvoices()), 246);
  assert.throws(() => saveInvoice(draft, true), /already finalized/);
  assert.notEqual(saveInvoice(invoice(), false).number, draft.number);
});
test("stock validation aggregates duplicate lines and includes previous sales", () => {
  const first = invoice({
    paid: 0,
    lines: [{ id: "1", productId: "ITM-1002", quantity: 30, price: 1250, discount: 0 }],
  });
  saveInvoice(first, true);
  const next = invoice({
    lines: [
      { id: "1", productId: "ITM-1002", quantity: 7, price: 1250, discount: 0 },
      { id: "2", productId: "ITM-1002", quantity: 6, price: 1250, discount: 0 },
    ],
  });
  assert.throws(() => saveInvoice(next, true), /Insufficient stock/);
  assert.equal(readInvoices().length, 1);
});
test("validates credit while allowing fully paid sales", () => {
  const i = invoice({ customerId: "CUS-003", paid: 0 });
  assert.throws(() => validateInvoice(i, [], true), /credit limit/);
  validateInvoice({ ...i, paid: totals(i).total }, [], true);
});
test("rejects invalid invoice values without persisting", () => {
  const original = invoice();
  for (const patch of [
    { customerId: "" },
    { dueDate: "2026-09-01" },
    { date: "2026-02-30" },
    { tax: NaN },
    { tax: 101 },
    { paid: 999999 },
    { lines: [] },
    { lines: [{ ...original.lines[0]!, quantity: 1.5 }] },
    { lines: [{ ...original.lines[0]!, price: -1 }] },
  ]) {
    assert.throws(() => saveInvoice(invoice(patch), true));
    assert.equal(readInvoices().length, 0);
  }
});
test("payments are cumulative and cannot exceed outstanding", () => {
  const saved = saveInvoice(invoice(), true);
  assert.throws(() => updateFinalized(saved.id, "payment", -1));
  assert.throws(() => updateFinalized(saved.id, "payment", 1.001));
  assert.throws(() => updateFinalized(saved.id, "payment", 99999));
  const paid = updateFinalized(saved.id, "payment", totals(saved).balance);
  assert.equal(totals(paid).balance, 0);
  assert.equal(readInvoices()[0]?.paid, totals(saved).total);
  assert.throws(() => updateFinalized(saved.id, "void"), /payments/);
});
test("voiding restores stock and prevents further payments", () => {
  const saved = saveInvoice(invoice({ paid: 0 }), true);
  updateFinalized(saved.id, "void");
  assert.equal(available("ITM-1001", readInvoices()), 248);
  assert.throws(() => updateFinalized(saved.id, "payment", 1));
});
test("corrupted saved data is preserved and blocks saving", () => {
  data.set(storageKey, "broken");
  assert.throws(() => saveInvoice(invoice(), false));
  assert.equal(data.get(storageKey), "broken");
});

test("confirmed revisions adjust stock and preserve payments and historical costs", () => {
  const original = saveInvoice(invoice(), true);
  const stock = available("ITM-1001", readInvoices());
  const revised = reviseInvoice({
    ...original,
    paid: 0,
    lines: original.lines.map((line) => ({ ...line, quantity: 3 })),
  });
  assert.equal(revised.paid, original.paid);
  assert.equal(revised.lines[0]?.unitCost, original.lines[0]?.unitCost);
  assert.equal(available("ITM-1001", readInvoices()), stock - 1);
  assert.throws(
    () =>
      reviseInvoice({ ...revised, lines: revised.lines.map((line) => ({ ...line, price: 1 })) }),
    /Payment cannot exceed/,
  );
  assert.equal(readInvoices()[0]?.lines[0]?.quantity, 3);
});

test("revision cash refund records the exact excess, preserves receipts and cannot be repeated", () => {
  const original = saveInvoice(invoice({ tax: 0, paid: 4770, paymentMethod: "Cash" }), true);
  const edit = { ...original, lines: original.lines.map((line) => ({ ...line, quantity: 1 })) };
  assert.throws(() => reviseInvoice(edit), /Payment cannot exceed/);
  assert.throws(() => reviseInvoice(edit, 100), /must equal/);
  assert.equal(readInvoices()[0]!.paid, 4770);
  const saved = reviseInvoice(edit, 2385);
  assert.equal(saved.paid, 2385);
  assert.equal(totals(saved).balance, 0);
  assert.deepEqual(saved.receipts, original.receipts);
  assert.equal(saved.revisionRefunds?.[0]?.amount, 2385);
  assert.equal(saved.revisionRefunds?.[0]?.method, "Cash");
  assert.equal(saved.revisionRefunds?.[0]?.previousTotal, 4770);
  assert.equal(saved.revisionRefunds?.[0]?.revisedTotal, 2385);
  assert.throws(() => reviseInvoice(edit, 2385), /must equal/);
  const again = reviseInvoice({ ...saved, revisionRefunds: [] });
  assert.deepEqual(again.revisionRefunds, saved.revisionRefunds);
  assert.equal(readInvoices()[0]!.revisionRefunds?.length, 1);
});

test("revision refund cannot consume money reserved by a pending cheque", () => {
  const original = saveInvoice(invoice({ tax: 0, paid: 3000, paymentMethod: "Cash" }), true);
  recordReceipt(original.id, {
    id: "pending-refund",
    date: original.date,
    amount: 500,
    method: "Cheque",
    reference: "refund-test",
    bank: "Test",
    chequeDate: original.date,
    status: "Pending",
  });
  const edit = { ...original, lines: original.lines.map((line) => ({ ...line, quantity: 1 })) };
  assert.throws(() => reviseInvoice(edit, 615), /pending cheques/);
  assert.equal(readInvoices()[0]!.paid, 3000);
  assert.equal(readInvoices()[0]!.revisionRefunds?.length ?? 0, 0);
});

test("explicit stock override allows negative stock and persists while default blocks shortages", () => {
  const draft = invoice({
    paid: 0,
    lines: [{ id: "short", productId: "ITM-1001", quantity: 250, price: 1, discount: 0 }],
  });
  assert.throws(() => saveInvoice(draft, true), /Insufficient stock/);
  const saved = saveInvoice({ ...draft, allowNegativeStock: true }, true);
  assert.equal(available("ITM-1001", readInvoices()), -2);
  assert.equal(readInvoices()[0]!.allowNegativeStock, true);
  assert.throws(() => reviseInvoice({ ...saved, allowNegativeStock: false }), /Insufficient stock/);
});

test("revision can add and remove items after a credit invoice has received payments", () => {
  const original = saveInvoice(invoice({ paid: 0, paymentMethod: "Credit" }), true);
  updateFinalized(original.id, "payment", 100, "Cash");
  const next = reviseInvoice({
    ...original,
    lines: [{ id: "replacement", productId: "ITM-1002", quantity: 2, price: 1250, discount: 0 }],
  });
  assert.equal(next.paid, 100);
  assert.equal(next.lines.length, 1);
  assert.equal(next.lines[0]?.productId, "ITM-1002");
  assert.equal(available("ITM-1001", readInvoices()), available("ITM-1001", []));
  assert.equal(available("ITM-1002", readInvoices()), available("ITM-1002", []) - 2);
});

test("pending cheques settle once and returns restore outstanding without changing stock", () => {
  const saved = saveInvoice(invoice({ paid: 0, paymentMethod: "Credit" }), true);
  const stock = available("ITM-1001", readInvoices());
  const entry = {
    id: "chq1",
    date: "2026-09-09",
    amount: 100,
    method: "Cheque" as const,
    reference: "123456",
    bank: "Test bank",
    chequeDate: "2026-09-09",
    status: "Pending" as const,
  };
  recordReceipt(saved.id, entry);
  assert.equal(readInvoices()[0]?.paid, 0);
  assert.throws(() => recordReceipt(saved.id, entry), /already/);
  changeCheque(saved.id, entry.id, "Cleared");
  assert.equal(readInvoices()[0]?.paid, 100);
  assert.throws(() => changeCheque(saved.id, entry.id, "Cleared"), /cannot move/);
  changeCheque(saved.id, entry.id, "Returned");
  assert.equal(readInvoices()[0]?.paid, 0);
  assert.equal(available("ITM-1001", readInvoices()), stock);
  assert.throws(() => changeCheque(saved.id, entry.id, "Returned"), /cannot move/);
  recordReceipt(saved.id, { ...entry, id: "cash1", method: "Cash", reference: "CASH-1" });
  assert.equal(readInvoices()[0]?.paid, 100);
  assert.equal(readInvoices()[0]?.receipts?.[1]?.status, "Posted");
});
