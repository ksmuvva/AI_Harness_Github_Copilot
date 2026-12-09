using RequirementDrivenApi.Assets;

namespace RequirementDrivenApi.UnitTests;

public sealed class InMemoryAssetStoreTests
{
    [Fact]
    public void Adding_a_valid_asset_returns_the_asset()
    {
        var store = new InMemoryAssetStore(TimeProvider.System);

        var asset = store.TryAdd("Classroom projector", "A-123455");

        Assert.NotNull(asset);
        Assert.Equal("Classroom projector", asset.Name);
        Assert.Equal("A-123455", asset.Tag);
        Assert.Equal(1, store.Count);
    }

    [Fact]
    public void Adding_an_asset_with_a_duplicate_tag_is_rejected()
    {
        var store = new InMemoryAssetStore(TimeProvider.System);
        store.TryAdd("First asset", "A-111114");

        var asset = store.TryAdd("Second asset", "A-111114");

        Assert.Null(asset);
        Assert.Equal(1, store.Count);
    }
}
