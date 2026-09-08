# Items, suppliers and purchasing

Open the local app, choose your company and select **Open workspace**, then use **Items**, **Stock**, **Suppliers** or **GRNs** in the sidebar.

## Items

- Grid and list layouts include product images, pricing, stock status and suppliers. Search by name, item code, SKU, barcode or brand; filter by category, supplier or stock status. Export the filtered list to CSV.
- **Add Item** registers a product. **View details** shows specifications, cost, retail/wholesale prices, warranty, warehouse, reorder level and supplier contacts. **Edit** updates the record.
- Upload JPG, PNG or WebP images up to 500 KB. The six original products use local sample SVG illustrations, explicitly labeled as samples.
- Codes, SKUs and nonempty barcodes must be unique. Prices accept up to two decimal places. Quantities are whole units.
- Opening stock is entered only for new products. Existing stock totals and warehouses are protected; receive further stock using a GRN. Each product record belongs to one warehouse. Use a separate item code/SKU for a product held in another warehouse.
- Inactive items remain visible in the catalog and historical documents but cannot be confirmed on new invoices.

## Suppliers and dropdown values

- **Purchasing → Suppliers → Register Supplier** collects business identity, contact, address, registration/tax numbers, currency, payment terms and agreed credit limit.
- Saved active suppliers populate item and GRN dropdowns. Inactive suppliers stay linked to historical records but cannot be assigned to new items or purchases.
- **Dropdown values** on Items or Suppliers adds categories, subcategories, brands, units, warehouses, countries, currencies and payment terms. Subcategories are filtered by their parent category. Categories and subcategories can be renamed using **Edit**; linked products and an open item form update together.

## GRNs and stock

- Create a GRN with a registered supplier, supplier invoice reference, date and warehouse. Search by product name, barcode, item code or SKU and choose **Add to Grid**. Exact barcode/code matches can be added with Enter. Edit received quantities and unit costs directly in the grid.
- **Save Draft** stores an editable receipt without changing stock. **Post & Receive Stock** updates product stock and locks the receipt in one database transaction.
- Duplicate supplier invoice references and repeated posting are rejected. All receipt items must belong to the selected warehouse.
- Receipt costs are entered in LKR. Posting updates the item's moving average cost using its remaining quantity and the new receipt cost. Supplier currency/credit terms are reference details only. GRNs do not create supplier payables or convert currencies.
- Available quantity equals catalog opening/received stock minus confirmed invoice quantities. Voiding an unpaid invoice restores availability.

Records and uploaded images are saved in the local MySQL-compatible MariaDB database, separated by company. Saves run through a server transaction; failures preserve the previous database records. Company selection stays per tab. New companies start with empty business records. The original sample company remains available. Existing browser records can be imported into separate companies without deleting the browser copies. See [DATABASE.md](DATABASE.md) for connection details and commands. Delivery, collection and administrative modules not covered here still use sample data.

Automated checks: `node --experimental-strip-types --test src/lib/catalog.test.ts src/lib/invoices.test.ts src/lib/business.test.ts`, `npx tsc --noEmit`, and `npm run build`. PDF samples are generated with `node --experimental-strip-types scripts/verify-pdfs.ts`. Browser interaction checks still require a connected browser.
