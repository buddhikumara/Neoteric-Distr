import JsBarcode from "jsbarcode";
import type { jsPDF } from "jspdf";
export function drawBarcode(
  doc: jsPDF,
  value: string,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const target: { encodings?: { data: string }[] } = {};
  // JsBarcode supports a data object renderer; its published typings only list DOM targets.
  (JsBarcode as unknown as (target: object, text: string, options: object) => void)(target, value, {
    format: "CODE128",
    displayValue: false,
    margin: 0,
  });
  const bits = target.encodings?.map((e) => e.data).join("");
  if (!bits) throw new Error("Unable to encode this barcode.");
  const moduleWidth = width / (bits.length + 20);
  if (moduleWidth < 0.2)
    throw new Error(
      "Barcode is too long for this print size. Use a shorter invoice prefix or tracking value.",
    );
  doc.setFillColor("#ffffff");
  doc.rect(x, y, width, height, "F");
  doc.setFillColor("#000000");
  for (let i = 0; i < bits.length; i++)
    if (bits[i] === "1") doc.rect(x + (i + 10) * moduleWidth, y, moduleWidth, height, "F");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor("#000000");
  doc.text(value, x + width / 2, y + height + 4, { align: "center" });
}
