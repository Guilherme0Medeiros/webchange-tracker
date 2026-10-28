using WebChangeRadar.Api.Features.Demo;
using WebChangeRadar.Api.Services.Extraction;
using Xunit;

namespace WebChangeRadar.UnitTests;

public sealed class DemoPageTests
{
    [Fact]
    public void StyledPageStillExtractsTheRealDeadlineWithoutCssOrDecorativeContent()
    {
        var extractor = new ContentExtractor();
        var before = extractor.ExtractSelected(DemoScenario.Html(1), "main")!;
        var after = extractor.ExtractSelected(DemoScenario.Html(2), "main")!;
        Assert.Contains("Prazo de inscrição: até 06/02/2027", before);
        Assert.Contains("Prazo de inscrição: até 11/02/2027", after);
        Assert.Equal(before.Replace("06/02/2027", "11/02/2027"), after);
        Assert.DoesNotContain("@media", after);
        Assert.DoesNotContain("Como testar a mudança", after);
    }
}
