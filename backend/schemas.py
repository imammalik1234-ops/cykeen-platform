"""Strict request contracts and explicit public responses."""

import re
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, computed_field, field_validator, model_validator

from backend.models import utcnow

TaskStatus = Literal["todo", "in_progress", "review", "done"]
TaskPriority = Literal["low", "medium", "high", "critical"]


class InputModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


def normalize_email_address(value: str) -> str:
    value = value.strip().lower()
    if len(value) > 254:
        raise ValueError("email must contain at most 254 characters after normalization")
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", value):
        raise ValueError("enter a valid email address")
    return value


class Credentials(InputModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=False)
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=12, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value):
        return normalize_email_address(value)


class TaskInput(InputModel):
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=4000)
    status: TaskStatus = "todo"
    category_id: int | None = Field(default=None, gt=0, le=9_223_372_036_854_775_807)
    priority: TaskPriority = "medium"
    due_date: date | None = None
    assignee_id: int | None = Field(default=None, gt=0, le=9_223_372_036_854_775_807)
    project_id: int | None = Field(default=None, gt=0, le=9_223_372_036_854_775_807)


class TaskProjectInput(InputModel):
    # Required, including explicit null for detachment. Omission is never a move.
    project_id: int | None = Field(gt=0, le=9_223_372_036_854_775_807)


class PublicTask(TaskInput):
    model_config = ConfigDict(from_attributes=True)
    id: int
    owner_id: int
    ever_project_linked: bool = False
    created_at: datetime
    updated_at: datetime
    demo_key: str | None = Field(default=None, exclude=True)

    @computed_field
    @property
    def is_overdue(self) -> bool:
        return (
            self.due_date is not None and self.due_date < utcnow().date() and self.status != "done"
        )

    @computed_field
    @property
    def is_demo(self) -> bool:
        return self.demo_key is not None


class StatusInput(InputModel):
    status: TaskStatus


class CommentInput(InputModel):
    mentioned_user_ids: list[Annotated[int, Field(gt=0, le=9_223_372_036_854_775_807)]] = Field(
        default_factory=list, max_length=20
    )
    body: str = Field(min_length=1, max_length=2000)


class PublicMention(BaseModel):
    user_id: int
    email: str


class PublicComment(BaseModel):
    mentions: list[PublicMention] = Field(default_factory=list)
    id: int
    task_id: int
    author_id: int
    author_email: str
    body: str
    created_at: datetime


class PublicActivity(BaseModel):
    id: int
    actor_email: str
    kind: str
    detail: str
    created_at: datetime


class Analytics(BaseModel):
    total: int
    completed: int
    overdue: int
    completion_rate: float
    by_status: dict[str, int]
    demo_tasks: int


class PublicUser(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    email: str
    role: str


class AuthSession(BaseModel):
    user: PublicUser
    csrf_token: str


class CategoryInput(InputModel):
    name: str = Field(min_length=1, max_length=60)


class PublicCategory(CategoryInput):
    model_config = ConfigDict(from_attributes=True)
    id: int


class PublicWorkspace(BaseModel):
    id: int
    name: str
    slug: str
    role: Literal["admin", "member"]
    is_owner: bool


class WorkspaceCreate(InputModel):
    name: str = Field(min_length=1, max_length=100)

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value):
        value = re.sub(r"\s+", " ", value).strip()
        if not value:
            raise ValueError("workspace name is required")
        return value


class WorkspaceSettingsInput(InputModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    slug: str | None = Field(default=None, min_length=1, max_length=100)

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value):
        if value is None:
            return value
        value = re.sub(r"\s+", " ", value).strip()
        if not value:
            raise ValueError("workspace name is required")
        return value

    @field_validator("slug")
    @classmethod
    def validate_slug(cls, value):
        if value is not None and not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", value):
            raise ValueError("slug must contain lowercase letters, numbers, and single hyphens")
        return value

    @model_validator(mode="after")
    def require_setting(self):
        if self.name is None and self.slug is None:
            raise ValueError("provide a workspace name or slug")
        return self


class InvitationCreate(InputModel):
    email: str = Field(min_length=3, max_length=254)
    role: Literal["admin", "member"] = "member"

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value):
        return normalize_email_address(value)


class PublicInvitation(BaseModel):
    id: int
    workspace_id: int
    invitee_email: str
    role: Literal["admin", "member"]
    status: Literal["pending", "accepted", "revoked", "expired"]
    expires_at: datetime
    accepted_at: datetime | None
    revoked_at: datetime | None
    created_at: datetime


class CreatedInvitation(PublicInvitation):
    invitation_token: str


class InvitationAccept(InputModel):
    token: str = Field(min_length=32, max_length=128)


class PublicMember(BaseModel):
    user_id: int
    email: str
    role: Literal["admin", "member"]
    is_owner: bool
    joined_at: datetime


class MemberRoleInput(InputModel):
    role: Literal["admin", "member"]


class MembershipRemovalInput(InputModel):
    transfer_owned_tasks_to: int | None = Field(default=None, gt=0, le=9_223_372_036_854_775_807)


class OwnershipTransferInput(InputModel):
    new_owner_user_id: int = Field(gt=0, le=9_223_372_036_854_775_807)


ProjectAccessMode = Literal["workspace", "restricted"]
ProjectMemberRole = Literal["manager", "member"]


class ProjectCreate(InputModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=4000)
    access_mode: ProjectAccessMode = "workspace"

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value):
        value = re.sub(r"\s+", " ", value).strip()
        if not value:
            raise ValueError("project name is required")
        return value


class ProjectSettingsInput(InputModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=False)
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=4000)

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value):
        if value is None:
            return value
        value = re.sub(r"\s+", " ", value).strip()
        if not value:
            raise ValueError("project name is required")
        return value

    @model_validator(mode="after")
    def require_setting(self):
        if self.name is None and self.description is None:
            raise ValueError("provide a project name or description")
        return self


class ProjectAccessInput(InputModel):
    access_mode: ProjectAccessMode


class ProjectMemberInput(InputModel):
    user_id: int = Field(gt=0, le=9_223_372_036_854_775_807)
    role: ProjectMemberRole = "member"


class ProjectMemberRoleInput(InputModel):
    role: ProjectMemberRole


class PublicProject(BaseModel):
    id: int
    workspace_id: int
    name: str
    description: str
    status: Literal["active", "archived"]
    access_mode: ProjectAccessMode
    owner_user_id: int
    created_by_id: int
    archived_at: datetime | None
    created_at: datetime
    updated_at: datetime
    effective_role: Literal["owner", "manager", "member"]
    is_explicit_member: bool


class PublicProjectMember(BaseModel):
    user_id: int
    email: str
    role: Literal["owner", "manager", "member"]
    stored_role: ProjectMemberRole
    joined_at: datetime


class PublicProjectEvent(BaseModel):
    id: int
    project_id: int
    actor_id: int
    kind: str
    subject_user_id: int | None
    old_value: str | None
    new_value: str | None
    metadata_payload: dict[str, dict[str, str]] | None = None
    archive_timestamp: datetime | None
    created_at: datetime


class PublicNotification(BaseModel):
    id: int
    recipient_id: int
    actor_id: int | None
    actor_email: str | None
    workspace_id: int
    project_id: int | None
    task_id: int | None
    comment_id: int | None
    kind: Literal[
        "task_assigned", "task_comment", "task_mentioned", "project_added", "project_role_changed"
    ]
    content: str
    created_at: datetime
    read_at: datetime | None


class NotificationCount(BaseModel):
    count: int


class NotificationReadResult(BaseModel):
    updated: int
