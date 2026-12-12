Proyecto Integrador NoSQL — FitTrack

Materia: Bases de Datos III — Universidad Champagnat (Campus Sede Este)

Autor: Jerónimo Prandina

Base de datos y Replica Set: fittrack / rsFitTrack

1. Presentación

FitTrack es la base de datos y solución documental creada para administrar el funcionamiento diario de un gimnasio, centralizando la información de los socios, el estado de sus pagos, la vigencia de sus planes y rutinas activas, el historial de entradas y la auditoría técnica de los puestos de ingreso.

Problema que resuelve y rol de la base de datos

En la rutina diaria de un gimnasio, cuando una persona se presenta a entrenar, el sistema debe comprobar que exista y tenga su cuota habilitada, registrar el movimiento de entrada y actualizar el contador de visitas junto con la fecha de su última entrada. Si estas operaciones ocurren de manera descoordinada o el servidor de base de datos se detiene en horario pico, se producen ingresos indebidos, contadores desfasados o cortes del servicio. MongoDB cumple el rol de núcleo persistente transaccional y de alta disponibilidad, combinando el modelado documental con transacciones ACID multi-documento, un Replica Set de tres nodos y control de acceso basado en roles.

Justificación del enfoque NoSQL

El dominio del gimnasio maneja entidades con atributos variables y lectura conjunta frecuente:

Un socio puede tener o no observaciones médicas, distintos tipos de membresía o rutinas activas con distinta cantidad de ejercicios, series y repeticiones.

Un modelo orientado a documentos permite almacenar la ficha completa del socio junto con su plan y rutina vigente en una sola estructura cohesiva, evitando uniones complejas en las consultas operativas y adaptándose con flexibilidad a variantes del negocio.

2. Modelo de datos

La base de datos está compuesta por tres colecciones: socios y accesos_gimnasio como colecciones principales del dominio (sembradas desde scripts/data/socios.json y scripts/data/accesos_gimnasio.json, con al menos 10 documentos cada una e incluyendo variaciones de estructura justificadas), y logs_molinete para trazabilidad operativa de los molinetes.

Colección socios

Esquema y campos habituales: dni (string único), nombre_completo (string), cuotaAlDia (boolean), cantidad_accesos (number), ultimo_acceso (fecha ISO / Date), membresia_actual (subdocumento con plan, fecha_vencimiento, incluye_nutricion), rutina_activa (subdocumento con nombre, objetivo, ejercicios con nombre, series y repeticiones) y campos opcionales según el caso (como observaciones_medicas o ultima_revision_plan).

Variaciones intencionales en scripts/data/socios.json: socios con distinta cantidad de ejercicios en su rutina activa según el plan, socios con cuota vencida o vencimientos próximos, y documentos con campos opcionales que reflejan casos reales del gimnasio.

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

Esquema y campos habituales: dni (referencia al socio), nombre_completo (string), plan (string), rutina (string), estado (por ejemplo INGRESO_PERMITIDO o ACCESO_DENEGADO) y fecha_ingreso.

Variaciones intencionales en scripts/data/accesos_gimnasio.json: registros de distintos días y horarios, distintos estados de ingreso y campos opcionales según el movimiento.

{
  "dni": "38451209",
  "nombre_completo": "Lucas Martínez",
  "plan": "Pase Libre",
  "rutina": "Fuerza Tren Superior",
  "estado": "INGRESO_PERMITIDO",
  "fecha_ingreso": "2026-12-09T18:30:00.000Z"
}


Colección logs_molinete

Esquema y campos habituales: molinete, ciclo, socios_habilitados, estado y fecha para registrar los ciclos de monitoreo y disponibilidad del molinete.

{
  "molinete": "ENTRADA_PRINCIPAL",
  "ciclo": 1,
  "socios_habilitados": 10,
  "estado": "OPERATIVO",
  "fecha": "2026-12-11T12:00:00.000Z"
}


Anidar vs. referenciar y patrones de acceso

Documentos anidados (membresia_actual y rutina_activa dentro de socios): se anidan porque forman parte de la ficha activa del socio, tienen cardinalidad acotada y se consultan junto con el perfil al verificar el acceso o mostrar su rutina.

Referencias por dni (entre accesos_gimnasio y socios): se referencian porque el historial de ingresos crece de manera ilimitada con cada visita y se consulta de forma independiente por rango de fechas, estado o socio.

3. Cambios en el modelo

En la integración entre la Fase 1 y las Fases 2 y 3 se estandarizaron los campos operativos en los socios (cuotaAlDia, cantidad_accesos, ultimo_acceso, membresia_actual y rutina_activa), se consolidó la referencia por dni en los accesos y se incorporó la colección de logs del molinete para registrar los ciclos operativos durante las pruebas de continuidad y failover.

4. Arquitectura

La arquitectura conecta la aplicación y herramientas de operación (mongosh, scripts en Node.js y MongoDB Compass) contra el Replica Set rsFitTrack, integrado por tres nodos (PRIMARY, SECONDARY y ARBITER) con rutas relativas locales, autenticación interna mediante keyfile y control de acceso obligatorio.

Explicación: El diagrama muestra la conexión autenticada hacia el Replica Set rsFitTrack, la distribución entre el nodo Primario (27017), el Secundario (27018) y el Árbitro (27019), la replicación y el monitoreo entre nodos.

5. Puesta en marcha

Pasos para levantar el entorno completo desde cero (manteniendo keyfile, carpetas de datos/logs, node_modules y variables de entorno excluidos en .gitignore):

Levantar los nodos del Replica Set (rsFitTrack): Iniciar los tres procesos mongod usando la configuración base de config/mongod.conf (ajustando puerto y carpeta de datos relativa para cada nodo, con autorización habilitada y el keyfile generado localmente).

Inicializar el Replica Set: Conectarse al nodo principal con mongosh y ejecutar rs.initiate() agregando el nodo Primario (27017), el Secundario (27018) y el Árbitro (27019):

rs.initiate({
  _id: "rsFitTrack",
  members: [
    { _id: 0, host: "127.0.0.1:27017" },
    { _id: 1, host: "127.0.0.1:27018" },
    { _id: 2, host: "127.0.0.1:27019", arbiterOnly: true }
  ]
})


Crear los usuarios (RBAC):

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


Cargar los datos iniciales (sembrado):

mongoimport --uri="mongodb://fittrack_app:<PASSWORD_APP>@127.0.0.1:27017,127.0.0.1:27018,127.0.0.1:27019/fittrack?replicaSet=rsFitTrack&authSource=fittrack" --collection=socios --file=scripts/data/socios.json --jsonArray
mongoimport --uri="mongodb://fittrack_app:<PASSWORD_APP>@127.0.0.1:27017,127.0.0.1:27018,127.0.0.1:27019/fittrack?replicaSet=rsFitTrack&authSource=fittrack" --collection=accesos_gimnasio --file=scripts/data/accesos_gimnasio.json --jsonArray


6. Consultas MQL

Las 8 consultas siguientes están comentadas en scripts/consultas.js y se ejecutan sobre la base fittrack utilizando el usuario de aplicación.

Lectura 1 — Coincidencia exacta

Problema de negocio: Obtener los socios que tienen la cuota al día para verificar habilitación general de ingreso.
