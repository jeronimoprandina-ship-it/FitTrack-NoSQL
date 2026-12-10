// ============================================================
// FASE 3 - TRANSACCIÓN ACID (RENOVACIÓN DE MEMBRESÍA)
// Base de datos: fittrack | Replica Set: rsFitTrack
// ============================================================

const { MongoClient } = require("mongodb");

// Reemplazá USUARIO, CLAVE y authSource según tu configuración local
const uri =
  process.env.FITTRACK_URI ||
  "mongodb://fittrack_appuser:CLAVE_EJEMPLO@127.0.0.1:27017,127.0.0.1:27018,127.0.0.1:27019/fittrack?replicaSet=rsFitTrack&authSource=fittrack";

async function renovarMembresia(client, datos, forzarFallo = false) {
  const session = client.startSession();

  try {
    session.startTransaction({
      readConcern: { level: "snapshot" },
      writeConcern: { w: "majority" }
    });

    const db = client.db("fittrack");
    const socios = db.collection("socios");
    const pagos = db.collection("pagos");

    // 1. Actualizar estado de cuota y datos de membresia_actual del socio
    const resSocio = await socios.updateOne(
      { dni: datos.dni },
      {
        $set: {
          cuotaAlDia: true,
          "membresia_actual.plan": datos.plan,
          "membresia_actual.precio": datos.precioPlan,
          "membresia_actual.fecha_vencimiento": datos.nuevoVencimiento
        }
      },
      { session }
    );

    if (resSocio.matchedCount === 0) {
      throw new Error(`No se encontró el socio con DNI ${datos.dni}.`);
    }

    // Validación de regla de negocio: monto abonado debe cubrir el plan
    if (forzarFallo || datos.montoAbonado < datos.precioPlan) {
      throw new Error(
        `Monto insuficiente ($${datos.montoAbonado}) para el plan "${datos.plan}" ($${datos.precioPlan}).`
      );
    }

    // 2. Registrar comprobante en la colección pagos
    await pagos.insertOne(
      {
        dni: datos.dni,
        socio: datos.nombreCompleto,
        plan: datos.plan,
        montoAbonado: datos.montoAbonado,
        fechaPago: datos.fechaPago,
        nuevoVencimiento: datos.nuevoVencimiento,
        estado: "PAGADO"
      },
      { session }
    );

    // 3. Confirmar transacción
    await session.commitTransaction();
    console.log(
      `COMMIT OK -> Renovación aplicada a ${datos.nombreCompleto} (DNI ${datos.dni}).`
    );
  } catch (error) {
    // 4. Revertir transacción ante error o regla incumplida
    console.log(`ROLLBACK -> ${error.message}`);
    await session.abortTransaction();
  } finally {
    await session.endSession();
  }
}

async function main() {
  const client = new MongoClient(uri);

  try {
    await client.connect();
    console.log("Conectado a rsFitTrack para probar transacción ACID.\n");

    // Escenario 1: Éxito (COMMIT)
    await renovarMembresia(
      client,
      {
        dni: "35984122",
        nombreCompleto: "Lucas Nicolás Pereyra",
        plan: "Pase 3 Días Semana",
        precioPlan: 22000,
        montoAbonado: 22000,
        fechaPago: "2026-12-09",
        nuevoVencimiento: "2027-01-09"
      },
      false
    );

    // Escenario 2: Fallo provocado (ROLLBACK)
    await renovarMembresia(
      client,
      {
        dni: "37219084",
        nombreCompleto: "Diego Alejandro Morales",
        plan: "Full Gym + Funcional",
        precioPlan: 32000,
        montoAbonado: 15000,
        fechaPago: "2026-12-09",
        nuevoVencimiento: "2027-01-09"
      },
      false
    );
  } finally {
    await client.close();
  }
}

main();
