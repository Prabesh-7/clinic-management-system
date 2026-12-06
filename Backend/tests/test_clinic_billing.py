import unittest
from datetime import date
from uuid import uuid4

from fastapi import HTTPException

from app.api.dependencies import require_clinic_owner
from app.models.clinic import Clinic, ClinicStatus
from app.models.user import User, UserRole
from app.schemas.clinic import ClinicStatusUpdate
from app.services.clinic_billing import calculate_coverage_dates


class CoverageDateTests(unittest.TestCase):
    def test_new_payment_covers_requested_calendar_months(self):
        starts_on, ends_on = calculate_coverage_dates(
            paid_on=date(2026, 4, 1),
            duration_months=1,
            paid_through=None,
            as_of_date=date(2026, 4, 1),
        )

        self.assertEqual(starts_on, date(2026, 4, 1))
        self.assertEqual(ends_on, date(2026, 4, 30))

    def test_renewal_extends_after_current_coverage(self):
        starts_on, ends_on = calculate_coverage_dates(
            paid_on=date(2026, 4, 15),
            duration_months=2,
            paid_through=date(2026, 4, 30),
            as_of_date=date(2026, 4, 15),
        )

        self.assertEqual(starts_on, date(2026, 5, 1))
        self.assertEqual(ends_on, date(2026, 6, 30))

    def test_month_end_is_clamped_to_last_day_of_target_month(self):
        starts_on, ends_on = calculate_coverage_dates(
            paid_on=date(2026, 1, 31),
            duration_months=1,
            paid_through=None,
            as_of_date=date(2026, 1, 31),
        )

        self.assertEqual(starts_on, date(2026, 1, 31))
        self.assertEqual(ends_on, date(2026, 2, 27))

    def test_rejects_non_positive_duration(self):
        with self.assertRaises(ValueError):
            calculate_coverage_dates(
                paid_on=date(2026, 4, 1),
                duration_months=0,
                paid_through=None,
                as_of_date=date(2026, 4, 1),
            )

    def test_expired_coverage_restarts_on_the_payment_date(self):
        starts_on, ends_on = calculate_coverage_dates(
            paid_on=date(2026, 6, 1),
            duration_months=1,
            paid_through=date(2026, 5, 1),
            as_of_date=date(2026, 6, 1),
        )

        self.assertEqual(starts_on, date(2026, 6, 1))
        self.assertEqual(ends_on, date(2026, 6, 30))


class ClinicApprovalTests(unittest.IsolatedAsyncioTestCase):
    async def test_unapproved_or_suspended_clinics_cannot_be_managed(self):
        user = User(id=uuid4(), role=UserRole.DENTAL)
        for status in (
            ClinicStatus.PENDING_VERIFICATION,
            ClinicStatus.SUSPENDED,
        ):
            clinic = Clinic(id=uuid4(), status=status)
            with self.subTest(status=status):
                with self.assertRaises(HTTPException) as error:
                    await require_clinic_owner(clinic, user)
                self.assertEqual(error.exception.status_code, 403)

    async def test_approved_clinic_can_be_managed(self):
        user = User(id=uuid4(), role=UserRole.DENTAL)
        clinic = Clinic(id=uuid4(), status=ClinicStatus.ACTIVE)

        self.assertIs(await require_clinic_owner(clinic, user), clinic)

    def test_pending_status_cannot_be_set_by_admin_status_endpoint(self):
        with self.assertRaises(ValueError):
            ClinicStatusUpdate(status=ClinicStatus.PENDING_VERIFICATION)


if __name__ == "__main__":
    unittest.main()
