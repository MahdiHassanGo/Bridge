from app.core.database import Base
from app.models.user import User, UserRole

# Teammates: import new SQLAlchemy models below so Alembic auto-discovers them.
__all__ = ["Base", "User", "UserRole"]
