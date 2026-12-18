"""Ролі: хто кому що може видавати."""


def test_owner_sees_all_assignable_roles(client, users):
    r = client.get("/api/roles", headers=users["owner"])
    assert r.status_code == 200
    assert r.json() == ["user", "moderator", "admin"]


def test_admin_sees_only_lower_roles(client, users):
    r = client.get("/api/roles", headers=users["admin"])
    assert r.json() == ["user", "moderator"]


def test_moderator_cannot_list_users(client, users):
    assert client.get("/api/users", headers=users["moderator"]).status_code == 403


def test_admin_cannot_demote_owner(client, users, user_id):
    owner_id = user_id("t_owner")
    r = client.patch(f"/api/users/{owner_id}/role", params={"role": "user"}, headers=users["admin"])
    assert r.status_code == 403


def test_admin_cannot_give_admin_role(client, users, user_id):
    target = user_id("t_user")
    r = client.patch(f"/api/users/{target}/role", params={"role": "admin"}, headers=users["admin"])
    assert r.status_code == 403


def test_cannot_change_own_role(client, users, user_id):
    me = user_id("t_admin")
    r = client.patch(f"/api/users/{me}/role", params={"role": "user"}, headers=users["admin"])
    assert r.status_code == 400