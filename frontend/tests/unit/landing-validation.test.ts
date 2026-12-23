import { describe, expect, it } from "vitest";
import {
  normalizePhone,
  validateDemoRequest,
} from "@/features/landing/validation";

const VALID = {
  fullName: "Nusrat Jahan",
  phone: "01712-345678",
  email: "",
  companyName: "",
  message: "",
  website: "",
};

describe("normalizePhone", () => {
  it.each([
    "01712-345678",
    "1712345678",
    "+880 1712 345678",
    "8801712345678",
    "+880 01712 345678",
    "008801712345678",
    "০১৭১২-৩৪৫৬৭৮",
    "+৮৮০ ১৭১২ ৩৪৫৬৭৮",
  ])("reads %s as one number", (raw) => {
    expect(normalizePhone(raw)).toBe("+8801712345678");
  });

  it("accepts a foreign number with a country code", () => {
    expect(normalizePhone("+44 20 7946 0958")).toBe("+442079460958");
  });

  it.each(["", "abc", "01212-345678", "0171234567", "442079460958", "+123"])(
    "rejects %j",
    (raw) => {
      expect(normalizePhone(raw)).toBeNull();
    },
  );
});

describe("validateDemoRequest", () => {
  it("accepts a name with either a phone or an email", () => {
    expect(validateDemoRequest(VALID)).toEqual({});
    expect(
      validateDemoRequest({ ...VALID, phone: "", email: "n@example.com" }),
    ).toEqual({});
  });

  it("needs a name and one way to reach the person", () => {
    const errors = validateDemoRequest({ ...VALID, fullName: " ", phone: " " });
    expect(Object.keys(errors)).toEqual(["fullName", "phone"]);
  });

  it("rejects a wrong email even when the phone is valid", () => {
    expect(
      validateDemoRequest({ ...VALID, email: "nusrat@" }).email,
    ).toBeTruthy();
  });
});
