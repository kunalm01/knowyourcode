"""SQLite for local use, Postgres when DATABASE_URL points to one."""
import sqlite3
import threading

from . import config

SCHEMA = [
    """CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, owner TEXT, name TEXT, sha TEXT, branch TEXT, version INTEGER,
       status TEXT, step TEXT, counts TEXT, error TEXT, heartbeat DOUBLE PRECISION, created DOUBLE PRECISION)""",
    """CREATE TABLE IF NOT EXISTS results(owner TEXT, name TEXT, sha TEXT, version INTEGER, body TEXT, created DOUBLE PRECISION,
       PRIMARY KEY(owner, name, sha, version))""",
    "CREATE TABLE IF NOT EXISTS questions(card_key TEXT PRIMARY KEY, body TEXT, created DOUBLE PRECISION)",
    "CREATE TABLE IF NOT EXISTS flags(question_id TEXT, created DOUBLE PRECISION)",
    "CREATE TABLE IF NOT EXISTS cooldown(key TEXT PRIMARY KEY, until DOUBLE PRECISION)",
    "CREATE TABLE IF NOT EXISTS usage(day TEXT, key TEXT, n INTEGER, PRIMARY KEY(day, key))",
]


class DB:
    def __init__(self, url: str):
        self.url = url
        self.pg = url.startswith(("postgres://", "postgresql://"))
        self.lock = threading.RLock()
        self.conn = None
        with self.lock:
            for statement in SCHEMA:
                self.run(statement)

    def _connect(self):
        if self.pg:
            import psycopg
            # No prepared statements: hosted Postgres usually sits behind a connection pooler.
            return psycopg.connect(self.url, autocommit=True, prepare_threshold=None)
        conn = sqlite3.connect(self.url.removeprefix("sqlite:///") or ":memory:", check_same_thread=False, isolation_level=None)
        conn.execute("PRAGMA journal_mode=WAL")
        return conn

    def run(self, sql: str, *args) -> list[tuple]:
        if self.pg:
            sql = sql.replace("?", "%s")
        with self.lock:
            for attempt in (1, 2):
                try:
                    if self.conn is None:
                        self.conn = self._connect()
                    cursor = self.conn.cursor()
                    cursor.execute(sql, args)
                    return cursor.fetchall() if cursor.description else []
                except Exception:
                    # Free Postgres suspends idle connections; reconnect once.
                    if not self.pg or attempt == 2:
                        raise
                    self.conn = None
        return []

    def wait(self, key: str, now: float) -> float:
        rows = self.run("SELECT until FROM cooldown WHERE key=?", key)
        return max(0.0, rows[0][0] - now) if rows else 0.0

    def cool(self, key: str, now: float, seconds: int) -> float:
        """Start a cooldown; return the time left if one is already running (and leave it unchanged)."""
        with self.lock:
            left = self.wait(key, now)
            if not left and seconds:
                self.run("INSERT INTO cooldown VALUES(?,?) ON CONFLICT(key) DO UPDATE SET until=excluded.until", key, now + seconds)
            return left

    def bump(self, day: str, key: str, limit: int, amount: int = 1) -> bool:
        """Count usage; False (and nothing added) if it would pass the limit."""
        with self.lock:
            rows = self.run("SELECT n FROM usage WHERE day=? AND key=?", day, key)
            current = rows[0][0] if rows else 0
            if current + amount > limit:
                return False
            self.run("INSERT INTO usage(day,key,n) VALUES(?,?,?) ON CONFLICT(day,key) DO UPDATE SET n = usage.n + ?", day, key, amount, amount)
            return True


def open_db() -> DB:
    return DB(config.DATABASE_URL)
