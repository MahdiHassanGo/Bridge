from app.core.database import Base
from app.models.activity import Activity, ActivityDirection, ActivityType
from app.models.ai_chat import AiChatMessage, AiChatSession, ChatRole
from app.models.company import Company
from app.models.contact import Contact, ContactIdentifier, IdentifierKind
from app.models.conversation_import import ConversationImport, ImportStatus
from app.models.daily_plan import (
    DailyPlan,
    DailyPlanItem,
    PlanActionType,
    PlanEngine,
    PlanItemStatus,
    PlanPriorityBand,
    PlanStatus,
)
from app.models.deal import Deal, DealStageHistory, LostReason, Pipeline, PipelineStage
from app.models.follow_up import (
    FollowUpPriority,
    FollowUpSource,
    FollowUpStatus,
    FollowUpTask,
    FollowUpType,
)
from app.models.lead import Lead, LeadSource, LeadStatus
from app.models.notification import Notification
from app.models.quotation import (
    DiscountType,
    DocumentSequence,
    Quotation,
    QuotationItem,
    QuotationStatus,
)
from app.models.team import Team
from app.models.user import User, UserRole

# Teammates: import new SQLAlchemy models below so Alembic auto-discovers them.
__all__ = [
    "Activity",
    "ActivityDirection",
    "ActivityType",
    "AiChatMessage",
    "AiChatSession",
    "Base",
    "ChatRole",
    "Company",
    "Contact",
    "ContactIdentifier",
    "ConversationImport",
    "DiscountType",
    "DocumentSequence",
    "Quotation",
    "QuotationItem",
    "QuotationStatus",
    "DailyPlan",
    "DailyPlanItem",
    "IdentifierKind",
    "ImportStatus",
    "Deal",
    "DealStageHistory",
    "FollowUpPriority",
    "FollowUpSource",
    "FollowUpStatus",
    "FollowUpTask",
    "FollowUpType",
    "LostReason",
    "Pipeline",
    "PipelineStage",
    "PlanActionType",
    "PlanEngine",
    "PlanItemStatus",
    "PlanPriorityBand",
    "PlanStatus",
    "Lead",
    "LeadSource",
    "LeadStatus",
    "Notification",
    "Team",
    "User",
    "UserRole",
]
