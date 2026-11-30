const pageCountFormatter = new Intl.NumberFormat('en-US');

export function formatEditionLabel(edition?: number): string | null {
  if (!edition) return null;

  const mod100 = edition % 100;
  if (mod100 >= 11 && mod100 <= 13) {
    return `${edition}th ed.`;
  }

  const mod10 = edition % 10;
  if (mod10 === 1) return `${edition}st ed.`;
  if (mod10 === 2) return `${edition}nd ed.`;
  if (mod10 === 3) return `${edition}rd ed.`;
  return `${edition}th ed.`;
}

export function formatVsiPageCount(pageCount?: number): string | undefined {
  if (!pageCount || pageCount <= 0) return undefined;
  return `${pageCountFormatter.format(pageCount)} pages`;
}
