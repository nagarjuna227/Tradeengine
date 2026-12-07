"""Settings, read from backend/.env (never committed). See .env.example."""
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", env_file_encoding="utf-8", extra="ignore")

    fyers_app_id: str = ""            # e.g. ABCD1234-100
    fyers_secret_key: str = ""
    fyers_redirect_uri: str = "http://127.0.0.1:8000/api/auth/callback"
    fyers_api_base: str = "https://api-t1.fyers.in"
    # where the browser goes after a successful Fyers login
    frontend_url: str = "http://localhost:3000"

    data_dir: Path = BACKEND_DIR / "var"
    # swing screener workspace (cards, cached daily bars, scans, backtests, forward tests);
    # empty = backend/var/screener. Point it at ~/marketfeed-screener to share that workspace.
    screener_home: Path | None = None
    cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]

    @property
    def db_path(self) -> Path:
        return self.data_dir / "market.db"

    @property
    def token_path(self) -> Path:
        return self.data_dir / "fyers_token.json"

    @property
    def fyers_configured(self) -> bool:
        return bool(self.fyers_app_id and self.fyers_secret_key)


settings = Settings()
settings.data_dir.mkdir(parents=True, exist_ok=True)
