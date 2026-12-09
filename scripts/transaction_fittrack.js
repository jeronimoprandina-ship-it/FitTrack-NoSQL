use("fittrack");

function procesarRenovacionMensual(datos) {
  const session = db.getMongo().startSession();

  session.startTransaction({
    readConcern: { level: "snapshot" },
    writeConcern: { w: "majority" }
  });

  try {
    const fittrackDb = session.getDatabase("fittrack");
    const sociosColl = fittrackDb.socios;
    const pagosColl = fittrackDb.pagos;

    const filtroSocio = datos.nombre_completo
      ? { nombre_completo: datos.nombre_completo }
      : { nombre: datos.nombre };

    const resultadoSocio = sociosColl.updateOne(
      filtroSocio,
      {
        $set: {
          plan: datos.nuevoPlan,
          frecuenciaEntrenamiento: datos.modalidad,
          cuotaAlDia: true,
          fechaUltimoPago: datos.fechaHoy,
          fechaVencimiento: datos.fechaVencimiento
        }
      }
    );

    if (resultadoSocio.matchedCount === 0) {
      const etiquetaSocio = datos.nombre_completo || datos.nombre;
      throw new Error(`El socio '${etiquetaSocio}' no existe en la colección socios.`);
    }

    pagosColl.insertOne({
      socio: datos.nombre_completo || datos.nombre,
      monto: datos.montoPagado,
      planAdquirido: datos.nuevoPlan,
      modalidad: datos.modalidad,
      duracion: "1 Mes",
      fechaPago: datos.fechaHoy,
      emitidoPor: "Admin_Gimnasio",
      estado: "APROBADO"
    });

    session.commitTransaction();
    print("✅ Transacción completada: Membresía mensual activada y pago registrado correctamente.");
  } catch (error) {
    session.abortTransaction();
    print("❌ Transacción abortada (Rollback ejecutado). Motivo: " + error.message);
  } finally {
    session.endSession();
  }
}

const configBase = {
  nuevoPlan: "Pase Mensual - 3 Días por Semana",
  modalidad: "3 días por semana",
  montoPagado: 15000,
  fechaHoy: "2026-12-09",
  fechaVencimiento: "2027-01-09"
};

// 1. Escenario exitoso (COMMIT) - ajustá el nombre si en tu colección figura como "nombre"
print("--- PRUEBA 1: TRANSACCIÓN COMPLETADA ---");
procesarRenovacionMensual({
  ...configBase,
  nombre_completo: "Martín Ezequiel Gómez"
});

// 2. Escenario de fallo (ROLLBACK)
print("--- PRUEBA 2: TRANSACCIÓN ABORTADA ---");
procesarRenovacionMensual({
  ...configBase,
  nombre_completo: "Socio Inexistente 999"
});
