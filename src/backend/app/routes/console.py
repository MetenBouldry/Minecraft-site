import json
import re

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

# Команди для підказок у консолі (автодоповнення).
# Це лише підказки: виконати можна й команду, якої тут немає (якщо роль дозволяє)
KNOWN_COMMANDS = {
    "advancement", "ban", "ban-ip", "banlist", "clear", "deop", "difficulty",
    "effect", "enchant", "execute", "experience", "fill", "forge", "function",
    "gamemode", "gamerule", "give", "kick", "kill", "list", "locate", "msg",
    "op", "pardon", "pardon-ip", "particle", "playsound", "recipe", "reload",
    "save-all", "save-off", "save-on", "say", "seed", "setblock",
    "setworldspawn", "spawnpoint", "spectate", "stop", "summon", "teleport",
    "tell", "tellraw", "time", "title", "tp", "w", "weather", "whitelist",
    "worldborder", "xp",
}

# Кольорові коди Minecraft: §a, §l...
COLOR_CODE = re.compile(r"§.")

class ConsoleCommand(BaseModel):
    command: str = Field(..., min_length=1, max_length=256)

class ChatMessage(BaseModel):
    message: str = Field(..., min_length=1, max_length=150)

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

def allowed_commands(role: str) -> list[str]:
    """Команди для підказок — лише ті, які ця роль може виконати."""
    return sorted(name for name in KNOWN_COMMANDS | MODERATOR_COMMANDS if is_allowed(role, name))

def parse_player(response: str) -> list[str]:
    """Імена з відповіді на "list".

    "There are 2 of a max of 8 players online: Steve, Alex" → ["Steve", "Alex"]
    """
    text = COLOR_CODE.sub("", response)
    if ":" not in text:
        return[]

    names = text.split(":", 1)[1]
    return [name.strip() for name in names.split(",") if name.strip()]

def run_rcon(host: str, command: str) -> str:
    """Відправляє команду через RCON. Помилки → зрозумілі HTTP-відповіді."""
    try:
        return send_command(host, command)
    except RconError as e:
        raise HTTPException(status_code=502, detail=str(e)) from e
    except OSError as e:
        raise HTTPException(status_code=503, detail="Сервер недоступний") from e

# ═══════ 1. КОНСОЛЬ ═══════
@router.post("/console/{server_name}")
@limiter.limit("30/minute")  # pyright: ignore[reportUnknownMemberType, reportUntypedFunctionDecorator]
def run_command(
    request: Request,
    server_name: str,
    body: ConsoleCommand,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_moderator),
) -> dict[str, str]:
    host = get_host_or_404(server_name)

    # Прибираємо зайве: "/say привіт" → "say привіт"
    command = body.command.strip().lstrip("/")
    if not command:
        raise HTTPException(status_code=400, detail="Порожня команда")
    if "\n" in command or "\r" in command:
        raise HTTPException(status_code=400, detail="Одна команда за раз")

    # Перевірка прав. Заборонену спробу теж записуємо — це важливо для безпеки
    command_name = command_name_of(command)
    if not is_allowed(current_user.role, command_name):
        log_action(db, current_user, "console_denied", target=server_name, details=command)
        db.commit()
        raise HTTPException(status_code=403, detail=f"Команда '{command_name}' вам недоступна")

    # Записуємо ДО відправки: навіть якщо сервер «впаде» на команді, слід лишиться
    log_action(db, current_user, "console", target=server_name, details=command)
    db.commit()

    # Кольорові коди (§a, §l...) НЕ прибираємо — їх розфарбує сторінка консолі
    response = run_rcon(host, command)
    return {"command": command, "response": response}

# ═══════ 2. ПІДКАЗКИ ДЛЯ КОНСОЛІ ═══════
# Не записуємо в журнал дій: це лише читання, сторінка запитує їх сама
@router.get("/comsole/commands")
def get_commands(current_user: User = Depends(get_moderator)) -> list[str]:
    return allowed_commands(current_user.role)

@router.get("/console/{server_name}/players")
@limiter.limit("30/minute") # pyright: ignore[reportUnknownMemberType, reportUntypedFunctionDecorator]
def get_players(
    request: Request,
    server_name: str,
    _: User = Depends(get_moderator),
) -> list[str]:
    host = get_host_or_404(server_name)
    return parse_player(run_rcon(host, "list"))


# ═══════ 3. ЧАТ (повідомлення від імені сайту) ═══════
@router.post("/chat/{server_name}")
@limiter.limit("20/minute")  # pyright: ignore[reportUnknownMemberType, reportUntypedFunctionDecorator]
def send_chat(
    request: Request,
    server_name: str,
    body: ChatMessage,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_moderator),
) -> dict[str, str]:
    host = get_host_or_404(server_name)

    message = body.message.strip()
    if not message: 
        raise HTTPException(status_code=400, detail="Порожнє повідомлення")
    if "\n" in message or "\r" in message:
        raise HTTPException(status_code=400, detail="Повідомлення в один рядок")

    # У грі: [Сайт] Ім'я: текст
    # json.dumps сам екранує лапки й спецсимволи — текст гравця
    # ніколи не стане частиною команди
    name = current_user.nickname or current_user.username
    text = json.dumps([
        "",
        {"text": "[Сайт] ", "color": "aqua"},
        {"text": name, "color": "yellow"},
        {"text": f": {message}", "color": "white"},
    ])

    log_action(db, current_user, "chat", target=server_name, details=message)
    db.commit()

    run_rcon(host, f"tellraw @a {text}")
    return {"message": message}