# Security policy

## Reporting a vulnerability

Please report privately via GitHub → **Security → Report a vulnerability** on this repository.
Do not open a public issue. We aim to reply within a week.

## How Softool Lite is protected

- **No server code and no uploads:** every tool runs in the visitor's browser.
- **Strict Content-Security-Policy:** only script files from the site itself may run; no inline
  scripts, no third-party CDNs, no framing (`frame-ancestors 'none'`).
- **Pinned, verifiable dependencies:** `package-lock.json` integrity hashes; the build publishes
  `static/vendor/manifest.json` with SHA-384 hashes of every served file, and the AI model is
  pinned by SHA-256.
- **pdf.js** runs with font evaluation disabled; ZIP extraction guards against zip bombs and
  path tricks.
- **Automated checks:** Dependabot alerts, CodeQL code scanning and an OWASP ZAP baseline scan
  run in GitHub Actions.
