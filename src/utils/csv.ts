export function escapeCsvCell(value: string | number): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '0';
  }

  let safe = String(value ?? '');
  const trimmed = safe.trim();
  const isNumericText = trimmed !== '' && Number.isFinite(Number(trimmed));
  if (
    !isNumericText &&
    /^[\u0000-\u0020\uFEFF]*[=+\-@]/.test(safe)
  ) {
    safe = `'${safe}`;
  }
  if (/[",;\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}
