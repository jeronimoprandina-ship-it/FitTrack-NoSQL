const { MongoClient } = require("mongodb");

const uri =
  "mongodb://127.0.0.1:27017,127.0.0.1:27018/fittrack?replicaSet=rsFitTrack";

async function ejecutarFailover() {
  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 5000
  });

  let contador = 0;

  try {
    await client.connect();
    const db = client.db("fittrack");
    const socios = db.collection("socios");
    const logFailover = db.collection("failover_pruebas");

    console.log("Iniciando prueba de failover (lectura + escritura) en rsFitTrack...");
    console.log("Presioná Ctrl + C para detener la prueba.\n");

    async function ciclo() {
      contador += 1;
      const hora = new Date().toLocaleTimeString("es-AR", { hour12: false });

      try {
        // 1. Lectura continua sobre socios
        const lista = await socios.find().toArray();

        // 2. Escritura continua para comprobar que el Primary acepta cambios
        const docPrueba = {
          iteracion: contador,
          timestamp: new Date().toISOString(),
          origen: "failover.js"
        };
        await logFailover.insertOne(docPrueba);

        console.log(
          `[${hora}] OK #${contador} -> Lectura: ${lista.length} socios | Escritura registrada (iteración ${contador})`
        );
      } catch (err) {
        console.log(
          `[${hora}] [${contador}] Cambio de nodo / elección en curso -> ${err.message}`
        );
      }

      setTimeout(ciclo, 2000);
    }

    ciclo();
  } catch (error) {
    console.error("Error inicial al conectar con rsFitTrack:", error.message);
  }
}

ejecutarFailover();

