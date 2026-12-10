// ============================================================
// FASE 3 - PRUEBA DE FAILOVER Y ALTA DISPONIBILIDAD
// Base de datos: fittrack | Replica Set: rsFitTrack
// ============================================================
const { MongoClient } = require("mongodb");

const uri =
  process.env.FITTRACK_URI ||
  "mongodb://127.0.0.1:27017,127.0.0.1:27018,127.0.0.1:27019/fittrack?replicaSet=rsFitTrack";

function horaActual() {
  return new Date().toTimeString().split(" ")[0];
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function iniciarFailover() {
  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 3000,
    socketTimeoutMS: 5000,
    retryWrites: true,
    retryReads: true,
  });

  let ciclo = 1;

  try {
    await client.connect();
    console.log(`[${horaActual()}] Conectado a rsFitTrack.`);

    const db = client.db("fittrack");
    const socios = db.collection("socios");
    const accesos = db.collection("accesos_gimnasio");

    while (true) {
      try {
        const sociosAlDia = await socios.countDocuments({ cuotaAlDia: true });

        await accesos.insertOne({
          tipo: "heartbeat_failover",
          origen: "failover.js",
          socios_habilitados: sociosAlDia,
          fecha: new Date(),
        });

        console.log(
          `[${horaActual()}] Ciclo #${ciclo} OK | Socios al dia: ${sociosAlDia} | Registro guardado`
        );
        ciclo++;
      } catch (err) {
        console.warn(
          `[${horaActual()}] Failover en curso (${err.message}). Reintentando contra nuevo primario...`
        );
      }

      await sleep(2000);
    }
  } finally {
    await client.close();
  }
}

iniciarFailover();

