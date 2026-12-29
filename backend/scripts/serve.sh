#!/bin/sh
cd "$(dirname "$0")/.." && exec uv run uvicorn --factory app.main:create_app --host "${HOST:-127.0.0.1}" --port "${PORT:-8000}"
