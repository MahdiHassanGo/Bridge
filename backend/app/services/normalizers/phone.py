"""Phone and email normalizers shared by Lead & Contact Management and Chat-to-Lead.

Phones are stored as E.164 (`+8801XXXXXXXXX`) so duplicate checks are exact matches.
Bangladeshi mobile numbers are accepted in every common written form, including Bangla digits:
`01712-345678`, `+880 1712 345678`, `8801712345678`, `০১৭১২৩৪৫৬৭৮`.
"""

import re

_BANGLA_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")
_BD_MOBILE = re.compile(r"^1[3-9]\d{8}$")
_E164_BODY = re.compile(r"^[1-9]\d{7,14}$")


class InvalidPhoneError(ValueError):
    """Raised when a phone number cannot be normalized to E.164."""


def normalize_phone(raw: str) -> str:
    """Return `raw` as an E.164 phone number, or raise InvalidPhoneError."""
    text = raw.strip().translate(_BANGLA_DIGITS)
    has_plus = text.startswith("+")
    digits = re.sub(r"\D", "", text)
    if not digits:
        raise InvalidPhoneError("Phone number has no digits.")

    if not has_plus and digits.startswith("00"):
        digits = digits[2:]
        has_plus = True

    national = None
    if digits.startswith("880"):
        national = digits[3:].lstrip("0")
    elif not has_plus and digits.startswith("0"):
        national = digits[1:]
    elif not has_plus and len(digits) == 10:
        national = digits

    if national is not None:
        if not _BD_MOBILE.match(national):
            raise InvalidPhoneError("Not a valid Bangladeshi mobile number.")
        return f"+880{national}"

    if has_plus and _E164_BODY.match(digits):
        return f"+{digits}"
    raise InvalidPhoneError("Phone number must be a Bangladeshi mobile or include a country code.")


def normalize_email(raw: str) -> str:
    """Lower-case and trim an email address for storage and duplicate checks."""
    return raw.strip().lower()
