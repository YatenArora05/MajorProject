from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://bidcheck:change-this-local-password@localhost:5432/bidcheck"
    redis_url: str = "redis://localhost:6379/0"
    llm_provider: Literal["ollama", "claude", "gemini", "openrouter"] = "ollama"
    ollama_model: str = "qwen3:4b-instruct"
    ollama_base_url: str = "http://localhost:11434"
    anthropic_api_key: str = ""
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.7-flash"
    openrouter_api_key: str = ""
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    openrouter_model: str = "openrouter/free"
    upload_dir: str = "./uploads"
    jwt_secret: str = ""
    privacy_mode: Literal["local", "redacted", "cloud"] = "local"
    cors_origins: str = "http://localhost:5173"
    admin_email: str = ""
    admin_password: str = ""
    app_env: Literal["development", "test", "staging", "production"] = "production"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
