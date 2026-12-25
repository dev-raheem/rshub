/** Group items A–Z by the first letter of a label; anything not starting with a letter goes under '#'. */
export function groupByInitial<T>(
  items: T[],
  label: (item: T) => string,
): { key: string; items: T[] }[] {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const ch = label(item).trim().charAt(0).toUpperCase();
    const key = ch >= 'A' && ch <= 'Z' ? ch : '#';
    const list = map.get(key);
    if (list) list.push(item);
    else map.set(key, [item]);
  }
  return [...map.entries()]
    .sort(([a], [b]) => (a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b)))
    .map(([key, list]) => ({
      key,
      items: [...list].sort((x, y) => label(x).localeCompare(label(y), 'en-IN')),
    }));
}
