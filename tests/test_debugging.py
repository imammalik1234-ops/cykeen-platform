from pathlib import Path

import pytest

from exercises.week04.fixed import average, greet, parse_estimate, total_price

BROKEN = Path(__file__).resolve().parents[1] / "exercises/week04/broken"


def load_fixture(name):
    namespace = {}
    exec((BROKEN / f"{name}.py.txt").read_text(), namespace)
    return namespace


def test_syntax_reproduction_and_fix():
    with pytest.raises(SyntaxError):
        compile((BROKEN / "syntax.py.txt").read_text(), "syntax.py.txt", "exec")
    assert greet("Intern") == "Hello Intern"


def test_logic_reproduction_and_fix():
    assert load_fixture("logic")["total_price"](10, 3) == 13
    assert total_price(10, 3) == 30
    assert total_price(0, 0) == 0


@pytest.mark.parametrize(
    "price,quantity",
    [(-1, 2), (float("nan"), 1), (True, 1), (2, -1), (2, 1.5), (2, True), ("2", 1)],
)
def test_price_validation(price, quantity):
    with pytest.raises(ValueError):
        total_price(price, quantity)


def test_runtime_reproduction_and_fix(caplog):
    with pytest.raises(ZeroDivisionError):
        load_fixture("runtime")["average"]([])
    with pytest.raises(ValueError):
        average([])
    assert "average_empty_input" in caplog.text
    assert average([2, 4]) == 3


def test_validation_reproduction_and_fix():
    assert load_fixture("validation")["parse_estimate"]("-1") == -1
    assert parse_estimate("1") == 1
    assert parse_estimate("480") == 480


@pytest.mark.parametrize("value", ["0", "481", "-1", "a", "1.5", None, True])
def test_invalid_estimate(value):
    with pytest.raises(ValueError):
        parse_estimate(value)
