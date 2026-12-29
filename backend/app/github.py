"""Read a public repository from GitHub into memory. Nothing is written to disk or executed."""
import io
import re
import tarfile
import time

import httpx

from . import config
from .secrets import ENV_TEMPLATE, SECRET_FILE

URL_RE = re.compile(r"^(?:https?://)?(?:www\.)?github\.com/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))/([A-Za-z0-9._-]{1,100}?)(?:\.git)?/?$")
SOURCE_EXT = (".py", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs")
SKIP_DIRS = {"node_modules", "dist", "build", "vendor", ".venv", "venv", ".next", "__pycache__", "coverage", ".git", "site-packages"}
MANIFEST = re.compile(r"(^|/)(package\.json|tsconfig[\w.-]*\.json|jsconfig\.json|pyproject\.toml|requirements[\w.-]*\.txt|schema\.prisma|README\.md)$")
LOCKFILE = re.compile(r"(^|/)package-lock\.json$")


class RepoError(Exception):
    pass


class NotPublic(RepoError):
    pass


def parse_url(url: str) -> tuple[str, str]:
    m = URL_RE.match(url.strip())
    if not m or m.group(2) in (".", ".."):
        raise RepoError("Enter a public GitHub repository link, like https://github.com/owner/repo")
    return m.group(1), m.group(2)


def _api(path: str, **params):
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "knowyourcode"}
    if config.GITHUB_TOKEN:
        headers["Authorization"] = f"Bearer {config.GITHUB_TOKEN}"
    try:
        r = httpx.get(f"https://api.github.com{path}", headers=headers, params=params, timeout=20)
    except httpx.HTTPError:
        raise RepoError("GitHub could not be reached. Try again shortly.")
    if r.status_code == 404:
        raise NotPublic("That repository does not exist or is private. Only public repositories are supported.")
    if r.status_code in (403, 429):
        raise RepoError("GitHub's request limit was reached. Try again in a while.")
    if r.status_code != 200:
        raise RepoError(f"GitHub returned an error ({r.status_code}).")
    return r.json()


def repo_info(owner: str, name: str) -> dict:
    info = _api(f"/repos/{owner}/{name}")
    if info.get("private"):
        raise NotPublic("Only public repositories are supported.")
    return {"owner": info["owner"]["login"], "name": info["name"], "default_branch": info["default_branch"]}


def head_sha(owner: str, name: str, branch: str) -> str:
    return _api(f"/repos/{owner}/{name}/commits/{branch}")["sha"]


def churn(owner: str, name: str, sha: str) -> dict[str, int]:
    """Commits per file over the last 30, only for repos with 50+ commits. Needs a token."""
    if not config.GITHUB_TOKEN:
        return {}
    commits = _api(f"/repos/{owner}/{name}/commits", sha=sha, per_page=50)
    if len(commits) < 50:
        return {}
    counts: dict[str, int] = {}
    for c in commits[:30]:
        for f in _api(f"/repos/{owner}/{name}/commits/{c['sha']}").get("files", []):
            counts[f["filename"]] = counts.get(f["filename"], 0) + 1
    return counts


def download(owner: str, name: str, sha: str) -> bytes:
    url = f"https://codeload.github.com/{owner}/{name}/tar.gz/{sha}"
    buf, started = io.BytesIO(), time.monotonic()
    try:
        with httpx.stream("GET", url, timeout=30, follow_redirects=False) as r:
            if r.status_code != 200:
                raise RepoError("Could not download the repository.")
            for chunk in r.iter_bytes():
                buf.write(chunk)
                if buf.tell() > config.MAX_DOWNLOAD:
                    raise RepoError("This repository is over the 25 MB limit.")
                if time.monotonic() - started > 120:
                    raise RepoError("Downloading took too long.")
    except httpx.HTTPError:
        raise RepoError("Could not download the repository.")
    return buf.getvalue()


def safe_name(member_name: str) -> str | None:
    """Path inside the repo, without the archive's top folder; None if unsafe."""
    if member_name.startswith("/") or "\\" in member_name or not member_name.isprintable():
        return None
    # Paths end up in prompts people paste into coding agents, so no spaces or shell characters.
    if re.search(r"""[\s"'`;|&<>]""", member_name.split("/", 1)[-1]):
        return None
    parts = member_name.split("/")[1:]
    if not parts or any(p in ("", ".", "..") for p in parts):
        return None
    return "/".join(parts)


def read_archive(data: bytes) -> tuple[dict[str, str], int]:
    """Return ({path: text}, number of committed secret files). Links and oversized files are skipped."""
    files: dict[str, str] = {}
    secret_files = sources = total = kept = 0
    with tarfile.open(fileobj=io.BytesIO(data), mode="r|gz") as tar:
        for member in tar:
            total += max(member.size, 0)
            if total > config.MAX_EXTRACTED:
                raise RepoError("This repository is too large to analyse.")
            path = safe_name(member.name) if member.isfile() else None
            if path is None or SKIP_DIRS & set(path.split("/")[:-1]):
                continue
            if SECRET_FILE.search(path):
                secret_files += not ENV_TEMPLATE.search(path)
                continue
            is_source = path.endswith(SOURCE_EXT) and not path.endswith((".d.ts", ".min.js"))
            lock = bool(LOCKFILE.search(path))
            if not (is_source or lock or MANIFEST.search(path)):
                continue
            if member.size > (config.MAX_LOCKFILE if lock else config.MAX_FILE):
                continue
            kept += member.size
            if kept > config.MAX_KEPT:
                raise RepoError("This repository is too large to analyse.")
            text = tar.extractfile(member).read().decode("utf-8", errors="replace")
            if is_source:
                sources += 1
                if sources > config.MAX_SOURCE_FILES:
                    raise RepoError(f"This repository has more than {config.MAX_SOURCE_FILES} source files.")
            files[path] = text
    if not sources:
        raise RepoError("No Python, TypeScript or JavaScript files were found.")
    return files, secret_files
