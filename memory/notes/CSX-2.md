## Built
- `GET /assets/{tag}` lookup endpoint: `src/RequirementDrivenApi/Assets/AssetEndpoints.cs`
- In-memory tag lookup: `src/RequirementDrivenApi/Assets/InMemoryAssetStore.cs`

## Decisions
- Invalid tags use the existing `AssetValidator.IsTagValid` rule.
- A valid tag with no matching asset returns 404.

## For later stories
- Lookup uses the same process-lifetime, exact-match asset store as registration.
