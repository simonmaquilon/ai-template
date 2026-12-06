# Cambios

Los cambios solicitados que ya se cerraron: entregados o descartados. Lo que aún no se entrega vive en su entrada de [backlog.md](backlog.md), los defectos de lo ya entregado en [bugs.md](bugs.md) y las vulnerabilidades en [security.md](security.md). Al registrar el primer cambio, elimina la fila `TODO`. Una tabla sin filas conserva su encabezado y delimitador.

- Una fila por cada cambio normal o de riesgo que el usuario solicitó y por cada entrada que sale de [backlog.md](backlog.md), escrita al cerrarlo; nunca por un cambio trivial que no estuvo pendiente, por la entrega de solo una parte sin identificador propio de una entrada ni por un cambio cuya entrega ya registra completa una entrada `BUG-…` o `VULN-…`.
- Identificador estable con el prefijo de tipo y la secuencia de [backlog.md](backlog.md), como `FEAT-0001`, nunca reutilizado; el cambio que estuvo pendiente conserva el de su entrada.
- Fechas `YYYY-MM-DD`. Sin secretos, datos personales ni detalles explotables: enlaza un registro privado si hace falta.
- «Cambio» dice en una frase qué se pidió. La evidencia contiene solo una frase de lo entregado y la ruta del test o la comprobación que lo prueba; la de un cambio descartado, una frase con el motivo.
- El commit que entrega un cambio cita su identificador en el mensaje, así que la fila no guarda commits.
- El detalle de la solicitud, las medidas y el diagnóstico van en el commit, el test o un registro privado enlazado, nunca en la fila.

Estados: `entregado` (sus criterios de aceptación se verificaron) y `descartado` (se retiró de lo pendiente sin entregarlo). Entregado: la fecha de la entrega, o `sin entrega` si se descartó.

| ID | Solicitado | Componente | Cambio | Estado | Entregado | Evidencia |
| --- | --- | --- | --- | --- | --- | --- |
| TODO | TODO | TODO | TODO | TODO | TODO | TODO |
