"""The free model kept in the back. Swap this file to change provider."""
import json
import time

import httpx

from . import config


class ModelError(Exception):
    pass


def available() -> bool:
    return bool(config.GEMINI_API_KEY)


def complete_json(system: str, user: str) -> dict:
    body = {
        "systemInstruction": {"parts": [{"text": system}]},
        "contents": [{"role": "user", "parts": [{"text": user}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.2},
    }
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{config.GEMINI_MODEL}:generateContent"
    for attempt in (1, 2):
        try:
            # The key goes in a header so it never appears in a URL or a log.
            r = httpx.post(url, json=body, headers={"x-goog-api-key": config.GEMINI_API_KEY}, timeout=60)
        except httpx.HTTPError:
            raise ModelError("The AI service could not be reached.")
        if r.status_code == 429 and attempt == 1:
            time.sleep(20)
            continue
        if r.status_code != 200:
            raise ModelError("The free AI limit is used up for now." if r.status_code == 429 else f"The AI service returned {r.status_code}.")
        try:
            value = json.loads(r.json()["candidates"][0]["content"]["parts"][0]["text"])
        except (KeyError, IndexError, TypeError, ValueError):
            raise ModelError("The AI reply could not be read.")
        if not isinstance(value, dict):
            raise ModelError("The AI reply could not be read.")
        return value
    raise ModelError("The free AI limit is used up for now.")
