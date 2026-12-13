import socket

from fastapi import APIRouter

from ..mc_server import get_server_host

router = APIRouter()

@router.get("/status/{server_name}")
def check_status(server_name: str) -> dict[str, bool | str]:
    # Імена контейнерів з твого docker-compose.yml
    host = get_server_host(server_name)
    if not host:
        return {"online": False, "error": "Unknown server"}

    try:
        # Підключення до стандартного порту Minecraft
        with socket.create_connection((host, 25565), timeout=2):
            return {"online": True}
    except OSError:
        return {"online": False}