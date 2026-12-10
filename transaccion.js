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

      // 1. Buscar socio por DNI y validar cuotaAlDia
      const socio = await socios.findOne({ dni: dniSocio }, { session });
      if (!socio) {
        throw new Error(`No existe socio con DNI ${dniSocio}.`);
      }
      if (!socio.cuotaAlDia) {
        throw new Error(
          `Acceso denegado: ${socio.nombre_completo} (DNI ${dniSocio}) tiene la cuota vencida. Rollback ejecutado.`
        );
      }

      // 2. Actualizar contador y último ingreso en socios
      await socios.updateOne(
        { _id: socio._id },
        {
          $set: { ultimo_acceso: new Date() },
          $inc: { cantidad_accesos: 1 },
        },
        { session }
      );

      // 3. Registrar el ingreso en accesos_gimnasio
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

// DNI "38451209" tiene cuotaAlDia: true -> COMMIT
// DNI "35984122" tiene cuotaAlDia: false -> ABORT (rollback)
ejecutarTransaccion("35984122");