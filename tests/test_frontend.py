def test_static_assets_and_api_share_origin(client):
    page = client.get("/")
    assert page.status_code == 200
    assert 'id="auth-form"' in page.text
    for path in ("/app.js", "/api.js", "/render.js", "/styles.css"):
        assert client.get(path).status_code == 200
    assert client.get("/api/tasks").status_code == 401
