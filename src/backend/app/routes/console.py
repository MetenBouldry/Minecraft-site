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