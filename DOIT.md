# Aplicar la delegación también a las recomendaciones

Incorpora esta regla en la [política de delegación](.agents/instructions/14-delegation.md).

## Por qué

La política clasifica cada decisión y parte del trabajo antes de delegar, pero la sesión puede contestar una pregunta con una recomendación de alto impacto sin pasar por el nivel fuerte. Esa recomendación puede quitar algo que ya funciona o llegar a otra persona como instrucción para construir. La revisión debe ocurrir antes de presentarla o enviarla.

## Regla

> Recomendar, diseñar o dar instrucciones para construir algo también es decidir, aunque empiece con una pregunta. Júzgalo por lo que cambiaría, no por lo simple que parezca. Si es crítico, el nivel crítico lo analiza antes de que la sesión principal lo presente o lo envíe. El encargo incluye los requisitos con las palabras de quien los pidió y lo que ya funciona y debe conservarse. Las consultas que no son críticas no necesitan este paso. Si la propuesta quita algo que funciona o contradice un requisito, dilo al principio.

## Qué hacer

1. Escribe la regla en inglés en `14-delegation.md`, junto a la que clasifica cada decisión por el impacto de equivocarse. Pon una decisión por línea. El nivel crítico del texto es el `strong` de la plantilla.
2. Ajusta la primera regla del módulo, que deja a la sesión razonar, responder y decidir, para que no contradiga la nueva. Revisa si otra regla de la plantilla la contradice o la repite.
3. Amplía la condición que carga el módulo, en `AGENTS.md` y en su línea de alcance, para cubrir recomendaciones, diseños e instrucciones. `AGENTS.md` está casi en el límite de tamaño que admite su prueba: si no cabe, pregunta antes de condensar.
4. Conserva las consultas puntuales de la sesión y los controles de autorización.
5. Actualiza las pruebas y el documento de subagentes si el cambio los afecta. La nota de adopción de la versión publicada no se toca: agrega una entrada nueva al publicar la próxima.

## Cómo comprobarlo

- Una pregunta cuya respuesta recomienda cambiar un mecanismo de seguridad pasa por el nivel fuerte antes de llegar al usuario.
- Unas instrucciones de alto impacto para que otra persona construya algo pasan por el nivel fuerte antes de enviarse.
- Una pregunta cuya respuesta no es crítica la contesta la sesión, sin delegar.
- Una propuesta que quita algo que funciona lo dice al principio.

Al terminar, retira esta nota y regenera el manifiesto.
