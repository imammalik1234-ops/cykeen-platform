"""Real HTTP walkthrough. Requires the configured PostgreSQL application to be running."""

import getpass
import http.cookiejar
import json
import urllib.error
import urllib.request


def main():
    base = input("Application URL [http://127.0.0.1:8000]: ").strip() or "http://127.0.0.1:8000"
    email = input("Email (use a demonstration account): ").strip()
    password = getpass.getpass("Password (12–128 characters): ")
    opener = urllib.request.build_opener(
        urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())
    )
    csrf = ""

    def request(method, path, body=None):
        headers = {"Origin": base, "Content-Type": "application/json", "X-CSRF-Token": csrf}
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(base + path, data=data, headers=headers, method=method)
        try:
            with opener.open(req) as response:
                content = response.read()
                print(f"{method} {path}: {response.status}")
                return json.loads(content) if content else None
        except urllib.error.HTTPError as error:
            print(f"{method} {path}: {error.code}")
            if path == "/api/auth/register" and error.code == 409:
                return None
            raise SystemExit(
                "Request failed; inspect the application logs (no credentials printed)."
            ) from None

    credentials = {"email": email, "password": password}
    request("POST", "/api/auth/register", credentials)
    session = request("POST", "/api/auth/login", credentials)
    csrf = session["csrf_token"]
    request("GET", "/api/auth/me")
    request("GET", "/api/categories")
    task = request("POST", "/api/tasks", {"title": "Supervisor API walkthrough"})
    path = f"/api/tasks/{task['id']}"
    request("GET", "/api/tasks")
    request("GET", path)
    request("PUT", path, {"title": "Supervisor API walkthrough", "status": "done"})
    request("DELETE", path)
    request("POST", "/api/auth/logout")
    print("Walkthrough finished; the demonstration task was deleted.")


if __name__ == "__main__":
    main()
