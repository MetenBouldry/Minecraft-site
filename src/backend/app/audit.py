from sqlalchemy.orm import Session

from .models import AuditLog, User

# Дії на ігрових серверах (усі інші — дії на сайті: ролі, видалення...)
SERVER_ACTIONS = ("console", "console_denied", "chat")


def log_action(
        db: Session,
        user: User,
        action: str,
        target: str | None = None,
        details: str | None = None,
) -> None:
    """Додає запис у журнал дій.

    Сам НЕ зберігає (commit) — викликай перед db.commit() у роуті.
    Тоді зміна і запис про неї збережуться разом: або обидва, або жоден.
    """
    db.add(AuditLog(
        user_id=user.id,
        username=user.username,
        role=user.role,
        action=action,
        target=target,
        details=details,
    ))