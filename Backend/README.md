# Backend

## Local setup

1. Copy `.env.example` to `.env` and set `DATABASE_URL` to a PostgreSQL
   `postgresql+asyncpg://` URL.
2. Set `JWT_SECRET` to a randomly generated secret of at least 32 characters.
3. Install `requirements.txt`.
4. From `Backend/`, run `alembic upgrade head`.
5. Create the first administrator with
   `python scripts/create_admin.py <username> <email> <full-name>`.
6. Start the API with `uvicorn app.main:app --reload`.

The interactive API documentation is available at `/docs`.

## Admin clinic approval and payment tracking

- `GET /admin/clinics` lists clinics with approval and payment coverage summaries.
- `PATCH /admin/clinics/{clinic_id}/status` approves (`active`), suspends, or
  closes a clinic. Status changes record the administrator, timestamp, and
  optional note.
- `POST /admin/clinics/{clinic_id}/payments` records a manually received
  payment: amount, payment date, duration in calendar months, and payment
  method. Amounts use the clinic's configured currency.
- `GET /admin/clinics/{clinic_id}/payments` returns payment history.
- `GET /admin/clinics/{clinic_id}/status-history` returns approval and status
  history.

Renewal coverage starts on the day after the current paid-through date when
coverage is still current; otherwise it starts on the payment date. The end
date is inclusive and calendar-month based. Payment history is append-only;
payments are not processed by a payment provider. Approval and payment status
are independent: an approved clinic remains enabled even when its recorded
payment coverage expires. Administrators can suspend it separately.
