import asyncio
import hashlib
import hmac
import ipaddress
import json
import math
import threading
import time
import uuid
from pathlib import Path

from fastapi import FastAPI, Header, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from . import PIPELINE_VERSION, config, explain, github, llm
from .db import open_db
from .jobs import Busy, Jobs, today

PUBLIC_CHECK_SECONDS = 600
MAX_BODY = 4096
MAX_STREAMS = 20
DOWNLOADS = threading.BoundedSemaphore(2)  # each unpacked repo costs memory


def fetch_again(repo: dict, sha: str):
    if not DOWNLOADS.acquire(timeout=20):
        raise github.RepoError("The server is busy. Try again in a moment.")
    try:
        return github.read_archive(github.download(repo["owner"], repo["name"], sha))
    finally:
        DOWNLOADS.release()
SEED = Path(__file__).resolve().parents[1] / "seed"


def network_of(ip: str) -> str:
    """One person usually holds a whole IPv6 /64, so count it as one."""
    try:
        address = ipaddress.ip_address(ip)
    except ValueError:
        return ip
    if address.version == 6:
        return str(ipaddress.ip_network(f"{address}/64", strict=False).network_address)
    return str(address)


def load_examples(db):
    for path in sorted(SEED.glob("*.json")):
        data = json.loads(path.read_text())
        repo = data["repo"]
        db.run("INSERT INTO results VALUES(?,?,?,?,?,?) ON CONFLICT(owner,name,sha,version) DO NOTHING",
               repo["owner"], repo["name"], repo["sha"], data["pipeline_version"], json.dumps(data), time.time())


class SmallBodies:
    """Every request here is tiny; refuse anything else before it is read into memory."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        body, more = b"", True
        while more:
            message = await receive()
            if message["type"] != "http.request":
                return
            body += message.get("body", b"")
            more = message.get("more_body", False)
            if len(body) > MAX_BODY:
                await send({"type": "http.response.start", "status": 413, "headers": [(b"content-type", b"application/json")]})
                return await send({"type": "http.response.body", "body": b'{"detail":"Request too large."}'})
        sent = False

        async def replay():
            nonlocal sent
            if sent:
                return await receive()
            sent = True
            return {"type": "http.request", "body": body, "more_body": False}

        await self.app(scope, replay, send)


class AnalyseRequest(BaseModel):
    url: str = Field(max_length=300)


def create_app(db=None) -> FastAPI:
    db = db or open_db()
    load_examples(db)
    jobs = Jobs(db)
    app = FastAPI(title="knowyourcode", docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(SmallBodies)
    app.add_middleware(CORSMiddleware, allow_origins=config.ALLOWED_ORIGINS, allow_methods=["GET", "POST"], allow_headers=["content-type"], expose_headers=["retry-after"])
    checked: dict[tuple[str, str], float] = {}
    streams = 0

    def client(request: Request) -> str:
        ip = request.client.host if request.client else "?"
        forwarded = [p.strip() for p in request.headers.get("x-forwarded-for", "").split(",") if p.strip()]
        # Only the entries added by our own proxies can be trusted; they are at the end.
        if config.TRUSTED_PROXY_HOPS and len(forwarded) >= config.TRUSTED_PROXY_HOPS:
            ip = forwarded[-config.TRUSTED_PROXY_HOPS]
        return hashlib.sha256(f"{config.IP_SALT}:{network_of(ip)}".encode()).hexdigest()[:16]

    def pace(who: str):
        """One press of any costly button, then a short wait. Kept in the database, so refreshing does not reset it."""
        left = db.cool(who, time.time(), config.COOLDOWN_SECONDS)
        if left:
            seconds = math.ceil(left)
            raise HTTPException(429, f"Please wait {seconds} seconds.", headers={"Retry-After": str(seconds)})

    def spend(request: Request):
        who = client(request)
        pace(who)
        if not db.bump(today(), f"q:{who}", config.PER_IP_QUESTIONS):
            raise HTTPException(429, "You have reached today's free AI limit. Add your own key for more.")

    def budget() -> explain.Budget:
        return explain.Budget(lambda: db.bump(today(), "model", config.DAILY_MODEL_CALLS), 1)

    def delete(owner: str, name: str):
        db.run("DELETE FROM results WHERE lower(owner)=lower(?) AND lower(name)=lower(?)", owner, name)
        prefix = f"{owner}/{name}@".lower()
        db.run("DELETE FROM questions WHERE substr(lower(card_key), 1, ?) = ?", len(prefix), prefix)

    def stored(owner: str, name: str, sha: str) -> str | None:
        rows = db.run("SELECT body FROM results WHERE lower(owner)=lower(?) AND lower(name)=lower(?) AND sha=? AND version=?",
                      owner, name, sha, PIPELINE_VERSION)
        return rows[0][0] if rows else None

    def still_public(owner: str, name: str):
        """A repo made private or deleted takes its results with it."""
        key = (owner.lower(), name.lower())
        if time.time() - checked.get(key, 0) < PUBLIC_CHECK_SECONDS:
            return
        try:
            github.repo_info(owner, name)
        except github.NotPublic:
            delete(owner, name)
            raise HTTPException(404, "That repository is no longer public.")
        except github.RepoError:
            return  # GitHub unreachable or rate limited: serve what we have.
        checked[key] = time.time()

    @app.get("/health")
    def health():
        db.run("SELECT 1")
        return {"ok": True, "ai": llm.available()}

    @app.get("/cooldown")
    def cooldown(request: Request):
        return {"seconds": math.ceil(db.wait(client(request), time.time()))}

    @app.post("/analyses")
    def start(body: AnalyseRequest, request: Request):
        # Each lookup costs GitHub calls, even for repos already analysed.
        if not db.bump(today(), f"look:{client(request)}", config.PER_IP_LOOKUPS):
            raise HTTPException(429, "Too many requests today. Try again tomorrow.")
        try:
            owner, name = github.parse_url(body.url)
            info = github.repo_info(owner, name)
            sha = github.head_sha(info["owner"], info["name"], info["default_branch"])
        except github.NotPublic as error:
            raise HTTPException(404, str(error))
        except github.RepoError as error:
            raise HTTPException(400, str(error))
        if stored(info["owner"], info["name"], sha):
            return {"cached": {"owner": info["owner"], "repo": info["name"], "sha": sha}}
        pace(client(request))
        if not db.bump(today(), f"ip:{client(request)}", config.PER_IP_ANALYSES):
            raise HTTPException(429, f"You can analyse {config.PER_IP_ANALYSES} new repositories a day. Already analysed ones still open.")
        if not db.bump(today(), "analyses", config.DAILY_ANALYSES):
            raise HTTPException(429, "Today's free analyses are used up. Try again tomorrow.")
        try:
            return {"job_id": jobs.submit(info, sha)}
        except Busy:
            raise HTTPException(503, "The server is busy. Try again in a few minutes.")

    def job_or_404(job_id: str) -> dict:
        job = jobs.get(job_id)
        if not job:
            raise HTTPException(404, "No such analysis.")
        return job

    @app.get("/analyses/{job_id}")
    def job(job_id: str):
        return job_or_404(job_id)

    @app.get("/analyses/{job_id}/events")
    async def events(job_id: str):
        job_or_404(job_id)
        if streams >= MAX_STREAMS:
            raise HTTPException(503, "Too many live connections. The page will check again by itself.")

        async def stream():
            nonlocal streams
            streams += 1
            try:
                async for chunk in follow():
                    yield chunk
            finally:
                streams -= 1

        async def follow():
            last = None
            for _ in range(config.JOB_SECONDS * 2):
                job = await asyncio.to_thread(jobs.get, job_id)
                data = json.dumps(job)
                if data != last:
                    yield f"data: {data}\n\n"
                    last = data
                if job["status"] in ("done", "failed"):
                    return
                await asyncio.sleep(1)

        return StreamingResponse(stream(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})

    @app.get("/results/{owner}/{name}/{sha}")
    def result(owner: str, name: str, sha: str):
        body = stored(owner, name, sha)
        if not body:
            raise HTTPException(404, "Not analysed yet.")
        still_public(owner, name)
        return Response(body, media_type="application/json", headers={"X-Robots-Tag": "noindex"})

    @app.get("/results/{owner}/{name}/{sha}/changes")
    def changes(owner: str, name: str, sha: str):
        """Compare with the newest earlier analysis of the same repo. No model involved."""
        body = stored(owner, name, sha)
        if not body:
            raise HTTPException(404, "Not analysed yet.")
        still_public(owner, name)
        new = json.loads(body)
        rows = db.run("SELECT body FROM results WHERE lower(owner)=lower(?) AND lower(name)=lower(?) AND sha<>? AND version=? "
                      "ORDER BY created DESC", owner, name, sha, PIPELINE_VERSION)
        older = next((o for o in (json.loads(r[0]) for r in rows) if o["created_at"] <= new["created_at"]), None)
        if not older:
            return {"previous": None, "changed": [], "added": [], "new_findings": [], "fixed": []}
        before = {c["id"]: c for c in older["cards"]}
        old_ids, new_ids = {f["id"] for f in older["findings"]}, {f["id"] for f in new["findings"]}
        return {
            "previous": {"sha": older["repo"]["sha"], "created_at": older["created_at"]},
            "changed": [c["id"] for c in new["cards"] if c["id"] in before and before[c["id"]]["hash"] != c["hash"]],
            "added": [c["id"] for c in new["cards"] if c["id"] not in before],
            "new_findings": sorted(new_ids - old_ids),
            "fixed": [f["title"] for f in older["findings"] if f["id"] not in new_ids],
        }

    @app.post("/results/{owner}/{name}/{sha}/cards/{card_id}/questions")
    def make_questions(owner: str, name: str, sha: str, card_id: str, request: Request):
        body = stored(owner, name, sha)
        if not body:
            raise HTTPException(404, "Not analysed yet.")
        still_public(owner, name)
        data = json.loads(body)
        card = next((c for c in data["cards"] if c["id"] == card_id), None)
        if not card:
            raise HTTPException(404, "No such card.")
        repo = data["repo"]
        key = f"{repo['owner']}/{repo['name']}@{sha}:{card_id}"
        rows = db.run("SELECT body FROM questions WHERE card_key=?", key)
        if rows:
            return {"questions": json.loads(rows[0][0])}
        if not llm.available():
            raise HTTPException(503, "This server has no free AI key. Add your own key to get questions.")
        spend(request)
        try:
            archive, _ = fetch_again(repo, sha)
            made = explain.questions(card, archive, budget())
        except (github.RepoError, llm.ModelError) as error:
            raise HTTPException(503, str(error))
        made = [{"id": uuid.uuid4().hex, **q} for q in made]
        db.run("INSERT INTO questions VALUES(?,?,?) ON CONFLICT(card_key) DO NOTHING", key, json.dumps(made), time.time())
        return {"questions": made}

    @app.post("/results/{owner}/{name}/{sha}/findings/{finding_id}/prompt")
    def make_prompt(owner: str, name: str, sha: str, finding_id: str, request: Request):
        body = stored(owner, name, sha)
        if not body:
            raise HTTPException(404, "Not analysed yet.")
        still_public(owner, name)
        data = json.loads(body)
        finding = next((f for f in data["findings"] if f["id"] == finding_id), None)
        if not finding:
            raise HTTPException(404, "No such finding.")
        # These never go to a model: their locations are deliberately not stored.
        if finding["type"] in ("secret", "vulnerable_dependency") or not finding["paths"]:
            return {"prompt": finding["copy_prompt"], "source": "template"}
        repo = data["repo"]
        key = f"{repo['owner']}/{repo['name']}@{sha}:{finding_id}"
        rows = db.run("SELECT body FROM questions WHERE card_key=?", key)
        if rows:
            return {"prompt": json.loads(rows[0][0]), "source": "ai"}
        if not llm.available():
            return {"prompt": finding["copy_prompt"], "source": "template"}
        spend(request)
        try:
            archive, _ = fetch_again(repo, sha)
            prompt = explain.fix_prompt([finding], archive, budget())
        except (github.RepoError, llm.ModelError) as error:
            raise HTTPException(503, str(error))
        db.run("INSERT INTO questions VALUES(?,?,?) ON CONFLICT(card_key) DO NOTHING", key, json.dumps(prompt), time.time())
        return {"prompt": prompt, "source": "ai"}

    @app.post("/results/{owner}/{name}/{sha}/prompt")
    def make_full_prompt(owner: str, name: str, sha: str, request: Request):
        body = stored(owner, name, sha)
        if not body:
            raise HTTPException(404, "Not analysed yet.")
        still_public(owner, name)
        data = json.loads(body)
        findings = data["findings"]
        if not findings:
            raise HTTPException(404, "No weak spots were found, so there is nothing to fix.")
        template = "Fix these weaknesses one at a time, keeping behaviour the same and adding tests:\n\n" + "\n\n".join(
            f"{i}. {f['copy_prompt']}" for i, f in enumerate(findings, 1))
        located = [f for f in findings if f["paths"]]
        if not located or not llm.available():
            return {"prompt": template, "source": "template"}
        repo = data["repo"]
        key = f"{repo['owner']}/{repo['name']}@{sha}:all"
        rows = db.run("SELECT body FROM questions WHERE card_key=?", key)
        if rows:
            return {"prompt": json.loads(rows[0][0]), "source": "ai"}
        spend(request)
        try:
            archive, _ = fetch_again(repo, sha)
            prompt = explain.fix_prompt(located[:8], archive, budget())
        except (github.RepoError, llm.ModelError) as error:
            raise HTTPException(503, str(error))
        # Findings the model never sees are appended from the fixed template.
        rest = [f["copy_prompt"] for f in findings if f not in located[:8]]
        if rest:
            prompt += "\n\nAlso:\n\n" + "\n\n".join(rest)
        db.run("INSERT INTO questions VALUES(?,?,?) ON CONFLICT(card_key) DO NOTHING", key, json.dumps(prompt), time.time())
        return {"prompt": prompt, "source": "ai"}

    @app.post("/questions/{question_id}/flag", status_code=204)
    def flag(question_id: str, request: Request):
        if len(question_id) > 64 or not db.bump(today(), f"f:{client(request)}", config.PER_IP_FLAGS):
            raise HTTPException(429, "Too many reports today.")
        db.run("INSERT INTO flags VALUES(?,?)", question_id, time.time())

    @app.delete("/results/{owner}/{name}", status_code=204)
    def remove(owner: str, name: str, x_admin_key: str = Header("")):
        if not config.ADMIN_KEY or not hmac.compare_digest(x_admin_key.encode(), config.ADMIN_KEY.encode()):
            raise HTTPException(403, "Not allowed.")
        delete(owner, name)

    return app
