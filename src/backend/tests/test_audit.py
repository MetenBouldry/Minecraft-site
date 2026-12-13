"""Журнал дій: доступ і запис дій."""


def _register(client, username: str) -> None:
    r = client.post("/api/register", json={
        "username": username,
        "email": f"{username}@test.ua",
        "password": "testpass123",
    })
    assert r.status_code == 200, r.text


def test_only_owner_can_read(client, users):
    assert client.get("/api/audit").status_code == 401
    assert client.get("/api/audit", headers=users["admin"]).status_code == 403
    assert client.get("/api/audit", headers=users["owner"]).status_code == 200


def test_role_change_is_logged(client, users, user_id):
    _register(client, "audit_target")
    target = user_id("audit_target")

    r = client.patch(f"/api/users/{target}/role", params={"role": "moderator"}, headers=users["admin"])
    assert r.status_code == 200

    r = client.get("/api/audit", params={"action": "role_change", "search": "audit_target"}, headers=users["owner"])
    entry = r.json()[0]  # найновіший
    assert entry["username"] == "t_admin"
    assert entry["role"] == "admin"
    assert entry["target"] == "audit_target"
    assert entry["details"] == "user -> moderator"


def test_denied_change_is_not_logged(client, users, user_id):
    # Заборонена дія нічого не змінила — і в журнал не потрапляє
    owner_id = user_id("t_owner")
    r = client.patch(f"/api/users/{owner_id}/role", params={"role": "user"}, headers=users["admin"])
    assert r.status_code == 403

    r = client.get("/api/audit", params={"search": "t_owner"}, headers=users["owner"])
    assert all(e["target"] != "t_owner" for e in r.json())


def test_delete_is_logged_and_kept(client, users, user_id):
    _register(client, "audit_deleted")
    target = user_id("audit_deleted")

    assert client.delete(f"/api/users/{target}", headers=users["owner"]).status_code == 200

    # Користувача вже немає, а запис лишився
    r = client.get("/api/audit", params={"action": "user_delete"}, headers=users["owner"])
    assert any(e["target"] == "audit_deleted" and e["username"] == "t_owner" for e in r.json())