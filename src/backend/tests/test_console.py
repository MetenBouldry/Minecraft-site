"""Консоль: доступи, заборонені команди, відповідь сервера."""
import pytest

import app.routes.console as console_module


def test_requires_login(client):
    r = client.post("/api/console/vanilla", json={"command": "list"})
    assert r.status_code == 401


def test_moderator_forbidden(client, users):
    r = client.post("/api/console/vanilla", json={"command": "list"}, headers=users["moderator"])
    assert r.status_code == 403


@pytest.mark.parametrize("command", ["stop", "execute run stop", "/reload", "op Steve"])
def test_admin_cannot_run_owner_only(client, users, command):
    r = client.post("/api/console/vanilla", json={"command": command}, headers=users["admin"])
    assert r.status_code == 403


def test_empty_command(client, users):
    r = client.post("/api/console/vanilla", json={"command": "   "}, headers=users["owner"])
    assert r.status_code == 400


def test_unknown_server(client, users):
    r = client.post("/api/console/abc", json={"command": "list"}, headers=users["owner"])
    assert r.status_code == 404


def test_no_rcon_password(client, users):
    r = client.post("/api/console/vanilla", json={"command": "list"}, headers=users["owner"])
    assert r.status_code == 502


def test_success_with_fake_server(client, users, monkeypatch):
    # Підміняємо справжній RCON фальшивою функцією — сервер не потрібен
    def fake_send_command(host: str, command: str) -> str:
        assert host == "vanilla"
        assert command == "list"
        return "§aThere are 0 of a max of 8 players online"

    monkeypatch.setattr(console_module, "send_command", fake_send_command)

    r = client.post("/api/console/vanilla", json={"command": "/list"}, headers=users["admin"])
    assert r.status_code == 200
    assert r.json() == {
        "command": "list",  # "/" прибрано
        "response": "There are 0 of a max of 8 players online",  # §a прибрано
    }