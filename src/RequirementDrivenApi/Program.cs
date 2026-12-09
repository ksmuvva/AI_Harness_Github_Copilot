using RequirementDrivenApi.Assets;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddSingleton<TimeProvider>(TimeProvider.System);
builder.Services.AddSingleton<InMemoryAssetStore>();

var app = builder.Build();

// T-1: health endpoint
app.MapGet("/health", () => TypedResults.Ok(new HealthResponse("Healthy")));
app.MapAssetEndpoints();

app.Run();

public sealed record HealthResponse(string Status);

public partial class Program;
