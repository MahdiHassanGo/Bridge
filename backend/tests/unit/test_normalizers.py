import pytest

from app.services.normalizers import InvalidPhoneError, normalize_email, normalize_phone


@pytest.mark.parametrize(
    "raw",
    [
        "01712345678",
        "01712-345678",
        "0171 234 5678",
        "+8801712345678",
        "+880 1712-345678",
        "8801712345678",
        "008801712345678",
        "+88 01712 345678",
        "1712345678",
        "০১৭১২৩৪৫৬৭৮",
        "  (017) 1234-5678  ",
    ],
)
def test_bangladeshi_mobile_forms_normalize_to_one_e164(raw: str) -> None:
    assert normalize_phone(raw) == "+8801712345678"


def test_foreign_number_with_country_code_is_kept() -> None:
    assert normalize_phone("+1 (415) 555-0132") == "+14155550132"
    assert normalize_phone("0044 20 7946 0958") == "+442079460958"


@pytest.mark.parametrize(
    "raw",
    [
        "",
        "abc",
        "12345",
        "01212345678",  # 012 is not a mobile operator prefix
        "0171234567",  # one digit short
        "017123456789",  # one digit long
        "+88012345",
        "4155550132x",  # 10 digits but not a BD mobile, and no country code
        "+0123456789",
    ],
)
def test_invalid_numbers_are_rejected(raw: str) -> None:
    with pytest.raises(InvalidPhoneError):
        normalize_phone(raw)


def test_email_is_trimmed_and_lower_cased() -> None:
    assert normalize_email("  Rahim.Uddin@Example.COM ") == "rahim.uddin@example.com"
