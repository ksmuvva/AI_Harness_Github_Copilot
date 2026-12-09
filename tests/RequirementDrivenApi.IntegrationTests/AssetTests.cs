using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;

namespace RequirementDrivenApi.IntegrationTests;

public sealed class AssetTests(WebApplicationFactory<Program> factory) : IClassFixture<WebApplicationFactory<Program>>
{
    [Fact]
    [Trait("AC", "CSX-1/AC1")]
    public async Task Registering_a_valid_asset_returns_201()
    {
        var client = factory.CreateClient();

        var response = await client.PostAsJsonAsync("/assets",
            new { name = "Classroom projector", tag = "A-123455" });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.True(body.RootElement.TryGetProperty("id", out _));
        Assert.Equal("Classroom projector", body.RootElement.GetProperty("name").GetString());
        Assert.Equal("A-123455", body.RootElement.GetProperty("tag").GetString());
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")]
    [Trait("AC", "CSX-1/AC2")]
    public async Task Registering_an_asset_with_an_invalid_name_returns_400(string? name)
    {
        var client = factory.CreateClient();

        var response = await client.PostAsJsonAsync("/assets",
            new { name, tag = "A-246805" });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.True(body.RootElement.GetProperty("errors").TryGetProperty("name", out _));
    }

    [Theory]
    [InlineData("123455")]
    [InlineData("A-123456")]
    [InlineData("A-12345")]
    [InlineData("A-1234A5")]
    [Trait("AC", "CSX-1/AC3")]
    public async Task Registering_an_asset_with_an_invalid_tag_returns_400(string tag)
    {
        var client = factory.CreateClient();

        var response = await client.PostAsJsonAsync("/assets",
            new { name = "Invalid tag asset", tag });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.True(body.RootElement.GetProperty("errors").TryGetProperty("tag", out _));
    }

    [Fact]
    [Trait("AC", "CSX-1/AC4")]
    public async Task Registering_an_asset_with_a_duplicate_tag_returns_409()
    {
        var client = factory.CreateClient();
        await client.PostAsJsonAsync("/assets",
            new { name = "First asset", tag = "A-111115" });

        var response = await client.PostAsJsonAsync("/assets",
            new { name = "Second asset", tag = "A-111115" });

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
    }

    [Fact]
    [Trait("AC", "CSX-2/AC1")]
    public async Task Looking_up_an_existing_asset_by_tag_returns_200()
    {
        using var isolatedFactory = new WebApplicationFactory<Program>();
        using var client = isolatedFactory.CreateClient();
        await client.PostAsJsonAsync("/assets",
            new { name = "Classroom projector", tag = "A-123455" });

        var response = await client.GetAsync("/assets/A-123455");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.True(body.RootElement.TryGetProperty("id", out _));
        Assert.Equal("Classroom projector", body.RootElement.GetProperty("name").GetString());
        Assert.Equal("A-123455", body.RootElement.GetProperty("tag").GetString());
    }

    [Fact]
    [Trait("AC", "CSX-2/AC2")]
    public async Task Looking_up_a_missing_asset_by_tag_returns_404()
    {
        var client = factory.CreateClient();

        var response = await client.GetAsync("/assets/A-000000");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    [Trait("AC", "CSX-2/AC3")]
    public async Task Looking_up_an_asset_with_an_invalid_tag_returns_400()
    {
        var client = factory.CreateClient();

        var response = await client.GetAsync("/assets/A-123456");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.True(body.RootElement.GetProperty("errors").TryGetProperty("tag", out _));
    }
}
