import os
import time
import uuid

_UUID7_AVAILABLE = hasattr(uuid, "uuid7")  # stdlib from Python 3.14


def uuid7() -> uuid.UUID:
    """Return a time-ordered RFC 9562 UUIDv7.

    Time-ordered keys append to the end of B-tree indexes instead of splitting random pages,
    which keeps inserts fast and indexes compact as tables grow. Matches PostgreSQL 18 `uuidv7()`.
    """
    if _UUID7_AVAILABLE:
        return uuid.uuid7()  # type: ignore[attr-defined]

    unix_ms = time.time_ns() // 1_000_000
    rand = int.from_bytes(os.urandom(10), "big")  # 80 random bits
    rand_a = (rand >> 62) & 0xFFF  # 12 bits
    rand_b = rand & ((1 << 62) - 1)  # 62 bits
    value = (
        ((unix_ms & ((1 << 48) - 1)) << 80)
        | (0x7 << 76)  # version 7
        | (rand_a << 64)
        | (0b10 << 62)  # RFC 4122/9562 variant
        | rand_b
    )
    return uuid.UUID(int=value)
