import pytest

from exercises.week02.text import capitalize_words, count_words, normalize_whitespace


@pytest.fixture
def messy_text():
    return "  hello\tworld\n again  "


def test_normalize(messy_text):
    assert normalize_whitespace(messy_text) == "hello world again"


def test_capitalize(messy_text):
    assert capitalize_words(messy_text) == "Hello World Again"


def test_count(messy_text):
    assert count_words(messy_text) == 3


@pytest.mark.parametrize("text", ["", " ", "\t\n", "\u00a0"])
def test_empty(text):
    assert normalize_whitespace(text) == ""
    assert capitalize_words(text) == ""
    assert count_words(text) == 0


@pytest.mark.parametrize("value", [None, 1, True, [], {}, b"hello"])
@pytest.mark.parametrize("function", [normalize_whitespace, capitalize_words, count_words])
def test_invalid(value, function):
    with pytest.raises(TypeError, match="string"):
        function(value)


@pytest.mark.parametrize(
    ("text", "capitalized", "count"),
    [
        ("éclair café", "Éclair Café", 2),
        ("a", "A", 1),
        ("hello,world", "Hello,world", 1),
        ("hELLO wORLD", "HELLO WORLD", 2),
        ("你好 世界", "你好 世界", 2),
    ],
)
def test_boundaries(text, capitalized, count):
    assert capitalize_words(text) == capitalized
    assert count_words(text) == count


def test_large_input():
    assert count_words("word " * 10000) == 10000
