from app.core.database import Base
from app.models.company import Company
from app.models.contact import Contact, ContactIdentifier, IdentifierKind
from app.models.lead import Lead, LeadSource, LeadStatus
from app.models.team import Team
from app.models.user import User, UserRole

# Teammates: import new SQLAlchemy models below so Alembic auto-discovers them.
__all__ = [
    "Base",
    "Company",
    "Contact",
    "ContactIdentifier",
    "IdentifierKind",
    "Lead",
    "LeadSource",
    "LeadStatus",
    "Team",
    "User",
    "UserRole",
]
