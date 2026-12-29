"""One background worker: fetch, parse, rank, explain, store."""
import datetime
import json
import logging
import queue
import threading
import time
import uuid

from . import PIPELINE_VERSION, config, explain, github, llm
from .analyze import analyse
from .parse import language_of

log = logging.getLogger("knowyourcode")
STALE = 60


def today() -> str:
    return datetime.date.today().isoformat()


class Busy(Exception):
    pass


class Jobs:
    def __init__(self, db):
        self.db = db
        self.queue: queue.Queue[str] = queue.Queue(maxsize=config.QUEUE_SIZE)
        self.mine: set[str] = set()
        db.run("UPDATE jobs SET status='failed', error='The server restarted. Please try again.' WHERE status IN ('queued','running')")
        threading.Thread(target=self._work, daemon=True).start()
        threading.Thread(target=self._beat, daemon=True).start()

    def submit(self, info: dict, sha: str) -> str:
        with self.db.lock:
            rows = self.db.run("SELECT id FROM jobs WHERE owner=? AND name=? AND sha=? AND version=? AND status IN ('queued','running')",
                               info["owner"], info["name"], sha, PIPELINE_VERSION)
            if rows and self.get(rows[0][0])["status"] != "failed":
                return rows[0][0]
            if self.queue.full():
                raise Busy
            job = uuid.uuid4().hex
            self.db.run("INSERT INTO jobs VALUES(?,?,?,?,?,?,'queued','queued','{}',NULL,?,?)",
                        job, info["owner"], info["name"], sha, info["default_branch"], PIPELINE_VERSION, time.time(), time.time())
            self.mine.add(job)
            self.queue.put_nowait(job)
            return job

    def get(self, job_id: str) -> dict | None:
        rows = self.db.run("SELECT status, step, counts, error, heartbeat, owner, name, sha FROM jobs WHERE id=?", job_id)
        if not rows:
            return None
        status, step, counts, error, beat, owner, name, sha = rows[0]
        if status in ("queued", "running") and time.time() - beat > STALE:
            status, error = "failed", "This analysis stopped unexpectedly. Please try again."
            self.db.run("UPDATE jobs SET status=?, error=? WHERE id=?", status, error, job_id)
        return {"id": job_id, "status": status, "step": step, "counts": json.loads(counts), "error": error,
                "result": {"owner": owner, "repo": name, "sha": sha} if status == "done" else None}

    def _beat(self):
        while True:
            time.sleep(10)
            for job in list(self.mine):
                try:
                    self.db.run("UPDATE jobs SET heartbeat=? WHERE id=?", time.time(), job)
                except Exception:
                    log.exception("heartbeat failed")

    def _step(self, job: str, step: str, counts: dict):
        self.db.run("UPDATE jobs SET status='running', step=?, counts=?, heartbeat=? WHERE id=?", step, json.dumps(counts), time.time(), job)

    def _work(self):
        while True:
            job = self.queue.get()
            try:
                self._finish(job)
            except Exception:  # e.g. the database is down; the stale check will mark the job
                log.exception("could not record the outcome")
            finally:
                self.mine.discard(job)

    def _finish(self, job: str):
            try:
                self._run(job)
                self.db.run("UPDATE jobs SET status='done', step='done' WHERE id=?", job)
            except github.RepoError as error:
                self.db.run("UPDATE jobs SET status='failed', error=? WHERE id=?", str(error), job)
            except Exception:
                log.exception("analysis failed")
                self.db.run("UPDATE jobs SET status='failed', error='The analysis failed. This repository may use something unsupported.' WHERE id=?", job)

    def _run(self, job: str):
        owner, name, sha, branch = self.db.run("SELECT owner, name, sha, branch FROM jobs WHERE id=?", job)[0]
        started = time.monotonic()

        def check_time():
            if time.monotonic() - started > config.JOB_SECONDS:
                raise github.RepoError("This repository took too long to analyse.")

        self._step(job, "fetch", {})
        files, secret_files = github.read_archive(github.download(owner, name, sha))
        code = sum(1 for path in files if language_of(path))
        self._step(job, "parse", {"files": code})
        try:
            churn = github.churn(owner, name, sha)
        except github.RepoError:
            churn = {}
        result = analyse(files, secret_files, churn, check=check_time)
        check_time()
        self._step(job, "rank", {"files": code, "cards": len(result["cards"])})
        result["repo"] = {"owner": owner, "name": name, "sha": sha, "default_branch": branch, "url": f"https://github.com/{owner}/{name}"}
        result["created_at"] = datetime.datetime.now(datetime.UTC).isoformat(timespec="seconds")
        result["pipeline_version"] = PIPELINE_VERSION
        if llm.available():
            self._step(job, "explain", {"cards": len(result["cards"]), "explained": 0})
            budget = explain.Budget(lambda: self.db.bump(today(), "model", config.DAILY_MODEL_CALLS), config.CALLS_PER_ANALYSIS)
            explain.explain(result, files, budget,
                            lambda n: self._step(job, "explain", {"cards": len(result["cards"]), "explained": n}))
        else:
            result["ai"]["notice"] = "This server has no free AI key, so these notes come from the parser. Add your own key for written explanations."
        self.db.run("""INSERT INTO results VALUES(?,?,?,?,?,?) ON CONFLICT(owner,name,sha,version)
                       DO UPDATE SET body=excluded.body, created=excluded.created""",
                    owner, name, sha, PIPELINE_VERSION, json.dumps(result), time.time())
