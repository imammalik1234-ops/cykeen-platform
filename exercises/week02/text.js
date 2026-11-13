/** Collapse Unicode whitespace and trim edges. Non-string inputs are rejected. */
function normalizeWhitespace(text) {
  if (typeof text !== 'string') throw new TypeError('text must be a string');
  return text.trim().replace(/\s+/gu, ' ');
}

/** Uppercase the first Unicode code point of each whitespace-delimited word. */
function capitalizeWords(text) {
  const normalized = normalizeWhitespace(text);
  if (!normalized) return '';
  return normalized.split(' ').map(word => {
    const [first, ...rest] = [...word];
    return first.toUpperCase() + rest.join('');
  }).join(' ');
}

/** Count whitespace-delimited words; punctuation remains within words. */
function countWords(text) {
  const normalized = normalizeWhitespace(text);
  return normalized ? normalized.split(' ').length : 0;
}

if (typeof module !== 'undefined') module.exports = { normalizeWhitespace, capitalizeWords, countWords };
