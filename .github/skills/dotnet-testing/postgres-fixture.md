# PostgreSQL fixture for integration tests

Integration tests whose code path reaches the database run against a PostgreSQL server on the developer's own machine. Nothing is started for you. The fixture below creates a database with a fresh name for each test run and drops it afterwards, so runs do not collide and nothing is left behind.

## The fixture

It lives in the integration-test project only, never in `src/`.

```csharp
public sealed class PostgresFixture : IAsyncLifetime
{
    private readonly string _server = Environment.GetEnvironmentVariable("TEST_POSTGRES")
        ?? throw new InvalidOperationException("Set TEST_POSTGRES to the connection string of your local PostgreSQL server.");
    private readonly string _database = $"test_{Guid.NewGuid():N}";

    public string ConnectionString => $"{_server};Database={_database}";
    public Task InitializeAsync() => RunAsync($"create database {_database}");
    public Task DisposeAsync() => RunAsync($"drop database if exists {_database} with (force)");

    // The database name is generated above and never comes from input, so it is safe in the statement text.
    private async Task RunAsync(string sql)
    {
        await using var connection = new NpgsqlConnection(_server);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync();
    }
}

[CollectionDefinition("postgres")]
public sealed class PostgresCollection : ICollectionFixture<PostgresFixture>;

public sealed class ApiFactory(PostgresFixture postgres) : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder) =>
        builder.UseSetting("ConnectionStrings:<name the app reads>", postgres.ConnectionString);
}
```

`NpgsqlConnection` comes with the allow-listed `Npgsql.EntityFrameworkCore.PostgreSQL` package. Add no other package.

## `TEST_POSTGRES`

The environment variable holds a connection string to the local server, without a database name. The account needs the right to create databases.

| System | Set it once |
|--------|-------------|
| Windows (PowerShell) | `setx TEST_POSTGRES "Host=localhost;Username=postgres;Password=<your password>"`, then open a new terminal and restart VS Code |
| macOS (zsh) | add `export TEST_POSTGRES="Host=localhost;Username=<your user>"` to `~/.zshrc`, then open a new terminal and restart VS Code |

- The PostgreSQL version is the one in `knowledge/stack.md`.
- Never write the connection string into a file in the repository, and never print it in a test or a report.
- If the variable is not set, or the server cannot be reached, the tests fail with that message. Tell the user. Do not switch to another database, do not skip the tests, and do not try to install or start PostgreSQL yourself.
