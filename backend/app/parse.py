"""Turn source text into facts with tree-sitter. Repo code is only read, never run."""
import re

import tree_sitter_javascript
import tree_sitter_python
import tree_sitter_typescript
from tree_sitter import Language, Parser

_LANGS = {
    ".py": ("Python", Language(tree_sitter_python.language())),
    ".ts": ("TypeScript", Language(tree_sitter_typescript.language_typescript())),
    ".tsx": ("TypeScript", Language(tree_sitter_typescript.language_tsx())),
    **{e: ("JavaScript", Language(tree_sitter_javascript.language())) for e in (".js", ".jsx", ".mjs", ".cjs")},
}
HTTP = {"get", "post", "put", "delete", "patch"}
BRANCHES = {
    "if_statement", "elif_clause", "for_statement", "for_in_statement", "while_statement", "except_clause",
    "catch_clause", "case_clause", "switch_case", "conditional_expression", "ternary_expression", "boolean_operator",
}


def walk(node):
    stack = [node]
    while stack:
        n = stack.pop()
        yield n
        stack.extend(reversed(n.named_children))


def text(node) -> str:
    return node.text.decode("utf-8", errors="replace")


def line(node) -> int:
    return node.start_point[0] + 1


def end(node) -> int:
    return node.end_point[0] + 1


def string_value(node) -> str | None:
    if node is None or node.type not in ("string", "template_string"):
        return None
    raw = text(node)
    if "${" in raw:
        return None
    return raw.lstrip("rbfuRBFU").strip("\"'`")


def language_of(path: str) -> str | None:
    for ext, (name, _) in _LANGS.items():
        if path.endswith(ext):
            return name
    return None


def parse_tree(path: str, source: str):
    name, lang = _LANGS["." + path.rsplit(".", 1)[-1]]
    return Parser(lang).parse(source.encode("utf-8", errors="replace")).root_node, name


def parse_file(path: str, source: str) -> dict:
    root, name = parse_tree(path, source)
    facts = {
        "language": name, "lines": source.count("\n") + 1, "symbols": [], "imports": [], "routes": [], "models": [],
        "complexity": sum(1 for n in walk(root) if n.type in BRANCHES), "doc": "",
    }
    (_python if name == "Python" else _script)(path, root, facts)
    return facts


# ---------- Python ----------

def _python(path: str, root, facts: dict) -> None:
    first = root.named_children[0] if root.named_children else None
    if first is not None and first.type == "expression_statement" and first.named_children and first.named_children[0].type == "string":
        facts["doc"] = text(first.named_children[0]).strip("\"' \n")[:400]
    prefixes = _router_prefixes(root)
    for n in walk(root):
        if n.type == "import_statement":
            for c in n.named_children:
                target = c.child_by_field_name("name") if c.type == "aliased_import" else c
                alias = c.child_by_field_name("alias") if c.type == "aliased_import" else None
                module = text(target)
                facts["imports"].append({"module": module, "names": [], "local": [text(alias) if alias else module.split(".")[0]]})
        elif n.type == "import_from_statement":
            module = n.child_by_field_name("module_name")
            names, local = [], []
            for c in n.children_by_field_name("name"):
                if c.type == "aliased_import":
                    names.append(text(c.child_by_field_name("name")))
                    local.append(text(c.child_by_field_name("alias")))
                else:
                    names.append(text(c))
                    local.append(text(c))
            facts["imports"].append({"module": text(module), "names": names, "local": local})
        elif n.type in ("function_definition", "class_definition"):
            outer = n.parent if n.parent is not None and n.parent.type == "decorated_definition" else n
            symbol = {
                "name": text(n.child_by_field_name("name")), "line": line(outer), "end": end(n),
                "kind": "class" if n.type == "class_definition" else "function",
            }
            facts["symbols"].append(symbol)
            if outer is not n:
                _python_route(outer, symbol, facts, prefixes)
            if n.type == "class_definition":
                _python_model(n, symbol, facts)


def _router_prefixes(root) -> dict[str, str]:
    """{"router": "/items"} from `router = APIRouter(prefix="/items")` or a Flask Blueprint."""
    out = {}
    for n in walk(root):
        if n.type != "assignment":
            continue
        left, right = n.child_by_field_name("left"), n.child_by_field_name("right")
        if left is None or right is None or right.type != "call":
            continue
        args = right.child_by_field_name("arguments")
        for a in args.named_children if args is not None else []:
            if a.type == "keyword_argument" and text(a.child_by_field_name("name")) in ("prefix", "url_prefix"):
                value = string_value(a.child_by_field_name("value"))
                if value:
                    out[text(left)] = value.rstrip("/")
    return out


def _python_route(outer, symbol: dict, facts: dict, prefixes: dict[str, str]) -> None:
    for d in outer.named_children:
        if d.type != "decorator" or not d.named_children or d.named_children[0].type != "call":
            continue
        call = d.named_children[0]
        fn = call.child_by_field_name("function")
        if fn.type != "attribute":
            continue
        verb = text(fn.child_by_field_name("attribute"))
        args = call.child_by_field_name("arguments").named_children
        route = string_value(args[0]) if args else None
        if route is None or (verb not in HTTP and verb not in ("route", "websocket")):
            continue
        method = verb.upper()
        if verb == "route":
            methods = re.findall(r"methods\s*=\s*\[\s*[\"'](\w+)", text(call))
            method = methods[0].upper() if methods else "GET"
        route = prefixes.get(text(fn.child_by_field_name("object")), "") + route or "/"
        facts["routes"].append({
            "method": method, "path": route, "line": symbol["line"], "end": symbol["end"],
            "handler": symbol["name"], "framework": "FastAPI/Flask",
        })


def _python_model(node, symbol: dict, facts: dict) -> None:
    bases = node.child_by_field_name("superclasses")
    base_text = text(bases) if bases else ""
    body = text(node.child_by_field_name("body"))
    orm = None
    if "__tablename__" in body or re.search(r"\b(Base|DeclarativeBase|db\.Model)\b", base_text):
        orm = "SQLAlchemy"
    elif "table=True" in base_text.replace(" ", ""):
        orm = "SQLModel"
    elif re.search(r"\bmodels\.Model\b", base_text):
        orm = "Django"
    if orm and symbol["name"] != "Base":
        facts["models"].append({"name": symbol["name"], "line": symbol["line"], "end": symbol["end"], "orm": orm})


# ---------- TypeScript / JavaScript ----------

def _script(path: str, root, facts: dict) -> None:
    first = root.named_children[0] if root.named_children else None
    if first is not None and first.type == "comment":
        facts["doc"] = re.sub(r"^\s*(//|/\*+|\*/?)\s?", "", text(first), flags=re.M).replace("*/", "").strip()[:400]
    next_route = re.search(r"(?:^|/)app/(.*?)/?route\.[tj]sx?$", path)
    pages_api = re.search(r"(?:^|/)pages/(api/.+)\.[tj]sx?$", path)
    for n in walk(root):
        t = n.type
        if t in ("import_statement", "export_statement") and n.child_by_field_name("source") is not None:
            clause = text(n).split(" from ")[0] if " from " in text(n) else ""
            local = [w for w in re.findall(r"[A-Za-z_$][\w$]*", clause) if w not in ("import", "export", "type", "as")]
            facts["imports"].append({"module": string_value(n.child_by_field_name("source")) or "", "names": [], "local": local})
        elif t == "call_expression":
            _script_call(n, facts)
        elif t in ("function_declaration", "class_declaration", "method_definition"):
            name = n.child_by_field_name("name")
            if name is not None:
                facts["symbols"].append({"name": text(name), "line": line(n), "end": end(n), "kind": "class" if t == "class_declaration" else "function"})
        elif t == "variable_declarator":
            value = n.child_by_field_name("value")
            if value is not None and value.type in ("arrow_function", "function_expression"):
                facts["symbols"].append({"name": text(n.child_by_field_name("name")), "line": line(n), "end": end(n), "kind": "function"})
    if next_route:
        route = "/" + "/".join(p for p in next_route.group(1).split("/") if p and not p.startswith("("))
        for s in facts["symbols"]:
            if s["name"].lower() in HTTP:
                facts["routes"].append({"method": s["name"].upper(), "path": route, "line": s["line"], "end": s["end"], "handler": s["name"], "framework": "Next.js"})
    if pages_api and facts["symbols"]:
        s = facts["symbols"][0]
        facts["routes"].append({"method": "ANY", "path": "/" + re.sub(r"/index$", "", pages_api.group(1)), "line": s["line"], "end": s["end"], "handler": s["name"], "framework": "Next.js"})


def _script_call(n, facts: dict) -> None:
    fn, args_node = n.child_by_field_name("function"), n.child_by_field_name("arguments")
    if fn is None or args_node is None or args_node.type != "arguments":
        return
    args = args_node.named_children
    if fn.type in ("identifier", "import") and text(fn) in ("require", "import") and args:
        module = string_value(args[0])
        if module:
            holder = n.parent.child_by_field_name("name") if n.parent is not None and n.parent.type == "variable_declarator" else None
            local = re.findall(r"[A-Za-z_$][\w$]*", text(holder)) if holder is not None else []
            facts["imports"].append({"module": module, "names": [], "local": local})
        return
    if fn.type != "member_expression" or len(args) < 2:
        return
    verb = text(fn.child_by_field_name("property"))
    obj = text(fn.child_by_field_name("object"))
    route = string_value(args[0])
    if verb in HTTP and route and route.startswith("/") and re.search(r"(?i)(app|router|server|api|route)s?$", obj):
        facts["routes"].append({"method": verb.upper(), "path": route, "line": line(n), "end": end(n), "handler": text(args[-1])[:60].split("\n")[0], "framework": "Express"})


def prisma_models(source: str) -> list[dict]:
    out, current = [], None
    for i, raw in enumerate(source.splitlines(), 1):
        m = re.match(r"\s*model\s+(\w+)\s*\{", raw)
        if m:
            current = {"name": m.group(1), "line": i, "end": i, "orm": "Prisma"}
        elif current and raw.strip() == "}":
            current["end"] = i
            out.append(current)
            current = None
    return out
