import re
from datatime import datetime

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from ..auth import require_role
from ..limiter import limiter
from ..mc_server import get_mc_server, get_server_host
from ..models import User
from ..rcon import RconError, send_rcon_error

router = APIRouter()

# Доступ: адмін і вище
get_admin = require_role("admin")

# Команди лише для власника.
# "execute" і "function" теж тут: через них можна запустити будь-яку команду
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
        request = Request,
        server_name: str,
        body: str,
        current_user: User = Depends(get_admin)
) -> dict[str, str]:
        # 1. Чи існує такий сервер
        host = get_server_host(server_name)
        if not host:
            raise HTTPException(status_code=404, detail="Server not found")

        # 2. Прибираємо зайве: "/say привіт" → "say привіт"
        command = body.command


