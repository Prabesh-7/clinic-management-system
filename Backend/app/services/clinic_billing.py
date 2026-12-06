import calendar
from datetime import date, timedelta


def _add_calendar_months(value: date, months: int) -> date:
    month_index = value.month - 1 + months
    year = value.year + month_index // 12
    month = month_index % 12 + 1
    day = min(value.day, calendar.monthrange(year, month)[1])
    return date(year, month, day)


def calculate_coverage_dates(
    *,
    paid_on: date,
    duration_months: int,
    paid_through: date | None,
    as_of_date: date,
) -> tuple[date, date]:
    if duration_months < 1:
        raise ValueError("Payment duration must be at least one month")

    starts_on = paid_on
    if paid_through is not None and paid_through >= as_of_date:
        starts_on = paid_through + timedelta(days=1)

    ends_on = _add_calendar_months(starts_on, duration_months) - timedelta(days=1)
    return starts_on, ends_on
