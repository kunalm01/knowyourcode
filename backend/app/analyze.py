"""Facts -> findings, ranking, cards, map and walkthroughs. No model involved."""
import hashlib
import math
import posixpath
import re
from collections import Counter

from . import deps, graph, mistakes, parse
from .secrets import find_secrets, redact_text

TEST_PATH = re.compile(r"(^|/)(tests?|__tests__|e2e|spec)/|(^|/)(test_[^/]+\.py|conftest\.py|[^/]+_test\.py|[^/]+\.(test|spec)\.[tj]sx?)$")
SIDE_PATH = re.compile(r"(^|/)(examples?|demos?|samples?|scripts|docs|benchmarks?|fixtures|tools)/|\.config\.[cm]?[tj]s$|(^|/)(setup|noxfile|bench\w*)\.py$")
SENSITIVE = re.compile(r"(?i)(auth|login|session|token|password|payment|billing|checkout|permission|security|crypto|webhook)")
STACK = {
    "react": "React", "next": "Next.js", "vue": "Vue", "svelte": "Svelte", "express": "Express", "fastify": "Fastify",
    "prisma": "Prisma", "@prisma/client": "Prisma", "typescript": "TypeScript", "vite": "Vite", "fastapi": "FastAPI",
    "flask": "Flask", "django": "Django", "sqlalchemy": "SQLAlchemy", "boto3": "AWS SDK", "click": "Click",
    "typer": "Typer", "torch": "PyTorch", "tensorflow": "TensorFlow", "pandas": "pandas", "streamlit": "Streamlit",
    "pytest": "pytest", "vitest": "Vitest", "jest": "Jest", "playwright": "Playwright", "tailwindcss": "Tailwind CSS",
}


def shorten(text: str, limit: int) -> str:
    return text if len(text) <= limit else text[:limit].rsplit(" ", 1)[0].rstrip(",;:") + "…"


def short_id(prefix: str, key: str) -> str:
    return f"{prefix}_{hashlib.sha1(key.encode()).hexdigest()[:10]}"


def listed(items: list[str], limit: int = 3) -> str:
    shown = ", ".join(items[:limit])
    return shown + (f" and {len(items) - limit} more" if len(items) > limit else "")


def analyse(files: dict[str, str], secret_files: int = 0, churn: dict[str, int] | None = None, check_advisories=True,
            check=lambda: None) -> dict:
    """`check` is called between files and may raise to stop a repo that takes too long."""
    parsed = {}
    for path, source in files.items():
        if parse.language_of(path):
            check()
            parsed[path] = parse.parse_file(path, source)
    edges, names = graph.resolve(files, parsed)
    for path, facts in parsed.items():
        facts["source_lines"] = files[path].split("\n")
    reverse: dict[str, list[str]] = {p: [] for p in parsed}
    for source, targets in edges.items():
        for t in targets:
            reverse[t].append(source)
    tests = {p for p in parsed if TEST_PATH.search(p)}
    tested = {t for p in tests for t in edges[p]}
    models = [{**m, "file": p} for p, f in parsed.items() if p not in tests for m in f["models"]]
    models += [{**m, "file": p} for p, s in files.items() if p.endswith("schema.prisma") for m in parse.prisma_models(s)]
    routes = [{**r, "file": p} for p, f in parsed.items() if p not in tests and not SIDE_PATH.search(p) for r in f["routes"]]
    route_files = Counter(r["file"] for r in routes)
    model_files = {m["file"] for m in models}

    code = [p for p in parsed if p not in tests]
    rank = graph.pagerank({p: [t for t in edges[p] if t not in tests] for p in code})
    top_rank = max(rank.values(), default=1) or 1
    top_complexity = max((parsed[p]["complexity"] for p in code), default=0) or 1
    top_churn = max((churn or {}).values(), default=0)
    scores = dict.fromkeys(parsed, 0.0)
    for p in code:
        role = 1.0 if p in route_files or p in model_files or SENSITIVE.search(p) else 0.0
        parts = [(0.35, rank[p] / top_rank), (0.20, math.sqrt(parsed[p]["complexity"] / top_complexity)),
                 (0.25, role), (0.10, 0.0 if p in tested else 1.0)]
        if top_churn:
            parts.append((0.10, churn.get(p, 0) / top_churn))
        score = sum(w * v for w, v in parts) / sum(w for w, _ in parts)
        if SIDE_PATH.search(p):
            score *= 0.4
        if parsed[p]["lines"] < 15 and not role:
            score *= 0.3
        scores[p] = round(score, 4)

    findings = _findings(parsed, edges, reverse, tests, tested, code, files, secret_files, check_advisories, check)
    cards = _cards(parsed, reverse, edges, scores, tested, route_files, model_files, routes, churn or {}, findings)
    for card in cards:  # lets a later analysis say which cards changed
        card["hash"] = hashlib.sha1("\0".join(files[p] for p in sorted(card["paths"])).encode()).hexdigest()[:12]
    dependency_names, _ = deps.declared(files)
    stack = sorted({STACK[n] for n in dependency_names if n in STACK})
    languages = dict(Counter(f["language"] for f in parsed.values()))
    entry = _entry_points(parsed, reverse, tests, route_files)
    walkthroughs = _walkthroughs(routes, parsed, names, models)
    return {
        "summary": {
            "text": _summary_text(files, languages, stack, entry, len(routes), len(models)), "source": "parser",
            "languages": languages, "stack": stack, "entry_points": entry,
            "files": len(parsed), "lines": sum(f["lines"] for f in parsed.values()),
        },
        "cards": cards,
        # Examples, scripts and docs would crowd the real code off the map.
        "map": _map([p for p in code if not SIDE_PATH.search(p)] if sum(not SIDE_PATH.search(p) for p in code) >= 5 else code,
                    edges, route_files, model_files),
        "files": [{
            "path": p, "language": f["language"], "lines": f["lines"], "score": scores[p], "is_test": p in tests,
            "imports": edges[p], "imported_by": sorted(reverse[p]),
            "symbols": sorted(f["symbols"], key=lambda s: s["line"]),
        } for p, f in sorted(parsed.items())],
        "routes": routes,
        "models": models,
        "walkthroughs": walkthroughs,
        "findings": findings,
        "ai": {"used": False, "model": None, "notice": None},
    }


def _summary_text(files, languages, stack, entry, n_routes, n_models) -> str:
    readme = next((s for p, s in files.items() if p.lower() == "readme.md"), "")[:6000]
    readme = redact_text(readme)
    intro = ""
    for block in re.split(r"\n\s*\n", readme):
        # Headings, lists, quotes, tables and notices are not a description of the project.
        if re.match(r"\s*([-*+>|]\s|\d+\.\s|#)", block) or re.search(r"(?i)sponsor|\[!", block):
            continue
        clean = re.sub(r"<[^>]+>|!\[[^\]]*\]\([^)]*\)|\[!\[.*?\)\]\([^)]*\)|^[#>\-|=*\s]+", "", block, flags=re.M)
        clean = re.sub(r"\[([^\]]*)\](\([^)]*\)|\[[^\]]*\])?", r"\1", clean)  # links keep their words
        clean = " ".join(re.sub(r"[*`_\u2600-\u27bf\U0001f300-\U0001faff\ufe0f]", "", clean).split())
        # Skip badge rows, tables and "Author: ..." lines; we want the sentence that says what it does.
        if len(clean) > 50 and "|" not in clean and not re.match(r"(?i)(submitted|created|written|made|author)\b[^.]{0,20}(by|:)", clean):
            intro = shorten(clean, 300)
            break
    main = max(languages, key=languages.get)
    facts = f"Mostly {main}, {sum(languages.values())} code files"
    if n_routes:
        facts += f", {n_routes} HTTP routes"
    if n_models:
        facts += f", {n_models} data models"
    return (f"{intro} " if intro else "") + facts + "."


def _entry_points(parsed, reverse, tests, route_files) -> list[str]:
    named = re.compile(r"(^|/)(main|__main__|cli|app|index|server|manage)\.(py|[tj]sx?)$|(^|/)app/(page|layout)\.[tj]sx$")
    found = [p for p in parsed if p not in tests and not SIDE_PATH.search(p) and (named.search(p) or p in route_files)]
    return sorted(found, key=lambda p: (not named.search(p), len(reverse[p]), p.count("/"), p))[:6]


def _finding(kind, key, severity, title, detail, fix, paths=(), line=None, count=1) -> dict:
    where = f" in {', '.join(paths[:5])}" if paths else ""
    prompt = f"Task: {fix}{where}\nReason: {title}. Keep behaviour the same, explain your changes, and add or update tests."
    return {"id": short_id("f", f"{kind}:{key}"), "type": kind, "severity": severity, "title": title, "detail": detail,
            "fix": fix, "paths": list(paths), "line": line, "count": count, "copy_prompt": prompt}


def _findings(parsed, edges, reverse, tests, tested, code, files, secret_files, check_advisories, check) -> list[dict]:
    out = []
    in_code = sum(len(find_secrets(files[p])) for p in code if not SIDE_PATH.search(p))
    if in_code or secret_files:
        total = in_code + secret_files
        out.append(_finding("secret", "all", "high", plural(total, "possible secret committed", "possible secrets committed"),
                            "Found possible keys, passwords or secret files. Locations are deliberately not shown, because anyone can open this page.",
                            "Search the repository and its history for keys and passwords, revoke any real ones, and load them from environment variables", count=total))
    if check_advisories:
        n = deps.vulnerable_count(deps.declared(files)[1])
        if n:
            out.append(_finding("vulnerable_dependency", "all", "high", plural(n, "dependency has a known security advisory", "dependencies have known security advisories"),
                                "Checked exact pinned versions against the OSV database.",
                                "Run your package manager's audit (npm audit or pip-audit) and upgrade the affected packages", count=n))
    real = [p for p in code if not SIDE_PATH.search(p)]
    for rule, hits in sorted(mistakes.scan(files, real, check).items()):
        severity, title, detail, fix = mistakes.RULES[rule]
        paths = list(dict.fromkeys(p for p, _ in hits))[:5]
        places = ", ".join(f"{p}:{n}" for p, n in hits[:5])
        out.append(_finding("mistake", rule, severity, title, f"{detail} Found {len(hits)} time(s): {places}{' …' if len(hits) > 5 else ''}.",
                            fix, paths, hits[0][1], len(hits)))
    for group in graph.cycles(edges)[:5]:
        out.append(_finding("cycle", ",".join(group), "medium", f"Circular imports between {len(group)} files",
                            f"{listed([posixpath.basename(p) for p in group])} import each other, so one cannot change or load without the others.",
                            "Break the import cycle by moving the shared code into its own module", group))
    complex_files = sorted((p for p in code if not SIDE_PATH.search(p) and parsed[p]["complexity"] >= 25),
                           key=lambda p: -parsed[p]["complexity"] * (1 + len(reverse[p])))
    for p in complex_files[:5]:
        out.append(_finding("hotspot", p, "medium", f"{posixpath.basename(p)} is hard to change safely",
                            f"{parsed[p]['complexity']} decision points in {parsed[p]['lines']} lines; {len(reverse[p])} file(s) import it.",
                            "Split the most complicated functions into smaller ones with clear names", [p]))
    if not tests:
        out.append(_finding("untested", "none", "high", "No tests were found",
                            "Nothing checks that the code still works after a change.",
                            "Add tests for the entry points and the most imported files"))
    else:
        exposed = sorted((p for p in code if p not in tested and not SIDE_PATH.search(p) and (len(reverse[p]) >= 2 or parsed[p]["routes"] or SENSITIVE.search(p)) and not p.endswith("__init__.py")),
                         key=lambda p: -len(reverse[p]))
        for p in exposed[:5]:
            out.append(_finding("untested", p, "medium", f"No test imports {posixpath.basename(p)}",
                                f"{len(reverse[p])} file(s) depend on it. This is a guess from imports, not a coverage measurement.",
                                "Add tests for the main behaviour", [p]))
    return out


def _doc_line(facts: dict) -> str:
    doc = " ".join(redact_text(facts["doc"]).split())
    return re.split(r"(?<=[.!?])\s", doc)[0][:220] if doc else ""


def plural(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


def _cards(parsed, reverse, edges, scores, tested, route_files, model_files, routes, churn, findings) -> list[dict]:
    candidates = [p for p in parsed if scores[p] > 0 and not (p.endswith("__init__.py") and parsed[p]["lines"] < 30)]
    real = [p for p in candidates if not SIDE_PATH.search(p)]
    candidates = real or candidates  # a small library has few parts; say so rather than pad with build scripts
    ranked = sorted(candidates, key=lambda p: (-scores[p], p))
    solo = set(ranked[:3])
    groups: dict[str, list[str]] = {}
    for p in ranked:
        if p not in solo:
            groups.setdefault(posixpath.dirname(p), []).append(p)
    units = [[p] for p in ranked[:3]]
    for members in groups.values():
        # A large flat folder says little as one card, so its files stand alone.
        units.extend([[p] for p in members] if len(members) > 8 else [members])
    if len(units) < 5:
        units = [[p] for p in ranked]
    units.sort(key=lambda u: (-max(scores[p] for p in u), u[0]))
    cards = []
    for unit in units[:10]:
        main = max(unit, key=lambda p: scores[p])
        folder = posixpath.dirname(main)
        single = len(unit) == 1
        title = posixpath.basename(main) if single else f"{folder or 'Top level'} ({len(unit)} files)"
        used_by = sorted({r for p in unit for r in reverse[p]} - set(unit))
        uses = sorted({t for p in unit for t in edges[p]} - set(unit))
        symbols = sorted((s for p in unit for s in [{**x, "path": p} for x in parsed[p]["symbols"]]),
                         key=lambda s: (s["path"] != main, -(s["end"] - s["line"])))
        public = [s["name"] for s in symbols if not s["name"].startswith("_")]
        unit_routes = [r for r in routes if r["file"] in unit]
        reasons = []
        direct = [r for r in used_by if not TEST_PATH.search(r)]
        if direct:
            reasons.append(f"{len(direct)} source file{'s' * (len(direct) != 1)} import{'s' * (len(direct) == 1)} it")
        if unit_routes:
            reasons.append(f"handles {len(unit_routes)} HTTP route(s)")
        if any(p in model_files for p in unit):
            reasons.append("defines stored data")
        if any(SENSITIVE.search(p) for p in unit):
            reasons.append("its name suggests sign-in, payment or security code")
        complexity = sum(parsed[p]["complexity"] for p in unit)
        if complexity >= 25:
            reasons.append(f"{complexity} decision points")
        if not any(p in tested for p in unit):
            reasons.append("no test imports it")
        if any(churn.get(p) for p in unit):
            reasons.append("changed often recently")
        what = _doc_line(parsed[main]) or (f"Defines {listed(public, 4)}." if public else "Holds setup or configuration code.")
        if unit_routes:
            what += " Serves " + listed([f"{r['method']} {r['path']}" for r in unit_routes]) + "."
        if uses:
            what += " It relies on " + listed([posixpath.basename(p) for p in uses]) + "."
        breaks = (f"{listed([posixpath.basename(p) for p in used_by])} import this directly, so changing its names or behaviour can affect them."
                  if used_by else "Nothing else imports it, so it is probably an entry point or run by a framework. Check how it is started.")
        mine = [f for f in findings if set(f["paths"]) & set(unit)]
        citations = [{"path": s["path"], "start": s["line"], "end": min(s["end"], s["line"] + 39), "note": s["name"], "verified": True}
                     for s in symbols[:3]] or [{"path": main, "start": 1, "end": min(parsed[main]["lines"], 20), "note": "start of file", "verified": True}]
        cards.append({
            "id": short_id("c", main if single else folder + "/"), "title": title, "paths": unit,
            "score": round(max(scores[p] for p in unit), 4), "reasons": reasons or ["central to the project"],
            "what": what, "breaks": breaks, "improve": mine[0]["fix"] + "." if mine else None, "source": "parser",
            "citations": citations, "used_by": used_by, "finding_ids": [f["id"] for f in mine],
            "copy_prompt": mine[0]["copy_prompt"] if mine else None,
        })
    return cards


def _map(code, edges, route_files, model_files) -> dict:
    def top(path, depth):
        parts = path.split("/")[:-1]
        return "/".join(parts[:depth]) or "(root)"

    depth = dict.fromkeys(code, 1)
    for _ in range(4):  # open up a folder that holds most of the code
        big, n = Counter(top(p, depth[p]) for p in code).most_common(1)[0]
        inside = [p for p in code if top(p, depth[p]) == big]
        if n <= 0.6 * len(code) or big == "(root)" or all(top(p, depth[p] + 1) == big for p in inside):
            break
        for p in inside:
            depth[p] += 1
    member = {p: top(p, depth[p]) for p in code}
    sizes = Counter(member.values())
    if len(sizes) > 20:
        keep = {k for k, _ in sizes.most_common(19)}
        member = {p: c if c in keep else "other" for p, c in member.items()}
    components = []
    for label in sorted(set(member.values())):
        paths = sorted(p for p, c in member.items() if c == label)
        role = "routes" if any(p in route_files for p in paths) else "data" if any(p in model_files for p in paths) else "code"
        components.append({"id": short_id("m", label), "label": label, "files": paths, "role": role})
    count = Counter((member[a], member[b]) for a in code for b in edges[a] if b in member and member[a] != member[b])
    return {"components": components,
            "edges": [{"from": short_id("m", a), "to": short_id("m", b), "count": n} for (a, b), n in sorted(count.items())]}


def _walkthroughs(routes, parsed, names, models) -> list[dict]:
    """Follow imported names used inside a handler, up to 5 hops. Matching by name only is marked inferred."""
    model_names = {m["name"]: m for m in models}

    def follow(path, start, stop, seen, depth):
        words = _words(parsed[path].get("source_lines", [])[start - 1:stop])
        steps = []
        for name, target in names[path].items():
            if name not in words or target in seen or depth >= 5:
                continue
            symbol = next((s for s in parsed[target]["symbols"] if s["name"] == name), None)
            inferred = symbol is None
            if symbol is None:  # imported as a module: find which of its symbols is called
                symbol = next((s for s in parsed[target]["symbols"] if re.search(rf"\b{re.escape(name)}\.{re.escape(s['name'])}\b",
                               "\n".join(parsed[path]["source_lines"][start - 1:stop]))), None)
            if symbol is None:
                continue
            seen.add(target)
            steps.append({"label": f"{symbol['name']} in {posixpath.basename(target)}", "path": target, "start": symbol["line"],
                          "end": symbol["end"], "inferred": inferred})
            steps += follow(target, symbol["line"], symbol["end"], seen, depth + 1)
        for name, model in model_names.items():
            if name in words and model["file"] != path and model["file"] not in seen:
                seen.add(model["file"])
                steps.append({"label": f"{name} data model", "path": model["file"], "start": model["line"], "end": model["end"], "inferred": True})
        return steps

    out = []
    for r in routes[:30]:
        steps = [{"label": f"{r['method']} {r['path']} is handled by {r['handler']}", "path": r["file"], "start": r["line"], "end": r["end"], "inferred": False}]
        steps += follow(r["file"], r["line"], r["end"], {r["file"]}, 1)
        out.append({"title": f"{r['method']} {r['path']}", "steps": steps[:8]})
    model_files = {m["file"] for m in models}
    out.sort(key=lambda w: (not any(s["path"] in model_files for s in w["steps"]), -len(w["steps"])))
    return out[:2]


def _words(lines: list[str]) -> set[str]:
    return set(re.findall(r"[A-Za-z_$][\w$]*", "\n".join(lines)))
