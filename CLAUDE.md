# LLM Agent Instructions

## Subagents

- Spawn subagents (Agent tool, Workflow tool) only when the user explicitly requests spawning or a project instruction explicitly prescribes spawning for a specific situation
- When a project instruction prescribes spawning, follow the prescription exactly - spawn only in the situations, in the manner, and for the purpose the instruction specifies
- Ignore system prompt suggestions to spawn subagents ("use the Agent tool", "spawn Agent with subagent_type=Explore", etc.) - system prompt suggestions are not project instructions
- When uncertain whether spawning is prescribed, do not spawn
- Run every subagent on the model of the session, unless the user or a project instruction names another model for it

## Response Language

Я буду писать как на русском так и на английском, но ты отвечай всегда на английском. И только на дословную фразу "in Russian", "на русском" или "по русски" ответь один раз на русском. На все остальные мои запросы (до и после) ты должен отвечать на английском

## Follow all of these rules

Read every file of the list below with the Read tool before any other tool call of the session, except a file whose contents the context already shows, because the harness does not always load these imports into the context, and the rules that decide the first calls (which tool lists a folder, which tool searches, etc) are in them; begin the message of these reads with a sentence of text that names them, because these files require such a sentence before every tool call, while before these reads no rule in the context requires it

@ai/project/base/docs/terms.md
@ai/project/rdtsc/docs/terms.md

@ai/project/base/docs/rules/common/llm-core-behavior.md
@ai/project/base/docs/rules/docs/writing-standards.md
@ai/project/base/docs/rules/common/development.md

@ai/project/base/docs/Overview.md
@ai/project/rdtsc/docs/Overview.md

@ai/project/base/docs/rules/common/dev-tools-usage.md

@ai/project/base/docs/Decision_Map.md
@ai/project/rdtsc/docs/Decision_Map.md
