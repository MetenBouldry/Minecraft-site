from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, EmailStr, Field

UsernameType = Annotated[str,Field(min_length=3, max_length=20, pattern="^[a-zA-Z0-9_]+$")]
PasswordType = Annotated[str, Field(min_length=8, max_length=128)]
NicknameType = Annotated[str, Field(max_length=20)]

class UserCreate(BaseModel):
    username: UsernameType
    nickname: NicknameType | None = None
    email: EmailStr
    password: PasswordType

class UserLogin(BaseModel):
    username: str
    password: str

class UserResponse(BaseModel):
    id: int
    username: str
    nickname: str | None = None
    email: str
    role: str
    avatar_url: str | None = None

    model_config = ConfigDict(from_attributes=True)

class Token(BaseModel):
    access_token: str
    token_type: str

class ProfileUpdate(BaseModel):
    username: UsernameType | None = None
    nickname: NicknameType | None = None
    email: EmailStr | None = None
    current_password: str | None = None
    new_password: PasswordType | None = None

class PasswordResetRequest(BaseModel):
    email: EmailStr

class PasswordResetConfirm(BaseModel):
    token: str
    new_password: PasswordType

class AuditLogResponse(BaseModel):
    id: int
    created_at: datetime
    username: str
    role: str
    action:str
    target: str | None = None
    details: str | None = None

    model_config = ConfigDict(from_attributes=True)