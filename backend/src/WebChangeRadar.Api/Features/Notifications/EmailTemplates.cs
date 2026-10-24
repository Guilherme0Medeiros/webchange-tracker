using System.Globalization;
using System.Net;

namespace WebChangeRadar.Api.Features.Notifications;

internal static class EmailTemplates
{
    private static string Encode(string value) => WebUtility.HtmlEncode(value);

    public static string Change(ChangeEmail email, string link) => Layout(
        "Uma página que você acompanha acabou de mudar.", "ALTERAÇÃO DETECTADA",
        "Tem novidade na página.",
        "O Radar encontrou uma mudança no conteúdo que você acompanha. Abra os detalhes para comparar as versões.",
        $"""
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0;border:1px solid #38383a;border-radius:8px;background-color:#262628;">
          <tr><td style="padding:20px;">
            <p style="margin:0 0 8px;color:#a4a4a9;font-size:11px;letter-spacing:1px;">MONITOR</p>
            <p style="margin:0 0 18px;color:#edebe8;font-size:18px;font-weight:bold;overflow-wrap:anywhere;word-break:break-word;">{Encode(email.MonitorName)}</p>
            <p style="margin:0 0 6px;color:#a4a4a9;font-size:12px;">Página acompanhada</p>
            <p style="margin:0 0 18px;color:#edebe8;font-size:13px;line-height:21px;overflow-wrap:anywhere;word-break:break-all;">{Encode(email.Url)}</p>
            <p style="margin:0;color:#a4a4a9;font-size:12px;line-height:20px;">Detectada em {Encode(email.DetectedAt.ToString("dd/MM/yyyy 'às' HH:mm 'UTC'", CultureInfo.InvariantCulture))}</p>
          </td></tr>
        </table>
        """,
        "Ver o que mudou", link,
        "Você recebeu este alerta porque ativou os e-mails deste monitor. Para desativá-los, edite o monitor no Radar.");

    public static string Confirmation(string link) => Layout(
        "Confirme seu endereço para receber os alertas do Radar.", "CONFIRMAÇÃO DE E-MAIL",
        "Seu Radar está quase pronto.",
        "Confirme seu endereço de e-mail para receber um aviso quando uma página que você acompanha mudar.",
        """
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0;border:1px solid #38383a;border-radius:8px;background-color:#262628;">
          <tr><td style="padding:20px;color:#edebe8;font-size:14px;line-height:23px;">
            Depois de confirmar, ative os alertas por e-mail nos monitores que deseja acompanhar. Você escolhe quais páginas geram avisos.
          </td></tr>
        </table>
        """,
        "Confirmar meu e-mail", link,
        "Se você não solicitou esta confirmação, pode ignorar esta mensagem.");

    private static string Layout(string preview, string label, string title, string description,
        string content, string action, string link, string footer) => $$"""
        <!doctype html>
        <html lang="pt-BR">
        <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{{Encode(title)}}</title></head>
        <body style="margin:0;padding:0;background-color:#161618;color:#edebe8;font-family:'Segoe UI',Arial,sans-serif;">
          <div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;overflow:hidden;mso-hide:all;">{{Encode(preview)}}</div>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#161618">
            <tr><td align="center" style="padding:32px 12px;">
              <!--[if mso]><table role="presentation" width="600"><tr><td><![endif]-->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;table-layout:fixed;">
                <tr><td style="padding:0 8px 24px;color:#edebe8;font-size:16px;font-weight:bold;letter-spacing:-0.3px;">
                  <span style="color:#ff7366;">&#9678;</span>&nbsp; WebChange Radar
                </td></tr>
                <tr><td style="border:1px solid #38383a;border-top:3px solid #ff7366;border-radius:10px;background-color:#1d1d20;padding:28px 24px;">
                  <p style="margin:0 0 16px;color:#ff7366;font-family:Consolas,monospace;font-size:11px;letter-spacing:1.5px;">{{Encode(label)}}</p>
                  <h1 style="margin:0 0 16px;color:#edebe8;font-size:28px;line-height:35px;letter-spacing:-0.7px;">{{Encode(title)}}</h1>
                  <p style="margin:0;color:#b9b9be;font-size:15px;line-height:25px;">{{Encode(description)}}</p>
                  {{content}}
                  <table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="#ff7366" style="border-radius:6px;mso-padding-alt:14px 24px;">
                    <a href="{{Encode(link)}}" style="display:inline-block;padding:14px 24px;border:1px solid #ff7366;border-radius:6px;color:#161618;font-size:14px;font-weight:bold;text-decoration:none;text-align:center;">{{Encode(action)}} &rarr;</a>
                  </td></tr></table>
                  <p style="margin:24px 0 8px;color:#a4a4a9;font-size:12px;line-height:20px;">Se o botão não abrir, copie e cole este link no navegador:</p>
                  <p style="margin:0;font-size:12px;line-height:20px;overflow-wrap:anywhere;word-break:break-all;"><a href="{{Encode(link)}}" style="color:#edebe8;text-decoration:underline;">{{Encode(link)}}</a></p>
                </td></tr>
                <tr><td style="padding:22px 8px;color:#a4a4a9;font-size:12px;line-height:20px;">
                  <p style="margin:0 0 12px;">{{Encode(footer)}}</p>
                  <p style="margin:0;color:#77777f;">WebChange Radar &middot; Acompanhe páginas. Saiba o que mudou.</p>
                </td></tr>
              </table>
              <!--[if mso]></td></tr></table><![endif]-->
            </td></tr>
          </table>
        </body>
        </html>
        """;
}
