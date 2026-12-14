#!/bin/sh
# Regles oficials locals amb origen documentat a .security/README.md.
set -eu

# Un error de càrrega de regles també falla; no hi ha token ni pujada de codi.
semgrep scan --oss-only --strict --error --metrics=off --disable-version-check --jobs=2 --config .security/semgrep src
