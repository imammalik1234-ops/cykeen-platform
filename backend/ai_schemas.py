"""Bounded provider output and public AI contracts; no model-supplied operations."""

from datetime import date, datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from backend.schemas import InputModel, TaskPriority

ShortText = Annotated[str, Field(min_length=1, max_length=600)]
EvidenceID = Annotated[str, Field(min_length=1, max_length=80)]


class ProposedTask(InputModel):
    key: int = Field(ge=1, le=20)
    workstream: str = Field(min_length=1, max_length=120)
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(max_length=2000)
    priority: TaskPriority
    acceptance_criteria: list[Annotated[str, Field(min_length=1, max_length=160)]] = Field(
        max_length=6
    )
    depends_on: list[Annotated[int, Field(ge=1, le=20)]] = Field(max_length=19)
    due_date: date | None


class GeneratedPlan(InputModel):
    summary: str = Field(min_length=1, max_length=1500)
    assumptions: list[ShortText] = Field(max_length=6)
    tasks: list[ProposedTask] = Field(min_length=1, max_length=20)

    @model_validator(mode="after")
    def sequencing(self):
        earlier = set()
        for task in self.tasks:
            if task.key in earlier or any(key not in earlier for key in task.depends_on):
                raise ValueError("Task keys must be unique and dependencies must precede the task")
            earlier.add(task.key)
        return self


class Observation(InputModel):
    kind: Literal["concern", "bottleneck", "priority", "next_step"]
    text: ShortText
    evidence_ids: list[EvidenceID] = Field(min_length=1, max_length=5)


class GeneratedAnswer(InputModel):
    answer: str = Field(min_length=1, max_length=3000)
    evidence_ids: list[EvidenceID] = Field(max_length=12)
    observations: list[Observation] = Field(max_length=12)
    insufficient_information: bool


class Evidence(BaseModel):
    id: str
    label: str
    href: str | None


class Workload(BaseModel):
    assignee_id: int | None
    count: int


class UpcomingDeadline(BaseModel):
    task_id: int
    title: str
    due_date: date


class Metrics(BaseModel):
    total: int
    completed: int
    in_progress: int
    overdue: int
    unassigned: int
    priority_distribution: dict[str, int]
    workload: list[Workload]
    workload_truncated: bool
    upcoming_deadlines: list[UpcomingDeadline]
    coverage: Literal["entire_project", "retrieved_tasks"]


class Intelligence(BaseModel):
    as_of: datetime
    metrics: Metrics
    interpretation: GeneratedAnswer
    evidence: list[Evidence]
    context_limited: bool


class AIStatus(BaseModel):
    available: bool
    message: str


class PlanRequest(InputModel):
    request_id: UUID
    objectives: str = Field(min_length=1, max_length=2000)
    instructions: str = Field(default="", max_length=2000)
    deadline: date | None = None


class ApprovePlan(InputModel):
    tasks: list[ProposedTask] = Field(min_length=1, max_length=20)

    @model_validator(mode="after")
    def unique_selection(self):
        if len({t.key for t in self.tasks}) != len(self.tasks):
            raise ValueError("Select each task once")
        return self


class PublicProposal(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    project_id: int
    status: Literal["draft", "approved"]
    plan: GeneratedPlan
    task_ids: list[int]
    created_at: datetime
    updated_at: datetime


class ConversationCreate(InputModel):
    project_id: int | None = Field(default=None, gt=0, le=9_223_372_036_854_775_807)


class PublicConversation(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    project_id: int | None
    revision: int
    created_at: datetime
    updated_at: datetime


class MessageRequest(InputModel):
    request_id: UUID
    question: str = Field(min_length=1, max_length=2000)


class PublicMessage(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    question: str
    result: Intelligence
    created_at: datetime


class AIUsageSummary(BaseModel):
    since: datetime
    requests: int
    succeeded: int
    failed: int
    discarded: int
    in_progress: int
    known_input_tokens: int
    known_output_tokens: int
    requests_with_unknown_usage: int
    requests_per_minute: int
    requests_remaining: int
    active_requests: int
    concurrent_limit: int
    max_input_chars: int
    max_input_tokens: int
    max_output_tokens: int
