"""Text helpers shared by the Chat-to-Lead normalizers and extractor."""

import re
import unicodedata

_BANGLA_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")


def ascii_digits(text: str) -> str:
    """Replace Bangla digits with ASCII digits. The length never changes, so offsets stay valid."""
    return text.translate(_BANGLA_DIGITS)


def nfc(text: str) -> str:
    """One spelling for letters such as ড় and য়, which phones type in two different ways."""
    return unicodedata.normalize("NFC", text)


def rx(pattern: str) -> re.Pattern[str]:
    """Compile a case-insensitive pattern in the same Unicode form as `nfc` text."""
    return re.compile(nfc(pattern), re.IGNORECASE)
