from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..auth import get_current_owner
from ..database import get_db
from ..models import AuditLog, User
from ..schemas import AuditLogResponse

router = APIRouter()

# Журнал дій (лише власник). Найновіші — зверху.
#   action — лише такі дії: ?action=role_change
#   search — шукає в імені, цілі й подробицях: ?search=Steve
#   limit / offset — сторінки: 100 записів, далі ?offset=100
@router.get("/audit", response_model=list[AuditLogResponse])
def get_audit_log(
    action: str | None = None,
    search: str | None = Query(None, max_length=100),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_owner),  
) -> list[AuditLog]:
    query = select(AuditLog).order_by(AuditLog.id.desc())

    if action:
        query = query.where(AuditLog.action == action)

    if search:
        pattern = f"%{search}%"
        query = query.where(or_(
            AuditLog.username.ilike(pattern),
            AuditLog.target.ilike(pattern),
            AuditLog.details.ilike(pattern),
        ))

    return list(db.execute(query.limit(limit).offset(offset)).scalars().all())