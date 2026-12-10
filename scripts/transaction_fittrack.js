// ============================================================
// FASE 3 - TRANSACCIÓN ACID 
// Base de datos: fittrack | Replica Set: rsFitTrack
// ============================================================
const { MongoClient } = require("mongodb");

const uri =
  process.env.FITTRACK_URI ||
  "mongodb://127.0.0.1:27017,127.0.0.1:27018,127.0.0.1:27019/fittrack?replicaSet=rsFitTrack";

function horaActual() {
  return new Date().toTimeString().split(" ")[0];
}

async function ejecutarTransaccion(dniSocio) {
  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 4000,
    retryWrites: true,
  });
  const session = client.startSession();

  try {
    await client.connect();

    await session.withTransaction(async () => {
      const db = client.db("fittrack");
      const socios = db.collection("socios");
      const accesos = db.collection("accesos_gimnasio");

      const socio = await socios.findOne({ dni: dniSocio }, { session });
      if (!socio) {
        throw new Error(`No existe socio con DNI ${dniSocio}.`);
      }
      if (!socio.cuotaAlDia) {
        throw new Error(
          `Acceso denegado: ${socio.nombre_completo} (DNI ${dniSocio}) tiene la cuota vencida. Rollback ejecutado.`
        );
      }

      await socios.updateOne(
        { _id: socio._id },
        {
          $set: { ultimo_acceso: new Date() },
          $inc: { cantidad_accesos: 1 },
        },
        { session }
      );

      await accesos.insertOne(
        {
          dni: socio.dni,
          nombre_completo: socio.nombre_completo,
          plan: socio.membresia_actual?.plan || null,
          rutina: socio.rutina_activa?.nombre || null,
          estado: "INGRESO_PERMITIDO",
          fecha_ingreso: new Date(),
        },
        { session }
      );
    });

    console.log(
      `[${horaActual()}] Transaccion ACID confirmada (COMMIT) -> Ingreso registrado para DNI ${dniSocio}.`
    );
  } catch (err) {
    console.error(`[${horaActual()}] Transaccion revertida (ABORT):`, err.message);
  } finally {
    await session.endSession();
    await client.close();
  }
}

// Socio habilitado -> COMMIT | Socio con cuota vencida -> ABORT
ejecutarTransaccion("38451209");
