"""Publica els indicadors del runner al resum de GitHub Actions."""
import os
import re
import sys
import json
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


if __name__ == "__main__":
    main()
