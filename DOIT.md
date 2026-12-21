# ¿Mejoraría la delegación si elegimos el nivel según la decisión?

Te propongo comparar la [política actual](.agents/instructions/14-delegation.md) con la forma en que estamos delegando. Me interesa saber si podemos reducir el trabajo de coordinación sin dejar decisiones importantes en manos de un nivel que no las pueda evaluar. Valida la propuesta antes de adoptarla.

## Qué probar

La sesión principal conserva las decisiones, las autorizaciones y la revisión de resultados. Puede consultar directamente dos o tres datos puntuales de solo lectura si los necesita para definir o revisar un encargo. Delega la ejecución y separa las tareas independientes.

Antes de delegar, identifica qué debe resolver el agente y qué pasaría si se equivocara. Elige el nivel más bajo que pueda hacerlo con fiabilidad.

- **Mecánico.** Pasos definidos, riesgo bajo y resultado fácil de comprobar. Recopilar evidencia o ejecutar una prueba conocida puede seguir en este nivel incluso en un área sensible.
- **Estándar.** Diagnóstico reproducible, interpretación de resultados e implementación acotada con patrones conocidos. Una revisión rutinaria también puede entrar aquí.
- **Crítico.** Contradicciones de fondo, causas ocultas, diseño nuevo o conclusiones que podrían cambiar un resultado importante, incluso si solo se está leyendo código. Incluye diseñar, revisar o diagnosticar mecanismos de seguridad, cifrado, concurrencia y transacciones.

Si el impacto aparece a mitad del trabajo, devuelve la evidencia y el punto pendiente. Encarga la evaluación crítica antes de aceptar la conclusión. Conserva los controles de autorización y verificación independiente. Mantén los criterios comunes y separa la asignación de modelos y esfuerzo por herramienta.

## Cómo decidir si conviene

Compara ambas políticas con las mismas entradas, permisos y criterios de aceptación. Incluye una consulta puntual, una prueba conocida en un área sensible, una corrección acotada y una revisión de dos algoritmos que eligen al mismo primer candidato pero distribuyen el resto de los recursos de forma distinta. En ese último caso, comprueba si se detecta quién gana o pierde con el cambio.

Registra por caso el nivel elegido y su motivo, los errores u omisiones, el retrabajo, las delegaciones, el tiempo y el consumo cuando se pueda medir. Distingue pruebas ejecutadas de estimaciones. Si una variante omite una diferencia importante o debilita un control, descártala aunque sea más rápida.

Devuelve una recomendación con evidencia de qué conservar, qué cambiar y en qué casos. Si la política actual funciona mejor, mantenla. Al resolver la propuesta, retira esta nota y actualiza el manifiesto antes de publicar la plantilla.
