"""Re-export WASAPI Capture Engine from acquired.py."""
from __future__ import annotations

from acquired import (
    AUDIO_SESSION_STATE_ACTIVE,
    AUDIO_SESSION_STATE_EXPIRED,
    AUDIO_SESSION_STATE_INACTIVE,
    get_wasapi_audio_sessions,
    _run_standalone_engine,
)

__all__ = [
    "AUDIO_SESSION_STATE_ACTIVE",
    "AUDIO_SESSION_STATE_EXPIRED",
    "AUDIO_SESSION_STATE_INACTIVE",
    "get_wasapi_audio_sessions",
]

if __name__ == "__main__":
    raise SystemExit(_run_standalone_engine("wasapi"))
