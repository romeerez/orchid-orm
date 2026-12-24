/**
 * Parses a one-element array that came as text, such as `{value}`.
 * A nested value query wraps its value into it, so that a not found record differs from a found `null`.
 *
 * It is text when the driver has no parser for the array type, such as an array of enums,
 * or when it is cast to text inside JSON, such as an array of decimals.
 *
 * When the item is an array itself, it stays text.
 *
 * Other text is returned as is, because `get((q) => q.get('column'))` gives a value
 * that is already unwrapped.
 */
export const parseValueArrayText = (text: string): string | unknown[] => {
  if (text[0] !== '{' || text[text.length - 1] !== '}') return text;

  const item = text.slice(1, -1);
  if (!item) return [];

  if (item[0] === '"') {
    return [item.slice(1, -1).replace(/\\(["\\])/g, '$1')];
  }

  return [item === 'NULL' ? null : item];
};
