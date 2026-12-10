// ============================================================
// FASE 3 - PRUEBA DE FAILOVER Y ALTA DISPONIBILIDAD
// Base de datos: fittrack | Replica Set: rsFitTrack
// ============================================================

const { MongoClient } = require("mongodb");

// Reemplazá USUARIO, CLAVE y authSource según tu configuración local
const uri =
  process.env.FITTRACK_URI ||
  "mongodb://fittrack_appuser:CLAVE_EJEMPLO@127.0.0.1:27017,127.0.0.1:27018,127.0.0.1:27019/fittrack?replicaSet=rsFitTrack&authSource=fittrack";

async function ejecutarFailoverFitTrack() {
  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 5000
  });

  let iteracion = 0;

  try {
    await client.connect();
    const db = client.db("fittrack");
    const accesos = db.collection("accesos_gimnasio");

    console.log("Prueba de failover FitTrack iniciada sobre rsFitTrack (Ctrl + C para detener)...\n");

    async function cicloInsercion() {
      iteracion += 1;
      const hora = new Date().toLocaleTimeString("es-AR", { hour12: false });

      try {
        await accesos.insertOne({
          iteracion,
          dni: "38451209",
          socio: "Martín Ezequiel Gómez",
          sector: "Musculación",
          estado: "INGRESO_PERMITIDO",
          registradoEn: new Date().toISOString()
        });

        console.log(`[${hora}] #${iteracion} OK -> Acceso insertado en accesos_gimnasio.`);
      } catch (error) {
        console.log(
          `[${hora}] #${iteracion} Esperando elección / reconexión -> ${error.message}`
        );
      }

      setTimeout(cicloInsercion, 2000);
    }

    cicloInsercion();
  } catch (error) {
    console.error("Error de conexión con rsFitTrack:", error.message);
  }
}

ejecutarFailoverFitTrack();

