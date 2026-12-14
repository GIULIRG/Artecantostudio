#!/usr/bin/env node
/**
 * Genera el comando SQL para crear el usuario administrador de Daniel Rigoli en D1
 * usando el mismo algoritmo PBKDF2-SHA256 (120.000 iteraciones) que el backend.
 *
 * Uso:
 *   node scripts/create-admin-sql.mjs "daniel@tudominio.com" "Daniel Rigoli" "TuClaveSegura123!"
 */

import { webcrypto } from 'node:crypto';

const [, , emailArg, nombreArg, passwordArg] = process.argv;

if (!emailArg || !nombreArg || !passwordArg) {
  console.error('Uso: node scripts/create-admin-sql.mjs "mail@dominio.com" "Daniel Rigoli" "ClaveSegura123!"');
  process.exit(1);
}

if (passwordArg.length < 10) {
  console.error('Error: la contraseña del administrador debe tener al menos 10 caracteres.');
  process.exit(1);
}

const email = emailArg.trim().toLowerCase();
const nombre = nombreArg.trim();
const id = webcrypto.randomUUID();
const saltBytes = webcrypto.getRandomValues(new Uint8Array(16));
const saltHex = Buffer.from(saltBytes).toString('hex');

const enc = new TextEncoder();
const keyMaterial = await webcrypto.subtle.importKey('raw', enc.encode(passwordArg), 'PBKDF2', false, ['deriveBits']);
const derivedBits = await webcrypto.subtle.deriveBits(
  { name: 'PBKDF2', salt: saltBytes, iterations: 120000, hash: 'SHA-256' },
  keyMaterial,
  256
);
const hashHex = Buffer.from(derivedBits).toString('hex');

const esc = (v) => v.replace(/'/g, "''");

const sql = `INSERT INTO users (id, email, nombre, password_hash, salt, rol, email_verified) VALUES ('${esc(id)}', '${esc(email)}', '${esc(nombre)}', '${hashHex}', '${saltHex}', 'admin', 1) ON CONFLICT(email) DO UPDATE SET nombre = excluded.nombre, password_hash = excluded.password_hash, salt = excluded.salt, rol = 'admin', email_verified = 1;`;

console.log('\nEjecutá este comando para crear/actualizar el admin en tu base D1 remota:\n');
console.log(`npx wrangler d1 execute daniel-rigoli-db --remote --command "${sql}"\n`);
console.log('O para probar en local:\n');
console.log(`npx wrangler d1 execute daniel-rigoli-db --local --command "${sql}"\n`);
