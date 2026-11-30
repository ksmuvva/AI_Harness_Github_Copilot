---
name: dotnet-testing
description: Test patterns for the .NET side of a story - xUnit tests with the AC trait, a Reqnroll feature and step bindings tagged with the story and AC, unit tests for logic, WebApplicationFactory integration tests, a PostgreSQL fixture for a local server, a test sign-in handler, running one test or filtering by trait, and anti-patterns to avoid. Use when turning an acceptance criterion into a failing test, or when a test under tests/ is hard to write, slow or flaky.
---
# Tests for a story's acceptance criteria

Versions are in `knowledge/stack.md`. Rules are in `.github/instructions/tests.instructions.md`. Every change needs unit tests for its logic and an integration test for each AC; the integration test carries the token `<ID>/AC<n>` (examples use `CSX-123`). Write the test first and see it fail.

## Which kind of test

| What you are proving | Write | Where |
|----------------------|-------|-------|
| A rule, calculation, validation or mapping on its own | Unit test: plain xUnit, the function called directly, no host and no database | `tests/<App>.UnitTests/` |
| What an HTTP caller sees for an AC (status, body) | Integration test through `WebApplicationFactory<Program>`, carrying the AC token | `tests/<App>.IntegrationTests/` |
| Anything that reads or writes the database | Integration test backed by the PostgreSQL fixture below | `tests/<App>.IntegrationTests/` |
| A flow the owner wants readable as given/when/then | Reqnroll scenario, if the test project already references Reqnroll | `tests/<App>.IntegrationTests/` |

## Unit test

```csharp
public sealed class LoanRulesTests
{
    [Fact]
    public void A_loan_made_on_1_March_is_due_21_days_later()
    {
        var due = LoanRules.DueOn(new DateOnly(2026, 3, 1));

        Assert.Equal(new DateOnly(2026, 3, 22), due);
    }
}
```

## Integration test

```csharp
public sealed class BookLookupTests(WebApplicationFactory<Program> factory)
    : IClassFixture<WebApplicationFactory<Program>>
{
    [Fact]
    [Trait("AC", "CSX-123/AC2")]
    public async Task Looking_up_an_unknown_isbn_returns_404()
    {
        var client = factory.CreateClient();

        var response = await client.GetAsync("/books/9780000000002");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }
}
```

- `Program` must be visible to the test project; keep the existing `public partial class Program;` line if there is one. Replace a dependency for one test with `factory.WithWebHostBuilder(b => b.ConfigureTestServices(s => ...))`.
- Fixed time: register a small fake rather than a package, with `s.AddSingleton<TimeProvider>(new FixedTime(...))`.

```csharp
public sealed class FixedTime(DateTimeOffset now) : TimeProvider
{
    public override DateTimeOffset GetUtcNow() => now;
}
```

- Use `[Theory]` with `[InlineData]` only for the same behaviour over several inputs (each missing field returns 400), not to fold different behaviours into one test.
- Endpoints that require a role: see `test-auth.md` beside this file.

## Reqnroll

The tag on the scenario is the AC token. One scenario per AC outcome.

```gherkin
Feature: Look up a book by ISBN

  @CSX-123/AC1
  Scenario: A known ISBN returns the book
    Given a book with ISBN "9780000000002" and title "Test title" exists
    When I look up the book with ISBN "9780000000002"
    Then the response status is 200
    And the response title is "Test title"
```

```csharp
[Binding]
public sealed class BookLookupSteps(ApiDriver api)
{
    private HttpResponseMessage? _response;

    [Given("a book with ISBN {string} and title {string} exists")]
    public Task GivenABookExists(string isbn, string title) => api.AddBookAsync(isbn, title);

    [When("I look up the book with ISBN {string}")]
    public async Task WhenILookUpTheBook(string isbn) => _response = await api.Client.GetAsync($"/books/{isbn}");

    [Then("the response status is {int}")]
    public void ThenTheResponseStatusIs(int status)
    {
        Assert.NotNull(_response);
        Assert.Equal(status, (int)_response.StatusCode);
    }
}
```

- `ApiDriver` is a small class in the test project that owns the factory and `HttpClient`; Reqnroll creates it per scenario and passes it to the constructor. Reuse the existing one.
- Steps state behaviour in the story's words, not clicks or SQL. Reuse an existing step before writing a near-duplicate. Every `Then` step asserts.

## PostgreSQL fixture

For any integration test whose code path reaches the database. A story that keeps data in memory, or whose "Out of scope" excludes persistence, does not use it. The tests run against the PostgreSQL server on the developer's machine, named by the environment variable `TEST_POSTGRES`. The fixture code and how to set the variable are in `postgres-fixture.md` beside this file.

- If `TEST_POSTGRES` is not set or the server cannot be reached, report that and stop. Do not swap the database, skip the tests, or install anything.
- The schema comes from the migrations, which come from `knowledge/data-model/`: the data model wins, and a table or column a test needs but the model lacks is a question for the plan, not something to add.
- Test classes use `[Collection("postgres")]`, take `PostgresFixture` in the constructor, and create an `ApiFactory` from it. One database serves the whole run and is dropped at the end.
- Apply migrations once after the database is created (`await db.Database.MigrateAsync()` from a scope of the factory). Never `EnsureCreated()`.
- Each test inserts its own rows with fresh keys (`Guid.NewGuid()`, a unique ISBN) and asserts only on those rows, so tests do not depend on order. To assert on stored data, read it back through a new scope (`factory.Services.CreateScope()`).

## Running tests

```
dotnet test                                              # everything
dotnet test --filter "AC=CSX-123/AC1"                    # xUnit tests for one AC
dotnet test --filter "Category=CSX-123/AC1"              # Reqnroll scenarios for one AC
dotnet test --filter "FullyQualifiedName~BookLookupTests" # one class
dotnet test --filter "DisplayName~unknown_isbn"          # one test by name
```

Run the single test while working, then the whole suite before reporting. Report the real result, including failures you could not fix.

## Anti-patterns

- A test with no assertion, or one that asserts only "not null" when the AC names a value.
- Asserting on internal calls or log lines instead of what the caller observes.
- `Thread.Sleep`, `Task.Delay`, retries or polling; `DateTime.Now` or random data; tests that pass only in one time zone or culture.
- The EF Core in-memory provider or SQLite standing in for PostgreSQL.
- Tests that share rows or depend on running in a certain order.
- Changing an assertion, adding `Skip`, or deleting a test to get a green run.
- Tests for behaviour no AC states, or one giant test for a whole story.
- A token for a different story, or the same token pasted onto unrelated tests to satisfy the check.
- New mocking, assertion or data-generation packages.
