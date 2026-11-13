"""Corrected counterparts to explicitly representative broken fixtures."""

import logging
import math

logger = logging.getLogger(__name__)


def greet(name: str) -> str:
    """Return a greeting with valid Python syntax."""
    return f"Hello {name}"


def total_price(price: float, quantity: int) -> float:
    """Multiply a finite nonnegative price by a nonnegative integer quantity."""
    if isinstance(price, bool) or not isinstance(price, (int, float)):
        raise ValueError("price must be numeric")
    if not math.isfinite(price) or price < 0:
        raise ValueError("price must be finite and nonnegative")
    if isinstance(quantity, bool) or not isinstance(quantity, int) or quantity < 0:
        raise ValueError("quantity must be a nonnegative integer")
    return price * quantity


def average(values: list[float]) -> float:
    """Reject empty input before division; do not hide programming errors."""
    if not values:
        logger.warning("average_empty_input")
        raise ValueError("at least one value is required")
    result = sum(values) / len(values)
    logger.info("average_calculated")
    return result


def parse_estimate(value: str) -> int:
    """Parse a task estimate between 1 and 480 minutes."""
    try:
        if not isinstance(value, str):
            raise ValueError("estimate must be text")
        minutes = int(value)
    except (ValueError, TypeError) as error:
        logger.warning("estimate_invalid")
        raise ValueError("estimate must be a whole number") from error
    if not 1 <= minutes <= 480:
        raise ValueError("estimate must be between 1 and 480")
    return minutes
