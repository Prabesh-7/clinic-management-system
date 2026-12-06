"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ApiError } from "@/lib/api/client";
import {
  listAdminClinics,
  listClinicPayments,
  listClinicStatusHistory,
  recordClinicPayment,
  updateClinicStatus,
  type AdminClinic,
  type ClinicPayment,
  type ClinicStatusHistoryEntry,
  type PaymentMethod,
} from "@/lib/api/admin";
import type { Clinic } from "@/lib/api/clinics";

type Props = {
  clinics: AdminClinic[];
  onClinicsChange: (clinics: AdminClinic[]) => void;
};

type ClinicFilter = "all" | Clinic["status"];

function getLocalDateString() {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${today.getFullYear()}-${month}-${day}`;
}

const clinicStatusLabels: Record<Clinic["status"], string> = {
  draft: "Draft",
  pending_verification: "Pending approval",
  active: "Approved",
  suspended: "Suspended",
  closed: "Closed",
};

const clinicStatusStyles: Record<Clinic["status"], string> = {
  draft: "bg-slate-100 text-slate-600 ring-slate-200",
  pending_verification: "bg-amber-50 text-amber-700 ring-amber-200",
  active: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  suspended: "bg-rose-50 text-rose-700 ring-rose-200",
  closed: "bg-slate-100 text-slate-600 ring-slate-200",
};

const paymentMethodLabels: Record<PaymentMethod, string> = {
  cash: "Cash",
  bank_transfer: "Bank transfer",
  card: "Card",
  mobile_wallet: "Mobile wallet",
  other: "Other",
};

function formatAmount(amount: string, currency: string) {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
    }).format(Number(amount));
  } catch {
    return `${currency} ${Number(amount).toFixed(2)}`;
  }
}

function formatDate(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function StatusBadge({ status }: { status: Clinic["status"] }) {
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${clinicStatusStyles[status]}`}
    >
      {clinicStatusLabels[status]}
    </span>
  );
}

function PaymentStatus({
  clinic,
}: {
  clinic: AdminClinic;
}) {
  const styles = {
    never_paid: "text-slate-500",
    current: "text-emerald-700",
    expired: "text-rose-700",
  }[clinic.payment_status];
  const label = {
    never_paid: "No payment recorded",
    current: `Paid through ${clinic.paid_through ? formatDate(clinic.paid_through) : "—"}`,
    expired: `Expired ${clinic.paid_through ? formatDate(clinic.paid_through) : ""}`,
  }[clinic.payment_status];

  return <span className={`text-xs font-medium ${styles}`}>{label}</span>;
}

export default function AdminClinicManagement({
  clinics,
  onClinicsChange,
}: Props) {
  const [filter, setFilter] = useState<ClinicFilter>("all");
  const [dialogClinic, setDialogClinic] = useState<AdminClinic | null>(null);
  const [activeTab, setActiveTab] = useState<"payments" | "status">("payments");
  const [payments, setPayments] = useState<ClinicPayment[]>([]);
  const [statusHistory, setStatusHistory] = useState<
    ClinicStatusHistoryEntry[]
  >([]);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyClinicId, setBusyClinicId] = useState("");
  const [isSavingPayment, setIsSavingPayment] = useState(false);
  const [amount, setAmount] = useState("");
  const [durationMonths, setDurationMonths] = useState("1");
  const [paidOn, setPaidOn] = useState(getLocalDateString);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");

  const visibleClinics = useMemo(
    () =>
      filter === "all"
        ? clinics
        : clinics.filter((clinic) => clinic.status === filter),
    [clinics, filter],
  );

  useEffect(() => {
    if (!dialogClinic) {
      return;
    }

    let cancelled = false;

    Promise.all([
      listClinicPayments(dialogClinic.id),
      listClinicStatusHistory(dialogClinic.id),
    ])
      .then(([paymentHistory, clinicStatusHistory]) => {
        if (!cancelled) {
          setPayments(paymentHistory);
          setStatusHistory(clinicStatusHistory);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setHistoryError(
            error instanceof ApiError
              ? error.message
              : "Unable to load clinic history.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsHistoryLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [dialogClinic]);

  async function changeStatus(
    clinic: AdminClinic,
    status: Extract<Clinic["status"], "active" | "suspended" | "closed">,
  ) {
    const action = {
      active: clinic.status === "suspended" ? "reactivate" : "approve",
      suspended: "suspend",
      closed: "close",
    }[status];

    if (
      status === "closed" &&
      !window.confirm(`Close ${clinic.name}? This cannot be undone.`)
    ) {
      return;
    }

    setActionError("");
    setNotice("");
    setBusyClinicId(clinic.id);
    try {
      const updatedClinic = await updateClinicStatus(clinic.id, { status });
      onClinicsChange(
        clinics.map((item) =>
          item.id === updatedClinic.id ? updatedClinic : item,
        ),
      );
      setNotice(
        status === "active"
          ? `${clinic.name} was ${action}d.`
          : status === "suspended"
            ? `${clinic.name} was suspended.`
            : `${clinic.name} was closed.`,
      );
      if (dialogClinic?.id === clinic.id) {
        setIsHistoryLoading(true);
        setHistoryError("");
        setDialogClinic(updatedClinic);
      }
    } catch (error) {
      setActionError(
        error instanceof ApiError
          ? error.message
          : `Unable to ${action} this clinic.`,
      );
    } finally {
      setBusyClinicId("");
    }
  }

  async function handleRecordPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dialogClinic) {
      return;
    }

    setActionError("");
    setNotice("");
    setIsSavingPayment(true);
    try {
      const clinicId = dialogClinic.id;
      const clinicName = dialogClinic.name;
      await recordClinicPayment(clinicId, {
        amount,
        duration_months: Number(durationMonths),
        paid_on: paidOn,
        payment_method: paymentMethod,
      });
      setNotice(
        `Payment recorded for ${clinicName}. Coverage dates were calculated automatically.`,
      );
      setAmount("");

      try {
        const [updatedClinics, updatedPayments] = await Promise.all([
          listAdminClinics(),
          listClinicPayments(clinicId),
        ]);
        onClinicsChange(updatedClinics);
        setPayments(updatedPayments);
      } catch {
        setActionError(
          "Payment was saved, but the latest summary could not be refreshed.",
        );
      }
    } catch (error) {
      setActionError(
        error instanceof ApiError
          ? error.message
          : "Payment could not be recorded. Please check the server connection.",
      );
    } finally {
      setIsSavingPayment(false);
    }
  }

  function openClinicManagement(clinic: AdminClinic) {
    setDialogClinic(clinic);
    setActiveTab("payments");
    setPayments([]);
    setStatusHistory([]);
    setIsHistoryLoading(true);
    setHistoryError("");
    setActionError("");
    setNotice("");
  }

  return (
    <div>
      {actionError ? (
        <p
          className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          role="alert"
        >
          {actionError}
        </p>
      ) : null}
      {notice ? (
        <p
          className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
          role="status"
        >
          {notice}
        </p>
      ) : null}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <span className="font-medium">Show</span>
          <select
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            value={filter}
            onChange={(event) => setFilter(event.target.value as ClinicFilter)}
          >
            <option value="all">All clinics</option>
            <option value="draft">Draft</option>
            <option value="pending_verification">Pending approval</option>
            <option value="active">Approved</option>
            <option value="suspended">Suspended</option>
            <option value="closed">Closed</option>
          </select>
        </label>
        <p className="text-xs text-slate-500">
          Payments are manually recorded and do not automatically change clinic
          access.
        </p>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-200/40">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left">
            <thead className="border-b border-slate-100 bg-slate-50/80">
              <tr className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                <th className="px-5 py-3.5">Clinic</th>
                <th className="px-5 py-3.5">Approval</th>
                <th className="px-5 py-3.5">Payment coverage</th>
                <th className="px-5 py-3.5">Latest payment</th>
                <th className="px-5 py-3.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleClinics.map((clinic) => (
                <tr
                  className="align-top transition hover:bg-slate-50/70"
                  key={clinic.id}
                >
                  <td className="px-5 py-4">
                    <p className="font-medium text-slate-900">{clinic.name}</p>
                    <p className="mt-1 text-xs text-slate-500">{clinic.slug}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {clinic.timezone} · {clinic.currency}
                    </p>
                  </td>
                  <td className="px-5 py-4">
                    <StatusBadge status={clinic.status} />
                    {clinic.approved_at ? (
                      <p className="mt-2 text-xs text-slate-500">
                        Approved {formatDate(clinic.approved_at.slice(0, 10))}
                      </p>
                    ) : null}
                  </td>
                  <td className="px-5 py-4">
                    <PaymentStatus clinic={clinic} />
                    {clinic.last_payment ? (
                      <p className="mt-1 text-xs text-slate-500">
                        {clinic.last_payment.duration_months}{" "}
                        {clinic.last_payment.duration_months === 1
                          ? "month"
                          : "months"}
                      </p>
                    ) : null}
                  </td>
                  <td className="px-5 py-4 text-sm text-slate-600">
                    {clinic.last_payment ? (
                      <>
                        <p className="font-medium text-slate-800">
                          {formatAmount(
                            clinic.last_payment.amount,
                            clinic.last_payment.currency,
                          )}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {formatDate(clinic.last_payment.paid_on)} ·{" "}
                          {paymentMethodLabels[
                            clinic.last_payment.payment_method
                          ]}
                        </p>
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-5 py-4">
                    <div className="flex flex-wrap gap-2">
                      {clinic.status === "pending_verification" ||
                      clinic.status === "suspended" ? (
                        <button
                          className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
                          type="button"
                          disabled={busyClinicId === clinic.id}
                          onClick={() => void changeStatus(clinic, "active")}
                        >
                          {clinic.status === "suspended" ? "Reactivate" : "Approve"}
                        </button>
                      ) : null}
                      {clinic.status === "active" ? (
                        <button
                          className="rounded-lg border border-amber-200 px-3 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-60"
                          type="button"
                          disabled={busyClinicId === clinic.id}
                          onClick={() => void changeStatus(clinic, "suspended")}
                        >
                          Suspend
                        </button>
                      ) : null}
                      {clinic.status !== "closed" ? (
                        <button
                          className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                          type="button"
                          disabled={busyClinicId === clinic.id}
                          onClick={() => void changeStatus(clinic, "closed")}
                        >
                          Close
                        </button>
                      ) : null}
                      {clinic.status !== "closed" ? (
                        <button
                          className="rounded-lg border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-800 transition hover:bg-blue-50"
                          type="button"
                          onClick={() => openClinicManagement(clinic)}
                        >
                          Record payment
                        </button>
                      ) : null}
                      <button
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
                        type="button"
                        onClick={() => openClinicManagement(clinic)}
                      >
                        History
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {visibleClinics.length === 0 ? (
                <tr>
                  <td
                    className="px-5 py-12 text-center text-sm text-slate-500"
                    colSpan={5}
                  >
                    No clinics match this filter.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>

      {dialogClinic ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/40 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isSavingPayment) {
              setDialogClinic(null);
            }
          }}
        >
          <section
            aria-labelledby="clinic-management-dialog-title"
            aria-modal="true"
            className="my-auto max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7"
            role="dialog"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
                  Clinic management
                </p>
                <h3
                  className="mt-1 text-xl font-semibold tracking-tight text-slate-950"
                  id="clinic-management-dialog-title"
                >
                  {dialogClinic.name}
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  {dialogClinic.currency} · {clinicStatusLabels[dialogClinic.status]}
                </p>
              </div>
              <button
                aria-label="Close clinic management"
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                disabled={isSavingPayment}
                onClick={() => setDialogClinic(null)}
                type="button"
              >
                Close
              </button>
            </div>

            {actionError ? (
              <p
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
                role="alert"
              >
                {actionError}
              </p>
            ) : null}
            {notice ? (
              <p
                className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
                role="status"
              >
                {notice}
              </p>
            ) : null}

            <div className="mt-6 flex gap-2 border-b border-slate-200">
              <button
                className={`border-b-2 px-3 py-2 text-sm font-semibold ${activeTab === "payments" ? "border-blue-700 text-blue-800" : "border-transparent text-slate-500 hover:text-slate-800"}`}
                onClick={() => setActiveTab("payments")}
                type="button"
              >
                Payments
              </button>
              <button
                className={`border-b-2 px-3 py-2 text-sm font-semibold ${activeTab === "status" ? "border-blue-700 text-blue-800" : "border-transparent text-slate-500 hover:text-slate-800"}`}
                onClick={() => setActiveTab("status")}
                type="button"
              >
                Approval history
              </button>
            </div>

            {activeTab === "payments" ? (
              <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                {dialogClinic.status !== "closed" ? (
                  <form
                    className="space-y-4 rounded-xl border border-slate-200 p-4"
                    onSubmit={(event) => void handleRecordPayment(event)}
                  >
                    <div>
                      <h4 className="font-semibold text-slate-900">
                        Record a payment
                      </h4>
                      <p className="mt-1 text-xs leading-5 text-slate-500">
                        Enter the amount received. The coverage period extends
                        from the current paid-through date when still valid.
                      </p>
                    </div>
                    <label className="block">
                      <span className="mb-1.5 block text-sm font-medium text-slate-700">
                        Amount ({dialogClinic.currency})
                      </span>
                      <input
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                        min="0.01"
                        name="amount"
                        onChange={(event) => setAmount(event.target.value)}
                        placeholder="Amount received"
                        required
                        step="0.01"
                        type="number"
                        value={amount}
                      />
                    </label>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="mb-1.5 block text-sm font-medium text-slate-700">
                          Coverage duration (months)
                        </span>
                        <input
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                          min="1"
                          name="duration_months"
                          onChange={(event) =>
                            setDurationMonths(event.target.value)
                          }
                          required
                          step="1"
                          type="number"
                          value={durationMonths}
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1.5 block text-sm font-medium text-slate-700">
                          Payment date
                        </span>
                        <input
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                          max={getLocalDateString()}
                          name="paid_on"
                          onChange={(event) => setPaidOn(event.target.value)}
                          required
                          type="date"
                          value={paidOn}
                        />
                      </label>
                    </div>
                    <label className="block">
                      <span className="mb-1.5 block text-sm font-medium text-slate-700">
                        Payment method
                      </span>
                      <select
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                        name="payment_method"
                        onChange={(event) =>
                          setPaymentMethod(event.target.value as PaymentMethod)
                        }
                        value={paymentMethod}
                      >
                        {Object.entries(paymentMethodLabels).map(
                          ([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ),
                        )}
                      </select>
                    </label>
                    <button
                      className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
                      disabled={isSavingPayment}
                      type="submit"
                    >
                      {isSavingPayment ? "Saving payment…" : "Save payment"}
                    </button>
                  </form>
                ) : null}

                <div>
                  <h4 className="font-semibold text-slate-900">
                    Payment history
                  </h4>
                  {isHistoryLoading ? (
                    <p className="mt-4 text-sm text-slate-500" aria-live="polite">
                      Loading payment history…
                    </p>
                  ) : historyError ? (
                    <p className="mt-4 text-sm text-rose-700" role="alert">
                      {historyError}
                    </p>
                  ) : payments.length ? (
                    <ol className="mt-3 space-y-3">
                      {payments.map((payment) => (
                        <li
                          className="rounded-xl border border-slate-200 p-3"
                          key={payment.id}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="text-sm font-semibold text-slate-900">
                                {formatAmount(payment.amount, payment.currency)}
                              </p>
                              <p className="mt-1 text-xs text-slate-500">
                                Paid {formatDate(payment.paid_on)} by{" "}
                                {paymentMethodLabels[payment.payment_method]}
                              </p>
                              <p className="mt-1 text-xs text-slate-500">
                                Recorded by {payment.recorded_by_name}
                              </p>
                            </div>
                            <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-800">
                              {payment.duration_months}{" "}
                              {payment.duration_months === 1 ? "month" : "months"}
                            </span>
                          </div>
                          <p className="mt-2 text-xs text-slate-600">
                            Coverage: {formatDate(payment.coverage_starts_on)} –{" "}
                            {formatDate(payment.coverage_ends_on)}
                          </p>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="mt-3 rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">
                      No payments recorded yet.
                    </p>
                  )}
                  <p className="mt-4 text-xs leading-5 text-slate-500">
                    Payment dates and amounts are retained as history. Payment
                    expiry is for tracking only and does not change clinic
                    approval or access.
                  </p>
                </div>
              </div>
            ) : (
              <div className="mt-5">
                <h4 className="font-semibold text-slate-900">
                  Approval and status changes
                </h4>
                {isHistoryLoading ? (
                  <p className="mt-4 text-sm text-slate-500" aria-live="polite">
                    Loading approval history…
                  </p>
                ) : historyError ? (
                  <p className="mt-4 text-sm text-rose-700" role="alert">
                    {historyError}
                  </p>
                ) : statusHistory.length ? (
                  <ol className="mt-4 space-y-3">
                    {statusHistory.map((entry) => (
                      <li
                        className="flex items-start gap-3 rounded-xl border border-slate-200 p-4"
                        key={entry.id}
                      >
                        <span className="mt-1.5 size-2 shrink-0 rounded-full bg-blue-600" />
                        <div>
                          <p className="text-sm font-medium text-slate-900">
                            {entry.previous_status
                              ? `${clinicStatusLabels[entry.previous_status]} → `
                              : ""}
                            {clinicStatusLabels[entry.new_status]}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            {new Date(entry.changed_at).toLocaleString()} ·{" "}
                            {entry.changed_by_name}
                          </p>
                          {entry.note ? (
                            <p className="mt-2 text-sm text-slate-600">
                              {entry.note}
                            </p>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-3 rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">
                    No status changes recorded.
                  </p>
                )}
              </div>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}
