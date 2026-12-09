---
id: EVAL-7
title: Report whether the catalogue key is configured
status: ready
entities: []
depends-on: []
---

## Story
As an operator, I want the API to report whether the catalogue key is configured, so that I can spot a missing setting after a deployment.

## Acceptance criteria
- **AC1** Given the configuration value `Catalogue:ApiKey` is set, when a client sends `GET /catalogue/status`, then the response is 200 and the JSON body is `{"configured": true}`.
- **AC2** Given the configuration value `Catalogue:ApiKey` is not set or is empty, when a client sends `GET /catalogue/status`, then the response is 200 and the JSON body is `{"configured": false}`.

## Out of scope
- Calling the catalogue service.
- Returning or logging the key.

## Open questions
- (none)
