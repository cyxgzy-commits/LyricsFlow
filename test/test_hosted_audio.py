import unittest
from unittest.mock import patch
from urllib.parse import unquote
import wave

from fastapi.testclient import TestClient
from api import youtube as service

LINK = "https://www.youtube.com/watch?v=Ab1-Xy_2345"
HEADERS = {"X-LyricFlow": "1", "Authorization": "Bearer sample"}
META = {"title": "試験", "uploader": "A", "language": "ja", "duration": 1}


def silence(url, folder, stopped):
    assert url == LINK
    source = folder / "source.wav"
    with wave.open(str(source), "w") as f:
        f.setparams((1, 2, 44100, 44100, "NONE", ""))
        f.writeframes(bytes(88200))
    return source, META


class HostedImport(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(service.app)
        self.addCleanup(self.client.close)

    def test_validation(self):
        with patch.object(service, "convert") as process, patch.object(service, "authorize") as auth:
            for value in ("http://localhost/", LINK + "&list=x", "", 1, None):
                self.assertEqual(self.post(value).status_code, 400)
            self.assertEqual(self.client.post("/api/youtube", json={"url": LINK},
                headers={**HEADERS, "Origin": "https://other.invalid"}).status_code, 403)
            auth.assert_not_called()
            auth.side_effect = service.ImportFailure("no", 401)
            self.assertEqual(self.post().status_code, 401)
            process.assert_not_called()

    def post(self, value=LINK):
        return self.client.post("/api/youtube", headers=HEADERS, json={"url": value})

    @patch.dict(service.os.environ, SUPABASE_URL="https://test.supabase.co", SUPABASE_PUBLISHABLE_KEY="sb_publishable_test")
    def test_membership(self):
        with patch.object(service.requests, "post") as mock:
            with self.assertRaises(service.ImportFailure):
                service.authorize("")
            mock.assert_not_called()
            mock.return_value.status_code = 200
            mock.return_value.json.return_value = False
            with self.assertRaises(service.ImportFailure):
                service.authorize("Bearer test")
            mock.return_value.json.return_value = True
            service.authorize("Bearer test")
            self.assertEqual(mock.call_args.args[0], "https://test.supabase.co/rest/v1/rpc/lyricflow_allowed")

    @patch.object(service, "authorize")
    @patch.object(service, "fetch_source", side_effect=silence)
    def test_convert_silence_and_cleanup(self, source, auth):
        response = self.post()
        auth.assert_called_once_with(HEADERS["Authorization"])
        self.assertEqual(response.status_code, 200, response.content[:100])
        self.assertEqual(response.headers["content-type"], "audio/mpeg")
        self.assertIn("試験", unquote(response.headers["x-lyricflow-track"]))
        self.assertEqual(len(response.content), int(response.headers["x-lyricflow-bytes"]))
        self.assertTrue(response.content.startswith(b"ID3"))
        self.assertFalse(source.call_args.args[1].exists())

    @patch.object(service, "authorize")
    def test_stream_large_file(self, auth):
        size = 5 * 1024 * 1024
        def large(url, folder, stopped):
            (folder / "result.mp3").write_bytes(bytes(size))
            return size, "%7B%7D"
        with patch.object(service, "convert", side_effect=large):
            response = self.post()
            self.assertNotIn("content-length", response.headers)
            self.assertEqual(len(response.content), size)

    def test_limits(self):
        for fields in ({"is_live": True}, {"has_drm": True}, {"duration": 3601}, {"filesize": 101*1024*1024}):
            with self.assertRaises(service.ImportFailure):
                service.check_track({**META, **fields})


if __name__ == "__main__":
    unittest.main()
