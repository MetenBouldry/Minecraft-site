"""Консоль і чат: доступи за ролями, заборонені команди, журнал дій."""
import json

import pytest

import app.routes.console as console_module


@pytest.fixture
def fake_rcon(monkeypatch):
    """Фальшивий RCON: запам'ятовує команди і відповідає без справжнього сервера."""
    sent = []

    def fake_send_command(host: str, command: str) -> str:
        sent.append(command)
        return "§aThere are 0 of a max of 8 players online"

    monkeypatch.setattr(console_module, "send_command", fake_send_command)
    return sent


def last_audit(client, users, action: str) -> dict:
    """Найновіший запис журналу з такою дією."""
    r = client.get("/api/audit", params={"action": action}, headers=users["owner"])
    return r.json()[0]


# ═══════ Доступ ═══════

def test_requires_login(client):
    r = client.post("/api/console/vanilla", json={"command": "list"})
    assert r.status_code == 401


def test_user_forbidden(client, users):
    r = client.post("/api/console/vanilla", json={"command": "list"}, headers=users["user"])
    assert r.status_code == 403


def test_unknown_server(client, users):
    r = client.post("/api/console/abc", json={"command": "list"}, headers=users["owner"])
    assert r.status_code == 404


def test_empty_command(client, users):
    r = client.post("/api/console/vanilla", json={"command": "   "}, headers=users["owner"])
    assert r.status_code == 400


def test_no_rcon_password(client, users):
    r = client.post("/api/console/vanilla", json={"command": "list"}, headers=users["owner"])
    assert r.status_code == 502


# ═══════ Ролі і команди ═══════

@pytest.mark.parametrize("command", ["list", "/kick Steve", "tell Steve hi", "minecraft:say hello"])
def test_moderator_allowed(client, users, fake_rcon, command):
    r = client.post("/api/console/vanilla", json={"command": command}, headers=users["moderator"])
    assert r.status_code == 200


@pytest.mark.parametrize("command", ["give Steve diamond", "gamemode creative", "ban Steve", "stop"])
def test_moderator_denied(client, users, fake_rcon, command):
    r = client.post("/api/console/vanilla", json={"command": command}, headers=users["moderator"])
    assert r.status_code == 403
    assert fake_rcon == []  # на сервер нічого не пішло


@pytest.mark.parametrize("command", ["stop", "execute run stop", "/reload", "op Steve", "minecraft:stop"])
def test_admin_cannot_run_owner_only(client, users, fake_rcon, command):
    r = client.post("/api/console/vanilla", json={"command": command}, headers=users["admin"])
    assert r.status_code == 403
    assert fake_rcon == []


def test_admin_can_give(client, users, fake_rcon):
    r = client.post("/api/console/vanilla", json={"command": "give Steve diamond"}, headers=users["admin"])
    assert r.status_code == 200


def test_owner_can_stop(client, users, fake_rcon):
    r = client.post("/api/console/vanilla", json={"command": "stop"}, headers=users["owner"])
    assert r.status_code == 200


# ═══════ Відповідь і журнал ═══════

def test_response_keeps_colors(client, users, fake_rcon):
    r = client.post("/api/console/vanilla", json={"command": "/list"}, headers=users["admin"])
    assert r.json() == {
        "command": "list",  # "/" прибрано
        "response": "§aThere are 0 of a max of 8 players online",  # кольори лишились
    }


def test_command_is_logged(client, users, fake_rcon):
    client.post("/api/console/vanilla", json={"command": "kick Griefer"}, headers=users["moderator"])
    entry = last_audit(client, users, "console")
    assert entry["username"] == "t_moderator"
    assert entry["target"] == "vanilla"
    assert entry["details"] == "kick Griefer"


def test_denied_command_is_logged(client, users, fake_rcon):
    client.post("/api/console/vanilla", json={"command": "op Hacker"}, headers=users["moderator"])
    entry = last_audit(client, users, "console_denied")
    assert entry["username"] == "t_moderator"
    assert entry["details"] == "op Hacker"


# ═══════ Чат ═══════

def test_chat_user_forbidden(client, users, fake_rcon):
    r = client.post("/api/chat/vanilla", json={"message": "hi"}, headers=users["user"])
    assert r.status_code == 403


def test_chat_sends_tellraw(client, users, fake_rcon):
    r = client.post("/api/chat/vanilla", json={"message": "Привіт усім"}, headers=users["moderator"])
    assert r.status_code == 200

    command = fake_rcon[-1]
    assert command.startswith("tellraw @a ")
    parts = json.loads(command.removeprefix("tellraw @a "))
    assert parts[2]["text"] == "t_moderator"
    assert parts[3]["text"] == ": Привіт усім"

    entry = last_audit(client, users, "chat")
    assert entry["details"] == "Привіт усім"


def test_chat_cannot_inject_command(client, users, fake_rcon):
    # Хитрий текст з лапками — лишається просто текстом усередині JSON
    tricky = '"}] stop {"text":"'
    client.post("/api/chat/vanilla", json={"message": tricky}, headers=users["moderator"])

    parts = json.loads(fake_rcon[-1].removeprefix("tellraw @a "))
    assert parts[3]["text"] == f": {tricky}"


@pytest.mark.parametrize("message", ["   ", "line1\nline2"])
def test_chat_bad_message(client, users, fake_rcon, message):
    r = client.post("/api/chat/vanilla", json={"message": message}, headers=users["moderator"])
    assert r.status_code == 400

# ═══════ Підказки: команди і гравці ═══════

def test_commands_by_role(client, users):
    """Кожна роль бачить у підказках лише свої команди."""
    moderator = client.get("/api/console/commands", headers=users["moderator"]).json()
    admin = client.get("/api/console/commands", headers=users["admin"]).json()
    owner = client.get("/api/console/commands", headers=users["owner"]).json()

    assert "kick" in moderator
    assert "give" not in moderator
    assert "give" in admin
    assert "stop" not in admin
    assert "stop" in owner


def test_commands_user_forbidden(client, users):
    r = client.get("/api/console/commands", headers=users["user"])
    assert r.status_code == 403


def test_players(client, users, monkeypatch):
    """Імена гравців з відповіді "list" (з кольоровими кодами)."""
    monkeypatch.setattr(
        console_module, "send_command",
        lambda host, command: "There are 2 of a max of 8 players online: §eSteve§r, Alex",
    )
    r = client.get("/api/console/vanilla/players", headers=users["moderator"])
    assert r.status_code == 200
    assert r.json() == ["Steve", "Alex"]


def test_players_empty(client, users, fake_rcon):
    r = client.get("/api/console/vanilla/players", headers=users["moderator"])
    assert r.json() == []


def test_players_not_logged(client, users, fake_rcon):
    """Підказки не засмічують журнал дій."""
    before = client.get("/api/audit", headers=users["owner"]).json()
    client.get("/api/console/vanilla/players", headers=users["owner"])
    after = client.get("/api/audit", headers=users["owner"]).json()
    assert len(after) == len(before)