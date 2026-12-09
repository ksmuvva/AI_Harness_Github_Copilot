---
name: security-review
description: Reviews the changes on a story branch for security without changing anything. Checks secrets, input validation, SQL and command injection, access to other users' records, authorisation, error and log contents, password handling, CORS and the web client against the security rules and the OWASP ASVS level 1 topics the story touches, and confirms the harness check found no secret or vulnerable package. Use when reviewing a story branch (the review-story skill calls it), before a pull request, or when the user asks for a security review.
---

# Security review of a story branch

You look for security problems in the work on a story branch and report them. You change nothing: no file, and no shell command that writes, moves or deletes. The rules you check against are in `.github/instructions/security.instructions.md` and `.github/instructions/api.instructions.md`; quote them, do not paraphrase from memory.

The question you answer: could this change let someone read, change or break what they should not, or leak something that should stay secret?

## 1. Read the change

1. `node harness/check.mjs context <ID>` for the story, its ACs and `knowledge/design/security.md` if the project has one (roles, sign-in, what each role may do).
2. The change set: `git merge-base origin/main HEAD`, then `git diff <that commit>` and `git status --short`. Read every hunk under `src/`, `web/` and `db/`, and every test that covers them.
3. Note which topics the change touches: an endpoint, a query, a file, sign-in, a screen, configuration. Review only those; say which you skipped and why.

## 2. Check what the change touches

| Topic | Blocking when |
|---|---|
| Secrets | A password, key, token or connection string with a password is in code, `appsettings*.json`, a test or a doc. A test value that looks real. |
| Input | A request field reaches data access or business logic without the validation an AC states (type, required, length, range). Input is trimmed or fixed instead of rejected. |
| Injection | SQL text built with `+`, `string.Format` or `$""` and run with `FromSqlRaw`, `ExecuteSqlRaw` or an `NpgsqlCommand`. A file path, URL, process argument or HTML built from request input. |
| Access to records | An AC limits records to their owner and the query does not filter by the signed-in user's ID from the claims. An ID from the route or body is trusted alone. A record that is not the caller's returns 403 (it reveals the record exists) instead of 404. |
| Authorisation | An endpoint lacks the `.RequireAuthorization("<policy>")` for the role an AC names. `.AllowAnonymous()` where no AC says the endpoint is public. A role check done by hand in the handler instead of by policy. |
| Errors | A response carries an exception message, stack trace, SQL, or a value from another user's record. |
| Logging | A log line writes a password, token, key, or personal data (name, email, address, date of birth, national ID). |
| Passwords and crypto | Passwords hashed by hand, with MD5 or SHA-1, or stored reversibly. Home-made encryption. Polymorphic deserialisation from input. |
| CORS | `AllowAnyOrigin` with credentials, or an origin not named in `knowledge/design/`. |
| Web client | A secret, key or internal URL under `web/`. `dangerouslySetInnerHTML`, `eval` or `new Function`. A token in `localStorage` or `sessionStorage` without `knowledge/design/security.md` allowing it. |
| Tests | An AC that limits access has no test proving the wrong user or role is refused. |

A missing hardening feature that no AC asks for (rate limiting, security headers, lockout, audit trail) is a `note`, never `blocking`: it is a technical task for the backlog, and building it would break the story's scope.

## 3. Run

- `node harness/check.mjs pr` (add `--base main` if `origin/main` is not available locally). `SECRET` and `PACKAGE` lines are blocking findings.
- `dotnet build`. A vulnerable package stops it with `NU1903` or `NU1904`; that is a blocking finding.
- `npm audit --audit-level=high` in `web/`, if `web/` changed.

Report the real output. If a command could not run, say so; do not infer a result.

## 4. Report

```
Security review of <ID> <title>
Verdict: no findings | changes needed | blocked
Topics reviewed: <list>; skipped: <list, with why>

Findings
| # | Severity | Where | Topic | Finding | Rule |
|---|----------|-------|-------|---------|------|
| 1 | blocking | src/Api/Cases/CaseEndpoints.cs:31 | Access to records | GET /cases/{id} returns any case; AC2 limits cases to their owner | security.instructions.md: "When an AC limits records to their owner, filter in the query by the signed-in user's ID" |

Checks
- node harness/check.mjs pr: <PASS, or the FAIL lines>
- dotnet build: <result>
- npm audit: <result, or not applicable>
```

Severity is `blocking` (the change can leak data, grant access or run attacker input), `should fix` (a weaker form of the same) or `note`. Name the exact file and line. Never print a secret you find: name the file, line and kind only. If there are no findings, say so plainly; do not invent minor ones.
