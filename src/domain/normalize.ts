/** Comparison form of a name: case, width and surplus whitespace do not matter. */
export function normalizeName(name: string): string {
  return name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');
}

export function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}
