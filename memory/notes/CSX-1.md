## Built
- `POST /assets` asset registration endpoint: src/RequirementDrivenApi/Assets/AssetEndpoints.cs
- In-memory asset store and asset models: src/RequirementDrivenApi/Assets/

## Decisions
- Asset tags are validated exactly as `A-` plus five digits plus a check digit equal to the sum of the five digits modulo 10.
- Names are rejected when missing, empty or longer than 100 characters.

## For later stories
- The singleton `InMemoryAssetStore` owns registered assets for process lifetime and has no database persistence.
- Duplicate checks are exact, case-sensitive tag matches; no tag normalisation is applied.
