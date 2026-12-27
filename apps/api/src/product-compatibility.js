// Farmers declare handling and odor sensitivity. Do not guess from free-text crop names.
const classes = new Set(['standard', 'fragile', 'chilled']);
export const odorClasses = new Set(['neutral', 'strong_odor', 'odor_sensitive']);

export function compatibleHandlingPair(a, b) {
  if ((a?.fareMode === 'shared') !== (b?.fareMode === 'shared')) return false;
  if (!classes.has(a?.handling) || a.handling !== b?.handling) return false;
  const x = a.odor ?? 'neutral',
    y = b.odor ?? 'neutral';
  return odorClasses.has(x) && odorClasses.has(y) && (x === y || x === 'neutral' || y === 'neutral');
}

export function compatibleHandlingLoad(requests) {
  return (
    Array.isArray(requests) &&
    requests.every((a, i) => requests.slice(i).every((b) => compatibleHandlingPair(a, b)))
  );
}
