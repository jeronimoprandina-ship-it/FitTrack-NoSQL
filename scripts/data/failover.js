const { MongoClient } = require("mongodb");

const uri =
  process.env.FITTRACK_URI ||
  "mongodb://fittrack_app:FitTrackApp123@127.0.0.1:27017,127.0.0.1:27018,127.0.0.1:27019/fittrack?replicaSet=rsFitTrack&authSource=fittrack";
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
    console.log(`[${horaActual()}] Conectado a rsFitTrack (Molinete FitTrack).`);

    const db = client.db("fittrack");
    const socios = db.collection("socios");
    const logsMolinete = db.collection("logs_molinete");

    while (true) {
      try {
        const sociosAlDia = await socios.countDocuments({ cuotaAlDia: true });

        await logsMolinete.insertOne({
          molinete: "ENTRADA_PRINCIPAL",
          ciclo,
          socios_habilitados: sociosAlDia,
          estado: "OPERATIVO",
          fecha: new Date(),
        });

        console.log(
          `[${horaActual()}] Ciclo #${ciclo} OK | Socios habilitados: ${sociosAlDia} | Registro guardado`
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
