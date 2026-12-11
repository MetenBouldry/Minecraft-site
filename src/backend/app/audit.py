from sqlalchemy.orm import Session

from .models import AuditLog, User

def log_action(
        db: Session,
        user: User,
        action: str,
        target: str | None = None,
        detail: str | None = None,
) -> None:
    