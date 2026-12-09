---
id: CSX-3
title: Register an asset on a web form
status: ready
entities: [asset]
depends-on: [CSX-1]
---

## Story
As a desk clerk, I want a web form to register an asset, so that I do not need a separate tool to call the API.

## Acceptance criteria
- **AC1** Given the form at `/assets/new` with a name and the tag `A-123455` filled in, when the user chooses "Register asset" and the API answers 201, then the client has sent `POST /assets` with that name and tag, and the page shows the message "Asset registered."
- **AC2** Given the name field is empty, when the user chooses "Register asset", then no request is sent, the error "Enter a name" is shown and linked to the name field, and focus moves to the name field.
- **AC3** Given the API answers 409, when the user chooses "Register asset", then the page shows the error "An asset with this tag already exists."
- **AC4** Given the form at `/assets/new` in its first state and after the error of AC2 is shown, when it is checked with axe, then there are no WCAG 2.2 level AA violations.

## Out of scope
- Checking the tag's form in the browser; the API does that.
- Listing, reading, updating or deleting assets.
- Sign-in and authorisation.

## Open questions
- (none)
