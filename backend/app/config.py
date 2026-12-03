"""Runtime configuration, read from the environment."""

import os

REDIS_URL: str = os.getenv("REDIS_URL", "redis://localhost:6379/0")

# Comma-separated list of allowed CORS origins. "*" allows everything, which is
# convenient for local development and for a static frontend on another host.
ALLOWED_ORIGINS: list[str] = [
    origin.strip()
    for origin in os.getenv("ALLOWED_ORIGINS", "*").split(",")
    if origin.strip()
]
