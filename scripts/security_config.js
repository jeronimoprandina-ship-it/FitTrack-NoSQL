// Ejecutar en mongosh conectado al nodo primario de rsFitTrack (base admin)
const adminDb = db.getSiblingDB("admin");

// 1. Usuario administrador de base de datos / replica set
adminDb.createUser({
  user: "admin_fittrack",
  pwd: "CambiarPasswordFuerte2026!",
  roles: [
    { role: "userAdminAnyDatabase", db: "admin" },
    { role: "clusterAdmin", db: "admin" },
    { role: "readWriteAnyDatabase", db: "admin" }
  ]
});

// 2. Rol de aplicación con permisos acotados a la base fittrack
const fittrackDb = db.getSiblingDB("fittrack");

fittrackDb.createRole({
  role: "fittrackAppRole",
  privileges: [
    {
      resource: { db: "fittrack", collection: "socios" },
      actions: ["find", "update", "insert"]
    },
    {
      resource: { db: "fittrack", collection: "accesos_gimnasio" },
      actions: ["find", "insert"]
    }
  ],
  roles: []
});

// 3. Usuario operativo para la aplicación / scripts
fittrackDb.createUser({
  user: "fittrack_appuser",
  pwd: "CambiarPasswordApp2026!",
  roles: [
    { role: "fittrackAppRole", db: "fittrack" }
  ]
});
