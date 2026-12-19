"""The Whisper request goes through httpx for real (a mock transport), so library changes show up here."""

import json

import httpx


def test_sends_multipart_with_word_timestamps(tmp_path, monkeypatch):
    from savieclip_worker.config import settings
    from savieclip_worker.transcribe import openai_compat

    object.__setattr__(settings, "transcribe_api_key", "test-key")
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["body"] = request.read().decode("latin-1")
        seen["auth"] = request.headers["authorization"]
        return httpx.Response(200, json={
            "text": "Grace is enough.",
            "segments": [{"text": "Grace is enough."}],
            "words": [{"word": "Grace", "start": 0.0, "end": 0.4}, {"word": "is", "start": 0.4, "end": 0.6},
                      {"word": "enough", "start": 0.6, "end": 1.1}],
        })

    t = openai_compat.OpenAICompatTranscriber()
    t.client = httpx.Client(base_url="https://api.example.test/v1", transport=httpx.MockTransport(handler),
                            headers={"Authorization": "Bearer test-key"})
    audio = tmp_path / "part0.mp3"
    audio.write_bytes(b"ID3fake")
    words = t._request(audio, "en", ["Ephesians"])

    body = seen["body"]
    assert seen["auth"] == "Bearer test-key"
    assert body.count('name="timestamp_granularities[]"') == 2
    assert 'name="model"' in body and 'name="language"' in body and 'name="prompt"' in body
    assert 'filename="part0.mp3"' in body
    assert [w["w"] for w in words][0] == "Grace"
    assert json.dumps(words)
