import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import type { Company } from "./company.ts";
import type { DocumentData } from "./documents.ts";
import { drawBarcode } from "./print-barcode.ts";
function clean(value: unknown) {
  return String(value ?? "")
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/\u2022/g, " / ")
    .replace(/\u2026/g, "...")
    .split("")
    .filter((c) => c.charCodeAt(0) >= 32 || c === "\n" || c === "\t")
    .join("");
}
export function buildPdf(company: Company, data: DocumentData) {
  if (data.packing) {
    const doc = new jsPDF({ unit: "mm", format: [100, 150], compress: true });
    const fit = (text: string, y: number, h: number, size = 11) => {
      let lines: string[] = [];
      for (; size >= 7; size -= 0.5) {
        doc.setFontSize(size);
        lines = doc.splitTextToSize(clean(text), 88);
        if (lines.length * size * 0.42 <= h) break;
      }
      if (size < 7)
        throw new Error("The address is too long for this label. Shorten the delivery details.");
      doc.text(lines, 6, y);
    };
    for (let parcel = 1; parcel <= data.packing.parcels; parcel++) {
      if (parcel > 1) doc.addPage([100, 150]);
      doc.setTextColor("#000000");
      doc.setFont("helvetica", "bold");
      fit(company.name, 10, 12, 13);
      doc.setDrawColor("#000000");
      doc.line(6, 23, 94, 23);
      doc.setFontSize(10);
      doc.text(`PACKING LABEL   /   ${parcel} OF ${data.packing.parcels}`, 6, 29);
      doc.setFont("helvetica", "normal");
      fit(`${data.number} | ${data.date}`, 36, 8, 9);
      doc.setFontSize(8);
      doc.text("DELIVER TO", 6, 47);
      doc.setFont("helvetica", "bold");
      fit(data.packing.recipient, 54, 12, 12);
      doc.setFont("helvetica", "normal");
      fit(data.packing.address || "Collect from sender", 69, 36, 10);
      fit(`Phone: ${data.packing.phone || "Not supplied"}`, 111, 6, 9);
      fit(`Courier: ${data.packing.courier}`, 121, 8, 9);
      drawBarcode(doc, data.number, 6, 132, 88, 9);
    }
    return doc;
  }
  const doc = new jsPDF({
    orientation: data.landscape ? "landscape" : "portrait",
    unit: "mm",
    format: "a4",
    compress: true,
  });
  doc.setProperties({
    title: `${data.title} ${data.number}`,
    author: company.name,
    subject: data.title,
  });
  const width = doc.internal.pageSize.getWidth();
  const color = company.color;
  const contrast =
    (parseInt(color.slice(1, 3), 16) * 299 +
      parseInt(color.slice(3, 5), 16) * 587 +
      parseInt(color.slice(5, 7), 16) * 114) /
      1000 >
    155
      ? "#14283d"
      : "#ffffff";
  const compact = data.title === "Invoice" || data.title === "Delivery Note";
  const modern = company.documentStyle === "Modern";
  doc.setFillColor(color);
  doc.rect(0, 0, width, modern ? 5 : 2, "F");
  let brandX = 16;
  if (company.logo) {
    const props = doc.getImageProperties(company.logo);
    const scale = Math.min(24 / props.width, 23 / props.height);
    doc.addImage(company.logo, 16, 15, props.width * scale, props.height * scale);
    brandX = 46;
  }
  doc.setTextColor("#172b40");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text(doc.splitTextToSize(clean(company.name), width - brandX - 18), brandX, 21);
  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.setTextColor("#526477");
  const contact = [
    company.address,
    [company.phone, company.email].filter(Boolean).join(" | "),
    company.taxNumber ? `Tax / VAT: ${company.taxNumber}` : "",
  ]
    .filter(Boolean)
    .map(clean)
    .join("\n");
  const brandLines = doc.splitTextToSize(clean(company.name), width - brandX - 18) as string[];
  const contactY = 24 + brandLines.length * 6;
  const contactLines = doc.splitTextToSize(contact, width - brandX - 18) as string[];
  if (contactLines.length) doc.text(contactLines, brandX, contactY);
  const bannerY = Math.max(
    compact ? 36 : 46,
    contactY + contactLines.length * 4 + (compact ? 2 : 5),
  );
  doc.setFillColor(modern ? color : "#eef3f7");
  doc.roundedRect(16, bannerY, width - 32, 21, 2, 2, "F");
  doc.setTextColor(modern ? contrast : "#172b40");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(clean(data.title).toUpperCase(), 21, bannerY + 9);
  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.text(
    clean(`${data.number}   |   ${data.date}${data.status ? `   |   ${data.status}` : ""}`),
    21,
    bannerY + 16,
  );
  const drawn = new Set([1]);
  const pageHeader = () => {
    const page = doc.getCurrentPageInfo().pageNumber;
    if (drawn.has(page)) return;
    drawn.add(page);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(color);
    doc.text(clean(company.name).slice(0, 85), 16, 15);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text(clean(data.number), width - 16, 15, { align: "right" });
    doc.setDrawColor(color);
    doc.line(16, 20, width - 16, 20);
  };
  const end = () =>
    (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? bannerY + 26;
  const common = {
    margin: { top: 27, right: 16, bottom: 22, left: 16 },
    willDrawPage: pageHeader,
    styles: {
      font: "helvetica",
      fontSize: 9,
      cellPadding: compact ? 1.5 : 3,
      textColor: "#24384c",
    },
  };
  autoTable(doc, {
    ...common,
    startY: bannerY + (compact ? 23 : 27),
    theme: "plain",
    body: [
      [
        {
          content: `${data.partyTitle ?? "DOCUMENT DETAILS"}\n${(data.party ?? []).map(clean).join("\n")}`,
          styles: {
            fontStyle:
              data.partyTitle === "INVOICE TO" || data.partyTitle === "DELIVERY TO"
                ? "bold"
                : "normal",
          },
        },
        (data.details ?? []).map(clean).join("\n"),
      ],
    ],
    columnStyles: { 0: { cellWidth: (width - 32) * 0.55 }, 1: { cellWidth: (width - 32) * 0.45 } },
  });
  autoTable(doc, {
    ...common,
    startY: end() + (compact ? 2 : 5),
    theme: "striped",
    head: [data.columns.map(clean)],
    body: data.rows.length
      ? data.rows.map((r) => r.map(clean))
      : [["No records for the selected filters.", ...data.columns.slice(1).map(() => "")]],
    headStyles: {
      fillColor: color,
      textColor: contrast,
      fontStyle: "bold",
      fontSize: data.landscape ? 8 : 9,
    },
    styles: {
      ...common.styles,
      fontSize: data.landscape ? 8 : 9,
      overflow: "linebreak",
      ...(compact ? { cellPadding: { top: 0.6, bottom: 0.6, left: 1.5, right: 1.5 } } : {}),
    },
    alternateRowStyles: { fillColor: "#f2f6f9" },
    columnStyles:
      data.title === "Invoice" && data.columns.length === 6
        ? {
            0: { cellWidth: 12, halign: "center", overflow: "visible" },
            1: { cellWidth: 68 },
            2: { cellWidth: 12, halign: "right" },
            3: { cellWidth: 32, halign: "right" },
            4: { cellWidth: 18, halign: "right" },
            5: { cellWidth: 36, halign: "right" },
          }
        : data.columns[0] === "No."
          ? { 0: { cellWidth: 12, halign: "center", overflow: "visible" } }
          : {},
    rowPageBreak: "avoid",
  });
  if (data.summary?.length)
    autoTable(doc, {
      ...common,
      startY: end() + (compact ? 2 : 6),
      theme: "plain",
      body: data.summary.map((r) => r.map(clean)),
      margin: { ...common.margin, left: width - 106 },
      columnStyles: {
        0: { cellWidth: 48 },
        1: { cellWidth: 42, halign: "right", fontStyle: "bold" },
      },
      didParseCell: (hook) => {
        if (hook.row.index === data.summary!.length - 1) {
          hook.cell.styles.fillColor = color;
          hook.cell.styles.textColor = contrast;
          hook.cell.styles.fontStyle = "bold";
        }
      },
    });
  const notes = [data.notes, data.title === "Invoice" ? company.terms : ""]
    .filter(Boolean)
    .join("\n\n");
  if (notes)
    autoTable(doc, {
      ...common,
      startY: end() + (compact ? 3 : 7),
      theme: "plain",
      head: [["NOTES & TERMS"]],
      body: [[clean(notes)]],
      headStyles: { textColor: color, fillColor: false, fontSize: 8 },
      styles: { ...common.styles, fontSize: 8 },
    });
  if (data.barcode) {
    let y = end() + 10;
    if (y + 35 > doc.internal.pageSize.getHeight() - 22) {
      doc.addPage();
      pageHeader();
      y = 32;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor("#172b40");
    doc.text("COURIER BARCODE", 16, y);
    drawBarcode(doc, data.barcode, 16, y + 4, width - 32, 19);
  }
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    const h = doc.internal.pageSize.getHeight();
    doc.setDrawColor("#dce4ec");
    doc.line(16, h - 17, width - 16, h - 17);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor("#64748b");
    const footer = doc.splitTextToSize(clean(company.footer), width - 65) as string[];
    doc.text(footer.slice(0, 2), 16, h - 12);
    doc.text(`${p} / ${pages}`, width - 16, h - 12, { align: "right" });
  }
  return doc;
}
