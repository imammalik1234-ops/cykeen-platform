const { normalizeWhitespace, capitalizeWords, countWords } = require('../../exercises/week02/text');

const messyText = '  hello\tworld\n again  ';
test('normalizes whitespace', () => expect(normalizeWhitespace(messyText)).toBe('hello world again'));
test('capitalizes words', () => expect(capitalizeWords(messyText)).toBe('Hello World Again'));
test('counts words', () => expect(countWords(messyText)).toBe(3));

test.each(['', ' ', '\t\n', '\u00a0'])('empty input %j', text => {
  expect(normalizeWhitespace(text)).toBe('');
  expect(capitalizeWords(text)).toBe('');
  expect(countWords(text)).toBe(0);
});
describe.each([normalizeWhitespace, capitalizeWords, countWords])('%p', operation => {
  test.each([null, undefined, 1, true, [], {}])('rejects %j', value => {
    expect(() => operation(value)).toThrow(TypeError);
  });
});
test.each([
  ['éclair café', 'Éclair Café', 2], ['a', 'A', 1], ['hello,world', 'Hello,world', 1],
  ['hELLO wORLD', 'HELLO WORLD', 2], ['你好 世界', '你好 世界', 2],
])('word boundaries: %s', (text, capitalized, count) => {
  expect(capitalizeWords(text)).toBe(capitalized);
  expect(countWords(text)).toBe(count);
});
test('large input', () => expect(countWords('word '.repeat(10000))).toBe(10000));
