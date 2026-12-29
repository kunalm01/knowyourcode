"""python scripts/analyse.py <github url or local folder> [--json out.json]"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import config, github  # noqa: E402
from app.analyze import analyse  # noqa: E402


def local(folder: str):
    import io
    import tarfile
    root, buf = Path(folder), io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tar:
        for p in root.rglob("*"):
            rel = p.relative_to(root)
            if p.is_file() and not p.is_symlink() and not github.SKIP_DIRS & set(rel.parts):
                tar.add(p, arcname=f"top/{rel.as_posix()}")
    return github.read_archive(buf.getvalue())


if __name__ == "__main__":
    target = sys.argv[1]
    files, secret_files = local(target) if Path(target).is_dir() else (None, 0)
    if files is None:
        owner, name = github.parse_url(target)
        info = github.repo_info(owner, name)
        sha = github.head_sha(info["owner"], info["name"], info["default_branch"])
        files, secret_files = github.read_archive(github.download(info["owner"], info["name"], sha))
    result = analyse(files, secret_files)
    if "--json" in sys.argv:
        Path(sys.argv[sys.argv.index("--json") + 1]).write_text(json.dumps(result))
    print(result["summary"]["text"])
    print("stack:", ", ".join(result["summary"]["stack"]), "| entry:", ", ".join(result["summary"]["entry_points"]))
    for i, c in enumerate(result["cards"], 1):
        print(f"{i:2}. {c['score']:.2f} {c['title']}: {'; '.join(c['reasons'])}")
    print("components:", [c["label"] for c in result["map"]["components"]])
    for f in result["findings"]:
        print("-", f["severity"], f["title"])
    for w in result["walkthroughs"]:
        print("walk:", w["title"], "->", " > ".join(s["label"] for s in w["steps"][1:]))
