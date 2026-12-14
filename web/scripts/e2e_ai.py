"""Deterministic provider used only by the disposable browser-test server."""

from backend.ai_schemas import GeneratedAnswer, GeneratedPlan


class BrowserAIProvider:
    async def generate(self, settings, schema, payload):
        if schema is GeneratedPlan:
            objectives = payload["request"]["objectives"][:1000]
            return GeneratedPlan(
                summary=f"A reviewable delivery plan for these objectives: {objectives}",
                assumptions=["Confirm the proposed scope before approval."],
                tasks=[
                    {
                        "key": key,
                        "workstream": "Delivery",
                        "title": f"Review delivery step {key}",
                        "description": f"Review and record these objectives: {objectives}",
                        "priority": "high",
                        "acceptance_criteria": ["Review outcome is recorded"],
                        "depends_on": [],
                        "due_date": None,
                    }
                    for key in (1, 2)
                ],
            )
        return GeneratedAnswer(
            answer="Review the measured outstanding work and confirm the next delivery priority.",
            evidence_ids=["metrics"],
            observations=[
                {
                    "kind": "next_step",
                    "text": "Discuss unassigned work using the measured counts.",
                    "evidence_ids": ["metrics"],
                }
            ],
            insufficient_information=not bool(payload["snapshot"]["tasks"]),
        )
