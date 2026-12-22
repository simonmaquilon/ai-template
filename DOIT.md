# ¿Mejoraría la delegación si elegimos el nivel según la decisión?

Te propongo comparar la [política actual](.agents/instructions/14-delegation.md) con la forma en que estamos delegando. Me interesa saber si podemos reducir el trabajo de coordinación sin dejar decisiones importantes en manos de un nivel que no las pueda evaluar. Valida la propuesta antes de adoptarla.

## Qué probar

La sesión principal define el alcance, gestiona las autorizaciones, revisa la evidencia y responde al usuario. Puede hacer dos o tres consultas puntuales de lectura para decidir, encargar o revisar. Delega la ejecución salvo que el usuario le pida actuar directamente.

Clasifica cada decisión y cada parte del trabajo según el impacto de un error. Asigna cada parte al nivel más bajo que pueda resolverla con fiabilidad.

Al planificar, reserva al nivel crítico las decisiones de alto impacto sobre el alcance, la agrupación de tareas, las fases, las dependencias y los criterios de aceptación. Una tarea directa que no requiere planificación puede ejecutarse sin crear un plan.

- **Mecánico.** Ejecuta pasos definidos de bajo riesgo y resultado comprobable, incluso en áreas sensibles. Ejecuta pruebas conocidas, aplica divisiones ya definidas, actualiza índices y comprueba archivos, enlaces, anclas y cobertura de identificadores.
- **Estándar.** Interpreta resultados, diagnostica fallos reproducibles y aplica o revisa cambios de alcance y consecuencias acotados. Redacta, divide, consolida y revisa planes según las decisiones aprobadas. Coteja las afirmaciones con sus fuentes y comprueba que se conserven las condiciones, excepciones y pruebas.
- **Crítico.** Revisa las reglas y los algoritmos que determinan resultados de negocio, incluso al investigar, comparar o planificar. Implementa directamente la lógica compleja o de alto impacto aunque la especificación esté completa. Evalúa conclusiones de alto impacto, resuelve contradicciones de fondo, investiga causas profundas y diseña soluciones nuevas. Diseña, implementa, revisa y diagnostica mecanismos de seguridad, cifrado, concurrencia y transacciones.

Separa el trabajo estándar y mecánico que puedas verificar por sí solo, incluso en un encargo crítico. Si dos partes son inseparables, asígnalas al nivel más alto que requieran. El nivel crítico valida las decisiones de alto impacto y la evidencia que las sustenta. Conserva las verificaciones independientes y los controles de autorización.

Si una decisión excede el nivel asignado o detectas una contradicción de alto impacto, pausa solo la parte afectada y lo que dependa de ella. Comunica a la sesión principal la decisión pendiente y la evidencia para que determine cómo resolverla. Continúa con el trabajo independiente.

## Cómo simplificar los perfiles

Mantén las instrucciones comunes en una sola fuente y las responsabilidades específicas en un texto por nivel. Genera los perfiles de cada herramienta combinando ambos textos. Conserva los modelos, el esfuerzo y los permisos propios de cada herramienta.

Incluye en las reglas comunes el respeto al alcance y los permisos, la prohibición de abrir otros subagentes, cuándo detenerse y cómo informar a la sesión principal. Pide un informe breve con evidencias, comprobaciones, fallos, decisiones pendientes e inferencias por confirmar. Oculta los secretos.

Comprueba que los perfiles equivalentes compartan las mismas instrucciones, que una segunda generación no produzca cambios y que se detecten diferencias sin sobrescribir archivos.

## Cómo decidir si conviene

Compara ambas políticas con las mismas entradas, permisos y criterios de aceptación. Prueba dividir un plan en varios documentos. El nivel crítico debe decidir qué reglas deben mantenerse juntas si separarlas cambia el resultado. El estándar prepara los documentos y detecta si una fuente que solo acredita un intento de envío se cita como prueba de entrega. El mecánico comprueba los enlaces y que cada identificador figure en el índice. Introduce una contradicción que pueda cambiar el resultado y verifica que solo se detengan las tareas que dependan de resolverla.

Incluye una consulta puntual, una prueba conocida en un área sensible, una corrección acotada y una revisión de dos algoritmos que eligen al mismo primer candidato pero distribuyen el resto de los recursos de forma distinta. En ese último caso, comprueba si se detecta quién gana o pierde con el cambio. En un ejercicio separado, pide implementar el reparto por rondas según una especificación fija. Verifica con casos de empate, escasez y excedente cuánto recibe cada participante y si se respeta el total disponible.

Registra por caso el nivel elegido y su motivo, los errores u omisiones, el retrabajo, las delegaciones, el tiempo y el consumo cuando se pueda medir. Distingue pruebas ejecutadas de estimaciones. Si una variante omite una diferencia importante o debilita un control, descártala aunque sea más rápida.

Devuelve una recomendación con evidencia de qué conservar, qué cambiar y en qué casos. Si la política actual funciona mejor, mantenla. Al resolver la propuesta, retira esta nota y actualiza el manifiesto antes de publicar la plantilla.
