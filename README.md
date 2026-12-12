Proyecto Integrador NoSQL — FitTrack

Materia: Bases de Datos III — Universidad Champagnat (Campus Sede Este)

Autor: Jerónimo Prandina

Base de datos y Replica Set: fittrack / rsFitTrack

1. Presentación

FitTrack es la base de datos y solución documental creada para administrar el funcionamiento diario de un gimnasio, centralizando la información de los socios (socios), el estado de sus pagos mediante cuotaAlDia, la vigencia de sus planes y rutinas activas, el historial de entradas en accesos_gimnasio y la auditoría técnica de los puestos de ingreso en logs_molinete.

Problema que resuelve y rol de la base de datos

En la rutina diaria de un gimnasio, cuando una persona se presenta a entrenar, el sistema debe comprobar que exista y tenga su cuota habilitada (cuotaAlDia: true), registrar el movimiento de entrada en accesos_gimnasio y actualizar el contador de visitas (cantidad_accesos) junto con la fecha de su última entrada (ultimo_acceso) en socios. Si estas operaciones ocurren de manera descoordinada o el servidor de base de datos se detiene en horario pico, se producen ingresos indebidos, contadores desfasados o cortes del servicio. MongoDB cumple el rol de núcleo persistente transaccional y de alta disponibilidad, combinando el modelado documental con transacciones ACID multi-documento, un Replica Set de tres nodos (rsFitTrack) y control de acceso basado en roles.

Justificación del enfoque NoSQL

El dominio del gimnasio maneja entidades con atributos variables y lectura conjunta frecuente:

Un socio puede tener o no observaciones médicas, distintos tipos de membresía o rutinas activas con distinta cantidad de ejercicios, series y repeticiones.

Un modelo orientado a documentos (BSON/JSON) permite almacenar la ficha completa del socio junto con su plan y rutina vigente en una sola estructura cohesiva, evitando uniones complejas en las consultas operativas y adaptándose con flexibilidad a variantes del negocio.

2. Modelo de datos

La base de datos fittrack está compuesta por tres colecciones: socios y accesos_gimnasio como colecciones principales del dominio (sembradas desde scripts/data/socios.json y scripts/data/accesos_gimnasio.json, con al menos 10 documentos cada una e incluyendo variaciones de estructura justificadas), y logs_molinete para trazabilidad operativa de los molinetes.

Colección socios

Esquema y campos habituales: dni (string único), nombre_completo (string), cuotaAlDia (boolean), cantidad_accesos (number), ultimo_acceso (ISO date string / Date), membresia_actual (subdocumento con plan, fecha_vencimiento, incluye_nutricion), rutina_activa (subdocumento con nombre, objetivo, ejercicios[] donde cada ítem contiene nombre, series, repeticiones) y propiedades opcionales según el caso (como observaciones_medicas o ultima_revision_plan).

Variaciones intencionales en scripts/data/socios.json: socios con rutina_activa.ejercicios de distinto largo según el plan, socios con cuotaAlDia: false o vencimientos próximos, y documentos con campos opcionales (como observaciones_medicas o beneficios adicionales) que reflejan casos reales del gimnasio.
