"""One scheduler tick. Credentials come only from the process environment."""

import json
import os
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener


class ScheduleError(Exception):
    pass


class NoRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def settings(environment):
    origin = environment.get("WEBCHANGE_API_URL", "").strip().rstrip("/")
    try:
        parsed = urlsplit(origin)
        valid = (parsed.scheme == "https" and parsed.hostname and parsed.port in (None, 443)
                 and not parsed.username and not parsed.password and not parsed.query
                 and not parsed.fragment and not parsed.path
                 and not any(character.isspace() for character in origin))
    except ValueError:
        valid = False
    if not valid:
        raise ScheduleError("Configure WEBCHANGE_API_URL com a origem HTTPS da API, sem caminho.")
    token = environment.get("INTERNAL_JOBS_TOKEN", "")
    if not token.strip() or any(character in token for character in "\r\n"):
        raise ScheduleError("Configure INTERNAL_JOBS_TOKEN com o mesmo segredo do Render.")
    return origin, token


def request_json(opener, origin, path, timeout, token=None):
    headers = {"Accept": "application/json"}
    if token is not None:
        headers["Authorization"] = "Bearer " + token
    request = Request(origin + path, data=b"" if token is not None else None,
                      headers=headers, method="POST" if token is not None else "GET")
    try:
        with opener.open(request, timeout=timeout) as response:
            if response.status != 200:
                raise ScheduleError("A API retornou uma resposta inesperada.")
            payload = response.read(65537)
            if len(payload) > 65536:
                raise ScheduleError("A resposta da API excedeu o limite esperado.")
            result = json.loads(payload)
            if not isinstance(result, dict):
                raise ValueError()
            return result
    except HTTPError as error:
        # Never print response bodies, headers, credentials or transport exceptions.
        raise ScheduleError(f"A API retornou HTTP {error.code}.") from None
    except (URLError, TimeoutError, OSError):
        raise ScheduleError("Não foi possível concluir a conexão HTTPS com a API.") from None
    except (ValueError, UnicodeError):
        raise ScheduleError("A API não retornou o JSON esperado.") from None


def process_due(environment, opener=None, sleep=time.sleep):
    origin, token = settings(environment)
    opener = opener or build_opener(NoRedirects())
    for attempt in range(6):
        try:
            readiness = request_json(opener, origin, "/health/ready", timeout=30)
            if readiness.get("service") != "WebChangeRadar.Api" or readiness.get("status") != "ready":
                raise ScheduleError("A API ainda não está pronta.")
            break
        except ScheduleError:
            if attempt == 5:
                raise ScheduleError("A API não ficou pronta. Verifique o serviço, o banco e as migrations.") from None
            sleep(5)

    # A timed-out POST may already have run: leave retries to the next scheduled tick.
    result = request_json(opener, origin, "/internal/jobs/process-due", timeout=180, token=token)
    counts = [result.get("processed"), result.get("emailsProcessed")]
    if any(type(value) is not int or value < 0 for value in counts):
        raise ScheduleError("O processamento não retornou as contagens esperadas.")
    return counts


def main():
    try:
        processed, emails = process_due(os.environ)
        print(f"Processamento concluído: {processed} verificações; {emails} entregas de e-mail processadas.")
        return 0
    except ScheduleError as error:
        print(str(error), file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
