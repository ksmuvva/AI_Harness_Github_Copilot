using Microsoft.AspNetCore.Http.HttpResults;

namespace RequirementDrivenApi.Assets;

public static class AssetEndpoints
{
    public static IEndpointRouteBuilder MapAssetEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/assets");
        group.MapPost("", Register);
        group.MapGet("/{tag}", GetByTag);
        return app;
    }

    private static Results<Ok<AssetResponse>, ValidationProblem, ProblemHttpResult> GetByTag(
        string tag,
        InMemoryAssetStore store)
    {
        if (!AssetValidator.IsTagValid(tag))
        {
            return TypedResults.ValidationProblem(
                new Dictionary<string, string[]> { ["tag"] = ["Enter a valid asset tag."] });
        }

        var asset = store.FindByTag(tag);
        return asset is null
            ? TypedResults.Problem(
                title: "Asset not found.",
                statusCode: StatusCodes.Status404NotFound)
            : TypedResults.Ok(new AssetResponse(asset.Id, asset.Name, asset.Tag));
    }

    private static Results<Created<AssetResponse>, ValidationProblem, ProblemHttpResult> Register(
        RegisterAssetRequest request,
        InMemoryAssetStore store)
    {
        var name = request.Name;
        var tag = request.Tag;
        var errors = new Dictionary<string, string[]>();

        if (!AssetValidator.IsNameValid(name))
        {
            errors["name"] = ["Enter a name of 100 characters or fewer."];
        }

        if (!AssetValidator.IsTagValid(tag))
        {
            errors["tag"] = ["Enter a valid asset tag."];
        }

        if (errors.Count > 0)
        {
            return TypedResults.ValidationProblem(errors);
        }

        var asset = store.TryAdd(name ?? "", tag ?? "");
        if (asset is null)
        {
            return TypedResults.Problem(
                title: "An asset with this tag already exists.",
                statusCode: StatusCodes.Status409Conflict);
        }

        return TypedResults.Created(
            $"/assets/{asset.Id}",
            new AssetResponse(asset.Id, asset.Name, asset.Tag));
    }
}
