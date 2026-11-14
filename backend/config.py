"""Environment-only configuration; no production credentials in source."""

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    database_url: str = "postgresql+psycopg://localhost/apexium"
    app_origin: str = "http://127.0.0.1:8000"
    environment: str = "development"
    secure_cookies: bool = False
    session_hours: int = Field(default=8, ge=1, le=168)
    allowed_hosts: str = "127.0.0.1,localhost,testserver"
    openai_api_key: SecretStr = SecretStr("")
    cykeen_ai_model: str = Field(default="", max_length=120)
    cykeen_ai_enabled: bool = False
    cykeen_ai_timeout_seconds: float = Field(default=45, ge=1, le=120)
    cykeen_ai_requests_per_minute: int = Field(default=12, ge=1, le=120)
    cykeen_ai_max_concurrent_requests: int = Field(default=4, ge=1, le=32)
    cykeen_ai_max_concurrent_per_user: int = Field(default=1, ge=1, le=4)
    cykeen_ai_max_input_chars: int = Field(default=60_000, ge=1000, le=100_000)
    cykeen_ai_max_input_tokens: int = Field(default=24_000, ge=1024, le=64_000)
    cykeen_ai_max_output_tokens: int = Field(default=6000, ge=256, le=12_000)

    @model_validator(mode="after")
    def validate_production(self):
        if self.environment not in {"development", "test", "production"}:
            raise ValueError("unknown environment")
        if self.environment == "production" and (
            not self.secure_cookies or not self.app_origin.startswith("https://")
        ):
            raise ValueError("production requires HTTPS origin and secure cookies")
        if not self.database_url.startswith("postgresql+psycopg://") and self.environment != "test":
            raise ValueError("PostgreSQL is required outside isolated tests")
        return self
