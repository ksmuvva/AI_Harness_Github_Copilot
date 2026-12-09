---
id: CSX-2
title: Look up an asset by its tag
status: ready
entities: [asset]
depends-on: [CSX-1]
---

## Story
As a desk clerk, I want to look an asset up by its tag, so that I can check it exists before lending it.

## Acceptance criteria
- **AC1** Given an asset with the tag `A-123455` exists, when a client sends `GET /assets/A-123455`, then the response is 200 and the JSON body contains the asset's `id`, `name` and `tag`.
- **AC2** Given no asset has the tag `A-000000`, when a client sends `GET /assets/A-000000`, then the response is 404.
- **AC3** Given the tag in the route is not a valid asset tag by the rule CSX-1 uses when registering (`A-` followed by five digits and one check digit, the sum of the five digits modulo 10), when a client sends `GET /assets/A-123456`, then the response is 400 and the `errors` object of the problem details has the key `tag`.

## Out of scope
- Listing assets or searching by name.
- Updating or deleting an asset.
- Sign-in and authorisation.

## Open questions
- (none)
