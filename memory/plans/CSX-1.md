---
story: CSX-1
story-hash: f2f12c57fa68d061fa5800809d4b98f1ba12c1cd882a4779d7fa34ee62b87d3a
---

## Plan
| AC | Integration test | Unit tests | Files |
|----|------------------|------------|-------|
| AC1 | tests/RequirementDrivenApi.IntegrationTests/AssetTests.cs: Registering_a_valid_asset_returns_201 | tests/RequirementDrivenApi.UnitTests/InMemoryAssetStoreTests.cs: Adding_a_valid_asset_returns_the_asset | src/RequirementDrivenApi/Program.cs, src/RequirementDrivenApi/Assets/AssetEndpoints.cs, src/RequirementDrivenApi/Assets/AssetModels.cs, src/RequirementDrivenApi/Assets/InMemoryAssetStore.cs |
| AC2 | tests/RequirementDrivenApi.IntegrationTests/AssetTests.cs: Registering_an_asset_with_an_invalid_name_returns_400 | tests/RequirementDrivenApi.UnitTests/AssetValidationTests.cs: Missing_empty_or_overlong_name_is_invalid | src/RequirementDrivenApi/Assets/AssetEndpoints.cs, src/RequirementDrivenApi/Assets/AssetModels.cs, src/RequirementDrivenApi/Assets/AssetValidator.cs |
| AC3 | tests/RequirementDrivenApi.IntegrationTests/AssetTests.cs: Registering_an_asset_with_an_invalid_tag_returns_400 | tests/RequirementDrivenApi.UnitTests/AssetValidationTests.cs: Invalid_asset_tag_format_or_check_digit_is_invalid; Valid_asset_tag_format_and_check_digit_is_valid | src/RequirementDrivenApi/Assets/AssetEndpoints.cs, src/RequirementDrivenApi/Assets/AssetModels.cs, src/RequirementDrivenApi/Assets/AssetValidator.cs |
| AC4 | tests/RequirementDrivenApi.IntegrationTests/AssetTests.cs: Registering_an_asset_with_a_duplicate_tag_returns_409 | tests/RequirementDrivenApi.UnitTests/InMemoryAssetStoreTests.cs: Adding_an_asset_with_a_duplicate_tag_is_rejected | src/RequirementDrivenApi/Assets/AssetEndpoints.cs, src/RequirementDrivenApi/Assets/InMemoryAssetStore.cs |

## Planned changes
- src/RequirementDrivenApi/Program.cs
- src/RequirementDrivenApi/Assets/**
- tests/RequirementDrivenApi.IntegrationTests/AssetTests.cs
- tests/RequirementDrivenApi.UnitTests/AssetValidationTests.cs
- tests/RequirementDrivenApi.UnitTests/InMemoryAssetStoreTests.cs

## Sources
- knowledge/user-stories/CSX-1.md
- knowledge/data-model/data-model.md
- knowledge/design/web.md
- knowledge/ui-ux/screens/register-asset.md
- knowledge/stack.md

## Questions
- (none)
