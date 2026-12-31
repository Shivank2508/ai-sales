/** Parses CSV text, including quoted fields that contain commas, quotes or line breaks. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const input = text.replace(/^\uFEFF/, "");

  const endField = () => {
    row.push(field.trim());
    field = "";
  };
  const endRow = () => {
    endField();
    if (row.some(Boolean)) rows.push(row);
    row = [];
  };

  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") endField();
    else if (char === "\n") endRow();
    else if (char !== "\r") field += char;
  }
  endRow();
  return rows;
}

function toCell(value: string | number): string {
  let text = String(value);
  if (/^\+\d+$/.test(text)) {
    // Spaced so Excel keeps the phone number as text instead of 9.19E+11
    text = text.replace(/^\+(\d+)(\d{10})$/, "+$1 $2");
  } else if (typeof value === "string" && /^[=+\-@\t]/.test(text)) {
    // Spoken or imported text must never run as a spreadsheet formula
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

export function downloadCsv(fileName: string, rows: Array<Array<string | number>>): void {
  // The BOM makes Excel read Hindi and other non-English text correctly
  const content = "\uFEFF" + rows.map((row) => row.map(toCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
