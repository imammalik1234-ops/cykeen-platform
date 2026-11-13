import json
import logging

from sqlalchemy.exc import OperationalError

from backend.logging_config import JsonFormatter


def test_structured_log_levels():
    for level in (logging.INFO, logging.WARNING, logging.ERROR):
        record = logging.LogRecord("backend.test", level, "", 1, "safe_event", (), None)
        value = json.loads(JsonFormatter().format(record))
        assert value["event"] == "safe_event"
        assert value["level"] == logging.getLevelName(level)
        assert value["timestamp"]


def test_database_error_is_safe(client, engine, monkeypatch, caplog):
    def unavailable(*args, **kwargs):
        raise OperationalError("private database URL", {}, Exception("do-not-expose-secret"))

    monkeypatch.setattr(engine, "connect", unavailable)
    logger = logging.getLogger("backend.main")
    logger.addHandler(caplog.handler)
    try:
        response = client.post(
            "/api/auth/register",
            json={"email": "safe@example.test", "password": "valid-test-password"},
        )
    finally:
        logger.removeHandler(caplog.handler)
    assert response.status_code == 503
    assert "do-not-expose" not in response.text
    assert "private database" not in response.text
    output = caplog.text
    assert "database_unavailable" in output
    assert "ERROR" in output
    assert "do-not-expose-secret" not in output
