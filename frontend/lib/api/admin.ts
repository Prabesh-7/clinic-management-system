import { apiRequest } from "./client";
import type { Clinic } from "./clinics";

export type PaymentMethod =
  | "cash"
  | "bank_transfer"
  | "card"
  | "mobile_wallet"
  | "other";

export type ClinicPayment = {
  id: string;
  clinic_id: string;
  amount: string;
  currency: string;
  duration_months: number;
  paid_on: string;
  coverage_starts_on: string;
  coverage_ends_on: string;
  payment_method: PaymentMethod;
  recorded_by_user_id: string;
  recorded_by_name: string;
  recorded_at: string;
};

export type AdminClinic = Clinic & {
  approved_at: string | null;
  approved_by_user_id: string | null;
  paid_through: string | null;
  payment_status: "never_paid" | "current" | "expired";
  last_payment: ClinicPayment | null;
};

export type ClinicStatusHistoryEntry = {
  id: string;
  clinic_id: string;
  previous_status: Clinic["status"] | null;
  new_status: Clinic["status"];
  changed_by_user_id: string;
  changed_by_name: string;
  note: string | null;
  changed_at: string;
};

export type RecordClinicPaymentPayload = {
  amount: string;
  duration_months: number;
  paid_on: string;
  payment_method: PaymentMethod;
};

export function listAdminClinics(): Promise<AdminClinic[]> {
  return apiRequest<AdminClinic[]>("/admin/clinics");
}

export function updateClinicStatus(
  clinicId: string,
  payload: {
    status: Extract<Clinic["status"], "active" | "suspended" | "closed">;
    note?: string;
  },
): Promise<AdminClinic> {
  return apiRequest<AdminClinic>(`/admin/clinics/${clinicId}/status`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function recordClinicPayment(
  clinicId: string,
  payload: RecordClinicPaymentPayload,
): Promise<ClinicPayment> {
  return apiRequest<ClinicPayment>(`/admin/clinics/${clinicId}/payments`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function listClinicPayments(
  clinicId: string,
): Promise<ClinicPayment[]> {
  return apiRequest<ClinicPayment[]>(`/admin/clinics/${clinicId}/payments`);
}

export function listClinicStatusHistory(
  clinicId: string,
): Promise<ClinicStatusHistoryEntry[]> {
  return apiRequest<ClinicStatusHistoryEntry[]>(
    `/admin/clinics/${clinicId}/status-history`,
  );
}
