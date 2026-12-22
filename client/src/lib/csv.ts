/** One cell: quoted when it needs it, and never starting with a character a spreadsheet would run as a formula. */
const cell = (value: unknown): string => {
  let text = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function downloadCsv(filename: string, rows: unknown[][]) {
  const csv = rows.map((row) => row.map(cell).join(",")).join("\r\n");
  // The mark at the front tells Excel it's UTF-8, so names with accents stay whole
  const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
