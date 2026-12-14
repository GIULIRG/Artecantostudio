/* ==========================================================================
   Botón de Arrepentimiento (Resolución 424/2020) — sin login previo
   ========================================================================== */

(() => {
  'use strict';

  const form = document.getElementById('refund-form');
  const feedback = document.getElementById('refund-feedback');
  if (!form) return;

  let turnstile = { getToken: () => '', reset: () => {} };
  window.DR.mountTurnstile('turnstile-widget').then((t) => (turnstile = t));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;

    try {
      const res = await window.DR.apiRequest('/api/refunds', {
        method: 'POST',
        body: {
          nombre: form.nombre.value.trim(),
          email: form.email.value.trim(),
          operacion: form.operacion.value.trim(),
          motivo: form.motivo.value.trim(),
          turnstileToken: turnstile.getToken(),
        },
      });
      window.DR.showFeedback(feedback, res.message, true);
      form.reset();
    } catch (err) {
      window.DR.showFeedback(feedback, err.message, false);
    } finally {
      turnstile.reset();
      btn.disabled = false;
    }
  });
})();
