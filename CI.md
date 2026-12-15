# CI del frontend

GitHub Actions se ejecuta en cada push y en cada PR a `main`. Construye la imagen Docker y, dentro de ella, ejecuta ESLint, la comprobación de tipos, la compilación con Vite y los tests. Si cualquiera falla, falla «Frontend required checks» y no se puede fusionar a `main`. Los resultados se ven en la pestaña Actions.

## Qué se ejecuta en cada fase

| Cuándo | Qué se ejecuta | ¿Impide fusionar? |
|---|---|---|
| Push a cualquier rama | ESLint, tipos, build y tests (`ci.yml`) | No: solo informa |
| Push a `release/*` o `hotfix/*` | Además, publica la imagen; desde `release/*` la despliega en staging | — |
| PR hacia `dev` o `release/*` | E2E de Playwright (`e2e-playwright.yml`) | No: la PR sale en rojo, pero `dev` y `release/*` no tienen checks obligatorios |
| PR hacia `main` | ESLint, tipos, build, tests, origen de la PR y E2E | Sí, «Frontend required checks» (todo menos los E2E). Los E2E salen en rojo si fallan, pero no son obligatorios |

- Els E2E proven la branca homònima del backend, si existeix, en les PR de `feat/*` cap a `dev` i de `release/*` o `hotfix/*` cap a `main`. Així es valida la combinació que s'integrarà. En la resta de casos, o sense feature homònima, proven la branca de destí (`dev`, `release/x.y` o `main`). Si aquesta tampoc existeix, fallen explícitament. Després dels merges, les execucions de `dev` proven `dev` contra `dev`.
- A `main` solo se llega desde `release/*` o `hotfix/*`. Una PR de `dev` directamente a `main` falla: hay que crear `release/x.y` desde `dev`.
- Un hotfix sale de `main` y, después de fusionarlo, se lleva también a `dev` con una PR desde `hotfix/*`. Si no, la siguiente release lo desharía.
- Proteger `dev` y `release/*` con checks obligatorios requiere permisos de administrador del repositorio, que el equipo no tiene.

## Comprovacions de seguretat

`Frontend required checks` exigeix també els jobs `dependency-audit`,
`secret-scan` i `security-analysis`. Es mantenen ESLint, tipus, compilació,
unitàries, integració i E2E existents; no es dupliquen aquests recorreguts.

- `npm audit --package-lock-only --ignore-scripts --audit-level=low` audita
  tot el lockfile, incloses les dependències de desenvolupament, sense
  instal·lar paquets ni executar scripts. Qualsevol vulnerabilitat coneguda
  fa fallar el job. L'informe JSON es conserva com a artefacte, també si falla.
- Gitleaks `8.30.1`, fixat per digest, revisa l'historial complet disponible
  amb sortida censurada. `.gitleaksignore` només exceptua tres empremtes
  històriques revisades: un UUID i dues respostes simulades de Stripe.
  No s'exclouen directoris ni es toleren secrets nous.
- Semgrep `1.189.0`, fixat per digest, executa vuit regles oficials de
  JavaScript, TypeScript i React sobre `src/`: injecció amb `eval`, XSS al
  DOM/React, missatges entre finestres i JWT desats a `localStorage`.
  Les regles són còpies locals sense modificar d'una revisió oficial,
  documentada a `.security/README.md`; no es descarreguen durant l'anàlisi.
  S'utilitza només el motor obert, amb la xarxa desactivada, sense token,
  mètriques ni pujada de codi.
  Tant les troballes com els errors de càrrega de regles fan fallar el job.

Reproducció des de `frontend/` (Bash, Docker en marxa):

```bash
docker run --rm -v "$PWD:/src:ro" -w /src node:22-bookworm-slim npm audit --package-lock-only --ignore-scripts --audit-level=low
docker run --rm -v "$PWD:/src:ro" -w /src zricethezav/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f git /src --redact --log-opts=--all --no-banner --verbose
docker run --rm --network none -v "$PWD:/src:ro" -w /src semgrep/semgrep:1.189.0@sha256:2408c330d17e5454690bb878ecbe48161ca20dca131c763128f0dc4b01e27d40 sh scripts/security-sast.sh
```

En PowerShell, el muntatge és `"${PWD}:/src:ro"`. En un worktree cal muntar
també el Git comú i definir `GIT_DIR` i `GIT_WORK_TREE`; la CI fa servir un
checkout normal. Les eines són exclusives de CI: no s'afegeixen dependències
ni secrets a l'aplicació, i no s'usen correccions automàtiques o
`continue-on-error`. Les excepcions noves requereixen justificació i revisió;
una credencial real exposada requereix revocació. Es conserven les proteccions
de branca existents, sense modificar els permisos del repositori.

## En local con Node

Desde `frontend`:

```bash
npm ci
npm run lint        # ESLint: reglas recomendadas de JS, TypeScript y React Hooks
npm run typecheck   # tsc --noEmit con tsconfig.json (src/ y tests/)
npm test
npm run build
```

`npx eslint . --fix` corrige automáticamente lo que se pueda.

## En local con Docker

Abre Docker Desktop y ejecuta desde `frontend`:

```bash
docker build --tag frontend-ci .
docker run --rm frontend-ci npm run lint
docker run --rm frontend-ci npm run typecheck
docker run --rm frontend-ci npm run build
docker run --rm frontend-ci npm test
```

Al terminar, puedes borrar la imagen de prueba:

```bash
docker image rm frontend-ci
```

## TypeScript 7 y ESLint

TypeScript 7.0 aún no tiene API de JavaScript, y `typescript-eslint` la necesita para leer el código. Por eso `package.json` instala las dos versiones con alias de npm, como recomienda el [anuncio de TypeScript 7.0](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/):

```json
"typescript": "npm:@typescript/typescript6@^6.0.2",
"typescript7": "npm:typescript@^7.0.2"
```

- `npm run typecheck` ejecuta TypeScript 7 (`node_modules/typescript7/bin/tsc`). Usa este script y no `npx tsc`, que puede acabar ejecutando TypeScript 6.
- ESLint importa `typescript`, que es la API de TypeScript 6. Solo la usa para leer la sintaxis: no hay reglas que comprueben tipos.
- El anuncio llama al alias `@typescript/native`, pero con ese nombre `npm ci` falla en npm 10 (Node 22, la versión de la imagen Docker). Por eso se llama `typescript7`.

Cuando `typescript-eslint` admita TypeScript 7 ([typescript-eslint#10940](https://github.com/typescript-eslint/typescript-eslint/issues/10940)), se quitan los alias y queda `"typescript": "^7.x"`.

Panell de proves: l'últim pas de `ci.yml` (job de comprovacions requerides) i d'`e2e-playwright.yml` avisa el repo `qa-reports` perquè reculli les mètriques de l'execució. Necessita el secret `QA_REPORTS_TOKEN` (token personal amb permís «Actions: escriptura» només sobre `qa-reports`); sense el secret el pas no fa res, i mai fa fallar el job.
