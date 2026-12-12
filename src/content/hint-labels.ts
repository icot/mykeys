/**
 * Returns `count` hint labels over `chars`. All labels have the same length,
 * so none is a prefix of another and a label is selected as soon as it is
 * fully typed.
 */
export function hintLabels(count: number, chars: string): string[] {
  const alphabet = [...chars];
  const k = alphabet.length;
  if (k < 2) throw new Error('hintLabels needs at least 2 characters');
  if (count <= 0) return [];

  let length = 1;
  let capacity = k;
  while (capacity < count) {
    length++;
    capacity *= k;
  }

  const labels: string[] = [];
  const digits = new Array<number>(length).fill(0);
  for (let i = 0; i < count; i++) {
    labels.push(digits.map((d) => alphabet[d]).join(''));
    for (let pos = length - 1; pos >= 0; pos--) {
      digits[pos]!++;
      if (digits[pos]! < k) break;
      digits[pos] = 0;
    }
  }
  return labels;
}
