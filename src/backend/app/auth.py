import os
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from dotenv import load_dotenv
from fastapi import Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer
from jwt.exceptions import InvalidTokenError
from pwdlib import PasswordHash
from sqlalchemy import select
from sqlalchemy.orm import Session

from .database import get_db
from .models import User
from .roles import role_level

# Завантажуємо .env для локальної розробки
load_dotenv()

# ═══════ БЕЗПЕКА ═══════
SECRET_KEY = os.getenv("SECRET_KEY")
if not SECRET_KEY :
    raise ValueError("❌ SECRET_KEY не встановлений!")

ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 #Доба

# PasswordHash.recommended() автоматично обирає Argon2 як основний алгоритм
password_hash = PasswordHash.recommended()
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/login")

def verify_password(plain_password: str, hashed_password: str) -> bool:
    return password_hash.verify(plain_password, hashed_password)

def get_password_hash(password: str) -> str:
    return password_hash.hash(password)

def create_access_token(data: dict[str, Any], expires_delta: timedelta | None = None) -> str:
    to_encode = data.copy()
    expire = datetime.now(UTC) + (expires_delta or timedelta(minutes=15))
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, str(SECRET_KEY), algorithm=ALGORITHM)  # pyright: ignore[reportUnknownMemberType]

# ═══════ ОТРИМАННЯ КОРИСТУВАЧА (SQLAlchemy 2.0) ═══════
def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)) -> User:
    credentials_exception = HTTPException(status_code=401, detail="Invalid credentials", headers={"WWW-Authenticate": 'Bearer'})

    try:
        payload = jwt.decode(token, str(SECRET_KEY), algorithms=[ALGORITHM])  # pyright: ignore[reportUnknownMemberType]
        user_id = payload.get("sub")
        if user_id is None:
            raise credentials_exception
    except InvalidTokenError:
        raise credentials_exception from None

    # СУЧАСНИЙ СТАНДАРТ: select() замість query()
    user = db.execute(select(User).where(User.id == int(str(user_id)))).scalar_one_or_none()

    if user is None:
        raise credentials_exception
    return user

def require_role(min_role: str):
    """Створює перевірку: користувач має роль не нижче за min_role."""
    def checker(current_user: User = Depends(get_current_user)) -> User:
        if role_level(current_user.role) < role_level(min_role):
            raise HTTPException(status_code=403, detail="Not enough permission")
        return current_user
    return checker

# Старі назви залишаються — роути в users.py міняти не треба
get_current_admin = require_role("admin")
get_current_owner = require_role("owner")