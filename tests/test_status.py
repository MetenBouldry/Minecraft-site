"""Статус серверів."""


def test_unknown_server(client):
    r = client.get("/api/status/abc")
    assert r.json() == {"online": False, "error": "Unknown server"}


def test_known_server_offline_on_pc(client):
    # На ПК Minecraft-сервера немає — має бути просто "offline", без помилки 500
    r = client.get("/api/status/vanilla")
    assert r.status_code == 200
    assert r.json()["online"] is False