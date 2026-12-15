"""Publica els indicadors del runner al resum de GitHub Actions."""
import os
import re
import sys
import json
from datetime import datetime, timezone
from pathlib import Path


def print_coverage(path: Path) -> None:
    if not path.is_file():
        print("\nCobertura no disponible en aquesta execució.")
        return
    totals = json.loads(path.read_text(encoding="utf-8"))["total"]
    metrics = [
        (label, totals[key]["covered"], totals[key]["total"])
        for key, label in (("lines", "Línies"), ("branches", "Branques"),
                           ("functions", "Funcions"), ("statements", "Sentències"))
    ]
    print("\n| Cobertura | Cobertes / total | Percentatge |\n|---|---:|---:|")
    for label, covered, total in metrics:
        percent = f"{100 * covered / total:.2f} %".replace(".", ",") if total else "—"
        print(f"| {label} | {covered} / {total} | {percent} |")
    print("\nInforme complet a l’artefacte `frontend-unit-coverage` d’aquesta execució.")


def parse_duration(text: str) -> float | None:
    """Converteix formes com «850ms», «12.34s», «1m 2s» o «1h 2m 3s» a segons."""
    units = {"ms": 0.001, "s": 1, "m": 60, "h": 3600}
    parts = re.findall(r"(\d+(?:\.\d+)?)(ms|h|m|s)", text)
    if not parts:
        return None
    return round(sum(float(value) * units[unit] for value, unit in parts), 3)


def env_int(name: str) -> int | None:
    value = os.environ.get(name, "")
    return int(value) if value.isdigit() else None


def metrics_coverage(path: Path) -> dict | None:
    try:
        totals = json.loads(path.read_text(encoding="utf-8"))["total"]
        return {key: {"covered": int(totals[key]["covered"]), "total": int(totals[key]["total"])}
                for key in ("lines", "branches", "functions", "statements")}
    except (OSError, ValueError, KeyError, TypeError):
        return None


def write_metrics(metrics_file: str, suite: str, filename: str, coverage_path: list[str]) -> None:
    """Escriu el JSON estructurat (contracte `schema` 1) que consumeix la pàgina de mètriques."""
    outcome = os.environ["TEST_OUTCOME"]
    path = Path(filename)
    log = path.read_text(encoding="utf-8", errors="replace") if path.exists() else ""
    log = re.sub(r"(?:\x1b|\^\[)\[[0-9;]*m", "", log)
    results = re.search(r"^\s*Tests\s+([^\n]+)", log, re.M)
    counts = {kind: int(count) for count, kind in
              re.findall(r"(\d+) (passed|failed|skipped|todo)\b", results[1])} if results else {}
    tests = {key: None for key in ("total", "passed", "failed", "errors", "skipped", "todo")}
    if counts:
        tests.update({kind: counts.get(kind, 0) for kind in ("passed", "failed", "skipped", "todo")})
        tests["total"] = sum(counts.values())
        errors = re.search(r"^\s*Errors\s+(\d+) errors?", log, re.M)
        tests["errors"] = int(errors[1]) if errors else 0
    duration = re.search(r"^\s*Duration\s+([\d.hms ]+)", log, re.M)
    server, repository, run_id = (os.environ.get(name) for name in
                                  ("GITHUB_SERVER_URL", "GITHUB_REPOSITORY", "GITHUB_RUN_ID"))
    metrics = {
        "schema": 1,
        "component": "frontend",
        "suite": {"Unitàries": "unit", "Integració": "integration"}.get(suite, suite),
        "outcome": outcome if outcome in ("success", "failure", "skipped", "cancelled") else "unknown",
        "tests": tests,
        "duration_seconds": parse_duration(duration[1]) if duration else None,
        "coverage": metrics_coverage(Path(coverage_path[0])) if coverage_path else None,
        "run": {
            "id": run_id or None,
            "attempt": env_int("GITHUB_RUN_ATTEMPT"),
            "url": f"{server}/{repository}/actions/runs/{run_id}" if server and repository and run_id else None,
            "event": os.environ.get("GITHUB_EVENT_NAME") or None,
            "ref": os.environ.get("HEAD_REF") or None,
            "sha": os.environ.get("HEAD_SHA") or None,
            "pr": env_int("PR_NUMBER"),
            "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        },
    }
    Path(metrics_file).write_text(json.dumps(metrics, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def main() -> None:
    suite, filename, *coverage_path = sys.argv[1:]
    outcome = os.environ["TEST_OUTCOME"]
    status = {"success": "Correcte", "failure": "Fallada", "skipped": "Omès", "cancelled": "Cancel·lat"}
    print(f"### Proves · {suite}\n\n**{status.get(outcome, 'Sense resultat')}**\n")
    path = Path(filename)
    log = path.read_text(encoding="utf-8", errors="replace") if path.exists() else ""
    log = re.sub(r"(?:\x1b|\^\[)\[[0-9;]*m", "", log)
    results = re.search(r"^\s*Tests\s+([^\n]+)", log, re.M)
    labels = {"passed": "Superades", "failed": "Fallades", "skipped": "Omeses", "todo": "Pendents"}
    counts = re.findall(r"(\d+) (passed|failed|skipped|todo)\b", results[1]) if results else []
    for count, kind in counts:
        print(f"- {labels[kind]}: {count}")
    if not counts:
        print("No s’ha pogut obtenir el recompte de proves.")
    duration = re.search(r"^\s*Duration\s+([\d.hms ]+)", log, re.M)
    if duration:
        elapsed = duration[1].strip().replace(".", ",")
        print(f"- Durada: {elapsed}")
    if coverage_path:
        print_coverage(Path(coverage_path[0]))
    metrics_file = os.environ.get("METRICS_FILE")
    if metrics_file:
        sys.stdout.flush()
        try:
            write_metrics(metrics_file, suite, filename, coverage_path)
        except Exception as error:  # el JSON és accessori: mai ha de trencar el resum
            print(f"No s’han pogut escriure les mètriques: {error}", file=sys.stderr)


if __name__ == "__main__":
    main()
