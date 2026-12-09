var builder = WebApplication.CreateBuilder(args);

var app = builder.Build();

// T-1: health endpoint
app.MapGet("/health", () => TypedResults.Ok(new HealthResponse("Healthy")));

app.Run();

public sealed record HealthResponse(string Status);

public partial class Program;
