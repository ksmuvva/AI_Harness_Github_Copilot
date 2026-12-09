namespace RequirementDrivenApi.Assets;

public sealed record Asset(Guid Id, string Name, string Tag, DateTimeOffset CreatedAt);
