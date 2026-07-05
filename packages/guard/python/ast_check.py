"""Stage-1 AST guard for AI-generated Python tests. SPEC §6.2 ①.

Reads test source on stdin, emits a JSON verdict on stdout:
  {"ok": bool, "errors": [str, ...]}

Checks:
  - parses (no syntax errors)
  - imports only the sandbox whitelist
  - no dangerous calls (os.system / subprocess / eval / exec / open / socket / ctypes ...)
  - contains at least one assert or raise (the test must verify something)
"""
import ast
import json
import sys

# SPEC §6.1 — Python sandbox whitelist (stdlib + requests + pytest + numpy + scipy + deps).
ALLOWED_ROOTS = {
    "requests", "pytest", "numpy", "scipy", "urllib3", "charset_normalizer",
    "playwright",  # FE tests (Playwright Python)
    "json", "os", "sys", "datetime", "time", "re", "math", "typing",
    "collections", "itertools", "functools", "decimal", "uuid", "base64",
    "hashlib", "hmac", "random", "statistics", "fractions", "decimal",
    "email", "csv", "io", "textwrap", "string", "copy", "operator",
}

# Module roots whose import is always forbidden (project source / heavy 3rd-party).
FORBIDDEN_ROOTS = {
    "torch", "pandas", "django", "flask", "fastapi", "tensorflow", "sklearn",
    "transformers", "selenium", "shutil", "pathlib",
}

# Dangerous call attribute paths. We match the full dotted path of the call's func.
DANGEROUS_ATTR = {
    "os.system", "os.popen", "os.execv", "os.execve", "os.spawnl", "os.spawnv",
    "subprocess.run", "subprocess.Popen", "subprocess.call", "subprocess.check_call",
    "subprocess.check_output", "subprocess.getoutput", "subprocess.getstatusoutput",
    "socket.socket", "ctypes.CDLL", "ctypes.cdll",
    "shutil.rmtree", "pathlib.Path",
    "webbrowser.open", "http.client.HTTPConnection",
}
DANGEROUS_BUILTIN = {"eval", "exec", "compile", "__import__", "open", "globals", "locals"}


def check(code: str) -> dict:
    errors: list[str] = []
    try:
        tree = ast.parse(code)
    except SyntaxError as e:
        return {"ok": False, "errors": [f"syntax error: {e.msg} (line {e.lineno})"]}

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".")[0]
                _check_root(root, alias.name, errors)
        elif isinstance(node, ast.ImportFrom):
            module = node.module or ""
            root = module.split(".")[0]
            _check_root(root, module, errors)
        elif isinstance(node, ast.Call):
            func = node.func
            if isinstance(func, ast.Attribute):
                try:
                    attr = ast.unparse(func)
                except Exception:
                    attr = ""
                if attr in DANGEROUS_ATTR:
                    errors.append(f"dangerous call: {attr}")
            elif isinstance(func, ast.Name) and func.id in DANGEROUS_BUILTIN:
                errors.append(f"dangerous call: {func.id}()")

    has_assertion = any(
        isinstance(n, (ast.Assert, ast.Raise)) for n in ast.walk(tree)
    )
    if not has_assertion:
        errors.append("no assert/raise: test must verify something")

    # JSON-ism: bare true/false/null names crash Python at runtime (NameError).
    for node in ast.walk(tree):
        if isinstance(node, ast.Name) and node.id in {"true", "false", "null"}:
            errors.append(
                f"JSON-ism: '{node.id}' is not valid Python (use True/False/None)"
            )

    return {"ok": len(errors) == 0, "errors": errors}


def _check_root(root: str, full: str, errors: list[str]) -> None:
    if root in FORBIDDEN_ROOTS:
        errors.append(f"forbidden import: {full}")
    elif root not in ALLOWED_ROOTS:
        errors.append(f"non-whitelisted import: {full} (root '{root}' not in sandbox)")


if __name__ == "__main__":
    src = sys.stdin.read()
    print(json.dumps(check(src)))
