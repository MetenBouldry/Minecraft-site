"""Спільна підготовка для всіх тестів."""
import os
import tempfile
from pathlib import Path

import pytest

# ═══════ Налаштування ДО імпорту застосунку ═══════
# Окрема тимчасова тека: своя база, свій журнал — справжні дані не чіпаємо
TMP = Path(tempfile.mkdtemp())

# Бекенд створює теки data/ і uploads/ у ПОТОЧНІЙ теці.
# Тести запускаємо з кореня репозиторію — щоб не смітити там,
# на час імпорту переходимо в тимчасову теку
START_DIR = Path.cwd()
os.chdir(TMP)


os.environ["DATABASE_URL"] = f"sqlite:///{(TMP / 'test.db').as_posix()}"
os.environ["SECRET_KEY"] = "test-secret-key-for-pytest-only-0123456789"
os.environ["RCON_PASSWORD"] = ""  # консоль не підключатиметься до справжнього сервера
os.environ["MC_SERVERS_PATH"] = TMP.as_posix()

# Тестовий журнал для vanilla (тека server2)
LOGS_DIR = TMP / "server2" / "data" / "logs"
LOGS_DIR.mkdir(parents=True)
(LOGS_DIR / "latest.log").write_text(
    "[12:00:01] [Server thread/INFO]: Starting\n"
    "[12:00:05] [Server thread/INFO]: Done!\n",
    encoding="utf-8",
)

# Імпорт застосунку — лише ПІСЛЯ налаштувань вище
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select  # noqa: E402

from app.database import SessionLocal  # noqa: E402
from app.limiter import limiter  # noqa: E402
from app.main import app  # noqa: E402
from app.models import User  # noqa: E402

os.chdir(START_DIR)  # повертаємось: pytest шукає тести від кореня

# У тестах ліміти не потрібні (інакше 5 входів за хвилину — і все)
limiter.enabled = False

PASSWORD = "testpass123"

@pytest.fixture(autouse=True)
def work_in_tmp(monkeypatch):
    """Кожен тест працює в тимчасовій теці (аватарки пишуться в TMP/uploads)."""
    monkeypatch.chdir(TMP)



@pytest.fixture(scope="session")
def client():
    """«Браузер» для запитів до бекенду."""
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="session")
def logs_dir():
    """Тека з тестовим latest.log."""
    return LOGS_DIR


def _create_user(client, username: str, role: str) -> dict[str, str]:
    """Реєструє користувача, ставить роль у базі, повертає заголовок з токеном."""
    r = client.post("/api/register", json={
        "username": username,
        "email": f"{username}@test.ua",
        "password": PASSWORD,
    })
    assert r.status_code == 200, r.text

    with SessionLocal() as db:
        user = db.execute(select(User).where(User.username == username)).scalar_one()
        user.role = role
        db.commit()

    r = client.post("/api/login", data={"username": username, "password": PASSWORD})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture(scope="session")
def users(client):
    """Чотири користувачі з різними ролями: users["owner"], users["admin"]..."""
    return {
        role: _create_user(client, f"t_{role}", role)
        for role in ["owner", "admin", "moderator", "user"]
    }


@pytest.fixture(scope="session")
def user_id(client, users):
    """Функція: id користувача за логіном."""
    def _get(username: str) -> int:
        all_users = client.get("/api/users", headers=users["owner"]).json()
        return next(u["id"] for u in all_users if u["username"] == username)
    return _get