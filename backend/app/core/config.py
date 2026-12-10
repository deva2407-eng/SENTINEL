from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "SENTINEL API"
    environment: str = "development"
    database_url: str = f"sqlite:///{(BACKEND_ROOT / 'data' / 'sentinel.db').as_posix()}"
    jwt_secret: str
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 480
    cookie_name: str = "sentinel_session"
    cookie_secure: bool = False
    frontend_origin: str = "http://127.0.0.1:5173"

    # Server-side Groq AI configuration (exclusively Groq — never exposed to frontend)
    ai_provider: str = "groq"
    groq_api_key: str = ""
    groq_model: str = "llama-3.3-70b-versatile"
    ai_timeout_seconds: int = 45
    ai_max_retries: int = 2

    @property
    def resolved_database_url(self) -> str:
        if self.database_url.startswith("sqlite:///./"):
            rel = self.database_url.removeprefix("sqlite:///./")
            abs_path = (BACKEND_ROOT / rel).resolve()
            abs_path.parent.mkdir(parents=True, exist_ok=True)
            return f"sqlite:///{abs_path.as_posix()}"
        if self.database_url.startswith("sqlite:///"):
            raw_path = Path(self.database_url.removeprefix("sqlite:///"))
            raw_path.parent.mkdir(parents=True, exist_ok=True)
        return self.database_url


settings = Settings()
