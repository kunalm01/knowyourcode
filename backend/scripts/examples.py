"""Pre-build example results for the front end: python scripts/examples.py owner/repo ..."""
import datetime
import json
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import PIPELINE_VERSION, github  # noqa: E402
from app.analyze import analyse, shorten  # noqa: E402


def first_sentences(text: str, limit: int = 200) -> str:
    out = ""
    for sentence in re.split(r"(?<=[.!?]) ", text):
        if out and len(out) + len(sentence) + 1 > limit:
            break
        out = f"{out} {sentence}".strip()
    return shorten(out, limit)

OUT = Path(__file__).resolve().parents[2] / "web" / "public" / "examples"
OUT.mkdir(parents=True, exist_ok=True)
SEED = Path(__file__).resolve().parents[1] / "seed"  # the server loads these, so buttons work on examples too
SEED.mkdir(exist_ok=True)
# Start-page blurbs, where a README's first paragraph says little.
BLURBS = {
    "full-stack-fastapi-template": "A template for a full web app: FastAPI and PostgreSQL behind a React front end.",
    "flask": "The Python web framework. See what everything else in it rests on.",
    "axios": "The HTTP client used all over JavaScript. A country with many territories.",
}
index = []
for slug in sys.argv[1:]:
    owner, name = slug.split("/")
    # git, not the REST API, so building examples never runs into GitHub's request limit
    refs = subprocess.run(["git", "ls-remote", "--symref", f"https://github.com/{owner}/{name}", "HEAD"],
                          capture_output=True, text=True, check=True).stdout
    branch = re.search(r"ref: refs/heads/(\S+)\s+HEAD", refs).group(1)
    info = {"owner": owner, "name": name, "default_branch": branch}
    sha = re.search(r"^([0-9a-f]{40})\s+HEAD", refs, re.M).group(1)
    files, secret_files = github.read_archive(github.download(info["owner"], info["name"], sha))
    result = analyse(files, secret_files)
    if name in BLURBS:
        facts = result["summary"]["text"].split(" Mostly ")[-1]
        result["summary"]["text"] = f"{BLURBS[name]} Mostly {facts}"
    result["repo"] = {"owner": info["owner"], "name": info["name"], "sha": sha, "default_branch": info["default_branch"],
                      "url": f"https://github.com/{info['owner']}/{info['name']}"}
    result["created_at"] = datetime.datetime.now(datetime.UTC).isoformat(timespec="seconds")
    result["pipeline_version"] = PIPELINE_VERSION
    result["ai"]["notice"] = "Example built without AI: these notes come from the parser."
    for folder in (OUT, SEED):
        (folder / f"{name}.json").write_text(json.dumps(result, separators=(",", ":")))
    index.append({"owner": info["owner"], "repo": info["name"], "sha": sha, "file": f"{name}.json", "blurb": BLURBS.get(name) or first_sentences(result["summary"]["text"])})
    print(slug, len(result["cards"]), "cards")
(OUT / "index.json").write_text(json.dumps(index, indent=2) + "\n")
