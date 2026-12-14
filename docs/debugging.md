# Representative debugging exercise and bug reports

No original broken application was supplied for the historical debugging exercise. All four `.py.txt` fixtures in `exercises/week04/broken` are explicitly representative examples created here. They are text so intentional syntax errors cannot break application imports or Ruff. Corrected counterparts are in `exercises/week04/fixed.py`; `tests/test_debugging.py` executes the fixtures and verifies each correction.

| ID | Problem / reproduction | Expected / actual | Root cause | Fix and verification |
|---|---|---|---|---|
| DBG-001 | Compile `syntax.py.txt` | Greeting function / SyntaxError | Missing colon after `def` | Correct signature; `test_syntax_reproduction_and_fix` |
| DBG-002 | `total_price(10, 3)` | 30 / 13 | Addition instead of multiplication | Multiply, validate price/quantity; logic and boundary tests |
| DBG-003 | `average([])` | Clear validation error / ZeroDivisionError | Empty collection unchecked before division | Raise ValueError, log WARNING; runtime regression test |
| DBG-004 | `parse_estimate('-1')` | Reject / returns -1 | Parsing mistaken for validation | Require integer text and range 1–480; input and boundary tests |
| AUTH-001 | Register password with leading/trailing spaces, log in without those spaces | Reject / initially accepted | Pydantic inherited `str_strip_whitespace=True` | Explicitly disable stripping for Credentials; `test_password_whitespace_is_preserved` |

AUTH-001 was actually discovered during implementation. `evidence/week08-auth-initial-failure.json` retains the failing result; `week08-auth.json` records verification after correction. No historical report, supervisor confirmation or company bug attribution is implied. Other development corrections included an ESLint check before the frontend directory existed and running the schema exporter as a file rather than a module; final commands use the corrected paths.

During continuation verification, PostgreSQL initialized inside the Windows sandbox but `pg_ctl` could not create a restricted token (error 87). Starting the project-local server outside the sandbox resolved that environmental restriction. The new setup helper also initially waited after PostgreSQL reported readiness; inherited subprocess output-pipe handles were the identified cause. Capturing pg_ctl output in a temporary file and waiting for that command, instead of waiting for inherited pipe EOF, allowed setup to finish. `evidence/acceptance-postgres-setup.json` retains the restricted-token failure; `acceptance-postgres-setup-retry.json` records the successful corrected setup. This affected verification tooling, not application logic. Local application acceptance found no defect requiring a backend/frontend redesign.

Reproduce the exercises with `python -m pytest tests/test_debugging.py -v`. To inspect manually in VS Code, select `.venv` as the Python interpreter, install Microsoft's Python/Python Debugger extensions and:

1. Open `exercises/week04/fixed.py` and `tests/test_debugging.py`. Set a breakpoint at `result = sum(values) / len(values)` in `average`.
2. Use the Python debugger to run module `pytest` with arguments `tests/test_debugging.py -k runtime -s` and repository-root working directory.
3. Inspect `values` and `len(values)` in Variables/Watch. Step over the division to inspect `result`.
4. Set a breakpoint in the test before the call; step into `average`, then step out to the assertion.
5. Enable raised-exception breakpoints to see the intentionally failing fixture before its expected exception is caught by pytest. Compare to the corrected branch.
6. Record actual observations yourself. These are instructions; no VS Code GUI/debugger actions were performed or claimed in this session.

Production-side troubleshooting: reproduce one request, inspect HTTP status and the fixed event name in JSON logs, locate the responsible validation/dependency/transaction, write a minimal regression, implement the fix, rerun affected tests and then the complete checks. Never log request bodies, passwords, cookie tokens, task descriptions or connection strings.

`backend/logging_config.py` emits timestamp, level, logger and event. INFO records successful operations, WARNING records rejected logins/authorization/constraints and ERROR records database unavailability. `tests/test_logging.py` checks levels and that database details are hidden. Browser `frontend/logger.js` logs only fixed event names. The client displays actionable safe errors and retains editor content if a save fails.
