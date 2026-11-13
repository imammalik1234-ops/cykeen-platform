# Coding standards and text contract

Python uses descriptive snake_case functions, docstrings, Ruff formatting, import sorting and error/bug checks. JavaScript uses camelCase, const/let, strict equality and ESLint recommended rules. Run `python -m ruff check .`, `python -m ruff format --check .` and `npm.cmd run lint`.

Week 2 utilities live independently in `exercises/week02/`. Normalize collapses whitespace and trims it. Capitalize uppercases only the first character/code point of each word and preserves the remaining case. Count uses whitespace boundaries, so `hello,world` is one word. Empty or whitespace-only strings contain zero words. All non-string inputs raise TypeError. Neither function mutates inputs.

Both languages support common Unicode whitespace and text; their runtime definitions of exotic whitespace differ (for example Python recognizes some control separators that JavaScript does not). These utilities deliberately use native whitespace semantics rather than promise identical Unicode tables. Combining grapheme clusters and locale-specific title casing are outside this exercise.
