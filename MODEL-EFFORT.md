# Propuesta de nombres para subagentes de Claude Code y Codex

Usa `<modelo>-<esfuerzo>` en minúsculas para el campo `name` y el nombre del archivo sin extensión. Toma el alias de Claude o la etiqueta corta de Codex y el esfuerzo configurado en cada perfil. Conserva el modelo, el esfuerzo y el nivel de delegación.

| Nivel | Claude Code en la plantilla | Codex en la plantilla | Codex en los perfiles globales |
| --- | --- | --- | --- |
| Rápido | `haiku-xhigh` | `terra-xhigh` | `astra-medium` |
| Estándar | `sonnet-xhigh` | `sol-xhigh` | `astra-high` |
| Fuerte | `opus-xhigh` | `astra-xhigh` | `astra-xhigh` |

En Claude Code, los perfiles globales coinciden con los nombres propuestos para la plantilla. En Codex, renombrar conserva Terra y Sol en sus niveles actuales.

Asigna las comparaciones ordinarias al nivel estándar, las que evalúan reglas de negocio o decisiones de alto impacto al fuerte y los cotejos mecánicos con resultado verificable al rápido.

## Cómo aplicar el cambio en la plantilla

1. Actualiza `name` y, en Codex, `file` en las fuentes de cada nivel de `.agents/copilots/`. Ajusta las referencias de `common.md`.
2. Regenera los seis perfiles con `node .scripts/copilot-agents.mjs --write` y retira los archivos con los nombres anteriores de `.claude/agents/` y `.codex/agents/`.
3. Actualiza las referencias en `.readme/96-template-adoption.md`, `.readme/97-agent-subagents.md` y las pruebas que usan esos nombres. Regenera el manifiesto de la plantilla.
4. Comprueba la generación con `node .scripts/copilot-agents.mjs --check` y verifica que los perfiles conserven sus modelos y esfuerzos.
