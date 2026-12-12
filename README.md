# Proyecto Integrador NoSQL — FitTrack

**Materia:** Bases de Datos III — Universidad Champagnat (Campus Sede Este)  
**Autor:** Jerónimo Prandina  
**Base de datos y Replica Set:** `fittrack` / `rsFitTrack`

---

## 1. Presentación

**FitTrack** es la base de datos y solución documental creada para administrar el funcionamiento diario de un gimnasio, centralizando la información de los socios (`socios`), el estado de sus pagos mediante `cuotaAlDia`, la vigencia de sus planes y rutinas activas, el historial de entradas en `accesos_gimnasio` y la auditoría técnica de los puestos de ingreso en `logs_molinete`.

### Problema que resuelve y rol de la base de datos
En la rutina diaria de un gimnasio, cuando una persona se presenta a entrenar, el sistema debe comprobar que exista y tenga su cuota habilitada (`cuotaAlDia: true`), registrar el movimiento de entrada en `accesos_gimnasio` y actualizar el contador de visitas (`cantidad_accesos`) junto con la fecha de su última entrada (`ultimo_acceso`) en `socios`. Si estas operaciones ocurren de manera descoordinada o el servidor de base de datos se detiene en horario pico, se producen ingresos indebidos, contadores desfasados o cortes del servicio. MongoDB cumple el rol de núcleo persistente transaccional y de alta disponibilidad, combinando el modelado documental con transacciones ACID multi-documento, un Replica Set de tres nodos (`rsFitTrack`) y control de acceso basado en roles.

### Justificación del enfoque NoSQL
El dominio del gimnasio maneja entidades con atributos variables y lectura conjunta frecuente:
* Un socio puede tener o no observaciones médicas, distintos tipos de membresía o rutinas activas con distinta cantidad de ejercicios, series y repeticiones.
* Un modelo orientado a documentos (`BSON`/`JSON`) permite almacenar la ficha completa del socio junto con su plan y rutina vigente en una sola estructura cohesiva, evitando uniones complejas en las consultas operativas y adaptándose con flexibilidad a variantes del negocio.

---

## 2. Modelo de datos

La base de datos `fittrack` está compuesta por tres colecciones: `socios` y `accesos_gimnasio` como colecciones principales del dominio (sembradas desde `scripts/data/socios.json` y `scripts/data/accesos_gimnasio.json`, con al menos 10 documentos cada una e incluyendo variaciones de estructura justificadas), y `logs_molinete` para trazabilidad operativa de los molinetes.

### Colección `socios`
* **Esquema y campos habituales:** `dni` (string único), `nombre_completo` (string), `cuotaAlDia` (boolean), `cantidad_accesos` (number), `ultimo_acceso` (ISO date string / Date), `membresia_actual` (subdocumento con `plan`, `fecha_vencimiento`, `incluye_nutricion`), `rutina_activa` (subdocumento con `nombre`, `objetivo`, `ejercicios[]` donde cada ítem contiene `nombre`, `series`, `repeticiones`) y propiedades opcionales según el caso (como `observaciones_medicas` o `ultima_revision_plan`).
* **Variaciones intencionales en `scripts/data/socios.json`:** socios con `rutina_activa.ejercicios` de distinto largo según el plan, socios con `cuotaAlDia: false` o vencimientos próximos, y documentos con campos opcionales (como `observaciones_medicas` o beneficios adicionales) que reflejan casos reales del gimnasio.

```json
{
  "dni": "38451209",
  "nombre_completo": "Lucas Martínez",
  "cuotaAlDia": true,
  "cantidad_accesos": 14,
  "ultimo_acceso": "2026-12-09T18:30:00.000Z",
  "membresia_actual": {
    "plan": "Pase Libre",
    "fecha_vencimiento": "2027-01-10T00:00:00.000Z",
    "incluye_nutricion": true
  },
  "rutina_activa": {
    "nombre": "Fuerza Tren Superior",
    "objetivo": "Hipertrofia",
    "ejercicios": [
      {
        "nombre": "Press banca plano",
        "series": 4,
        "repeticiones": 10
      },
      {
        "nombre": "Remo con barra",
        "series": 4,
        "repeticiones": 12
      }
    ]
  }
}
Colección accesos_gimnasio

Esquema y campos habituales: dni (string que referencia al socio en socios), nombre_completo (string), plan (string), rutina (string), estado (string, por ejemplo "INGRESO_PERMITIDO" o "ACCESO_DENEGADO") y fecha_ingreso (ISO date string / Date).

Variaciones intencionales en scripts/data/accesos_gimnasio.json: registros de distintos días y horarios, distintos estados de ingreso y campos opcionales de puesto o turno según el movimiento.

{
  "dni": "38451209",
  "nombre_completo": "Lucas Martínez",
  "plan": "Pase Libre",
  "rutina": "Fuerza Tren Superior",
  "estado": "INGRESO_PERMITIDO",
  "fecha_ingreso": "2026-12-09T18:30:00.000Z"
}


Colección logs_molinete

Esquema y campos habituales: molinete (string), ciclo (number), socios_habilitados (number), estado (string) y fecha (Date) para registrar los ciclos de monitoreo y disponibilidad del molinete.

{
  "molinete": "ENTRADA_PRINCIPAL",
  "ciclo": 1,
  "socios_habilitados": 10,
  "estado": "OPERATIVO",
  "fecha": "2026-12-11T12:00:00.000Z"
}


Anidar vs. referenciar y patrones de acceso

Documentos anidados (membresia_actual y rutina_activa dentro de socios): se anidan porque forman parte de la ficha activa del socio, tienen cardinalidad acotada y se consultan junto con el perfil al verificar el acceso o mostrar su rutina (patrón de acceso: consultar ficha, plan vigente y rutina activa de un socio).

Referencias por dni (entre accesos_gimnasio y socios): se referencian porque el historial de ingresos crece de manera ilimitada con cada visita y se consulta de forma independiente por rango de fechas, estado o socio (patrón de acceso: listar accesos recientes o filtrar el historial de visitas de un socio).

## 3. Cambios en el modelo

En la integración entre la Fase 1 y las Fases 2 y 3 se estandarizaron los campos operativos en socios (cuotaAlDia, cantidad_accesos, ultimo_acceso, membresia_actual y rutina_activa), se consolidó la referencia por dni en accesos_gimnasio y se incorporó la colección logs_molinete para registrar los ciclos operativos durante las pruebas de continuidad y failover.

## 4. Arquitectura

La arquitectura conecta la aplicación y herramientas de operación (mongosh, scripts en Node.js y MongoDB Compass) contra el Replica Set rsFitTrack, integrado por tres nodos (PRIMARY, SECONDARY y ARBITER) con rutas relativas locales (./data/..., ./logs/...), autenticación interna mediante ./config/keyfile y control de acceso obligatorio (authorization: enabled).
<img width="864" height="1152" alt="diagrama de arquitectura" src="https://github.com/user-attachments/assets/59f93bdd-97cc-425a-8ed7-16f1cc41b268" />



## 5. Puesta en marcha

Pasos para levantar el entorno completo desde cero (manteniendo config/keyfile, data/, logs/, node_modules/ y .env excluidos en .gitignore):

1. **Levantar los nodos del Replica Set (rsFitTrack): Iniciar los tres procesos mongod usando la configuración base de config/mongod.conf (ajustando puerto y dbPath relativo en ./data/ para cada nodo, con authorization: enabled y el keyFile generado localmente en ./config/keyfile).

2. **Inicializar el Replica Set: Conectarse al nodo principal con mongosh y ejecutar rs.initiate() agregando el nodo Primario (27017), el Secundario (27018) y el Árbitro (27019):

rs.initiate({
  _id: "rsFitTrack",
  members: [
    { _id: 0, host: "127.0.0.1:27017" },
    { _id: 1, host: "127.0.0.1:27018" },
    { _id: 2, host: "127.0.0.1:27019", arbiterOnly: true }
  ]
})


3. **Crear los usuarios (RBAC):

Usuario administrador (fittrack_admin con rol root en la base admin).

Usuario de aplicación con privilegios mínimos (fittrack_app con rol readWrite sobre la base de datos fittrack).

db.getSiblingDB("admin").createUser({
  user: "fittrack_admin",
  pwd: "<PASSWORD_ADMIN>",
  roles: [{ role: "root", db: "admin" }]
})

db.getSiblingDB("fittrack").createUser({
  user: "fittrack_app",
  pwd: "<PASSWORD_APP>",
  roles: [{ role: "readWrite", db: "fittrack" }]
})


4. **Cargar los datos iniciales (sembrado):

mongoimport --uri="mongodb://fittrack_app:<PASSWORD_APP>@127.0.0.1:27017,127.0.0.1:27018,127.0.0.1:27019/fittrack?replicaSet=rsFitTrack&authSource=fittrack" --collection=socios --file=scripts/data/socios.json --jsonArray
mongoimport --uri="mongodb://fittrack_app:<PASSWORD_APP>@127.0.0.1:27017,127.0.0.1:27018,127.0.0.1:27019/fittrack?replicaSet=rsFitTrack&authSource=fittrack" --collection=accesos_gimnasio --file=scripts/data/accesos_gimnasio.json --jsonArray


## 6. Consultas MQL

Las 8 consultas siguientes están comentadas en scripts/consultas.js y se ejecutan sobre fittrack utilizando el usuario fittrack_app.

Lectura 1 — Coincidencia exacta

Problema de negocio: Obtener los socios que tienen la cuota al día para verificar habilitación general de ingreso.

Qué muestra y qué demuestra: muestra el filtro { cuotaAlDia: true } y los socios resultantes; demuestra filtrado por igualdad exacta sobre un campo booleano.


Lectura 2 — Operador de comparación ($gt, $lt, $in)

Problema de negocio: Identificar socios con alta asistencia (cantidad_accesos >= 10) dentro de determinados planes de membresía.

Qué muestra y qué demuestra: muestra los documentos que cumplen el umbral numérico ($gte) y la lista de planes ($in); demuestra consultas con operadores de comparación.

Lectura 3 — Propiedades anidadas con notación de punto

Problema de negocio: Listar los socios cuya rutina activa tiene como objetivo "Hipertrofia".

Qué muestra y qué demuestra: muestra los socios filtrados por un campo interno de rutina_activa; demuestra el acceso a subdocumentos con notación de punto.

Lectura 4 — Proyección excluyendo explícitamente _id

Problema de negocio: Obtener un listado liviano para recepción con DNI, nombre completo y estado de cuota sin exponer el _id interno.

Qué muestra y qué demuestra: muestra únicamente los campos solicitados suprimiendo _id; demuestra control explícito de proyección.

Lectura 5 — Filtro sobre elementos de una lista con $elemMatch o $all

Problema de negocio: Encontrar socios que tengan en su rutina activa al menos un ejercicio con series >= 4 y repeticiones >= 10.

Qué muestra y qué demuestra: muestra los socios cuyo arreglo ejercicios contiene un subdocumento que cumple ambas condiciones; demuestra consultas sobre arreglos de objetos con $elemMatch.

Escritura 1 — Actualización con $set (modificar campo existente y agregar propiedad nueva)

Problema de negocio: Actualizar el plan de un socio y agregar una marca de fecha de revisión (ultima_revision_plan).

Qué muestra y qué demuestra: muestra la actualización aplicada en el documento del socio; demuestra modificación de campos existentes y alta de propiedades nuevas con $set.

Escritura 2 — Actualización atómica con $inc

Problema de negocio: Incrementar de forma atómica el contador cantidad_accesos del socio ante un nuevo ingreso.

Qué muestra y qué demuestra: muestra el incremento unitario de cantidad_accesos; demuestra operaciones numéricas atómicas con $inc.

Escritura 3 — Eliminación segura (deleteOne) verificada previamente

Problema de negocio: Eliminar un registro técnico de prueba identificado de forma inequívoca tras verificarlo previamente con countDocuments.

Qué muestra y qué demuestra: muestra la verificación previa y la eliminación de un único documento (deletedCount: 1); demuestra borrado controlado y seguro.

7. Bitácora del failover

El script scripts/failover.js se conecta al Replica Set rsFitTrack, consulta la cantidad de socios habilitados (cuotaAlDia: true) e inserta registros operativos en logs_molinete cada 2 segundos mientras se detiene el nodo PRIMARY para observar la elección automática.

Paso a paso de la caída y elección

Inserción continua activa: iniciarFailover() inserta ciclos en logs_molinete con el nodo original en rol PRIMARY.

Caída del PRIMARY: al detener el proceso del nodo PRIMARY, el script captura el error transitorio y reintenta mientras el SECONDARY y el ARBITER eligen un nuevo primario por mayoría.

Nuevo PRIMARY y continuidad: el SECONDARY asume como nuevo PRIMARY y el script continúa guardando ciclos sin interrumpir el servicio.

Qué muestra y qué demuestra: muestra el script ejecutando ciclos OK en logs_molinete; demuestra el funcionamiento normal antes de provocar la falla.

Qué muestra y qué demuestra: muestra la detención del nodo primario y el reintento durante la elección; demuestra la detección de caída y el proceso de failover en rsFitTrack.

Qué muestra y qué demuestra: muestra el nuevo nodo PRIMARY elegido y la reanudación de los registros en logs_molinete; demuestra alta disponibilidad ante la pérdida de un nodo.

8. Transacción ACID

El script scripts/transaccion.js implementa el ingreso de un socio dentro de session.withTransaction(): verifica que el socio exista y tenga cuotaAlDia: true, actualiza ultimo_acceso y cantidad_accesos en socios e inserta el registro en accesos_gimnasio. Ante cualquier incumplimiento (como cuota vencida), lanza una excepción y revierte toda la operación (ABORT).

Escenario de éxito (COMMIT — socio con cuotaAlDia: true)

Con los tres nodos operativos y un socio con cuota al día (por ejemplo DNI "38451209"), se confirma el incremento de cantidad_accesos en socios y la creación del documento en accesos_gimnasio en forma atómica.

Qué muestra y qué demuestra: muestra los documentos de socios y accesos_gimnasio antes y después de COMMIT; demuestra consistencia e integridad entre ambas colecciones.

Escenario de fallo (ABORT — socio con cuotaAlDia: false)

Al ejecutar ejecutarTransaccion("35984122") con cuota vencida (cuotaAlDia: false), la transacción se revierte (ABORT) y tanto socios como accesos_gimnasio quedan sin modificaciones.

Qué muestra y qué demuestra: muestra el mensaje de Transaccion revertida (ABORT) y el estado intacto de las colecciones; demuestra el rollback completo ante una regla de negocio incumplida.

9. Reporte de seguridad

Históricamente, muchas bases de datos NoSQL sufrieron vulnerabilidades masivas debido a que los puertos quedaban expuestos a internet sin mecanismos de autenticación por defecto. Para blindar la infraestructura de FitTrack, se aplicó una estrategia de seguridad en dos capas:

Control de Acceso Basado en Roles (RBAC): Se desactivó el acceso anónimo (authorization: enabled) y se creó un usuario administrador (fittrack_admin asignado al rol root en admin) únicamente para tareas de administración, junto con un usuario de aplicación con privilegios restringidos (fittrack_app con rol readWrite solo sobre fittrack) siguiendo el principio de mínimo privilegio.

Autenticación Interna (Keyfile): Al tratarse de un Replica Set (rsFitTrack), se generó un archivo de clave compartida (./config/keyfile, excluido del repositorio mediante .gitignore) que se pasa al inicializar los procesos de mongod. Esto asegura que los tres nodos del clúster estén mutuamente autenticados y rechacen cualquier nodo intruso.

Con esta configuración, la base de datos requiere estrictamente la cadena de conexión autenticada (con authSource=fittrack para fittrack_app y authSource=admin para fittrack_admin), bloqueando por completo las conexiones no verificadas.

Explicación: Se comprueba que el acceso sin credenciales es rechazado (Command find requires authentication) y que la conexión autenticada con fittrack_app sobre fittrack funciona correctamente.

Explicación: Se verifica la autenticación exitosa con fittrack_app (authSource=fittrack) y la lectura segura sobre socios sin alterar los documentos existentes.

10. Conclusiones

A lo largo de las tres fases se consolidó un entorno completo de base de datos NoSQL en producción local: desde el diseño flexible de documentos y consultas MQL en fittrack, hasta la configuración de un Replica Set (rsFitTrack) con failover automático, transacciones ACID con rollback y seguridad en dos capas (RBAC y keyFile).

Como mejoras para una próxima versión del sistema se plantean:

Definir índices únicos y compuestos (por ejemplo, índice único por dni en socios e índice compuesto por dni y fecha_ingreso en accesos_gimnasio) para optimizar las consultas de validación e historial.

Automatizar los respaldos periódicos del replica set y centralizar las variables de entorno (FITTRACK_URI) en una API REST dedicada.
