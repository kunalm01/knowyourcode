"""Common mistakes spotted in the syntax tree. Rules follow widely published guidance (OWASP, language docs)."""
import re

from .parse import parse_tree, text, walk

# id -> (severity, title, why it matters, fix)
RULES = {
    "swallowed": ("medium", "Errors are silently ignored", "An empty handler hides failures, so bugs look like nothing happened.", "Log the error or handle it; never leave the handler empty"),
    "bare_except": ("low", "Catch-all `except:` blocks", "They also catch Ctrl+C and programming mistakes.", "Catch the specific exception types you expect"),
    "mutable_default": ("medium", "Mutable default arguments", "The same list or dict is reused between calls.", "Default to None and create the value inside the function"),
    "eval": ("high", "Code built from text is executed", "`eval` or `exec` runs whatever reaches it.", "Replace eval/exec with explicit parsing or a lookup table"),
    "shell": ("high", "Shell commands run with shell=True", "Input that reaches the command can run other commands.", "Pass a list of arguments and drop shell=True"),
    "sql": ("high", "SQL built from strings", "Values pasted into SQL allow SQL injection.", "Use parameterised queries"),
    "no_timeout": ("medium", "Web requests without a timeout", "A slow server can hang your program forever.", "Pass a timeout to every request"),
    "tls_off": ("high", "Certificate checking is turned off", "Anyone in between can read or change the traffic.", "Remove verify=False or rejectUnauthorized: false"),
    "unsafe_load": ("high", "Unsafe deserialisation", "Loading untrusted data this way can run code.", "Use yaml.safe_load or a data-only format such as JSON"),
    "raw_html": ("medium", "Raw HTML is inserted into the page", "Text from users can become script (cross-site scripting).", "Render text as text, or sanitise the HTML first"),
    "debug": ("medium", "Debug mode switched on in code", "Debug pages can expose internals in production.", "Read the debug flag from the environment, default off"),
}
_SQL = re.compile(r"(?i)\b(select\s.+\sfrom|insert\s+into|update\s+\w+\s+set|delete\s+from)\b")


def _python(n):
    t = n.type
    if t == "except_clause":
        block = n.named_children[-1] if n.named_children else None
        if block is not None and block.type == "block" and all(c.type in ("pass_statement", "comment") for c in block.named_children):
            yield "swallowed"
        if text(n).split("\n")[0].replace(" ", "") == "except:":
            yield "bare_except"
    elif t in ("default_parameter", "typed_default_parameter"):
        value = n.child_by_field_name("value")
        if value is not None and value.type in ("list", "dictionary", "set"):
            yield "mutable_default"
    elif t == "call":
        fn = text(n.child_by_field_name("function"))
        args = n.child_by_field_name("arguments")
        raw = text(args).replace(" ", "") if args is not None else ""
        if fn in ("eval", "exec"):
            yield "eval"
        if fn.startswith("subprocess.") and "shell=True" in raw:
            yield "shell"
        if re.fullmatch(r"requests\.(get|post|put|patch|delete|head)", fn) and "timeout=" not in raw and "**" not in raw:
            yield "no_timeout"
        if "verify=False" in raw:
            yield "tls_off"
        if fn in ("pickle.load", "pickle.loads") or (fn == "yaml.load" and "SafeLoader" not in raw):
            yield "unsafe_load"
        if fn.endswith((".execute", ".executemany")) and args is not None and args.named_children:
            first = args.named_children[0]
            built = (first.type == "string" and any(c.type == "interpolation" for c in first.named_children)) or first.type == "binary_operator" \
                or (first.type == "call" and ".format" in text(first))
            if built and _SQL.search(text(first)[:500]):
                yield "sql"
        if fn.endswith(".run") and "debug=True" in raw:
            yield "debug"


def _script(n):
    t = n.type
    if t == "catch_clause":
        body = n.child_by_field_name("body")
        if body is not None and not body.named_children:
            yield "swallowed"
    elif t in ("call_expression", "new_expression"):
        fn_node = n.child_by_field_name("function") or n.child_by_field_name("constructor")
        fn = text(fn_node) if fn_node is not None else ""
        args = n.child_by_field_name("arguments")
        if fn in ("eval", "Function"):
            yield "eval"
        if re.search(r"\.(query|execute|\$queryRawUnsafe|\$executeRawUnsafe)$", fn) and args is not None and args.named_children:
            first = args.named_children[0]
            built = first.type == "binary_expression" or (first.type == "template_string" and "${" in text(first))
            if built and _SQL.search(text(first)[:500]):
                yield "sql"
    elif t == "assignment_expression":
        left = n.child_by_field_name("left")
        right = n.child_by_field_name("right")
        if left is not None and text(left).endswith((".innerHTML", ".outerHTML")) and right is not None and right.type != "string":
            yield "raw_html"
    elif t == "jsx_attribute" and text(n).startswith("dangerouslySetInnerHTML"):
        yield "raw_html"
    elif t == "pair" and text(n).replace(" ", "") == "rejectUnauthorized:false":
        yield "tls_off"


def scan(files: dict[str, str], paths: list[str], check=lambda: None) -> dict[str, list[tuple[str, int]]]:
    """rule -> [(path, line)] across the given files."""
    found: dict[str, list[tuple[str, int]]] = {}
    for path in paths:
        check()
        root, language = parse_tree(path, files[path])
        rules = _python if language == "Python" else _script
        for node in walk(root):
            for rule in rules(node):
                found.setdefault(rule, []).append((path, node.start_point[0] + 1))
    return found
