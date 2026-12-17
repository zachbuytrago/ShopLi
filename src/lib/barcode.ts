/** Scanners report UPC-A as 12 digits or EAN-13 with a leading 0; try both so either finds the product. */
export function barcodeVariants(raw: string): string[] {
  const code = raw.replace(/\s/g, '');
  const variants = new Set([code]);
  if (/^\d+$/.test(code)) {
    if (code.length === 12) variants.add(`0${code}`);
    if (code.length === 13 && code.startsWith('0')) variants.add(code.slice(1));
  }
  return [...variants];
}
