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

- Un socio puede tener o no observaciones médicas, distintos tipos de membresía o rutinas activas con distinta frecuencia semanal (`dias_semana`), objetivos o variantes según el caso.
- Un modelo orientado a documentos (`BSON`/`JSON`) permite almacenar la ficha completa del socio junto con su plan y rutina vigente en una sola estructura cohesiva, evitando uniones complejas en las consultas operativas y adaptándose con flexibilidad a variantes del negocio.

---

## 2. Modelo de datos

La base de datos `fittrack` está compuesta por tres colecciones: `socios` y `accesos_gimnasio` como colecciones principales del dominio (sembradas desde `scripts/data/socios.json` y `scripts/data/accesos_gimnasio.json`, con al menos 10 documentos cada una e incluyendo variaciones de estructura justificadas), y `logs_molinete` para trazabilidad operativa de los molinetes.

### Colección `socios`

- **Esquema y campos habituales:** `dni` (string único), `nombre_completo` (string), `edad` (number), `cuotaAlDia` (boolean), `membresia_actual` (subdocumento con `plan`, `precio`, `fecha_vencimiento` y opcionalmente `incluye_nutricion`), `rutina_activa` (subdocumento con `nombre`, `dias_semana`, `objetivo` y opcionalmente `ejercicios[]`), `cantidad_accesos` (number), `ultimo_acceso` (ISO date string / Date) y propiedades opcionales según el caso (como `observaciones_medicas` o `ultima_revision_plan`).
- **Variaciones intencionales en `scripts/data/socios.json`:** documentos con distinta cantidad de campos o atributos en `rutina_activa`, socios con `cuotaAlDia: false` o vencimientos próximos, y documentos con campos opcionales (como `observaciones_medicas` o `ultima_revision_plan`) que reflejan casos reales del gimnasio.

```json
{
  "dni": "38451209",
  "nombre_completo": "Martín Ezequiel Gómez",
  "edad": 28,
  "cuotaAlDia": true,
  "membresia_actual": {
    "plan": "Pase Libre Mensual",
    "precio": 28000,
    "fecha_vencimiento": "2027-01-09"
  },
  "rutina_activa": {
    "nombre": "Hipertrofia Torso / Pierna",
    "dias_semana": 4,
    "objetivo": "Ganancia muscular"
  },
  "cantidad_accesos": 1,
  "ultimo_acceso": "2026-12-10T15:10:01.609Z"
}
```

### Colección `accesos_gimnasio`

- **Esquema y campos habituales:** `dni` (string que referencia al socio en `socios`), `nombre_completo` (string), `plan` (string), `rutina` (string), `estado` (string, por ejemplo `"INGRESO_PERMITIDO"` o `"ACCESO_DENEGADO"`) y `fecha_ingreso` (ISO date string / Date).
- **Variaciones intencionales en `scripts/data/accesos_gimnasio.json`:** registros de distintos días y horarios, distintos estados de ingreso y campos opcionales de puesto o turno según el movimiento.

```json
{
  "dni": "38451209",
  "nombre_completo": "Martín Ezequiel Gómez",
  "plan": "Pase Libre Mensual",
  "rutina": "Hipertrofia Torso / Pierna",
  "estado": "INGRESO_PERMITIDO",
  "fecha_ingreso": "2026-12-10T15:10:01.609Z"
}
```

### Colección `logs_molinete`

- **Esquema y campos habituales:** `molinete` (string), `ciclo` (number), `socios_habilitados` (number), `estado` (string) y `fecha` (Date) para registrar los ciclos de monitoreo y disponibilidad del molinete.

```json
{
  "molinete": "ENTRADA_PRINCIPAL",
  "ciclo": 1,
  "socios_habilitados": 10,
  "estado": "OPERATIVO",
  "fecha": "2026-12-11T12:00:00.000Z"
}
```

### Anidar vs. referenciar y patrones de acceso

- **Documentos anidados (`membresia_actual` y `rutina_activa` dentro de `socios`):** se anidan porque forman parte de la ficha activa del socio, tienen cardinalidad acotada y se consultan junto con el perfil al verificar el acceso o mostrar su rutina (patrón de acceso: consultar ficha, plan vigente y rutina activa de un socio).
- **Referencias por `dni` (entre `accesos_gimnasio` y `socios`):** se referencian porque el historial de ingresos crece de manera ilimitada con cada visita y se consulta de forma independiente por rango de fechas, estado o socio (patrón de acceso: listar accesos recientes o filtrar el historial de visitas de un socio).

---

## 3. Cambios en el modelo

En la integración entre la Fase 1 y las Fases 2 y 3 se estandarizaron los campos operativos en `socios` (`cuotaAlDia`, `cantidad_accesos`, `ultimo_acceso`, `membresia_actual` y `rutina_activa` con `nombre`, `dias_semana` y `objetivo`), se consolidó la referencia por `dni` en `accesos_gimnasio` y se incorporó la colección `logs_molinete` para registrar los ciclos operativos durante las pruebas de continuidad y failover.

---

## 4. Arquitectura

La arquitectura conecta la aplicación y herramientas de operación (`mongosh`, scripts en Node.js y MongoDB Compass) contra el Replica Set **`rsFitTrack`**, integrado por tres nodos (`PRIMARY` en `27017`, `SECONDARY` en `27018` y `ARBITER` en `27019`) con rutas relativas locales (`./data/...`, `./logs/...`), autenticación interna mediante `./config/keyfile` y control de acceso obligatorio (`authorization: enabled`).
![image alta](https://github.com/jeronimoprandina-ship-it/FitTrack-NoSQL/blob/217c587f25c57b8a4cffdc560b5111c035746206/docs/img/img-fase-3/diagrama%20de%20arquitectura.jpeg)
> **Explicación:** Conexión de Node.js, `mongosh` y Compass al Replica Set `rsFitTrack` con **Nodo 1 (`27017` Primario)**, **Nodo 2 (`27018` Secundario)** vía replicación *oplog* y **Nodo 3 (`27019` Árbitro)** para voto/quórum, sincronizados por latidos/votos (*heartbeats*) y protegidos con `./config/keyfile` y autorización habilitada.

## 5. Puesta en marcha
1. **Levantar los nodos del Replica Set (`rsFitTrack`):** Iniciar los tres procesos `mongod` usando la configuración base de `config/mongod.conf` (ajustando puerto y `dbPath` relativo en `./data/` para cada nodo, con `authorization: enabled` y el `keyFile` generado localmente en `./config/keyfile`).

2. **Inicializar el Replica Set:** Conectarse al nodo principal con `mongosh` y ejecutar `rs.initiate()` agregando el nodo Primario (`27017`), el Secundario (`27018`) y el Árbitro (`27019`):

```javascript
rs.initiate({
  _id: "rsFitTrack",
  members: [
    { _id: 0, host: "127.0.0.1:27017" },
    { _id: 1, host: "127.0.0.1:27018" },
    { _id: 2, host: "127.0.0.1:27019", arbiterOnly: true }
  ]
})
```

3. **Crear los usuarios (RBAC):**

- Usuario administrador (`fittrack_admin` con rol `root` en la base `admin`).
- Usuario de aplicación con privilegios mínimos (`fittrack_app` con rol `readWrite` sobre la base de datos `fittrack`).

```javascript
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
```

4. **Cargar los datos iniciales (sembrado):**

```cmd
mongoimport --uri="mongodb://fittrack_app:<PASSWORD_APP>@127.0.0.1:27017,127.0.0.1:27018,127.0.0.1:27019/fittrack?replicaSet=rsFitTrack&authSource=fittrack" --collection=socios --file=scripts/data/socios.json --jsonArray
mongoimport --uri="mongodb://fittrack_app:<PASSWORD_APP>@127.0.0.1:27017,127.0.0.1:27018,127.0.0.1:27019/fittrack?replicaSet=rsFitTrack&authSource=fittrack" --collection=accesos_gimnasio --file=scripts/data/accesos_gimnasio.json --jsonArray
```

---

## 6. Consultas MQL

Las 8 consultas siguientes están en `scripts/consultas.js` y se ejecutan sobre `fittrack` utilizando el usuario `fittrack_app`, ajustadas a los campos y valores reales de las colecciones `socios` y `accesos_gimnasio`.

### Lectura 1 — Coincidencia exacta

- **Problema de negocio:** Obtener los socios que tienen la cuota al día para verificar habilitación general de ingreso.

![image alt](https://github.com/jeronimoprandina-ship-it/FitTrack-NoSQL/blob/f354f962d4fbb242dd870af67438b42003479b00/docs/img/img-fase-2/consulta%201%20.png)

Filtra por igualdad exacta `{ cuotaAlDia: true }` para listar los socios habilitados.

### Lectura 2 — Operador de comparación (`$gte`, `$in`)

- **Problema de negocio:** Identificar socios con al menos 1 acceso registrado (`cantidad_accesos >= 1`) dentro de determinados planes de membresía (`"Pase Libre Mensual"` o `"Musculacion Mensual"`).

![image alt](https://github.com/jeronimoprandina-ship-it/FitTrack-NoSQL/blob/3641ad14f46918e1ce713b00debe3ad00c4673c4/docs/img/img-fase-2/Consulta%202.png)

Combina comparación numérica (`$gte: 1`) y pertenencia a conjunto (`$in`) sobre `membresia_actual.plan`.

### Lectura 3 — Propiedades anidadas con notación de punto

- **Problema de negocio:** Listar los socios cuya rutina activa tiene como objetivo `"Tonificacion y Resistencia"`.

![image alt](https://github.com/jeronimoprandina-ship-it/FitTrack-NoSQL/blob/712fff7d1016050bd9382b6824f7cd3e8dc4db16/docs/img/img-fase-2/Consulta%203.png)

Accede a campos dentro del subdocumento `rutina_activa` mediante notación de punto.

### Lectura 4 — Proyección excluyendo explícitamente `_id`

- **Problema de negocio:** Obtener un listado liviano para recepción con DNI, nombre completo y estado de cuota sin exponer el `_id` interno.

![image alt](https://github.com/jeronimoprandina-ship-it/FitTrack-NoSQL/blob/f3ff7ed70f9e1596da207304c9f884d961808469/docs/img/img-fase-2/consulta%204.png)

Devuelve únicamente los campos solicitados excluyendo `_id` explícitamente.

### Lectura 5 — Filtro sobre subdocumento / frecuencia de entrenamiento (`$gte`)

- **Problema de negocio:** Encontrar socios cuya rutina activa contemple 3 o más días de entrenamiento por semana (`rutina_activa.dias_semana >= 3`).

![image alt](https://github.com/jeronimoprandina-ship-it/FitTrack-NoSQL/blob/d8e7357c9b2cbb7536055dd7278741ca55ef66a0/docs/img/img-fase-2/consulta%205.png)

   Filtra directamente sobre `rutina_activa.dias_semana` según la estructura real de los documentos en `socios`.

### Escritura 1 — Actualización con `$set` (modificar campo existente y agregar propiedad nueva)

- **Problema de negocio:** Actualizar el plan de un socio y agregar una marca de fecha

Actualiza un campo existente y agrega una nueva propiedad sin reemplazar el resto del documento.

### Escritura 2 — Actualización atómica con `$inc`

- **Problema de negocio:** Incrementar de forma atómica el contador `cantidad_accesos` del socio ante un nuevo ingreso.

![image alt](https://github.com/jeronimoprandina-ship-it/FitTrack-NoSQL/blob/2809574e790b49f1797c4e234e537d08facbcbb1/docs/img/img-fase-2/consulta%206.png)

Incrementa de manera atómica en `1` el campo numérico `cantidad_accesos`.

### Escritura 3 — Eliminación segura (`deleteOne`) verificada previamente

- **Problema de negocio:** Eliminar un registro técnico de prueba identificado de forma inequívoca tras verificarlo previamente con `countDocuments`.

![image alt](https://github.com/jeronimoprandina-ship-it/FitTrack-NoSQL/blob/4faa5fea090e194c36d7aef3800a480d470d6964/docs/img/img-fase-2/consulta%207.png)

Verifica primero con `countDocuments` la coincidencia exacta y luego ejecuta `deleteOne` con filtro estricto.

---

## 7. Bitácora del failover

El script `scripts/failover.js` se conecta al Replica Set `rsFitTrack`, consulta la cantidad de socios habilitados (`cuotaAlDia: true`) e inserta registros operativos en `logs_molinete` cada 2 segundos mientras se detiene el nodo `PRIMARY` para observar la elección automática.
### Paso a paso de la caída y elección

1. **Inserción continua activa:** `iniciarFailover()` inserta ciclos en `logs_molinete` con el nodo original en rol `PRIMARY`.
2. **Caída del `PRIMARY`:** al detener el proceso del nodo `PRIMARY`, el script captura el error transitorio y reintenta mientras el `SECONDARY` y el `ARBITER` eligen un nuevo primario por mayoría.

![image alt](https://github.com/jeronimoprandina-ship-it/FitTrack-NoSQL/blob/28987098ff52cb2302373d005997729a4473e62e/docs/img/img-fase-3/failover.js.png)

## 8. Transacción ACID

El script `scripts/transaccion.js` implementa el ingreso de un socio dentro de `session.withTransaction()`: verifica que el socio exista y tenga `cuotaAlDia: true`, actualiza `ultimo_acceso` y `cantidad_accesos` en `socios` e inserta el registro en `accesos_gimnasio`. Ante cualquier incumplimiento (como cuota vencida), lanza una excepción y revierte toda la operación (`ABORT`).
### Escenario de éxito (`COMMIT` — socio con `cuotaAlDia: true`)

Con los tres nodos operativos y un socio con cuota al día, se confirma el incremento de `cantidad_accesos` en `socios` y la creación del documento en `accesos_gimnasio` en forma atómica.

### Escenario de fallo (`ABORT` — socio con `cuotaAlDia: false`)

Al ejecutar la transacción con un socio con cuota vencida (`cuotaAlDia: false`), se revierte la operación (`ABORT`) y ambas colecciones quedan sin cambios parciales.

![image alt](https://github.com/jeronimoprandina-ship-it/FitTrack-NoSQL/blob/74e4b886da0c5bb29dec60365134075547eaf2b4/docs/img/img-fase-3/transaccion.js.png)

## 9. Reporte de seguridad

Históricamente, muchas bases de datos NoSQL sufrieron vulnerabilidades masivas debido a que los puertos quedaban expuestos a internet sin mecanismos de autenticación por defecto. Para blindar la infraestructura de **FitTrack**, se aplicó una estrategia de seguridad en dos capas sobre el Replica Set **`rsFitTrack`**:

- **Control de Acceso Basado en Roles (RBAC):** Se desactivó el acceso anónimo (`authorization: enabled`) y se creó un usuario administrador (`fittrack_admin` asignado al rol `root` en `admin`) únicamente para tareas administrativas, junto con un usuario de aplicación con privilegios restringidos (`fittrack_app` con rol `readWrite` sobre `fittrack`) aplicando el principio de mínimo privilegio.
- **Autenticación Interna (Keyfile):** Al tratarse de un Replica Set de tres nodos (`27017` primario, `27018` secundario y `27019` árbitro), se configuró un archivo de clave compartida (`./config/keyfile`, excluido del repositorio mediante `.gitignore`) en los procesos `mongod`. Esto garantiza que los nodos del clúster se autentiquen mutuamente y rechacen cualquier nodo no autorizado.

Con esta configuración, la base de datos exige estrictamente una conexión autenticada (`authSource=fittrack` para `fittrack_app` o `authSource=admin` para `fittrack_admin`), bloqueando los intentos sin credenciales como el error `Command find requires authentication`.

### Evidencia de conexión segura y rechazo anónimo

- **Rechazo sin credenciales:** Al intentar conectarse o consultar sin usuario y contraseña, MongoDB rechaza la operación (por ejemplo, devolviendo `Command find requires authentication`).

![image alt](https://github.com/jeronimoprandina-ship-it/FitTrack-NoSQL/blob/29c8c2287554a002ef7e01c623c400c1266a48bf/docs/img/img-fase-3/reporte%20de%20seguridad%201.png)


- **Conexión autenticada:** Al conectarse con `fittrack_app` y `authSource=fittrack` (o `fittrack_admin` con `authSource=admin`) sobre `rsFitTrack`, el acceso a las colecciones de `fittrack` se realiza con normalidad.

![image alt](https://github.com/jeronimoprandina-ship-it/FitTrack-NoSQL/blob/8880052df43294956e92a4d66d33a7e7650d15d2/docs/img/img-fase-3/reporte%20de%20seguridad%202.png)

---

## 10. Conclusiones

A lo largo de las tres fases se consolidó un entorno completo de base de datos NoSQL en producción local: desde el diseño flexible de documentos y consultas MQL en `fittrack`, hasta la configuración de un Replica Set (`rsFitTrack`) con failover automático, transacciones ACID con rollback y seguridad en dos capas (RBAC y `keyFile`).

Como mejoras para una próxima versión del sistema se plantean:

- Incorporar índices únicos en `dni` dentro de `socios` e índices compuestos en `accesos_gimnasio` para acelerar búsquedas por socio y fecha.
- Automatizar respaldos periódicos y centralizar la configuración de conexión en variables de entorno (`FITTRACK_URI`).
