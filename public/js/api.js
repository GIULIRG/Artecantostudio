/* ==========================================================================
   Cliente API compartido (sesión, CSRF, Turnstile y formato de moneda)
   ========================================================================== */

window.DR = (() => {
  'use strict';

  let sessionCache = null;

  async function getSession(forceRefresh = false) {
    if (sessionCache && !forceRefresh) return sessionCache;
    try {
      const res = await fetch('/api/auth/me', { credentials: 'same-origin' });
      if (!res.ok) {
        sessionCache = { authenticated: false, user: null, enrolled: false, csrfToken: null };
        return sessionCache;
      }
      sessionCache = await res.json();
      return sessionCache;
    } catch {
      sessionCache = { authenticated: false, user: null, enrolled: false, csrfToken: null };
      return sessionCache;
    }
  }

  async function apiRequest(url, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const headers = new Headers(options.headers || {});

    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      const session = await getSession();
      if (session?.csrfToken) {
        headers.set('X-CSRF-Token', session.csrfToken);
      }
    }

    let body = options.body;
    if (body && !(body instanceof FormData) && typeof body !== 'string') {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify(body);
    }

    const res = await fetch(url, {
      method,
      headers,
      body,
      credentials: 'same-origin',
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || 'No se pudo completar la operación.');
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function formatPrice(amount, currency = 'ARS') {
    const num = Number(amount || 0);
    try {
      return new Intl.NumberFormat('es-AR', {
        style: 'currency',
        currency: currency || 'ARS',
        maximumFractionDigits: 0,
      }).format(num);
    } catch {
      return `$${num.toLocaleString('es-AR')} ${currency}`;
    }
  }

  function showFeedback(el, message, isOk) {
    if (!el) return;
    el.hidden = false;
    el.textContent = message;
    el.className = `form-feedback ${isOk ? 'is-ok' : 'is-error'}`;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Actualiza los links "Ingresar" -> "Mi curso" (y agrega link Admin si rol === 'admin')
   */
  async function hydrateHeaderAuth() {
    const session = await getSession();
    const authLinks = document.querySelectorAll('[data-auth-link]');
    authLinks.forEach((link) => {
      if (session.authenticated) {
        if (session.user?.rol === 'admin') {
          link.textContent = 'Panel Admin';
          link.setAttribute('href', '/admin.html');
        } else {
          link.textContent = 'Mi curso';
          link.setAttribute('href', '/mi-curso.html');
        }
      } else {
        link.textContent = 'Ingresar';
        link.setAttribute('href', '/ingresar.html');
      }
    });
    return session;
  }

  /**
   * Inicializa el menú hamburguesa común a todas las páginas
   */
  function initSharedHeader() {
    const header = document.getElementById('header');
    const menuToggle = document.getElementById('menu-toggle');
    const mobileMenu = document.getElementById('mobile-menu');

    function updateHeaderState() {
      if (!header) return;
      const isMenuOpen = mobileMenu && !mobileMenu.hidden;
      if (window.scrollY > 24 || isMenuOpen) {
        header.classList.add('is-scrolled');
      } else {
        header.classList.remove('is-scrolled');
      }
    }

    window.addEventListener('scroll', updateHeaderState, { passive: true });
    updateHeaderState();

    function setMobileMenu(open) {
      if (!menuToggle || !mobileMenu) return;
      mobileMenu.hidden = !open;
      menuToggle.setAttribute('aria-expanded', String(open));
      menuToggle.setAttribute('aria-label', open ? 'Cerrar menú de navegación' : 'Abrir menú de navegación');
      updateHeaderState();
    }

    if (menuToggle && mobileMenu) {
      menuToggle.addEventListener('click', () => setMobileMenu(mobileMenu.hidden));
      mobileMenu.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setMobileMenu(false)));
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !mobileMenu.hidden) {
          setMobileMenu(false);
          menuToggle.focus();
        }
      });
    }
  }

  /**
   * Carga dinámicamente el widget de Cloudflare Turnstile si hay TURNSTILE_SITE_KEY configurada
   */
  async function mountTurnstile(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return { getToken: () => '', reset: () => {} };

    let siteKey = '';
    try {
      const cfg = await apiRequest('/api/config');
      siteKey = cfg.turnstileSiteKey || '';
    } catch {
      siteKey = '';
    }

    if (!siteKey) {
      return { getToken: () => '', reset: () => {} };
    }

    let currentToken = '';
    let widgetId = null;

    await new Promise((resolve) => {
      if (window.turnstile) return resolve();
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      script.onload = resolve;
      script.onerror = resolve;
      document.head.appendChild(script);
    });

    if (window.turnstile) {
      widgetId = window.turnstile.render(container, {
        sitekey: siteKey,
        theme: 'dark',
        callback: (token) => {
          currentToken = token;
        },
        'expired-callback': () => {
          currentToken = '';
        },
      });
    }

    return {
      getToken: () => currentToken,
      reset: () => {
        currentToken = '';
        if (window.turnstile && widgetId !== null) {
          window.turnstile.reset(widgetId);
        }
      },
    };
  }

  /**
   * Aviso simple e informativo de cookies técnicas necesarias (no rastrea ni guarda nada sensible)
   */
  function initCookieNotice() {
    try {
      if (localStorage.getItem('dr_cookie_notice_ok') === '1') return;
    } catch {
      return;
    }

    const banner = document.createElement('aside');
    banner.className = 'cookie-banner';
    banner.setAttribute('aria-label', 'Aviso de cookies');
    banner.innerHTML = `
      <span>
        Usamos solo cookies técnicas necesarias de sesión y seguridad. <a href="/cookies.html">Ver política de cookies</a>.
      </span>
      <button type="button" class="btn btn-outline btn-sm">Entendido</button>
    `;
    banner.querySelector('button')?.addEventListener('click', () => {
      try {
        localStorage.setItem('dr_cookie_notice_ok', '1');
      } catch {
        // noop
      }
      banner.remove();
    });
    document.body.appendChild(banner);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCookieNotice);
  } else {
    initCookieNotice();
  }

  return {
    getSession,
    apiRequest,
    formatPrice,
    showFeedback,
    escapeHtml,
    hydrateHeaderAuth,
    initSharedHeader,
    mountTurnstile,
  };
})();
