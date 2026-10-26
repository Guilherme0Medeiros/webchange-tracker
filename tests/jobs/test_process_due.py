import importlib.util
import io
from pathlib import Path
import unittest
from urllib.error import HTTPError, URLError

spec = importlib.util.spec_from_file_location(
    "process_due", Path(__file__).resolve().parents[2] / "scripts" / "process_due.py")
scheduler = importlib.util.module_from_spec(spec)
spec.loader.exec_module(scheduler)

ENV = {"WEBCHANGE_API_URL": "https://example.onrender.com/", "INTERNAL_JOBS_TOKEN": "test-secret"}
READY = b'{"service":"WebChangeRadar.Api","status":"ready"}'


class Response(io.BytesIO):
    status = 200


class Transport:
    def __init__(self, *responses):
        self.responses = iter(responses)
        self.requests = []

    def open(self, request, timeout):
        self.requests.append((request, timeout))
        response = next(self.responses)
        if isinstance(response, Exception):
            raise response
        return Response(response)


class SchedulerTests(unittest.TestCase):
    def test_wakes_api_without_token_then_posts_once(self):
        transport = Transport(URLError("sensitive-details"), READY, b'{"processed":2,"emailsProcessed":1}')
        sleeps = []
        self.assertEqual([2, 1], scheduler.process_due(ENV, transport, sleeps.append))
        self.assertEqual([5], sleeps)
        self.assertEqual(["GET", "GET", "POST"], [request.method for request, _ in transport.requests])
        self.assertNotIn("Authorization", transport.requests[0][0].headers)
        request, timeout = transport.requests[-1]
        self.assertEqual("Bearer test-secret", request.headers["Authorization"])
        self.assertEqual("https://example.onrender.com/internal/jobs/process-due", request.full_url)
        self.assertEqual(180, timeout)

    def test_post_timeout_is_not_retried_or_leaked(self):
        transport = Transport(READY, URLError("test-secret"))
        with self.assertRaises(scheduler.ScheduleError) as caught:
            scheduler.process_due(ENV, transport)
        self.assertNotIn("test-secret", str(caught.exception))
        self.assertEqual(2, len(transport.requests))

    def test_rejects_bad_configuration_before_any_request(self):
        for origin in ["http://example.com", "https://user:pass@example.com", "https://example.com/api",
                       "https://example.com?key=test-secret", "https://example.com:invalid", ""]:
            with self.subTest(origin=origin), self.assertRaises(scheduler.ScheduleError):
                scheduler.settings({**ENV, "WEBCHANGE_API_URL": origin})
        for token in ["", " ", "test-secret\r\nother"]:
            with self.subTest(token=token), self.assertRaises(scheduler.ScheduleError):
                scheduler.settings({**ENV, "INTERNAL_JOBS_TOKEN": token})

    def test_not_ready_never_sends_credentials(self):
        transport = Transport(*([b'{"service":"Other","status":"ready"}'] * 6))
        with self.assertRaises(scheduler.ScheduleError):
            scheduler.process_due(ENV, transport, lambda _: None)
        self.assertEqual(6, len(transport.requests))
        self.assertTrue(all(request.method == "GET" for request, _ in transport.requests))

    def test_post_http_failure_is_safe_and_not_retried(self):
        transport = Transport(READY, HTTPError("sensitive-url", 401, "test-secret", {}, None))
        with self.assertRaisesRegex(scheduler.ScheduleError, "HTTP 401") as caught:
            scheduler.process_due(ENV, transport)
        self.assertNotIn("test-secret", str(caught.exception))
        self.assertEqual(2, len(transport.requests))

    def test_refuses_redirects_including_authenticated_posts(self):
        handler = scheduler.NoRedirects()
        self.assertIsNone(handler.redirect_request(None, None, 302, "Found", {}, "https://other.test"))

    def test_validates_response_without_printing_it(self):
        for body in [b'not-json', b'{"processed":true,"emailsProcessed":0}',
                     b'{"processed":-1,"emailsProcessed":0}', b'x' * 65537]:
            with self.subTest(body=body[:40]), self.assertRaises(scheduler.ScheduleError):
                scheduler.process_due(ENV, Transport(READY, body))


if __name__ == "__main__":
    unittest.main()
