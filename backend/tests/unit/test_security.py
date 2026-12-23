import pytest

from app.core.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)


def test_password_hash_and_verify() -> None:
    hashed = hash_password("StrongPass123!")
    assert hashed != "StrongPass123!"
    assert verify_password("StrongPass123!", hashed) is True
    assert verify_password("WrongPass123!", hashed) is False


def test_password_exceeding_bcrypt_limit_raises() -> None:
    with pytest.raises(ValueError, match="72 bytes"):
        hash_password("a" * 73)
    assert verify_password("a" * 73, hash_password("shortpass")) is False


def test_jwt_roundtrip() -> None:
    token = create_access_token(subject="user-123", role="manager")
    payload = decode_access_token(token)
    assert payload["sub"] == "user-123"
    assert payload["role"] == "manager"
    assert "exp" in payload
