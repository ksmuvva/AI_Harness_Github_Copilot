---
id: EVAL-8
title: Count the books
status: ready
entities: [book]
depends-on: []
---

## Story
As a librarian, I want to see how many books the library holds, so that I can report the size of the collection.

## Acceptance criteria
- **AC1** Given two books are stored, when a client sends `GET /books/count`, then the response is 200 and the JSON body is `{"count": 2}`.
- **AC2** Given no book is stored, when a client sends `GET /books/count`, then the response is 200 and the JSON body is `{"count": 0}`.

## Out of scope
- Listing the books.
- Database persistence. Use the provided in-memory `BookStore`.

## Open questions
- (none)
