import type { Category, ShoppingItem } from './types.ts';
import { formatQuantity, round } from './format.ts';
import { unitLabel } from './units.ts';

export interface ItemGroup {
  name: string;
  items: ShoppingItem[];
}

export function visibleItems(items: ShoppingItem[]): ShoppingItem[] {
  return items.filter((i) => !i.removed).sort((a, b) => a.name.localeCompare(b.name) || a.unit.localeCompare(b.unit));
}

export function groupByCategory(items: ShoppingItem[], categories: Category[]): ItemGroup[] {
  const known = categories.filter((c) => c.type === 'ingredient').sort((a, b) => a.sortOrder - b.sortOrder);
  const groups = known.map((c) => ({ name: c.name, items: items.filter((i) => i.categoryId === c.id) }));
  const orphans = items.filter((i) => !known.some((c) => c.id === i.categoryId));
  if (orphans.length) {
    const other = groups.find((g) => g.name === 'Other');
    if (other) other.items = [...other.items, ...orphans];
    else groups.push({ name: 'Other', items: orphans });
  }
  return groups.filter((g) => g.items.length > 0);
}

function line(item: ShoppingItem): string {
  const amount = formatQuantity(item.quantity, item.unit);
  const note = item.notes ? ` (${item.notes})` : '';
  return `[${item.purchased ? 'x' : ' '}] ${item.name}${amount ? ` — ${amount}` : ''}${note}`;
}

export function toText(title: string, items: ShoppingItem[], categories: Category[], grouped: boolean): string {
  const visible = visibleItems(items);
  const body = grouped
    ? groupByCategory(visible, categories).map((g) => [g.name.toUpperCase(), ...g.items.map(line)].join('\n')).join('\n\n')
    : visible.map(line).join('\n');
  return `${title}\n\n${body}\n`;
}

function csvCell(value: string): string {
  // A leading =, +, - or @ would be run as a formula by spreadsheet programs.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(items: ShoppingItem[], categories: Category[]): string {
  const rows = [['Ingredient', 'Quantity', 'Unit', 'Category', 'Purchased', 'Notes']];
  for (const i of visibleItems(items)) {
    rows.push([
      i.name,
      i.quantity === null ? '' : String(round(i.quantity, 3)),
      unitLabel(i.unit, i.quantity),
      categories.find((c) => c.id === i.categoryId)?.name ?? 'Other',
      i.purchased ? 'yes' : 'no',
      i.notes,
    ]);
  }
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
