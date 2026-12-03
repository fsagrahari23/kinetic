"""Write the API's OpenAPI schema to a file (used to generate frontend types).

    python scripts/export_openapi.py ../../packages/api-client/openapi.json
"""
import json
import os
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
os.environ.setdefault("SCHEDULER_INTERVAL_SECONDS", "0")
os.environ.setdefault("DATABASE_URL", "sqlite://")   # never connects; only the schema is needed
os.environ.setdefault("JWT_SECRET_KEY", "openapi-export-only-" + "x" * 32)

from kinetic_api.app import create_app  # noqa: E402

target = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "openapi.json")
target.parent.mkdir(parents=True, exist_ok=True)
target.write_text(json.dumps(create_app().openapi(), indent=2) + "\n")
print(f"Wrote {target}")
