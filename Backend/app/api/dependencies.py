from uuid import UUID

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import decode_access_token
from app.db.session import get_db
from app.models.user import User, UserRole, UserStatus
from app.models.clinic import (
    Clinic,
    ClinicStatus,
)

bearer_scheme = HTTPBearer(auto_error=True)


async def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    try:
        payload = decode_access_token(credentials.credentials)
        user_id = UUID(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token",
        )

    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()

    if user is None or user.status != UserStatus.ACTIVE:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account is not active",
        )

    if (
        user.must_change_password
        and request.url.path != "/auth/change-password"
        and request.url.path != "/auth/me"
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Password change required",
        )

    return user


async def require_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator access required",
        )
    return current_user


async def get_current_clinic(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Clinic:
    clinic_result = await db.execute(
        select(Clinic).where(
            Clinic.owner_user_id == current_user.id,
            Clinic.status != ClinicStatus.CLOSED,
        )
    )
    clinic = clinic_result.scalar_one_or_none()
    if clinic is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No clinic is assigned to this dental owner",
        )
    return clinic


async def require_clinic_owner(
    clinic: Clinic = Depends(get_current_clinic),
    current_user: User = Depends(get_current_user),
) -> Clinic:
    if current_user.role != UserRole.DENTAL:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Dental owner access required",
        )
    if clinic.status != ClinicStatus.ACTIVE:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Clinic must be approved and active before it can be managed",
        )
    return clinic
