# Regles de seguretat del frontend

Les vuit regles de `semgrep/` són còpies sense modificar del repositori oficial
[semgrep-rules](https://github.com/semgrep/semgrep-rules/tree/bcee624f7732fd29d7fea9a3256a4aa9d3a9bbe3),
revisió `bcee624f7732fd29d7fea9a3256a4aa9d3a9bbe3`.
Es conserva la llicència original a `semgrep/LICENSE`.

- Cinc regles de `javascript/browser/security/`: `eval-detected`,
  `insecure-document-method`, `insecure-innerhtml`,
  `insufficient-postmessage-origin-validation` i `wildcard-postmessage-configuration`.
- Dues de `typescript/react/security/audit/`: `react-dangerouslysetinnerhtml`
  i `react-jwt-in-localstorage`.
- Una de `typescript/react/security/`: `react-markdown-insecure-html`.

El motor i les regles es fixen separadament. La CI no descarrega regles ni
canvia el conjunt analitzat sense un diff revisable. Les regles busquen
patrons de seguretat; ESLint continua comprovant les convencions existents.
