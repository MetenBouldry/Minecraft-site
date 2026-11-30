"""Профіль: нікнейм."""


def test_nickname_set_and_clear(client, users):
    r = client.patch("/api/me", json={"nickname": "Метен"}, headers=users["user"])
    assert r.status_code == 200
    assert r.json()["nickname"] == "Метен"

    # Порожній нікнейм = видалити (показуватиметься логін)
    r = client.patch("/api/me", json={"nickname": ""}, headers=users["user"])
    assert r.json()["nickname"] is None


def test_nickname_too_long(client, users):
    r = client.patch("/api/me", json={"nickname": "x" * 21}, headers=users["user"])
    assert r.status_code == 422