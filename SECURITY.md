# Security reporting

CYKEEN is under active development. `main` is the supported development branch;
there are no supported production releases. Security hardening is ongoing and
the application has not undergone an independent third-party audit. See
[implemented controls and limitations](docs/security.md).

## Report privately

Do not post exploitable vulnerabilities, credentials, session cookies or sensitive
data in ordinary issues, pull requests or public discussions before maintainer
review. Existing private collaborators should contact the repository owner through
their established private collaboration channel and agree on a restricted report
location before sending evidence. No dedicated security email or response SLA is
currently published. If you do not have an established private channel, request one
from the person who granted repository access without including exploit details.

GitHub's **Security → Advisories → Report a vulnerability** flow can be used only
when that reporting feature is available and enabled. GitHub currently documents
private vulnerability reporting for **public repositories**; this repository must
remain private, so that form must not be assumed available. See
[GitHub's reporting documentation](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/report-privately).
Do not make the repository public to enable it.

## Include in a report

- Affected commit/branch, endpoint or component and required permissions.
- Reproduction using synthetic accounts in an owned disposable environment.
- Expected versus actual behavior, impact and a bounded proof of concept.
- Sanitized logs/screenshots and suggested mitigation, if known.

Exclude real credentials, personal data and unnecessary database dumps. Do not test
against legacy/user databases, third-party systems or production infrastructure.
Coordinate remediation and any eventual disclosure with the maintainer; do not
publicly disclose exploitable details before review.
