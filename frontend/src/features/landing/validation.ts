import { looksLikeEmail } from "@/features/leads/format";

export interface DemoRequest {
  fullName: string;
  phone: string;
  email: string;
  companyName: string;
  message: string;
  /** Hidden trap for bots. People never see or fill it. */
  website: string;
}

export type DemoRequestErrors = Partial<Record<keyof DemoRequest, string>>;

const BANGLA_ZERO = "০".charCodeAt(0);

/**
 * Same rules as the API (`backend/app/services/normalizers/phone.py`).
 * Returns the number as `+8801XXXXXXXXX` or another E.164 number, or null when it is not valid.
 */
export function normalizePhone(raw: string): string | null {
  const text = raw
    .trim()
    .replace(/[০-৯]/g, (digit) => String(digit.charCodeAt(0) - BANGLA_ZERO));
  let hasPlus = text.startsWith("+");
  let digits = text.replace(/\D/g, "");

  if (!hasPlus && digits.startsWith("00")) {
    digits = digits.slice(2);
    hasPlus = true;
  }

  let national: string | null = null;
  if (digits.startsWith("880")) {
    national = digits.slice(3).replace(/^0+/, "");
  } else if (!hasPlus && digits.startsWith("0")) {
    national = digits.slice(1);
  } else if (!hasPlus && digits.length === 10) {
    national = digits;
  }

  if (national !== null) {
    return /^1[3-9]\d{8}$/.test(national) ? `+880${national}` : null;
  }
  return hasPlus && /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
}

export function validateDemoRequest(values: DemoRequest): DemoRequestErrors {
  const errors: DemoRequestErrors = {};
  const phone = values.phone.trim();
  const email = values.email.trim();

  if (values.fullName.trim().length < 2) {
    errors.fullName = "Enter your name, at least 2 characters.";
  }
  if (phone === "" && email === "") {
    errors.phone = "Enter a phone number or an email address.";
  } else if (phone !== "" && normalizePhone(phone) === null) {
    errors.phone =
      "Enter a Bangladeshi mobile number, or start with + and your country code.";
  }
  if (email !== "" && !looksLikeEmail(email)) {
    errors.email = "Enter a full email address, like name@company.com.";
  }
  return errors;
}
