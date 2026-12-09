---
story: CSX-2
story-hash: 452cc482adf85ad69094ddf25848c8402f4e4826a2ea554b156af9c15cc969d9
---

## Plan
| AC | Integration test | Unit tests | Files |
|----|------------------|------------|-------|
| AC1 | tests/RequirementDrivenApi.IntegrationTests/AssetTests.cs: Looking_up_an_existing_asset_by_tag_returns_200 | tests/RequirementDrivenApi.UnitTests/InMemoryAssetStoreTests.cs: Finding_an_asset_by_tag_returns_the_asset | src/RequirementDrivenApi/Assets/AssetEndpoints.cs, src/RequirementDrivenApi/Assets/InMemoryAssetStore.cs |
| AC2 | tests/RequirementDrivenApi.IntegrationTests/AssetTests.cs: Looking_up_a_missing_asset_by_tag_returns_404 | tests/RequirementDrivenApi.UnitTests/InMemoryAssetStoreTests.cs: Finding_an_unknown_asset_tag_returns_null | src/RequirementDrivenApi/Assets/AssetEndpoints.cs, src/RequirementDrivenApi/Assets/InMemoryAssetStore.cs |
| AC3 | tests/RequirementDrivenApi.IntegrationTests/AssetTests.cs: Looking_up_an_asset_with_an_invalid_tag_returns_400 | none: boundary validation reuses the existing `AssetValidator.IsTagValid` rule | src/RequirementDrivenApi/Assets/AssetEndpoints.cs |

## Planned changes
- src/RequirementDrivenApi/Assets/AssetEndpoints.cs
- src/RequirementDrivenApi/Assets/InMemoryAssetStore.cs
- tests/RequirementDrivenApi.IntegrationTests/AssetTests.cs
- tests/RequirementDrivenApi.UnitTests/InMemoryAssetStoreTests.cs
- memory/notes/CSX-2.md

## Sources
- knowledge/user-stories/CSX-2.md
- knowledge/data-model/data-model.md
- knowledge/stack.md

## Questions
- (none)
