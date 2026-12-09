from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from typing import Optional

class ClientConfig(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # Server Settings
    server_url: str = Field(default="http://192.168.100.9:8000", description="Base HTTP URL for Socket.io")
    server_ws_url: Optional[str] = Field(default=None, description="WebSocket URL (optional)")
    server_http_url: Optional[str] = Field(default=None, description="HTTP API URL (optional)")
    
    agent_id: str = Field(..., min_length=3)
    auth_token: Optional[str] = None
    room_id: str = Field(default="Lounge_Df")

    # Behavior Settings
    reconnect_delay: int = Field(default=5, ge=1, le=60)
    heartbeat_interval: int = Field(default=10, ge=5, le=300)
    screenshot_quality: int = Field(default=60, ge=1, le=100)
    log_level: str = Field(default="INFO", pattern="^(DEBUG|INFO|WARNING|ERROR|CRITICAL)$")

# Singleton
settings = ClientConfig()