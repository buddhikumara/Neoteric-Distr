# Invoice workflow

Run `npm run dev`, select your company on the landing page, choose **Open workspace**, and open **Invoices**.

1. Choose **New Invoice** and select a customer, date and warehouse.
2. Search by item name, barcode, item code or SKU. Select the result, enter a quantity and choose **Add to Grid**. An exact code/barcode match can be added with Enter (including a keyboard-style barcode scanner). Adjust quantities, prices or discounts in the grid, then set tax and payment as applicable. Matching rows combine only when their price and discount match; customized prices/discounts are preserved.
3. **Save Draft** preserves an editable invoice without consuming stock.
4. **Confirm Invoice** validates stock and credit, saves the sale and locks its lines.
5. Choose **Download PDF** to save the branded document directly, or **Print / Preview** to open the PDF and print it.
6. Reopen a confirmed invoice to record additional payments. An unpaid invoice can be voided, restoring its stock.

The list supports customer/number search, status filters and CSV export. Numbers are allocated when saving. Confirming an existing draft retains its number. Saved invoice PDFs contain the exact line quantities, prices, totals, item codes and barcodes. Product identifiers are preserved at saving, so later catalog changes do not alter the saved document.

## Storage and scope

Invoices persist in the `neoteric_dms` MariaDB database through the server API. Clearing browser data does not delete database invoices. A transaction validates stock and credit using current database records; a revision check rejects stale saves from another tab. Reload if a stale-record message appears. This installation uses a company chooser and is intended for local access. See [DATABASE.md](DATABASE.md).

Products, suppliers, warehouses and dropdown values now come from the database catalog. The initial catalog contains sample products, illustrations and suppliers. Add or edit items under **Items** and register suppliers under **Purchasing → Suppliers**. Invoice selection uses active items from the selected warehouse. Newly saved invoices preserve item names and codes; older invoices without these snapshots display their current catalog names.

Confirmed invoices reduce available stock in **Items**, **Stock** and invoice selection. Posting a GRN increases stock in those same screens. Customer profiles now hold editable contact information, email, credit limits, credit days and opening balances. New invoice due dates follow the selected customer's credit period, and confirmation enforces the period and available credit. Company settings provide an invoice prefix and default tax rate. Payment updates store the cumulative amount, not a separate receipt audit trail.

**Company Settings** configures the name, address, logo, theme color, document design, invoice prefix, tax default, footer and payment terms. Use **Settings ? Super Admin ? Add Company** on the landing page to register separate companies. Switch the active company in the header. Existing browser records can be imported into separate companies from the import banner; the browser originals are preserved.

**Overdue Payments** lists customers with overdue balances. Open a customer, choose **Prepare overdue reminder**, review the message and use **Open in email app**. Draft history is recorded; delivery is not tracked. Automatic background sending requires an email provider and scheduler and is not configured. Opening balances without a due date are included in outstanding credit usage but are not marked overdue.

**Report Center** provides live sales, stock valuation, purchase, customer balance, overdue balance, payments-by-invoice and supplier reports, each with CSV export and branded PDF/print controls. **Stock** shows opening + received - sold = available, with current cost valuation. Posted GRNs also have direct print and PDF download controls.

## Verification

- `node --experimental-strip-types --test src/lib/invoices.test.ts src/lib/catalog.test.ts src/lib/business.test.ts` (Node 22.6+)
- `npx tsc --noEmit`
- `npm run build`

The PDF sample layouts, including multi-page invoices, are rendered and visually checked. The browser's print dialog and interactive upload/email handoff still need browser verification.

## Online orders and dispatch printing

Before confirming an invoice, select **Online order / courier delivery**. Enter courier company, the courier-provided tracking barcode, recipient name/phone, the delivery address manually, and parcel count (1-100). These fields belong to the invoice and do not change the customer profile. Online confirmation requires complete shipping details. Standard invoices continue using the customer address for delivery documents.

After confirmation, **Print documents** offers Invoice, Delivery note, Packing stickers, and (for online orders) Courier bag receipt. Choose a document and Print / Preview or Download PDF. Delivery notes list quantities without prices. Packing stickers are 100 x 150 mm, one page per parcel, with the invoice barcode; print at actual size. The A4 courier bag receipt includes recipient details, invoice balance, a handover acknowledgement and the entered courier barcode encoded as Code 128. This prints your provided courier reference; it does not book a courier shipment or obtain a courier-issued waybill.

Shipping details remain fixed after confirmation and are preserved on reload. Voided invoices do not offer dispatch prints. Use the invoice's saved print options to generate the documents, rather than printing unsaved form values.

Checks: `node --experimental-strip-types --test src/lib/shipping.test.ts`, `npm run db:test`, and `node --experimental-strip-types scripts/verify-shipping-pdfs.ts`. Sample PDFs are in `output/pdf/shipping-*-sample.pdf`; barcode values were decoded from rendered PDF pages during verification.

## Checkout and total-bill discount

The invoice editor follows Invoice details, Items, then Checkout. After adding products, choose Cash, Card, Credit, Bank Transfer, Cheque, Online Payment or Other. Credit starts with zero paid; other payment buttons prefill the full total, and the amount received can be reduced for a partial payment. Fully paid drafts recalculate the received amount when items, tax or discounts change. Partial payments are preserved. Customer credit limits and terms apply to any remaining balance.

Bill discount supports a fixed LKR amount or percentage of the subtotal remaining after item discounts. Tax applies after both discounts. The bill summary and invoice PDF show item discounts and bill discount separately; item rows do not subtract the total-bill discount again. Excessive discounts and overpayments are rejected. Payment method, optional transaction reference and discount settings persist with the invoice. Additional payments select their own received-payment method and store it in the payment ledger; Credit is not a received-payment method. These options record payments already received; they do not charge a card or contact a payment gateway.

## Revising confirmed invoices

Open a confirmed invoice and choose Edit invoice items. Add/remove rows or change quantities, then Save revisions. The invoice remains confirmed in the database until the revision succeeds. Its number, customer, date, recorded payments, and existing line cost snapshots are retained. Stock and credit checks run again; totals below recorded payments are rejected. New lines receive the current item cost.

## Supplier payments

Supplier Payments and Supplier Outstanding list posted GRNs and their remaining balances. Record a payment against a GRN using Cash, Card, Bank Transfer, Cheque, Online Payment, or Other, with a date and reference. Payments persist in the GRN database record, and duplicates/overpayments are rejected. Outstanding is posted purchase value less recorded payments; opening balances outside these GRNs are excluded.
