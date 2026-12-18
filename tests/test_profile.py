"""Профіль: нікнейм."""
import os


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

def test_avatar_delete(client, users):
    """Завантажили аватар → видалили: файлу немає, avatar_url порожній."""
    files = {"file": ("a.png", b"\x89PNG test", "image/png")}
    r = client.post("/api/me/avatar", files=files, headers=users["user"])
    assert r.status_code == 200
    path = r.json()["avatar_url"].lstrip("/")
    assert os.path.exists(path)

    r = client.delete("/api/me/avatar", headers=users["user"])
    assert r.status_code == 200
    assert r.json()["avatar_url"] is None
    assert not os.path.exists(path)


def test_avatar_delete_twice(client, users):
    """Видалити, коли аватара вже немає — не помилка."""
    r = client.delete("/api/me/avatar", headers=users["user"])
    assert r.status_code == 200