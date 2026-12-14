export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 128;

const COMMON_PASSWORDS = new Set([
  '1234567890',
  '0123456789',
  '12345678901',
  '123456789012',
  '1111111111',
  '0000000000',
  'password123',
  'password1234',
  'contraseña',
  'contrasena',
  'contraseña1',
  'contrasena1',
  'contraseña123',
  'contrasena123',
  'qwertyuiop',
  'qwerty1234',
  'qwerty12345',
  'asdfghjklñ',
  'asdfghjkl1',
  'administrador',
  'admin12345',
  'argentina1',
  'argentina123',
  'rosario123',
  'rosario1234',
  'danielrigoli',
  'cantocanto',
  'vocalcoach',
  'iloveyou12',
  'welcome123',
  'abc1234567',
  'abcdefghij',
  '12345abcde',
  'letmein123',
  'passw0rd12',
]);

export function validatePasswordStrength(password: string, email?: string): string | null {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    return `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  }

  const normalized = password.trim().toLowerCase();
  if (COMMON_PASSWORDS.has(normalized)) {
    return 'Esa contraseña es muy común y fácil de adivinar. Elegí una más segura.';
  }

  // Rechazar repetición de un solo carácter (ej: "aaaaaaaaaa")
  if (/^(.)\1+$/.test(normalized)) {
    return 'La contraseña no puede repetir siempre el mismo carácter.';
  }

  // Rechazar si coincide con el mail o el usuario del mail
  if (email) {
    const localPart = email.trim().toLowerCase().split('@')[0];
    if (localPart && localPart.length >= 4 && normalized === localPart) {
      return 'La contraseña no puede ser igual a tu correo electrónico.';
    }
  }

  return null;
}
