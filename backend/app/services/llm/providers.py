import json
from collections.abc import Iterator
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
                json={
                    "model": self._model,
                    "prompt": prompt,
                    "format": "json",
                    "think": False,
                    "options": {"num_predict": 1100},
                    "stream": False,
                },
                timeout=httpx.Timeout(300.0, connect=10.0),
            )
            response.raise_for_status()
            result = response.json().get("response")
        except httpx.ConnectTimeout:
            raise ProviderError(
                "Timed out connecting to Ollama. Check OLLAMA_BASE_URL and that the service is running."
            ) from None
        except httpx.ReadTimeout:
            raise ProviderError(
                "Ollama took too long to generate a response. Use a smaller model or reduce the evidence context."
            ) from None
        except httpx.ConnectError:
            raise ProviderError(
                "Cannot connect to Ollama. Start the service at OLLAMA_BASE_URL."
            ) from None
        except httpx.HTTPStatusError as exc:
            if exc.response.status_code == 404:
                raise ProviderError(
                    f"Ollama model '{self._model}' is unavailable. Pull it with "
                    f"`ollama pull {self._model}`."
                ) from None
            raise ProviderError(
                f"Ollama returned HTTP {exc.response.status_code}."
            ) from None
        except ValueError:
            raise ProviderError("Ollama returned an invalid JSON response. Check the configured model and service version.") from None
        except httpx.HTTPError:
            # Do not include request bodies or provider response bodies in errors.
            raise ProviderError("Ollama request failed due to a network or protocol error.") from None
        if not isinstance(result, str) or not result:
            raise ProviderError("The local LLM provider returned an invalid response.")
        return result

    def generate_stream(self, prompt: str, *, redacted: bool = False) -> Iterator[str]:
        """Yield generated text chunks as Ollama produces them."""
        del redacted
        try:
            with httpx.stream(
                "POST",
                self._url,
                json={
                    "model": self._model,
                    "prompt": prompt,
                    "format": "json",
                    "think": False,
                    "options": {"num_predict": 1100},
                    "stream": True,
                },
                timeout=httpx.Timeout(300.0, connect=10.0),
            ) as response:
                response.raise_for_status()
                for line in response.iter_lines():
                    if not line:
                        continue
                    payload = json.loads(line)
                    chunk = payload.get("response")
                    if isinstance(chunk, str) and chunk:
                        yield chunk
        except httpx.ConnectTimeout:
            raise ProviderError(
                "Timed out connecting to Ollama. Check OLLAMA_BASE_URL and that the service is running."
            ) from None
        except httpx.ReadTimeout:
            raise ProviderError(
                "Ollama took too long to generate a response. Use a smaller model or reduce the evidence context."
            ) from None
        except httpx.ConnectError:
            raise ProviderError(
                "Cannot connect to Ollama. Start the service at OLLAMA_BASE_URL."
            ) from None
        except httpx.HTTPStatusError as exc:
            if exc.response.status_code == 404:
                raise ProviderError(
                    f"Ollama model '{self._model}' is unavailable. Pull it with "
                    f"`ollama pull {self._model}`."
                ) from None
            raise ProviderError(
                f"Ollama returned HTTP {exc.response.status_code}."
            ) from None
        except ValueError:
            raise ProviderError("Ollama returned an invalid JSON stream. Check the configured model and service version.") from None
        except httpx.HTTPError:
            # Do not include request bodies or provider response bodies in errors.
            raise ProviderError("Ollama request failed due to a network or protocol error.") from None


class GeminiProvider:
    """Google Gemini Developer API provider; API keys stay on the backend."""

    _API_ROOT = "https://generativelanguage.googleapis.com/v1beta/models"

    def __init__(self, settings: Settings) -> None:
        self._api_key = settings.gemini_api_key
        self._model = settings.gemini_model
        self._url = f"{self._API_ROOT}/{self._model}:generateContent"

    def generate(self, prompt: str, *, redacted: bool = False) -> str:
        del redacted
        try:
            response = httpx.post(
                self._url,
                headers={"x-goog-api-key": self._api_key},
                json={
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": {
                        "responseMimeType": "application/json",
                        "temperature": 0.1,
                        "maxOutputTokens": 4096,
                    },
                },
                timeout=httpx.Timeout(180.0, connect=15.0),
            )
            response.raise_for_status()
            payload = response.json()
        except httpx.ConnectTimeout:
            raise ProviderError("Timed out connecting to Gemini. Check your internet connection and proxy settings.") from None
        except httpx.TimeoutException:
            raise ProviderError("Gemini took too long to respond. Try the upload again in a moment.") from None
        except httpx.ConnectError:
            raise ProviderError("Could not reach Gemini. Check your internet connection and proxy settings.") from None
        except httpx.HTTPStatusError as exc:
            status_code = exc.response.status_code
            if status_code in (401, 403):
                raise ProviderError("Gemini rejected the API key or this project does not have model access. Check GEMINI_API_KEY.") from None
            if status_code == 404:
                raise ProviderError(f"Gemini model '{self._model}' is unavailable to this API key. Check GEMINI_MODEL.") from None
            if status_code == 429:
                raise ProviderError("Gemini free-tier rate limit or quota reached. Wait and retry, or check the project quota in AI Studio.") from None
            raise ProviderError(f"Gemini returned HTTP {status_code}.") from None
        except ValueError:
            raise ProviderError("Gemini returned an invalid JSON response.") from None
        except httpx.HTTPError:
            raise ProviderError("Gemini request failed due to a network or protocol error.") from None

        candidates = payload.get("candidates", [])
        if not candidates:
            raise ProviderError("Gemini returned no answer. The prompt may have been blocked by a safety filter.")
        parts = candidates[0].get("content", {}).get("parts", [])
        text = "".join(part.get("text", "") for part in parts if isinstance(part, dict))
        if not text:
            raise ProviderError("Gemini returned an empty answer.")
        return text


class OpenRouterProvider:
    """OpenAI-compatible OpenRouter chat API provider."""

    def __init__(self, settings: Settings) -> None:
        self._api_key = settings.openrouter_api_key
        self._model = settings.openrouter_model
        self._url = f"{settings.openrouter_base_url.rstrip('/')}/chat/completions"

    def generate(self, prompt: str, *, redacted: bool = False) -> str:
        del redacted
        try:
            response = httpx.post(
                self._url,
                headers={
                    "Authorization": f"Bearer {self._api_key}",
                    "HTTP-Referer": "http://localhost:5173",
                    "X-Title": "BidCheck",
                },
                json={
                    "model": self._model,
                    "messages": [{"role": "user", "content": prompt}],
                    "response_format": {"type": "json_object"},
                    "temperature": 0.1,
                    "max_tokens": 4096,
                    "stream": False,
                },
                timeout=httpx.Timeout(180.0, connect=15.0),
            )
            response.raise_for_status()
            payload = response.json()
        except httpx.ConnectTimeout:
            raise ProviderError("Timed out connecting to OpenRouter. Check your internet connection or proxy settings.") from None
        except httpx.TimeoutException:
            raise ProviderError("OpenRouter took too long to respond. Retry the extraction in a moment.") from None
        except httpx.ConnectError:
            raise ProviderError("Could not reach OpenRouter. Check your internet connection or proxy settings.") from None
        except httpx.HTTPStatusError as exc:
            status_code = exc.response.status_code
            if status_code in (401, 403):
                raise ProviderError("OpenRouter rejected the API key. Check OPENROUTER_API_KEY.") from None
            if status_code == 402:
                raise ProviderError("OpenRouter requires credits for the selected route. Check that OPENROUTER_MODEL is openrouter/free.") from None
            if status_code == 404:
                raise ProviderError(f"OpenRouter model route '{self._model}' was not found.") from None
            if status_code == 429:
                raise ProviderError("OpenRouter free-tier rate limit reached. Wait and retry.") from None
            raise ProviderError(f"OpenRouter returned HTTP {status_code}.") from None
        except ValueError:
            raise ProviderError("OpenRouter returned an invalid JSON response.") from None
        except httpx.HTTPError:
            raise ProviderError("OpenRouter request failed due to a network or protocol error.") from None

        choices = payload.get("choices", []) if isinstance(payload, dict) else []
        if not choices or not isinstance(choices[0], dict):
            raise ProviderError("OpenRouter returned no model response.")
        message = choices[0].get("message", {})
        content = message.get("content") if isinstance(message, dict) else None
        if isinstance(content, str):
            text = content
        elif isinstance(content, list):
            text = "".join(
                part.get("text", "")
                for part in content
                if isinstance(part, dict) and isinstance(part.get("text"), str)
            )
        else:
            text = ""
        if not text:
            raise ProviderError("OpenRouter returned an empty model response.")
        return text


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
