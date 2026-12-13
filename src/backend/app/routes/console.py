import json

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..audit import log_action
from ..auth import require_role
from ..database import get_db
from ..limiter import limiter
from ..mc_server import get_server_host
from ..models import User
from ..rcon import RconError, send_command

router = APIRouter()


# Доступ до консолі і чату: модератор і вище
get_moderator = require_role("moderator")

# ═══════ ХТО ЯКІ КОМАНДИ МОЖЕ ВИКОНУВАТИ ═══════
# owner     — усі
# admin     — усі, крім OWNER_ONLY_COMMANDS
# moderator — лише MODERATOR_COMMANDS

# Команди лише для власника.
# "execute" і "function" теж тут: через них можна запустити будь-яку команду
OWNER_ONLY_COMMANDS = {
    "stop", "op", "deop", "execute", "function",
    "reload", "save-off", "whitelist"
}

# Безпечні команди для модератора (не впливають на світ і гравців).
# Щоб дозволити ще щось — допиши сюди
MODERATOR_COMMANDS = {
    "list", "say", "tell", "msg", "w","kick",
}

class ConsoleCommand(BaseModel):
    command: str = Field(..., min_length=1, max_length=256)

class ChatMessage(BaseModel):
    command: str =Field(..., min_length=1, max_length=150)

# ═══════ ДОПОМІЖНІ ФУНКЦІЇ ═══════
def get_host_or_404(server_name: str) -> str:
    """Адреса сервера для RCON або 404, якщо такого сервера немає."""
    host = get_server_host(server_name)
    if not host:
        raise HTTPException(status_code=404, detail="Сервер не знайдено")
    return host

def command_name_of(command: str) -> str:
     """Назва команди: "minecraft:Kick Steve" → "kick".

    Префікс "minecraft:" прибираємо: інакше "minecraft:stop"
    обійшов би перевірку списків.
    """
     name = command.split()[0].lower()
     return name.removeprefix("minecraft:")

def is_allowed(role: str, command_name: str) -> bool:
    """Чи може ця роль виконати цю команду."""
    if role == "owner":
        return True
    if role == "admin":
        return command_name not in OWNER_ONLY_COMMANDS
    if role == "moderator":
        return command_name in MODERATOR_COMMANDS
    return False

def run_rcon(host: str, command: str) -> str:
    """Відправляє команду через RCON. Помилки → зрозумілі HTTP-відповіді."""
    try:
        return send_command(host, command)
    except RconError as e:
        raise HTTPException(status_code=502, detail=str(e)) from e
    except OSError as e:
        raise HTTPException(status_code=503, detail="Сервер недоступний") from e


