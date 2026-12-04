"""Publica els indicadors del runner al resum de GitHub Actions."""
import os
import re
import sys
from pathlib import Path


def main() -> None:
    suite, filename = sys.argv[1:]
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
        print("El runner no ha informat del recompte de proves.")
    duration = re.search(r"^\s*Duration\s+([\d.hms ]+)", log, re.M)
    if duration:
        print(f"- Durada: {duration[1].strip()}")
    coverage = re.search(r"^\s*All files\s*\|\s*([\d.]+)\s*\|", log, re.M)
    if coverage:
        print(f"- Cobertura de sentències: {coverage[1]} %")


if __name__ == "__main__":
    main()
