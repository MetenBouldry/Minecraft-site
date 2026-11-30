import re
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from ..auth import require_role
from ..limiter import limiter
from ..mc_server import get_server_host
from ..models import User
from ..rcon import RconError, send_command

router = APIRouter()

# Доступ: адмін і вище
get_admin = require_role("admin")

# Команди лише для власника.
# "Execute" і "function" теж тут: через них можна запустити будь-яку команду
OWNER_ONLY_COMMANDS = {
    "stop", "op", "deop", "execute", "function",
    "reloaded", "save-off", "whitelist",
}

# Кольорові коди Minecraft (§a, §l...) — у браузері не потрібні
COLOR_CODE_PATERN = re.compile(r"§.")

class ConsoleCommand(BaseModel):
    command: str = Field(..., min_length=1, max_length=256)

# Виконати команду на сервері (адмін і вище)
@router.post("/console/{server_name}")
@limiter.limit("30/minutes")
def run_command(
        request: Request,
        server_name: str,
        body: ConsoleCommand,
        current_user: User = Depends(get_admin)
) -> dict[str, str]:
        # 1. Чи існує такий сервер
        host = get_server_host(server_name)
        if not host:
            raise HTTPException(status_code=404, detail="Сервер не знайдено")

        # 2. Прибираємо зайве: "/say привіт" → "say привіт"
        command = body.command.strip().lstrip("/")
        if not command:
            raise HTTPException(status_code=400, detail="Порожня команда")
        if "\n" in command or "\r" in command:
            raise HTTPException(status_code=400, detail="Одна команда за раз")

        # 3. Небезпечні команди — лише власнику
        command_name = command.split()[0].lower()
        if command_name in OWNER_ONLY_COMMANDS and current_user.role != "owner":
            raise HTTPException(status_code= 403, detail=f"Команда '{command_name}' доступна лише власнику")

        # 4. Журнал дій — хто, коли, що (видно в логах контейнера)
        print(f"[CONSOLE] {datetime.now():%y-%m-%d %H:%M:%S} "
              f"{current_user.username} ({current_user.role}) -> {server_name}: {command}", flush=True)

        # 5. Відправляємо через RCON
        try:
            response = send_command(host, command)
        except RconError as e:
            raise HTTPException(status_code=502, detail=str(e)) from e
        except OSError as e:
            raise HTTPException(status_code=503, detail="Сервер недоступний") from e

        return{"command": command, "response": COLOR_CODE_PATERN.sub("", response)}


