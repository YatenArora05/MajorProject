from typing import Protocol

import httpx

from app.config import Settings


class ProviderError(RuntimeError):
    """Raised when an LLM provider cannot complete a request safely."""


class LLMProvider(Protocol):
    def generate(self, prompt: str, *, redacted: bool = False) -> str:
        """Generate a response; prompt bodies must never be logged."""


class OllamaProvider:
    def __init__(self, settings: Settings) -> None:
        self._model = settings.ollama_model
        self._url = f"{settings.ollama_base_url.rstrip('/')}/api/generate"

    def generate(self, prompt: str, *, redacted: bool = False) -> str:
        del redacted
        try:
            response = httpx.post(
                self._url,
                json={"model": self._model, "prompt": prompt, "stream": False},
                timeout=120.0,
            )
            response.raise_for_status()
            result = response.json().get("response")
        except (httpx.HTTPError, ValueError):
            # Do not include request bodies or provider response bodies in errors.
            raise ProviderError("The local LLM provider request failed.") from None
        if not isinstance(result, str) or not result:
            raise ProviderError("The local LLM provider returned an invalid response.")
        return result


class ClaudeProvider:
    def __init__(self, settings: Settings) -> None:
        self._api_key = settings.anthropic_api_key

    def generate(self, prompt: str, *, redacted: bool = False) -> str:
        del redacted
        try:
            response = httpx.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "x-api-key": self._api_key,
                    "anthropic-version": "2023-06-01",
                    "content-type": "application/json",
                },
                json={
                    "model": "claude-3-5-sonnet-latest",
                    "max_tokens": 2048,
                    "messages": [{"role": "user", "content": prompt}],
                },
                timeout=120.0,
            )
            response.raise_for_status()
            content = response.json().get("content", [])
        except (httpx.HTTPError, ValueError):
            # Provider payloads may contain confidential tender/bid content.
            raise ProviderError("The configured cloud LLM provider request failed.") from None
        text = "".join(
            block.get("text", "")
            for block in content
            if isinstance(block, dict) and block.get("type") == "text"
        )
        if not text:
            raise ProviderError("The configured cloud LLM provider returned an invalid response.")
        return text
