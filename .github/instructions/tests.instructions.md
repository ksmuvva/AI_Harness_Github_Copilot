---
name: tests
description: Test conventions for .NET tests under tests/ - unit and integration tests for every change, AC tokens, test structure, a local PostgreSQL and deterministic time.
applyTo: "tests/**"
---
# Test conventions

Frameworks and versions are in `knowledge/stack.md`. Patterns and fixtures are in the `dotnet-testing` skill. Every change is proven by both kinds of test below; neither replaces the other.

- **Unit test**: one function or class, called directly. No HTTP, no database, no file system. Write one for every rule, calculation, validation and mapping you add or change. Lives in `tests/<App>.UnitTests/`.
- **Integration test**: the running API through HTTP with `WebApplicationFactory<Program>`, and real PostgreSQL when the code path reaches the database. Write at least one for every acceptance criterion; it carries the AC token. Lives in `tests/<App>.IntegrationTests/`.
- The two folders are set in `harness/config.json`, and the check fails with `TESTS_MISSING` when code under `src/` changes without a changed test of each kind. If a change has no logic that can be called on its own (wiring only), do not invent a meaningless unit test: put `unit-tests: none` in the plan's frontmatter and say why in the plan table. The reviewer decides whether that is true.
- The AC token is the literal `<ID>/AC<n>`: xUnit `[Trait("AC", "CSX-123/AC1")]`, Reqnroll tag `@CSX-123/AC1` on the scenario. Use the story ID from the branch name. Never add a token for another story and never change the token on an existing test.
- Write the test first, watch it fail for the reason you expect, then make it pass.
- One behaviour per test. Several assertions are fine when they describe the same outcome. No loops, branches or `try/catch` in a test body.
- Test names are sentences: `Adding_a_book_with_a_duplicate_isbn_returns_409`. The name states the condition and the expected result.
- Arrange, act, assert, in that order, separated by blank lines, with exactly one act.
- No assertion-free tests. Assert on what a caller can observe (return value, status code, response body, stored row), not on which internal methods ran.
- Test each outcome an AC names (for example each status code). Do not write tests for behaviour that no AC states.
- Database: integration tests use the PostgreSQL server named by the environment variable `TEST_POSTGRES` (a server on the developer's machine). Each test run creates its own database and drops it. Never use the EF Core in-memory provider or SQLite as a stand-in. If `TEST_POSTGRES` is not set or the server cannot be reached, report that; do not swap the database and do not skip the tests.
- The test database schema comes from the migrations, and the schema comes from `knowledge/data-model/`. The data model wins; if a test needs a table or column that is not modelled, record a question instead of adding it.
- No `Thread.Sleep`, `Task.Delay` or polling to wait for time to pass. Product code takes `TimeProvider`; tests supply a fixed one.
- Tests are deterministic: no dependence on run order, today's date, random values, machine culture or time zone. Each test creates the data it needs.
- Never skip, weaken or delete an existing test to get a green run. If an existing test contradicts the AC, stop and record a question.
- Use xUnit `Assert` and hand-written fakes. No new assertion, mocking or data-generation packages.
- Test data is fictional: names like "Sam Reader", addresses under `example.test`.
- Run `dotnet test` locally and see every unit and integration test pass before you report. The work is not done while either kind is missing or red.

```csharp
[Fact]
[Trait("AC", "CSX-123/AC3")]
public async Task Adding_a_book_with_a_duplicate_isbn_returns_409()
{
    var client = factory.CreateClient();
    await client.PostAsJsonAsync("/books", new { title = "First", isbn = "9780000000002" });

    var response = await client.PostAsJsonAsync("/books", new { title = "Second", isbn = "9780000000002" });

    Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
    Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
}
```
