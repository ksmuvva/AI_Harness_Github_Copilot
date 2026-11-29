using Library.Api;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddSingleton<BookStore>();

var app = builder.Build();

app.MapGet("/health", () => TypedResults.Ok(new HealthResponse("ok")));

app.Run();

public sealed record HealthResponse(string Status);

public partial class Program;
