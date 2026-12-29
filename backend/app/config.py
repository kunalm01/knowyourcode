import os

MB = 1024 * 1024
MAX_DOWNLOAD = 25 * MB
MAX_EXTRACTED = 100 * MB
MAX_SOURCE_FILES = 500
MAX_KEPT = 30 * MB
MAX_FILE = 200 * 1024
MAX_LOCKFILE = 5 * MB
JOB_SECONDS = 300
QUEUE_SIZE = 10
PER_IP_ANALYSES = 3
PER_IP_LOOKUPS = 60
DAILY_ANALYSES = 25
PER_IP_QUESTIONS = 10
PER_IP_FLAGS = 20
COOLDOWN_SECONDS = int(os.getenv("COOLDOWN_SECONDS", "10"))
CALLS_PER_ANALYSIS = 15

GITHUB_TOKEN = os.getenv("GITHUB_TOKEN", "")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-flash-lite-latest")
DAILY_MODEL_CALLS = int(os.getenv("DAILY_MODEL_CALLS", "400"))
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///knowyourcode.db")
ALLOWED_ORIGINS = [o for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173").split(",") if o]
ADMIN_KEY = os.getenv("ADMIN_KEY", "")
IP_SALT = os.getenv("IP_SALT", "local")
TRUSTED_PROXY_HOPS = int(os.getenv("TRUSTED_PROXY_HOPS", "0"))
