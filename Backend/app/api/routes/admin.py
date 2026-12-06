from datetime import date, datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import require_admin
from app.db.session import get_db
from app.models.user import User, UserRole, UserStatus
from app.models.clinic import (
    Clinic,
    ClinicPayment,
    ClinicStatus,
    ClinicStatusHistory,
)
from app.schemas.clinic import (
    AdminClinicResponse,
    ClinicCreate,
    ClinicPaymentCreate,
    ClinicPaymentResponse,
    ClinicResponse,
    ClinicStatusHistoryResponse,
    ClinicStatusUpdate,
)
from app.core.security import hash_password
from app.services.clinic_billing import calculate_coverage_dates
from slugify import slugify

router = APIRouter(prefix="/admin", tags=["admin"])


async def build_admin_clinic_responses(
    db: AsyncSession,
    clinics: list[Clinic],
) -> list[AdminClinicResponse]:
    latest_payments: dict[UUID, tuple[ClinicPayment, str]] = {}
    paid_through_by_clinic: dict[UUID, date] = {}
    if clinics:
        clinic_ids = [clinic.id for clinic in clinics]
        result = await db.execute(
            select(ClinicPayment, User.full_name)
            .join(User, User.id == ClinicPayment.recorded_by_user_id)
            .where(ClinicPayment.clinic_id.in_(clinic_ids))
            .order_by(
                ClinicPayment.clinic_id,
                ClinicPayment.recorded_at.desc(),
                ClinicPayment.id.desc(),
            )
        )
        for payment, recorded_by_name in result.all():
            latest_payments.setdefault(
                payment.clinic_id,
                (payment, recorded_by_name),
            )

        paid_through_result = await db.execute(
            select(
                ClinicPayment.clinic_id,
                func.max(ClinicPayment.coverage_ends_on),
            )
            .where(ClinicPayment.clinic_id.in_(clinic_ids))
            .group_by(ClinicPayment.clinic_id)
        )
        paid_through_by_clinic = dict(paid_through_result.all())

    today = date.today()
    responses = []
    for clinic in clinics:
        latest_payment_data = latest_payments.get(clinic.id)
        latest_payment = (
            latest_payment_data[0] if latest_payment_data is not None else None
        )
        recorded_by_name = (
            latest_payment_data[1] if latest_payment_data is not None else None
        )
        paid_through = paid_through_by_clinic.get(clinic.id)
        payment_status = (
            "never_paid"
            if paid_through is None
            else "current"
            if paid_through >= today
            else "expired"
        )
        responses.append(
            AdminClinicResponse(
                **ClinicResponse.model_validate(clinic).model_dump(),
                approved_at=clinic.approved_at,
                approved_by_user_id=clinic.approved_by_user_id,
                paid_through=paid_through,
                payment_status=payment_status,
                last_payment=(
                    ClinicPaymentResponse.model_validate(latest_payment).model_copy(
                        update={"recorded_by_name": recorded_by_name}
                    )
                    if latest_payment is not None
                    else None
                ),
            )
        )
    return responses


@router.get("/clinics", response_model=list[AdminClinicResponse])
async def list_clinics(
    db: AsyncSession = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> list[AdminClinicResponse]:
    result = await db.execute(
        select(Clinic).order_by(Clinic.created_at.desc())
    )
    return await build_admin_clinic_responses(db, list(result.scalars().all()))


@router.post("/clinics", response_model=ClinicResponse, status_code=status.HTTP_201_CREATED)
async def create_clinic(
    payload: ClinicCreate,
    db: AsyncSession = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> Clinic:
    if payload.name.strip().lower() in {"string", "test", "clinic"}:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Please enter a real clinic name, not a Swagger placeholder",
        )
    existing_owner = await db.execute(
        select(User).where(
            (User.username == payload.owner_username)
            | (User.email == str(payload.owner_email).lower())
        )
    )
    if existing_owner.scalar_one_or_none() is not None:
        raise HTTPException(status_code=409, detail="Owner username or email already exists")

    base_slug = slugify(payload.name)
    slug = base_slug
    suffix = 2
    while True:
        existing = await db.execute(select(Clinic).where(Clinic.slug == slug))
        if existing.scalar_one_or_none() is None:
            break
        slug = f"{base_slug}-{suffix}"
        suffix += 1

    clinic = Clinic(
        name=payload.name,
        slug=slug,
        timezone=payload.timezone,
        currency=payload.currency.upper(),
        status=ClinicStatus.PENDING_VERIFICATION,
    )
    db.add(clinic)
    await db.flush()

    owner = User(
        username=payload.owner_username,
        email=str(payload.owner_email).lower(),
        full_name=payload.owner_full_name,
        role=UserRole.DENTAL,
        status=UserStatus.ACTIVE,
        password_hash=hash_password(payload.owner_password.get_secret_value()),
        must_change_password=False,
    )
    db.add(owner)
    await db.flush()
    clinic.owner_user_id = owner.id
    db.add(
        ClinicStatusHistory(
            clinic_id=clinic.id,
            previous_status=None,
            new_status=clinic.status,
            changed_by_user_id=_admin.id,
            note="Clinic created and awaiting admin approval.",
        )
    )
    await db.commit()
    await db.refresh(clinic)
    return clinic


@router.patch(
    "/clinics/{clinic_id}/status",
    response_model=AdminClinicResponse,
)
async def update_clinic_status(
    clinic_id: UUID,
    payload: ClinicStatusUpdate,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin),
) -> AdminClinicResponse:
    clinic = await db.scalar(
        select(Clinic)
        .where(Clinic.id == clinic_id)
        .with_for_update()
    )
    if clinic is None:
        raise HTTPException(status_code=404, detail="Clinic not found")
    if clinic.status == ClinicStatus.CLOSED:
        raise HTTPException(
            status_code=409,
            detail="Closed clinics cannot change status",
        )
    if clinic.status == payload.status:
        raise HTTPException(
            status_code=409,
            detail=f"Clinic is already {payload.status.value}",
        )

    previous_status = clinic.status
    clinic.status = payload.status
    if payload.status == ClinicStatus.ACTIVE:
        clinic.approved_at = datetime.now(timezone.utc)
        clinic.approved_by_user_id = admin.id

    db.add(
        ClinicStatusHistory(
            clinic_id=clinic.id,
            previous_status=previous_status,
            new_status=payload.status,
            changed_by_user_id=admin.id,
            note=payload.note,
        )
    )
    await db.commit()
    await db.refresh(clinic)
    return (await build_admin_clinic_responses(db, [clinic]))[0]


@router.post(
    "/clinics/{clinic_id}/payments",
    response_model=ClinicPaymentResponse,
    status_code=status.HTTP_201_CREATED,
)
async def record_clinic_payment(
    clinic_id: UUID,
    payload: ClinicPaymentCreate,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin),
) -> ClinicPaymentResponse:
    clinic = await db.scalar(
        select(Clinic)
        .where(Clinic.id == clinic_id)
        .with_for_update()
    )
    if clinic is None:
        raise HTTPException(status_code=404, detail="Clinic not found")
    if payload.paid_on > date.today():
        raise HTTPException(
            status_code=422,
            detail="Payment date cannot be in the future",
        )

    paid_through = await db.scalar(
        select(ClinicPayment.coverage_ends_on)
        .where(ClinicPayment.clinic_id == clinic_id)
        .order_by(
            ClinicPayment.coverage_ends_on.desc(),
            ClinicPayment.recorded_at.desc(),
        )
        .limit(1)
    )
    try:
        coverage_starts_on, coverage_ends_on = calculate_coverage_dates(
            paid_on=payload.paid_on,
            duration_months=payload.duration_months,
            paid_through=paid_through,
            as_of_date=date.today(),
        )
    except (ValueError, OverflowError) as exc:
        raise HTTPException(
            status_code=422,
            detail="Payment duration is outside the supported calendar range",
        ) from exc

    payment = ClinicPayment(
        clinic_id=clinic.id,
        amount=payload.amount,
        currency=clinic.currency,
        duration_months=payload.duration_months,
        paid_on=payload.paid_on,
        coverage_starts_on=coverage_starts_on,
        coverage_ends_on=coverage_ends_on,
        payment_method=payload.payment_method,
        recorded_by_user_id=admin.id,
    )
    db.add(payment)
    await db.commit()
    await db.refresh(payment)
    return ClinicPaymentResponse.model_validate(payment).model_copy(
        update={"recorded_by_name": admin.full_name}
    )


@router.get(
    "/clinics/{clinic_id}/payments",
    response_model=list[ClinicPaymentResponse],
)
async def list_clinic_payments(
    clinic_id: UUID,
    limit: int = 50,
    offset: int = 0,
    db: AsyncSession = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> list[ClinicPaymentResponse]:
    clinic_exists = await db.scalar(
        select(Clinic.id).where(Clinic.id == clinic_id)
    )
    if clinic_exists is None:
        raise HTTPException(status_code=404, detail="Clinic not found")
    if not 1 <= limit <= 100 or offset < 0:
        raise HTTPException(
            status_code=422,
            detail="Limit must be between 1 and 100 and offset cannot be negative",
        )

    result = await db.execute(
        select(ClinicPayment, User.full_name)
        .join(User, User.id == ClinicPayment.recorded_by_user_id)
        .where(ClinicPayment.clinic_id == clinic_id)
        .order_by(ClinicPayment.paid_on.desc(), ClinicPayment.recorded_at.desc())
        .limit(limit)
        .offset(offset)
    )
    return [
        ClinicPaymentResponse.model_validate(payment).model_copy(
            update={"recorded_by_name": recorded_by_name}
        )
        for payment, recorded_by_name in result.all()
    ]


@router.get(
    "/clinics/{clinic_id}/status-history",
    response_model=list[ClinicStatusHistoryResponse],
)
async def list_clinic_status_history(
    clinic_id: UUID,
    limit: int = 50,
    db: AsyncSession = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> list[ClinicStatusHistoryResponse]:
    clinic_exists = await db.scalar(
        select(Clinic.id).where(Clinic.id == clinic_id)
    )
    if clinic_exists is None:
        raise HTTPException(status_code=404, detail="Clinic not found")
    if not 1 <= limit <= 100:
        raise HTTPException(
            status_code=422,
            detail="Limit must be between 1 and 100",
        )

    result = await db.execute(
        select(ClinicStatusHistory, User.full_name)
        .join(User, User.id == ClinicStatusHistory.changed_by_user_id)
        .where(ClinicStatusHistory.clinic_id == clinic_id)
        .order_by(ClinicStatusHistory.changed_at.desc())
        .limit(limit)
    )
    return [
        ClinicStatusHistoryResponse.model_validate(history).model_copy(
            update={"changed_by_name": changed_by_name}
        )
        for history, changed_by_name in result.all()
    ]
