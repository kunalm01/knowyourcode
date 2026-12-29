"""Dependencies from manifests (read as data) and known advisories from OSV."""
import json
import re
import tomllib

import httpx


def declared(files: dict[str, str]) -> tuple[set[str], list[tuple[str, str, str]]]:
    """Return (dependency names, [(ecosystem, name, exact version)])."""
    names: set[str] = set()
    pinned: set[tuple[str, str, str]] = set()
    direct_js: set[str] = set()
    for path, source in files.items():
        base = path.rsplit("/", 1)[-1]
        try:
            if base == "package.json":
                data = json.loads(source)
                for key in ("dependencies", "devDependencies"):
                    direct_js.update(data.get(key) or {})
            elif base == "pyproject.toml":
                project = tomllib.loads(source).get("project", {})
                for item in project.get("dependencies", []):
                    _python_requirement(item, names, pinned)
            elif re.match(r"requirements[\w.-]*\.txt$", base):
                for item in source.splitlines():
                    _python_requirement(item, names, pinned)
        except (ValueError, TypeError, AttributeError, RecursionError):
            continue
    names |= direct_js
    for path, source in files.items():
        if path.endswith("package-lock.json"):
            try:
                packages = json.loads(source).get("packages", {})
                for key, value in packages.items():
                    name = key.removeprefix("node_modules/")
                    if name in direct_js and value.get("version"):
                        pinned.add(("npm", name, value["version"]))
            except (ValueError, TypeError, AttributeError, RecursionError):
                continue
    return names, sorted(pinned)[:200]


def _python_requirement(item: str, names: set, pinned: set) -> None:
    m = re.match(r"\s*([A-Za-z0-9][A-Za-z0-9._-]*)(\[[^\]]*\])?\s*(==\s*([0-9][\w.]*))?", item)
    if m:
        name = m.group(1).lower()
        names.add(name)
        if m.group(4):
            pinned.add(("PyPI", name, m.group(4)))


def vulnerable_count(pinned: list[tuple[str, str, str]]) -> int | None:
    """Number of pinned packages with a known advisory; None if OSV could not be asked."""
    if not pinned:
        return 0
    queries = [{"package": {"ecosystem": e, "name": n}, "version": v} for e, n, v in pinned]
    try:
        r = httpx.post("https://api.osv.dev/v1/querybatch", json={"queries": queries}, timeout=20)
        r.raise_for_status()
        return sum(1 for item in r.json().get("results", []) if item.get("vulns"))
    except (httpx.HTTPError, ValueError):
        return None
