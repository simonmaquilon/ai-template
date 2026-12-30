# Revisar los prompts de alto impacto antes de entregarlos

La regla actual ya pide que el nivel fuerte analice las instrucciones de alto impacto, pero no menciona los prompts. En una sesión real se entregó un prompt corto para cambiar código de alto impacto sin ese análisis. Este ajuste aclara la regla que existe, sin agregar otra.

## Decisiones tomadas

- Cubre solo los prompts de alto impacto. Los demás no necesitan ese análisis.
- Usa niveles y no nombres de perfiles, porque cada cliente asigna los suyos. En Codex, `astra-xhigh` es el nivel estándar y el fuerte es `astra-max`.
- Los encargos al propio nivel fuerte quedan fuera, para que un análisis no exija otro análisis previo.

## Cambios en `.agents/instructions/14-delegation.md`

Reemplaza estas tres reglas en su mismo lugar y orden. Las otras tres del grupo no cambian.

1. La que empieza con «Treat recommending, designing»:

   ```text
   - Treat recommending, designing, or giving instructions to build or change something as deciding too, even when it starts with a question or ends in a short prompt, and classify it the same way before presenting or sending it.
   ```

2. La que empieza con «When that impact is high»:

   ```text
   - When that impact is high, have the strong tier analyze the recommendation, design, or instructions, including the final text of a prompt for another session, tool, or person, before the session presents them to the user or sends them outside the session; a brief to the strong tier itself needs no such analysis.
   ```

3. La que empieza con «Answer in the session, without that analysis»:

   ```text
   - Answer in the session, without that analysis, a question whose answer is not high-impact; a prompt whose impact is not high needs no such analysis either.
   ```

## Pasos

1. Lee `AGENTS.md` y los módulos que correspondan antes de editar.
2. Actualiza primero las mismas tres líneas en `RULES`, dentro de `delegation-recommendation-rules.test.mjs`, y comprueba con el comando del paso 3 que la prueba falle.
3. Cambia las tres reglas del módulo y comprueba que la prueba pase:

   ```powershell
   node --test .scripts/tests/delegation-recommendation-rules.test.mjs
   ```

4. Pídeme autorización para eliminar este archivo con `git rm DOIT.md`. Si solo se borra del disco, falla `doc-links-adopted.test.mjs`. Después regenera el manifiesto con `node .scripts/template-manifest.mjs --write`.
5. Corre las comprobaciones completas con `node .scripts/run-checks.mjs`, sin otros comandos y desde la raíz.

No cambies la condición de carga del módulo, `AGENTS.md`, los perfiles ni las notas de adopción ya publicadas. Subir la versión, hacer commit y publicar requieren mi autorización.

## Se acepta cuando

- Las tres reglas quedaron con el texto exacto de este documento.
- La prueba falló antes del cambio en el módulo y pasa después.
- Las comprobaciones completas no muestran fallos nuevos respecto a `main`, los que ya estaban se informan con su causa, y este archivo ya no existe.
