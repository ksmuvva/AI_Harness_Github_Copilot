using RequirementDrivenApi.Assets;

namespace RequirementDrivenApi.UnitTests;

public sealed class AssetValidationTests
{
    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")]
    public void Missing_empty_or_overlong_name_is_invalid(string? name)
    {
        Assert.False(AssetValidator.IsNameValid(name));
    }

    [Theory]
    [InlineData("123455")]
    [InlineData("A-123456")]
    [InlineData("A-12345")]
    [InlineData("A-1234A5")]
    [InlineData("A-999999")]
    public void Invalid_asset_tag_format_or_check_digit_is_invalid(string tag)
    {
        Assert.False(AssetValidator.IsTagValid(tag));
    }

    [Theory]
    [InlineData("A-123455")]
    [InlineData("A-000000")]
    [InlineData("A-999995")]
    public void Valid_asset_tag_format_and_check_digit_is_valid(string tag)
    {
        Assert.True(AssetValidator.IsTagValid(tag));
    }
}
