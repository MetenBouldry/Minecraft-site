from datetime import UTC, datetime
from typing import Optional

from sqlalchemy import DateTime, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from .database import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    username: Mapped[str] = mapped_column(String, unique=True, index=True)
    email: Mapped[str] = mapped_column(String, unique=True, index=True)
    hashed_password: Mapped[str] = mapped_column(String)
    role: Mapped[str] = mapped_column(String, default='user')
    avatar_url: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    nickname: Mapped[Optional[str]] = mapped_column(String, nullable=True)

     # Токен та час його життя
    reset_token: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    reset_token_expiry: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)

    class AuditLog(Base):
        """Журнал дій адмінів, модераторів і власника: хто, коли, що, над ким."""
        __tablename__ = "audit_log"

        id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
        # Час дії (UTC)
        created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(UTC), index=True)

        # ХТО. Ім'я і роль — знімок на момент дії: запис не зміниться,
        # навіть якщо людину перейменують або видалять
        user_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
        username: Mapped[str] = mapped_column(String)
        role: Mapped[str] = mapped_column(String)

        # ЩО: "role_change", "user_delete", "console", "console_denied", "chat"
        actions: Mapped[str] = mapped_column(String, index=True)
        # НАД КИМ / ЧИМ: логін користувача або назва сервера
        target: Mapped[str | None] = mapped_column(String, nullable=True)
        # ПОДРОБИЦІ: "user → moderator", "kick Steve"
        details: Mapped[str | None] = mapped_column(String, nullable=True)