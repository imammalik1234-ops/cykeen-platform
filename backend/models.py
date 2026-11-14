"""Portable ORM schema for CYKEEN."""

from datetime import UTC, date, datetime

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


def utcnow():
    return datetime.now(UTC)


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role IN ('user', 'admin')", name="ck_user_role"),
        CheckConstraint("length(email) BETWEEN 3 AND 254", name="ck_user_email"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(10), default="user", server_default="user")
    demo_key: Mapped[str | None] = mapped_column(String(80), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Workspace(Base):
    __tablename__ = "workspaces"
    __table_args__ = (
        UniqueConstraint("id", "owner_user_id", name="uq_workspace_owner_ref"),
        ForeignKeyConstraint(
            ["id", "owner_user_id"],
            ["workspace_memberships.workspace_id", "workspace_memberships.user_id"],
            name="fk_workspace_owner_membership",
            deferrable=True,
            initially="DEFERRED",
        ),
    )
    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(100))
    slug: Mapped[str] = mapped_column(String(100), unique=True)
    owner_user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    created_by_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )


class WorkspaceMembership(Base):
    __tablename__ = "workspace_memberships"
    __table_args__ = (
        UniqueConstraint("workspace_id", "user_id", name="uq_membership_workspace_user"),
        CheckConstraint("role IN ('admin', 'member')", name="ck_membership_role"),
        Index("ix_workspace_memberships_user_id", "user_id"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    role: Mapped[str] = mapped_column(String(10))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class MembershipEvent(Base):
    __tablename__ = "membership_events"
    __table_args__ = (
        CheckConstraint(
            "kind IN ('added', 'removed', 'role_changed', 'owner_transferred')",
            name="ck_membership_event_kind",
        ),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id", ondelete="RESTRICT"))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    kind: Mapped[str] = mapped_column(String(20))
    old_role: Mapped[str | None] = mapped_column(String(10))
    new_role: Mapped[str | None] = mapped_column(String(10))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class WorkspaceInvitation(Base):
    __tablename__ = "workspace_invitations"
    __table_args__ = (
        CheckConstraint("length(invitee_email) BETWEEN 3 AND 254", name="ck_invitation_email"),
        CheckConstraint("role IN ('admin', 'member')", name="ck_invitation_role"),
        CheckConstraint(
            "status IN ('pending', 'accepted', 'revoked', 'expired')",
            name="ck_invitation_status",
        ),
        Index(
            "uq_pending_workspace_invitee",
            "workspace_id",
            "invitee_email",
            unique=True,
            sqlite_where=text("status = 'pending'"),
            postgresql_where=text("status = 'pending'"),
        ),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    invitee_email: Mapped[str] = mapped_column(String(254))
    role: Mapped[str] = mapped_column(String(10))
    inviter_user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    status: Mapped[str] = mapped_column(String(10), default="pending", server_default="pending")
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    accepted_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT")
    )
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Project(Base):
    __tablename__ = "projects"
    __table_args__ = (
        CheckConstraint(
            "(status = 'active' AND archived_at IS NULL) OR "
            "(status = 'archived' AND archived_at IS NOT NULL)",
            name="ck_project_archive",
        ),
        ForeignKeyConstraint(
            ["workspace_id", "id", "owner_user_id"],
            [
                "project_memberships.workspace_id",
                "project_memberships.project_id",
                "project_memberships.user_id",
            ],
            name="fk_project_owner_membership",
            deferrable=True,
            initially="DEFERRED",
        ),
        Index("ix_projects_workspace_owner", "workspace_id", "owner_user_id"),
        CheckConstraint("length(trim(name)) BETWEEN 1 AND 120", name="ck_project_name"),
        CheckConstraint("length(description) <= 4000", name="ck_project_description"),
        CheckConstraint("status IN ('active', 'archived')", name="ck_project_status"),
        CheckConstraint(
            "access_mode IN ('workspace', 'restricted')", name="ck_project_access_mode"
        ),
        UniqueConstraint("workspace_id", "id", name="uq_project_workspace_id"),
        Index("ix_projects_workspace_status", "workspace_id", "status"),
    )
    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id", ondelete="RESTRICT"))
    name: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text, default="", server_default="")
    status: Mapped[str] = mapped_column(String(10), default="active", server_default="active")
    access_mode: Mapped[str] = mapped_column(
        String(10), default="workspace", server_default="workspace"
    )
    created_by_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    owner_user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, server_default=text("CURRENT_TIMESTAMP")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        onupdate=utcnow,
        server_default=text("CURRENT_TIMESTAMP"),
    )


class ProjectMembership(Base):
    __tablename__ = "project_memberships"
    __table_args__ = (
        CheckConstraint("role IN ('manager', 'member')", name="ck_project_membership_role"),
        ForeignKeyConstraint(
            ["workspace_id", "project_id"],
            ["projects.workspace_id", "projects.id"],
            name="fk_project_membership_project",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["workspace_id", "user_id"],
            ["workspace_memberships.workspace_id", "workspace_memberships.user_id"],
            name="fk_project_membership_workspace_member",
            ondelete="RESTRICT",
        ),
        Index("ix_project_memberships_workspace_user", "workspace_id", "user_id"),
        Index("ix_project_memberships_workspace_project", "workspace_id", "project_id"),
    )
    workspace_id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(primary_key=True)
    role: Mapped[str] = mapped_column(String(10))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


PROJECT_EVENT_PAYLOAD = """
CASE kind
WHEN 'created' THEN subject_user_id IS NOT NULL AND old_value IS NULL AND new_value IS NULL
WHEN 'owner_transferred' THEN subject_user_id IS NOT NULL AND old_value IS NOT NULL
    AND new_value IS NOT NULL AND new_value = CAST(subject_user_id AS VARCHAR)
    AND old_value <> new_value
    AND CAST(old_value AS INTEGER) > 0
    AND CAST(CAST(old_value AS INTEGER) AS VARCHAR) = old_value
WHEN 'access_mode_changed' THEN subject_user_id IS NULL
    AND old_value IN ('workspace', 'restricted') AND new_value IN ('workspace', 'restricted')
    AND old_value <> new_value AND old_value IS NOT NULL AND new_value IS NOT NULL
WHEN 'member_added' THEN subject_user_id IS NOT NULL AND old_value IS NULL
    AND new_value IN ('manager', 'member') AND new_value IS NOT NULL
WHEN 'member_removed' THEN subject_user_id IS NOT NULL AND new_value IS NULL
    AND old_value IN ('manager', 'member') AND old_value IS NOT NULL
WHEN 'member_role_changed' THEN subject_user_id IS NOT NULL
    AND old_value IN ('manager', 'member') AND new_value IN ('manager', 'member')
    AND old_value <> new_value AND old_value IS NOT NULL AND new_value IS NOT NULL
WHEN 'archived' THEN subject_user_id IS NULL AND old_value = 'active' AND new_value = 'archived'
    AND old_value IS NOT NULL AND new_value IS NOT NULL
WHEN 'restored' THEN subject_user_id IS NULL AND old_value = 'archived' AND new_value = 'active'
    AND old_value IS NOT NULL AND new_value IS NOT NULL
WHEN 'migration_backfill' THEN subject_user_id IS NOT NULL AND old_value IS NULL
    AND new_value IS NOT NULL
    AND new_value IN ('approved_owner_mapping', 'approved_archive_metadata')
WHEN 'metadata_changed' THEN subject_user_id IS NULL AND old_value IS NULL
    AND new_value IS NULL AND metadata_payload IS NOT NULL
ELSE FALSE END
"""


class ProjectEvent(Base):
    __tablename__ = "project_events"
    __table_args__ = (
        ForeignKeyConstraint(
            ["workspace_id", "project_id"],
            ["projects.workspace_id", "projects.id"],
            name="fk_project_event_project",
            ondelete="RESTRICT",
        ),
        CheckConstraint(PROJECT_EVENT_PAYLOAD, name="ck_project_event_payload"),
        CheckConstraint(
            "(kind = 'metadata_changed' AND metadata_payload IS NOT NULL) OR "
            "(kind <> 'metadata_changed' AND metadata_payload IS NULL)",
            name="ck_project_event_metadata_payload",
        ),
        CheckConstraint(
            "CASE WHEN kind IN ('archived', 'restored') OR "
            "(kind = 'migration_backfill' AND new_value = 'approved_archive_metadata') "
            "THEN archive_timestamp IS NOT NULL ELSE archive_timestamp IS NULL END",
            name="ck_project_event_archive_time",
        ),
        CheckConstraint(
            "(old_value IS NULL OR length(old_value) <= 120) AND "
            "(new_value IS NULL OR length(new_value) <= 120)",
            name="ck_project_event_bounds",
        ),
        Index("ix_project_events_history", "workspace_id", "project_id", "created_at", "id"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    workspace_id: Mapped[int] = mapped_column()
    project_id: Mapped[int] = mapped_column()
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    kind: Mapped[str] = mapped_column(String(30))
    subject_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    old_value: Mapped[str | None] = mapped_column(String(120))
    new_value: Mapped[str | None] = mapped_column(String(120))
    metadata_payload: Mapped[dict | None] = mapped_column(
        JSON().with_variant(JSONB(), "postgresql")
    )
    archive_timestamp: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, server_default=text("CURRENT_TIMESTAMP")
    )


class Category(Base):
    __tablename__ = "categories"
    __table_args__ = (
        CheckConstraint("length(name) BETWEEN 1 AND 60", name="ck_category_name"),
        UniqueConstraint("workspace_id", "id", name="uq_category_workspace_id"),
        UniqueConstraint("workspace_id", "name", name="uq_category_workspace_name"),
        Index(
            "uq_legacy_category_name",
            "name",
            unique=True,
            sqlite_where=text("workspace_id IS NULL"),
            postgresql_where=text("workspace_id IS NULL"),
        ),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    workspace_id: Mapped[int | None] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE")
    )
    name: Mapped[str] = mapped_column(String(60))


class Task(Base):
    __tablename__ = "tasks"
    __table_args__ = (
        CheckConstraint(
            "project_id IS NULL OR workspace_id IS NOT NULL", name="ck_task_project_workspace"
        ),
        CheckConstraint(
            "project_id IS NULL OR ever_project_linked", name="ck_task_project_retention"
        ),
        CheckConstraint("ever_project_linked IN (false, true)", name="ck_task_retention_boolean"),
        CheckConstraint("length(trim(title)) BETWEEN 1 AND 200", name="ck_task_title"),
        CheckConstraint(
            "status IN ('todo', 'in_progress', 'review', 'done')", name="ck_task_status"
        ),
        CheckConstraint(
            "priority IN ('low', 'medium', 'high', 'critical')", name="ck_task_priority"
        ),
        CheckConstraint("length(description) <= 4000", name="ck_task_description"),
        UniqueConstraint("workspace_id", "id", name="uq_task_workspace_id"),
        ForeignKeyConstraint(
            ["workspace_id", "owner_id"],
            ["workspace_memberships.workspace_id", "workspace_memberships.user_id"],
            name="fk_task_workspace_owner",
        ),
        ForeignKeyConstraint(
            ["workspace_id", "assignee_id"],
            ["workspace_memberships.workspace_id", "workspace_memberships.user_id"],
            name="fk_task_workspace_assignee",
        ),
        ForeignKeyConstraint(
            ["workspace_id", "category_id"],
            ["categories.workspace_id", "categories.id"],
            name="fk_task_workspace_category",
        ),
        ForeignKeyConstraint(
            ["workspace_id", "project_id"],
            ["projects.workspace_id", "projects.id"],
            name="fk_task_workspace_project",
            ondelete="RESTRICT",
        ),
        Index("ix_tasks_owner_created", "owner_id", "created_at"),
        Index("ix_tasks_workspace_project", "workspace_id", "project_id"),
        Index("ix_tasks_category", "category_id"),
        Index("ix_tasks_assignee", "assignee_id"),
        Index("ix_tasks_due_date", "due_date"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    workspace_id: Mapped[int | None] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE")
    )
    project_id: Mapped[int | None] = mapped_column()
    ever_project_linked: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=text("false")
    )
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    category_id: Mapped[int | None] = mapped_column(
        ForeignKey("categories.id", ondelete="RESTRICT")
    )
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text, default="", server_default="")
    status: Mapped[str] = mapped_column(String(20), default="todo", server_default="todo")
    priority: Mapped[str] = mapped_column(String(10), default="medium", server_default="medium")
    due_date: Mapped[date | None] = mapped_column(Date)
    assignee_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL", name="fk_task_assignee")
    )
    demo_key: Mapped[str | None] = mapped_column(String(80), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class LoginSession(Base):
    __tablename__ = "sessions"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    csrf_token: Mapped[str] = mapped_column(String(64))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class TaskComment(Base):
    __tablename__ = "task_comments"
    __table_args__ = (
        CheckConstraint("length(trim(body)) BETWEEN 1 AND 2000", name="ck_comment_body"),
        ForeignKeyConstraint(
            ["workspace_id", "task_id"],
            ["tasks.workspace_id", "tasks.id"],
            name="fk_comment_workspace_task",
        ),
        Index("ix_comments_task_created", "task_id", "created_at"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    workspace_id: Mapped[int | None] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE")
    )
    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"))
    author_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class TaskActivity(Base):
    __tablename__ = "task_activity"
    __table_args__ = (
        CheckConstraint(
            "kind IN ('created', 'assigned', 'status_changed', 'project_changed')",
            name="ck_activity_kind",
        ),
        ForeignKeyConstraint(
            ["workspace_id", "task_id"],
            ["tasks.workspace_id", "tasks.id"],
            name="fk_activity_workspace_task",
        ),
        Index("ix_activity_task_created", "task_id", "created_at"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    workspace_id: Mapped[int | None] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE")
    )
    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"))
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    kind: Mapped[str] = mapped_column(String(20))
    detail: Mapped[str] = mapped_column(String(250))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class CommentMention(Base):
    __tablename__ = "comment_mentions"
    comment_id: Mapped[int] = mapped_column(
        ForeignKey("task_comments.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), primary_key=True
    )
    email: Mapped[str] = mapped_column(String(254))


class Notification(Base):
    __tablename__ = "notifications"
    __table_args__ = (
        UniqueConstraint("recipient_id", "event_key", name="uq_notification_recipient_event"),
        CheckConstraint(
            "kind IN ('task_assigned', 'task_comment', 'task_mentioned', "
            "'project_added', 'project_role_changed')",
            name="ck_notification_kind",
        ),
        CheckConstraint("length(content) BETWEEN 1 AND 600", name="ck_notification_content"),
        Index("ix_notifications_recipient_workspace_created", "recipient_id", "workspace_id", "id"),
        Index("ix_notifications_unread", "recipient_id", "workspace_id", "read_at", "id"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    recipient_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    project_id: Mapped[int | None] = mapped_column(ForeignKey("projects.id", ondelete="RESTRICT"))
    task_id: Mapped[int | None] = mapped_column(ForeignKey("tasks.id", ondelete="SET NULL"))
    comment_id: Mapped[int | None] = mapped_column(
        ForeignKey("task_comments.id", ondelete="SET NULL")
    )
    kind: Mapped[str] = mapped_column(String(30))
    content: Mapped[str] = mapped_column(String(600))
    event_key: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AIConversation(Base):
    __tablename__ = "ai_conversations"
    __table_args__ = (
        Index("ix_ai_conversations_owner_workspace", "creator_id", "workspace_id", "id"),
        CheckConstraint("revision >= 0 AND revision <= 50", name="ck_ai_conversation_revision"),
        {"sqlite_autoincrement": True},
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    creator_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    project_id: Mapped[int | None] = mapped_column(ForeignKey("projects.id", ondelete="RESTRICT"))
    scope: Mapped[dict] = mapped_column(JSON, default=dict)
    revision: Mapped[int] = mapped_column(default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )


class AIMessage(Base):
    """One atomic question/answer turn. Provider failures never save partial turns."""

    __tablename__ = "ai_messages"
    __table_args__ = (
        UniqueConstraint("conversation_id", "request_id", name="uq_ai_message_request"),
        Index("ix_ai_messages_conversation", "conversation_id", "id"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    conversation_id: Mapped[int] = mapped_column(
        ForeignKey("ai_conversations.id", ondelete="CASCADE")
    )
    request_id: Mapped[str] = mapped_column(String(36))
    question: Mapped[str] = mapped_column(String(2000))
    result: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class AIProposal(Base):
    __tablename__ = "ai_proposals"
    __table_args__ = (
        UniqueConstraint("creator_id", "workspace_id", "request_id", name="uq_ai_proposal_request"),
        Index("ix_ai_proposals_owner_project", "creator_id", "workspace_id", "project_id", "id"),
        CheckConstraint("status IN ('draft', 'approved')", name="ck_ai_proposal_status"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    creator_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id", ondelete="RESTRICT"))
    request_id: Mapped[str] = mapped_column(String(36))
    request_hash: Mapped[str] = mapped_column(String(64))
    plan: Mapped[dict] = mapped_column(JSON)
    scope: Mapped[dict] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(String(10), default="draft")
    approval_hash: Mapped[str | None] = mapped_column(String(64))
    task_ids: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )


class AIUsageRecord(Base):
    """Minimal provider-attempt ledger. No prompts, responses, keys or debug payloads."""

    __tablename__ = "ai_usage_records"
    __table_args__ = (
        Index("ix_ai_usage_owner_workspace_created", "creator_id", "workspace_id", "created_at"),
        CheckConstraint(
            "operation IN ('plan', 'intelligence', 'message')", name="ck_ai_usage_operation"
        ),
        CheckConstraint(
            "status IN ('in_progress', 'succeeded', 'failed', 'discarded')",
            name="ck_ai_usage_status",
        ),
        CheckConstraint("input_tokens IS NULL OR input_tokens >= 0", name="ck_ai_usage_input"),
        CheckConstraint("output_tokens IS NULL OR output_tokens >= 0", name="ck_ai_usage_output"),
        CheckConstraint(
            "input_token_bound > 0 AND output_token_limit > 0", name="ck_ai_usage_limits"
        ),
        CheckConstraint("duration_ms IS NULL OR duration_ms >= 0", name="ck_ai_usage_duration"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    creator_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    project_id: Mapped[int | None] = mapped_column(ForeignKey("projects.id", ondelete="RESTRICT"))
    request_id: Mapped[str] = mapped_column(String(36), unique=True)
    operation: Mapped[str] = mapped_column(String(20))
    status: Mapped[str] = mapped_column(String(12), default="in_progress")
    input_token_bound: Mapped[int] = mapped_column()
    output_token_limit: Mapped[int] = mapped_column()
    input_tokens: Mapped[int | None] = mapped_column()
    output_tokens: Mapped[int | None] = mapped_column()
    duration_ms: Mapped[int | None] = mapped_column()
    error_status: Mapped[int | None] = mapped_column()
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )
