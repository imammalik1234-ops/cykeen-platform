"""Equivalent Python/JavaScript whitespace-based text operations."""


def normalize_whitespace(text: str) -> str:
    """Collapse whitespace and trim edges; reject non-string inputs."""
    if not isinstance(text, str):
        raise TypeError("text must be a string")
    return " ".join(text.split())


def capitalize_words(text: str) -> str:
    """Uppercase the first character of each whitespace-delimited word."""
    return " ".join(word[0].upper() + word[1:] for word in normalize_whitespace(text).split())


def count_words(text: str) -> int:
    """Count whitespace-delimited words; punctuation remains within words."""
    return len(normalize_whitespace(text).split())
