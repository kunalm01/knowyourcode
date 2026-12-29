"""Resolve imports to files, then measure the graph."""
import json
import posixpath
import re

_JS_EXT = (".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs")


def _strip_comments(text: str) -> str:
    """One pass, so hostile input cannot make it slow. Keeps strings intact."""
    out, i, n = [], 0, len(text)
    while i < n:
        c = text[i]
        if c == '"':
            j = i + 1
            while j < n and text[j] != '"':
                j += 2 if text[j] == "\\" else 1
            out.append(text[i : j + 1])
            i = j + 1
        elif text.startswith("//", i):
            j = text.find("\n", i)
            i = n if j < 0 else j
        elif text.startswith("/*", i):
            j = text.find("*/", i + 2)
            i = n if j < 0 else j + 2
        else:
            out.append(c)
            i += 1
    return "".join(out)


def _jsonc(text: str) -> dict:
    if len(text) > 50_000:  # the comment stripper is slow on huge hostile files
        return {}
    out = _strip_comments(text)
    try:
        value = json.loads(re.sub(r",(\s*[}\]])", r"\1", out))
    except (ValueError, RecursionError):
        return {}
    return value if isinstance(value, dict) else {}


def ts_aliases(files: dict[str, str]) -> list[tuple[str, str, list[str]]]:
    """(config folder, pattern, targets) from tsconfig/jsconfig, read as data."""
    out = []
    configs = 0
    for path, source in files.items():
        if not re.search(r"(^|/)(tsconfig[\w.-]*|jsconfig)\.json$", path):
            continue
        configs += 1
        if configs > 30:
            break
        options = _jsonc(source).get("compilerOptions")
        if not isinstance(options, dict):
            continue
        folder = posixpath.dirname(path)
        base = posixpath.normpath(posixpath.join(folder, str(options.get("baseUrl", "."))))
        paths = options.get("paths")
        for pattern, targets in (paths.items() if isinstance(paths, dict) else []):
            out.append((folder, pattern, [posixpath.normpath(posixpath.join(base, str(t))) for t in targets]))
        if "baseUrl" in options:
            out.append((folder, "*", [posixpath.normpath(posixpath.join(base, "*"))]))
    return out


def _try_js(base: str, known: set[str]) -> str | None:
    stem = re.sub(r"\.(js|jsx|mjs|cjs)$", "", base)
    for cand in [base, *(base + e for e in _JS_EXT), *(stem + e for e in _JS_EXT), *(f"{base}/index{e}" for e in _JS_EXT)]:
        if cand in known:
            return cand
    return None


def _resolve_js(path: str, module: str, known: set[str], aliases) -> str | None:
    if module.startswith("."):
        return _try_js(posixpath.normpath(posixpath.join(posixpath.dirname(path), module)), known)
    for folder, pattern, targets in sorted(aliases, key=lambda a: (-len(a[0]), -len(a[1]))):
        if folder and not path.startswith(folder + "/"):
            continue
        prefix, star, suffix = pattern.partition("*")
        if (star and module.startswith(prefix) and module.endswith(suffix)) or module == pattern:
            middle = module[len(prefix): len(module) - len(suffix) if suffix else None] if star else ""
            for target in targets:
                found = _try_js(target.replace("*", middle), known)
                if found:
                    return found
    return None


def python_index(known: set[str]) -> dict[str, str]:
    """Dotted module name -> file, including names relative to source roots such as src/ or backend/."""
    index: dict[str, str] = {}
    for path in sorted((p for p in known if p.endswith(".py")), key=lambda p: (p.count("/"), p)):
        parts = path[:-3].split("/")
        if parts[-1] == "__init__":
            parts = parts[:-1]
        for start in range(len(parts)):
            folders = parts[:start]
            # A leading folder may be dropped only while it is not itself a package.
            if any("/".join(folders[: i + 1]) + "/__init__.py" in known for i in range(len(folders))):
                break
            index.setdefault(".".join(parts[start:]), path)
    return index


def _resolve_py(path: str, imp: dict, index: dict[str, str], known: set[str]) -> list[tuple[str, list[str]]]:
    module, names, local = imp["module"], imp["names"], imp["local"]
    if module.startswith("."):
        dots = len(module) - len(module.lstrip("."))
        folder = path.split("/")[:-1]
        folder = folder[: len(folder) - (dots - 1)] if dots > 1 else folder
        base = "/".join(folder + [p for p in module[dots:].split(".") if p])

        def look(*extra):
            stem = "/".join(p for p in (base, *extra) if p)
            return next((c for c in (stem + ".py", stem + "/__init__.py" if stem else "__init__.py") if c in known), None)
    else:
        sibling = posixpath.dirname(path).replace("/", ".")

        def look(*extra):
            dotted = ".".join((module, *extra))
            return index.get(dotted) or (index.get(f"{sibling}.{dotted}") if sibling else None)

    out: list[tuple[str, list[str]]] = []
    if not names:
        found = look()
        return [(found, local)] if found else []
    for name, as_name in zip(names, local):
        found = look(name) or look()
        if found:
            out.append((found, [as_name]))
    if not out and (found := look()):
        out.append((found, local))
    return out


def resolve(files: dict[str, str], parsed: dict[str, dict]) -> tuple[dict[str, list[str]], dict[str, dict[str, str]]]:
    """Return (path -> imported paths, path -> {local name: imported path})."""
    known = set(parsed)
    aliases = ts_aliases(files)
    index = python_index(known)
    edges, names = {}, {}
    for path, facts in parsed.items():
        targets: list[str] = []
        names[path] = {}
        for imp in facts["imports"]:
            if facts["language"] == "Python":
                hits = _resolve_py(path, imp, index, known)
            else:
                found = _resolve_js(path, imp["module"], known, aliases)
                hits = [(found, imp["local"])] if found else []
            for target, local in hits:
                if target != path:
                    targets.append(target)
                    names[path].update({n: target for n in local})
        edges[path] = sorted(set(targets))
    return edges, names


def pagerank(edges: dict[str, list[str]], rounds: int = 40, damping: float = 0.85) -> dict[str, float]:
    n = len(edges) or 1
    rank = dict.fromkeys(edges, 1 / n)
    for _ in range(rounds):
        dangling = sum(rank[p] for p, t in edges.items() if not t)
        nxt = dict.fromkeys(edges, (1 - damping) / n + damping * dangling / n)
        for path, targets in edges.items():
            for t in targets:
                nxt[t] += damping * rank[path] / len(targets)
        rank = nxt
    return rank


def cycles(edges: dict[str, list[str]]) -> list[list[str]]:
    """Strongly connected groups of two or more files (iterative Tarjan)."""
    index: dict[str, int] = {}
    low: dict[str, int] = {}
    on: set[str] = set()
    stack: list[str] = []
    out: list[list[str]] = []
    for start in edges:
        if start in index:
            continue
        work = [(start, iter(edges[start]))]
        index[start] = low[start] = len(index)
        stack.append(start)
        on.add(start)
        while work:
            node, it = work[-1]
            child = next(it, None)
            if child is None:
                work.pop()
                if work:
                    parent = work[-1][0]
                    low[parent] = min(low[parent], low[node])
                if low[node] == index[node]:
                    group = []
                    while True:
                        item = stack.pop()
                        on.discard(item)
                        group.append(item)
                        if item == node:
                            break
                    if len(group) > 1:
                        out.append(sorted(group))
            elif child not in index:
                index[child] = low[child] = len(index)
                stack.append(child)
                on.add(child)
                work.append((child, iter(edges[child])))
            elif child in on:
                low[node] = min(low[node], index[child])
    return out
