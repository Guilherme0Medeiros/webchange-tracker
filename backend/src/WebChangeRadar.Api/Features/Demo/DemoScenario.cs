using System.Net;
using WebChangeRadar.Api.Services.Fetching;

namespace WebChangeRadar.Api.Features.Demo;

public static class DemoScenario
{
    public const int MaxChanges = 20;
    public static string PageUrl(Guid monitorId) => $"/api/demo/pages/{monitorId}";

    public static string Html(int revision) => $$"""
        <!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Concurso público · Página de exemplo</title>
        <style>body{color:#eae9e5;background:#161618;font:16px/1.7 system-ui;max-width:680px;margin:64px auto;padding:24px}small{color:#ff7566}main{border:1px solid #37373a;border-radius:8px;padding:24px}a{color:inherit}</style></head>
        <body><small>WEBCHANGE RADAR · CONCURSO FICTÍCIO PARA DEMONSTRAÇÃO</small>
        <p>Este concurso é um exemplo, sem inscrições reais. Ao simular uma mudança no painel, o prazo abaixo é prorrogado em cinco dias.</p>
        <main><h1>Concurso público — Prefeitura de Vila Aurora</h1>
        <p>Edital nº 01/2027 · Analista de Tecnologia da Informação</p>
        <p>Vagas: 20 · Jornada: 40 horas semanais</p>
        <h2>Inscrições</h2>
        <p>Prazo de inscrição: até {{new DateOnly(2027, 2, 1).AddDays(revision * 5).ToString("dd/MM/yyyy", System.Globalization.CultureInfo.InvariantCulture)}}, às 23h59.</p>
        <p>Taxa de inscrição: R$ 120,00.</p>
        <h2>Comunicados</h2>
        <p>{{(revision == 0 ? "Inscrições abertas. Consulte os requisitos e as etapas no edital." : "Prazo de inscrição prorrogado. Os demais itens do edital permanecem inalterados.")}}</p></main>
        <p><a href="/dashboard">Voltar ao painel</a></p></body></html>
        """;

    public static PageFetchResult Fetch(int revision) =>
        new(Html(revision), null, null, HttpStatusCode.OK);
}
