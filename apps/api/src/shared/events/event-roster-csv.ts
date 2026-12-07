export function escapeCsvCell(
  value: string | number | null | undefined,
): string {
  let text =
    value === null || value === undefined
      ? ''
      : String(value);

  // Prevent spreadsheet formula injection.
  if (
    /^[\s\uFEFF]*[=+\-@＝＋－＠]/u.test(text) ||
    /^[\t\r\n]/u.test(text)
  ) {
    text = `'${text}`;
  }

  return `"${text.replace(/"/g, '""')}"`;
}

export function buildRosterCsv(
  headers: string[],

  rows: (
    string | number | null | undefined
  )[][],
): string {
  return [
    headers.map(escapeCsvCell).join(','),

    ...rows.map(row =>
      row.map(escapeCsvCell).join(','),
    ),
  ].join('\r\n');
}