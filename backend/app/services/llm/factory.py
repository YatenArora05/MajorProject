from app.config import Settings
from app.services.llm.providers import ClaudeProvider, GeminiProvider, LLMProvider, OllamaProvider, OpenRouterProvider, ProviderError


def create_llm_provider(settings: Settings) -> LLMProvider:
    """Choose the sole LLM provider from configuration and enforce privacy mode."""
    if settings.privacy_mode == "local" and settings.llm_provider != "ollama":
        raise ValueError("PRIVACY_MODE=local requires LLM_PROVIDER=ollama.")
    if settings.privacy_mode == "cloud" and settings.llm_provider not in {"claude", "gemini", "openrouter"}:
        raise ValueError("PRIVACY_MODE=cloud requires LLM_PROVIDER=claude, gemini, or openrouter.")
    if settings.llm_provider == "claude":
        if not settings.anthropic_api_key:
            raise ValueError("ANTHROPIC_API_KEY is required when LLM_PROVIDER=claude.")
        provider: LLMProvider = ClaudeProvider(settings)
    elif settings.llm_provider == "gemini":
        if not settings.gemini_api_key:
            raise ValueError("GEMINI_API_KEY is required when LLM_PROVIDER=gemini.")
        provider = GeminiProvider(settings)
    elif settings.llm_provider == "openrouter":
        if not settings.openrouter_api_key:
            raise ValueError("OPENROUTER_API_KEY is required when LLM_PROVIDER=openrouter.")
        provider = OpenRouterProvider(settings)
    else:
        provider = OllamaProvider(settings)
    if settings.privacy_mode == "redacted":
        return RedactedOnlyProvider(provider)
    return provider


class RedactedOnlyProvider:
    """Prevent cloud or local LLM requests unless callers attest the prompt was redacted."""

    def __init__(self, provider: LLMProvider) -> None:
        self._provider = provider

    def generate(self, prompt: str, *, redacted: bool = False) -> str:
        if not redacted:
            raise ProviderError("PRIVACY_MODE=redacted requires a redacted LLM prompt.")
        return self._provider.generate(prompt, redacted=True)
