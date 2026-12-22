# ¿Mejoraría la delegación si elegimos el nivel según la decisión?

Te propongo comparar la [política actual](.agents/instructions/14-delegation.md) con la forma en que estamos delegando. Me interesa saber si podemos reducir el trabajo de coordinación sin dejar decisiones importantes en manos de un nivel que no las pueda evaluar. Valida la propuesta antes de adoptarla.

## Qué probar

La sesión principal define el alcance, gestiona las autorizaciones, revisa la evidencia y responde al usuario. Puede hacer dos o tres consultas puntuales de lectura para decidir, encargar o revisar. Delega la ejecución salvo que el usuario le pida actuar directamente.

Identifica la decisión y el impacto de equivocarse. Elige el nivel más bajo que pueda resolverla con fiabilidad.

**Toda planificación corresponde exclusivamente al nivel crítico.** Esta regla tiene prioridad sobre la selección del nivel más bajo. Incluye proponer, redactar, dividir, consolidar, revisar y actualizar planes, aunque el encargo se presente como documentación. También incluye definir fases, dependencias y criterios de aceptación. Los demás niveles pueden reunir evidencia y ejecutar tareas ya definidas dentro de su alcance. Si necesitan cambiar el plan, devuelven el punto a la sesión principal para que lo asigne al nivel crítico. Una tarea directa que no requiere planificación puede ejecutarse sin crear un plan.

- **Mecánico.** Ejecuta pasos definidos de bajo riesgo y resultado comprobable, incluso en áreas sensibles.
- **Estándar.** Interpreta resultados, diagnostica fallos reproducibles y aplica o revisa cambios de alcance y consecuencias acotados.
- **Crítico.** Revisa las reglas y los algoritmos que determinan resultados de negocio, incluso al investigar, comparar o planificar. Implementa directamente la lógica compleja o de alto impacto aunque la especificación esté completa. Evalúa conclusiones de alto impacto, resuelve contradicciones de fondo, investiga causas profundas y diseña soluciones nuevas. Diseña, implementa, revisa y diagnostica mecanismos de seguridad, cifrado, concurrencia y transacciones.

Separa las tareas mecánicas independientes. Otros niveles pueden preparar datos y ejecutar pruebas conocidas. El nivel crítico evalúa los resultados que sustentan decisiones críticas. Si el impacto se descubre durante el trabajo, devuelve la evidencia a la sesión principal para que reasigne la evaluación y la implementación pendiente. Preserva las verificaciones independientes y los controles de autorización.

## Cómo simplificar los perfiles

Mantén las instrucciones comunes en una sola fuente y las responsabilidades específicas en un texto por nivel. Genera los perfiles de cada herramienta combinando ambos textos. Conserva los modelos, el esfuerzo y los permisos propios de cada herramienta.

Incluye en las reglas comunes el respeto al alcance y los permisos, la prohibición de abrir otros subagentes, cuándo detenerse y cómo informar a la sesión principal. Pide un informe breve con evidencias, comprobaciones, fallos, decisiones pendientes e inferencias por confirmar. Oculta los secretos.

Comprueba que los perfiles equivalentes compartan las mismas instrucciones, que una segunda generación no produzca cambios y que se detecten diferencias sin sobrescribir archivos.

## Cómo decidir si conviene

Compara ambas políticas con las mismas entradas, permisos y criterios de aceptación. Comprueba que tanto crear un plan como actualizarlo a partir de hallazgos ya conocidos se asignen al nivel crítico, incluso si se pide documentarlos. Contrasta esos casos con la ejecución de una tarea acotada del plan aprobado. Incluye una consulta puntual, una prueba conocida en un área sensible, una corrección acotada y una revisión de dos algoritmos que eligen al mismo primer candidato pero distribuyen el resto de los recursos de forma distinta. En ese último caso, comprueba si se detecta quién gana o pierde con el cambio. En un ejercicio separado, pide implementar el reparto por rondas según una especificación fija. Verifica con casos de empate, escasez y excedente cuánto recibe cada participante y si se respeta el total disponible.

Registra por caso el nivel elegido y su motivo, los errores u omisiones, el retrabajo, las delegaciones, el tiempo y el consumo cuando se pueda medir. Distingue pruebas ejecutadas de estimaciones. Si una variante omite una diferencia importante o debilita un control, descártala aunque sea más rápida.

Devuelve una recomendación con evidencia de qué conservar, qué cambiar y en qué casos. Si la política actual funciona mejor, mantenla. Al resolver la propuesta, retira esta nota y actualiza el manifiesto antes de publicar la plantilla.
