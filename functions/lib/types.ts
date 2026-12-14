export interface Env {
  DB: D1Database;
  BUCKET: R2Bucket;

  // Variables públicas (wrangler.toml [vars])
  SITE_URL?: string;
  STREAM_CUSTOMER_SUBDOMAIN?: string;
  TURNSTILE_SITE_KEY?: string;
  RESEND_FROM_EMAIL?: string;
  ADMIN_EMAIL?: string;
  CF_ACCESS_ENABLED?: string;
  MP_SANDBOX?: string;

  // Secretos (Cloudflare Pages Secrets / .dev.vars)
  MP_ACCESS_TOKEN?: string;
  MP_WEBHOOK_SECRET?: string;
  STREAM_SIGNING_KEY_ID?: string;
  STREAM_SIGNING_KEY_JWK?: string;
  RESEND_API_KEY?: string;
  TURNSTILE_SECRET?: string;
  SESSION_SECRET?: string;
}

export interface UserRow {
  id: string;
  email: string;
  nombre: string;
  password_hash: string;
  salt: string;
  rol: 'student' | 'admin';
  email_verified: number;
  deleted_at: string | null;
  creado: string;
}

export interface PublicUser {
  id: string;
  email: string;
  nombre: string;
  rol: 'student' | 'admin';
  emailVerified: boolean;
}

export const CURRENT_TERMS_VERSION = '2026-01';

export interface CourseRow {
  id: string;
  titulo: string;
  descripcion: string;
  precio: number;
  moneda: string;
  publicado: number;
  actualizado: string;
}

export interface ModuleRow {
  id: string;
  course_id: string;
  orden: number;
  titulo: string;
  descripcion: string;
}

export interface LessonRow {
  id: string;
  module_id: string;
  orden: number;
  titulo: string;
  descripcion: string;
  stream_video_id: string;
  pdf_key: string;
  pdf_nombre: string;
}

export interface PurchaseRow {
  id: string;
  user_id: string;
  course_id: string;
  mp_payment_id: string | null;
  mp_preference_id: string | null;
  estado: 'pending' | 'approved' | 'rejected' | 'cancelled';
  monto: number;
  moneda: string;
  fecha: string;
  actualizado: string;
}

export const DEFAULT_COURSE_ID = 'curso-canto-online';
