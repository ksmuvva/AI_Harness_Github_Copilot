# Third-party notices

## Working rules

The section "Working rules" in `.github/copilot-instructions.md` (the four rules: Think Before Coding, Simplicity First, Surgical Changes, Goal-Driven Execution) is reproduced word for word from the file `CLAUDE.md` in the public GitHub repository `forrestchang/andrej-karpathy-skills`, as published on its `main` branch on 29 November 2026. Only the heading level was changed.

- Source: https://github.com/forrestchang/andrej-karpathy-skills
- Licence: MIT, as declared in that repository's README. The repository contains no separate licence file, so there is no fuller notice to reproduce. Copyright remains with its authors.
- The rules are derived from Andrej Karpathy's public observations on common mistakes made by coding models.

The `working-principles` skill and its `examples.md` explain the same four rules in this project's own words. No other text was taken from that repository.

## Everything else

Nothing else is vendored. The harness scripts in `harness/` use only the Node 20 standard library and have no npm or NuGet dependencies.

The packages named in `harness/config.json` (`allowedPackages`) and the tools named in `knowledge/stack.md` are not distributed with this repository. They are fetched by the product build under their own licences when a story first uses them.
