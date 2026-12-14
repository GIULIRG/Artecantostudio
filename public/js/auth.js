/* ==========================================================================
   Autenticación: registro, ingreso, recuperar contraseña y nueva clave
   ========================================================================== */

(() => {
  'use strict';

  window.DR.initSharedHeader();
  window.DR.hydrateHeaderAuth();

  const params = new URLSearchParams(window.location.search);
  const rawNext = params.get('next') || '';
  const safeNext = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '';

  /* 1. REGISTRO (/registro.html) */
  const registerForm = document.getElementById('register-form');
  if (registerForm) {
    const feedback = document.getElementById('auth-feedback');
    let turnstile = { getToken: () => '', reset: () => {} };
    window.DR.mountTurnstile('turnstile-widget').then((t) => (turnstile = t));

    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = registerForm.querySelector('button[type="submit"]');
      const nombre = registerForm.nombre.value.trim();
      const email = registerForm.email.value.trim();
      const password = registerForm.password.value;
      const confirm = registerForm.passwordConfirm.value;

      if (password !== confirm) {
        window.DR.showFeedback(feedback, 'Las contraseñas no coinciden.', false);
        return;
      }

      btn.disabled = true;
      try {
        const res = await window.DR.apiRequest('/api/auth/register', {
          method: 'POST',
          body: { nombre, email, password, turnstileToken: turnstile.getToken() },
        });
        window.DR.showFeedback(
          feedback,
          res.message || 'Cuenta creada. Revisá tu correo para verificar tu email antes de comprar.',
          true
        );
        setTimeout(() => {
          window.location.href = safeNext || '/curso.html';
        }, 1800);
      } catch (err) {
        window.DR.showFeedback(feedback, err.message, false);
        turnstile.reset();
      } finally {
        btn.disabled = false;
      }
    });
  }

  /* 2. INGRESAR (/ingresar.html) */
  const loginForm = document.getElementById('login-form');
  if (loginForm) {
    const feedback = document.getElementById('auth-feedback');
    let turnstile = { getToken: () => '', reset: () => {} };
    window.DR.mountTurnstile('turnstile-widget').then((t) => (turnstile = t));

    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = loginForm.querySelector('button[type="submit"]');
      const email = loginForm.email.value.trim();
      const password = loginForm.password.value;

      btn.disabled = true;
      try {
        const res = await window.DR.apiRequest('/api/auth/login', {
          method: 'POST',
          body: { email, password, turnstileToken: turnstile.getToken() },
        });
        if (safeNext) {
          window.location.href = safeNext;
        } else if (res.user?.rol === 'admin') {
          window.location.href = '/admin.html';
        } else {
          window.location.href = '/mi-curso.html';
        }
      } catch (err) {
        window.DR.showFeedback(feedback, err.message, false);
        turnstile.reset();
      } finally {
        btn.disabled = false;
      }
    });
  }

  /* 3. RECUPERAR CONTRASEÑA (/recuperar.html) */
  const forgotForm = document.getElementById('forgot-form');
  if (forgotForm) {
    const feedback = document.getElementById('auth-feedback');
    let turnstile = { getToken: () => '', reset: () => {} };
    window.DR.mountTurnstile('turnstile-widget').then((t) => (turnstile = t));

    forgotForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = forgotForm.querySelector('button[type="submit"]');
      const email = forgotForm.email.value.trim();

      btn.disabled = true;
      try {
        const res = await window.DR.apiRequest('/api/auth/forgot-password', {
          method: 'POST',
          body: { email, turnstileToken: turnstile.getToken() },
        });
        window.DR.showFeedback(feedback, res.message, true);
        forgotForm.reset();
      } catch (err) {
        window.DR.showFeedback(feedback, err.message, false);
      } finally {
        turnstile.reset();
        btn.disabled = false;
      }
    });
  }

  /* 4. NUEVA CLAVE (/nueva-clave.html) */
  const resetForm = document.getElementById('reset-form');
  if (resetForm) {
    const feedback = document.getElementById('auth-feedback');
    const token = params.get('token') || '';

    if (!token) {
      window.DR.showFeedback(feedback, 'El enlace es inválido o está incompleto. Pedí uno nuevo.', false);
    }

    resetForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = resetForm.querySelector('button[type="submit"]');
      const password = resetForm.password.value;
      const confirm = resetForm.passwordConfirm.value;

      if (password !== confirm) {
        window.DR.showFeedback(feedback, 'Las contraseñas no coinciden.', false);
        return;
      }

      btn.disabled = true;
      try {
        const res = await window.DR.apiRequest('/api/auth/reset-password', {
          method: 'POST',
          body: { token, password },
        });
        window.DR.showFeedback(feedback, res.message, true);
        resetForm.reset();
        setTimeout(() => {
          window.location.href = '/ingresar.html';
        }, 1800);
      } catch (err) {
        window.DR.showFeedback(feedback, err.message, false);
      } finally {
        btn.disabled = false;
      }
    });
  }

  /* 5. VERIFICAR CORREO (/verificar-email.html) */
  const verifyTitle = document.getElementById('verify-title');
  if (verifyTitle) {
    const verifyIcon = document.getElementById('verify-icon');
    const verifySub = document.getElementById('verify-sub');
    const verifyActions = document.getElementById('verify-actions');
    const token = params.get('token') || '';

    (async () => {
      if (!token) {
        if (verifyIcon) {
          verifyIcon.className = 'status-icon status-error';
          verifyIcon.textContent = '✕';
        }
        verifyTitle.textContent = 'ENLACE INVÁLIDO';
        if (verifySub) verifySub.textContent = 'El enlace de verificación está incompleto o venció.';
        if (verifyActions) verifyActions.hidden = false;
        return;
      }

      try {
        const res = await window.DR.apiRequest('/api/auth/verify-email', {
          method: 'POST',
          body: { token },
        });
        if (verifyIcon) {
          verifyIcon.className = 'status-icon status-ok';
          verifyIcon.textContent = '✓';
        }
        verifyTitle.textContent = '¡CORREO VERIFICADO!';
        if (verifySub) verifySub.textContent = res.message;
      } catch (err) {
        if (verifyIcon) {
          verifyIcon.className = 'status-icon status-error';
          verifyIcon.textContent = '✕';
        }
        verifyTitle.textContent = 'NO SE PUDO VERIFICAR';
        if (verifySub) verifySub.textContent = err.message;
      } finally {
        if (verifyActions) verifyActions.hidden = false;
      }
    })();
  }
})();
