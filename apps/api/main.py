"""Entry point: `uvicorn main:app` (run from apps/api)."""
import uvicorn

from kinetic_api.app import app  # noqa: F401

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True, access_log=False)
