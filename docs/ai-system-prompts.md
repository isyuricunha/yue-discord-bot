# AI system prompts

AI identities and personalities are deployment configuration, not runtime-provider configuration.

## Discord assistant

Use `DISCORD_AI_SYSTEM_PROMPT_PATH` to select the system prompt used by the Discord chat completions (the OpenAI-compatible provider runtime).

Default container path:

```env
DISCORD_AI_SYSTEM_PROMPT_PATH=/app/prompts/system_prompt.txt
```

The Discord system prompt is separate from the panel assistant prompt: each assistant keeps its own identity and behavior.

## Panel assistant

Use `PANEL_AI_SYSTEM_PROMPT_PATH` to select the panel assistant system prompt.

Default container path:

```env
PANEL_AI_SYSTEM_PROMPT_PATH=/app/prompts/panel_ai_system_prompt.txt
```

## Customizing identity

The application does not impose a character name or persona. Define the assistant identity, name, personality, tone, and deployment-specific behavior inside the prompt files.

Templates are available at:

- `prompts/system_prompt.example.txt`
- `prompts/panel_ai_system_prompt.example.txt`

## Legacy variables

The following variable remains a temporary compatibility alias:

- `PANEL_AI_PROMPT_PATH`

The generic variable takes precedence when both names are configured.
