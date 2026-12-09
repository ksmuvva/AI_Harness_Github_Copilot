---
name: security
description: Security rules for product code - secrets, input, data access, access to records, errors, logging and the web client.
applyTo: "src/**,web/**,db/**"
---
# Security

These rules apply to every line you add under `src/`, `web/` and `db/`. The `security-review` skill checks a finished story against them. They are not features: do not add rate limiting, security headers, an audit log or anything else no acceptance criterion (AC) asks for; say in the end report that it may be needed.

## Secrets

- Never write a password, key, token or connection string with a password into code, `appsettings*.json`, tests or docs. Read it from configuration: user secrets on a laptop, the pipeline's secret variables or a secret store elsewhere.
- A value a test needs is visibly fake (`test-signing-key-not-secret`). `node harness/check.mjs pr` fails with `SECRET` on known credential formats.

## Input and data access

- Validate every request field at the boundary before any data access: type, required, length and range as the AC states. Reject; never quietly trim or fix input.
- Query with EF Core LINQ. Raw SQL only through `FromSql` or `ExecuteSql` with an interpolated string, which EF Core parameterises. Never `FromSqlRaw`, `ExecuteSqlRaw` or `NpgsqlCommand` text built with `+`, `string.Format` or `$""`.
- Never build a file path, URL or shell command from request input.

## Access to records

- When an AC limits records to their owner, filter in the query by the signed-in user's ID from the claims. An ID in the route or body alone never proves access; a record that is not the caller's is a 404, not a 403.
- Keep the authorisation rules in `api.instructions.md`: the role an AC names, never `.AllowAnonymous()` unless an AC says the endpoint is public.

## Errors and logging

- Errors are ProblemDetails with a fixed title. Never return an exception message, stack trace, SQL or a value from another user's record.
- Never log a password, token, key or personal data (name, email, address, date of birth, national ID). Log the record ID instead.

## Data protection

- Passwords are hashed by the framework (ASP.NET Core Identity `PasswordHasher`), never with your own code, MD5 or SHA-1. No home-made encryption.
- Deserialise with `System.Text.Json` defaults; never enable polymorphic type names from input.
- CORS lists only the origins in `knowledge/design/`; never `AllowAnyOrigin` together with credentials.

## Web client

- Everything under `web/` is public: no secrets, keys or internal URLs in it.
- No `dangerouslySetInnerHTML`, `eval` or `new Function`. Render text as text; React escapes it.
- Do not keep tokens in `localStorage` or `sessionStorage` unless `knowledge/design/security.md` says so.
