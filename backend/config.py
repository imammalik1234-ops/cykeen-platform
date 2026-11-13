"""Environment-only configuration; no production credentials in source."""

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    database_url: str = "postgresql+psycopg://localhost/apexium"
    app_origin: str = "http://127.0.0.1:8000"
    environment: str = "development"
    secure_cookies: bool = False
    session_hours: int = Field(default=8, ge=1, le=168)
    allowed_hosts: str = "127.0.0.1,localhost,testserver"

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
