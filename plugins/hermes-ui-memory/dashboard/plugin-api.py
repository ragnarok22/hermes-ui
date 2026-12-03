"""Expose the active Hermes profile's local memory as a read-only snapshot."""

from datetime import datetime, timezone
from hmac import compare_digest

from fastapi import APIRouter, Header, HTTPException, Request, Response

from agent.secret_scope import get_secret
from hermes_constants import get_hermes_home, profile_name_for_home
from tools.memory_tool import ENTRY_DELIMITER, get_builtin_memory_config

router = APIRouter()
NO_STORE = {"Cache-Control": "private, no-store"}
STORES = (
    ("user", "USER.md", "user_char_limit", 1375),
    ("memory", "MEMORY.md", "memory_char_limit", 2200),
)


@router.get("/blocks")
def read_blocks(
    request: Request,
    response: Response,
    token: str = Header(default="", alias="X-Hermes-Memory-Token"),
):
    expected = get_secret("HERMES_MEMORY_READ_TOKEN")
    if not expected or not compare_digest(token.encode(), expected.encode()):
        raise HTTPException(status_code=401, detail="Unauthorized", headers=NO_STORE)
    if "profile" in request.query_params:
        raise HTTPException(status_code=400, detail="This route uses the active profile.", headers=NO_STORE)

    home = get_hermes_home()
    config = get_builtin_memory_config()
    stores = []
    for store_id, filename, limit_key, default_limit in STORES:
        try:
            raw = (home / "memories" / filename).read_text(encoding="utf-8-sig")
        except FileNotFoundError:
            raw = ""
        except (OSError, UnicodeError) as error:
            raise HTTPException(status_code=500, detail="Could not read memory.", headers=NO_STORE) from error

        # Match Hermes' normalized entries and count the full delimiter between them.
        entries = list(dict.fromkeys(entry for part in raw.split(ENTRY_DELIMITER) if (entry := part.strip())))
        try:
            limit = int(config.get(limit_key, default_limit))
        except (ValueError, TypeError, OverflowError):
            limit = default_limit
        stores.append({
            "id": store_id,
            "file": filename,
            "used": len(ENTRY_DELIMITER.join(entries)),
            "limit": limit,
            "entries": entries,
        })

    response.headers.update(NO_STORE)
    return {
        "profile": profile_name_for_home(home) or "custom",
        "readAt": datetime.now(timezone.utc).isoformat(),
        "stores": stores,
    }
