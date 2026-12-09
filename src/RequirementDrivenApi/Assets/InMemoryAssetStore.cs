namespace RequirementDrivenApi.Assets;

public sealed class InMemoryAssetStore
{
    private readonly Dictionary<string, Asset> _assets = new(StringComparer.Ordinal);
    private readonly TimeProvider _timeProvider;

    public InMemoryAssetStore(TimeProvider timeProvider)
    {
        _timeProvider = timeProvider;
    }

    public int Count
    {
        get
        {
            lock (_assets)
            {
                return _assets.Count;
            }
        }
    }

    public Asset? TryAdd(string name, string tag)
    {
        lock (_assets)
        {
            if (_assets.ContainsKey(tag))
            {
                return null;
            }

            var asset = new Asset(
                Guid.NewGuid(),
                name,
                tag,
                _timeProvider.GetUtcNow());
            _assets.Add(tag, asset);
            return asset;
        }
    }

    public Asset? FindByTag(string tag)
    {
        lock (_assets)
        {
            return _assets.TryGetValue(tag, out var asset) ? asset : null;
        }
    }
}
