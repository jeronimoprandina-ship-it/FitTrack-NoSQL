// ============================================================
// FASE 2 - CONSULTAS MQL (5 LECTURA + 3 ESCRITURA)
// Proyecto: FitTrack | Base de datos: fittrack | Colección: socios
// ============================================================

use("fittrack");

// 1. Coincidencia exacta: listar socios que tienen la cuota al día
db.socios.find({ cuotaAlDia: true });

// 2. Operador de comparación ($gt): socios mayores de 28 años
db.socios.find({ edad: { $gt: 28 } });

// 3. Notación de punto (propiedad anidada): socios con membresía de precio >= 30000
db.socios.find({ "membresia_actual.precio": { $gte: 30000 } });

// 4. Proyección excluyendo _id: listado liviano para recepción
db.socios.find(
  {},
  { _id: 0, dni: 1, nombre_completo: 1, cuotaAlDia: 1 }
);

// 5. Filtro sobre arreglo ($all): socios que entrenan "fuerza" y "cardio"
db.socios.find({ etiquetas: { $all: ["fuerza", "cardio"] } });

// ---------------- ESCRITURA (3) ----------------

// 6. Actualización con $set: regulariza cuota/vencimiento y agrega campo nuevo
db.socios.updateOne(
  { dni: "35984122" },
  {
    $set: {
      cuotaAlDia: true,
      "membresia_actual.fecha_vencimiento": "2027-01-09",
      ultimo_control_recepcion: "2026-12-09"
    }
  }
);

// 7. Actualización atómica con $inc: suma 1 día semanal a la rutina activa
db.socios.updateOne(
  { dni: "35984122" },
  { $inc: { "rutina_activa.dias_semana": 1 } }
);

// 8. Eliminación segura: verifica con countDocuments y elimina con deleteOne
db.socios.countDocuments({ dni: "99999999" });
db.socios.deleteOne({ dni: "99999999" });


