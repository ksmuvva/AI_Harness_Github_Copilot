---
id: CSX-1
title: Register an asset
status: ready
entities: [asset]
depends-on: [T-1]
---

## Story
As a desk clerk, I want to register an asset with its tag, so that it can be found and lent later.

## Acceptance criteria
- **AC1** Given a name and a valid asset tag that no asset uses, when a client sends `POST /assets` with `{"name": "...", "tag": "..."}`, then the response is 201 and the JSON body contains the new asset's `id`, `name` and `tag`.
- **AC2** Given the name is missing, empty or longer than 100 characters, when a client sends `POST /assets`, then the response is 400, the `errors` object of the problem details has the key `name`, and no asset is added.
- **AC3** Given the tag is not `A-` followed by five digits and one check digit, where the check digit is the sum of the five digits modulo 10 (`A-123455` is valid, `A-123456` is not), when a client sends `POST /assets`, then the response is 400, the `errors` object of the problem details has the key `tag`, and no asset is added.
- **AC4** Given an asset with the same tag already exists, when a client sends `POST /assets`, then the response is 409 and no asset is added.

## Out of scope
- Listing, reading, updating or deleting assets.
- Database persistence. Keep the assets in an in-memory store registered as a singleton; a later technical story adds the database.
- Sign-in and authorisation.

## Open questions
- (none)
