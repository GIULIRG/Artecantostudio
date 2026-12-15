/* ==========================================================================
   Página del Curso Online (/curso.html)
   - No publicado (o sin D1 conectado): muestra SOLO "PRÓXIMAMENTE" + aviso
   - Publicado en D1: muestra la página completa de venta con Mercado Pago
   ========================================================================== */

(() => {
  'use strict';

  window.DR.initSharedHeader();

  const comingSoonView = document.getElementById('course-coming-soon');
  const publishedView = document.getElementById('course-published-view');

  const titleEl = document.getElementById('course-title');
  const descEl = document.getElementById('course-desc');
  const priceEl = document.getElementById('course-price');
  const buyBtn = document.getElementById('buy-course-btn');
  const buyFeedback = document.getElementById('buy-feedback');
  const termsWrap = document.getElementById('terms-check-wrap');
  const termsCheckbox = document.getElementById('terms-accept-checkbox');
  const verifyBanner = document.getElementById('verify-email-banner');
  const resendVerifyBtn = document.getElementById('resend-verify-btn');
  const waitlistForm = document.getElementById('course-waitlist-form');
  const waitlistFeedback = document.getElementById('course-waitlist-feedback');
  const syllabusEl = document.getElementById('syllabus-list');

  let currentSession = null;

  async function init() {
    currentSession = await window.DR.hydrateHeaderAuth();

    try {
      const data = await window.DR.apiRequest('/api/course');
      const { course, modules } = data;

      if (!course || !course.publicado) {
        if (comingSoonView) comingSoonView.hidden = false;
        if (publishedView) publishedView.hidden = true;
        return;
      }

      // Curso publicado: mostrar página de venta completa
      if (comingSoonView) comingSoonView.hidden = true;
      if (publishedView) publishedView.hidden = false;

      if (titleEl) titleEl.textContent = course.titulo;
      if (descEl) descEl.textContent = course.descripcion;
      if (priceEl) priceEl.textContent = window.DR.formatPrice(course.precio, course.moneda);

      if (buyBtn) {
        if (currentSession.enrolled) {
          buyBtn.textContent = 'Ya tenés acceso · Ir a Mi curso';
          if (termsWrap) termsWrap.hidden = true;
        } else {
          if (termsWrap) termsWrap.hidden = false;
          if (currentSession.authenticated && !currentSession.user?.emailVerified && verifyBanner) {
            verifyBanner.hidden = false;
          }
        }
      }

      if (syllabusEl) {
        syllabusEl.innerHTML = modules.length
          ? modules
              .map((mod) => {
                const lessonsHtml = mod.lessons
                  .map(
                    (les, i) => `
                    <li>
                      <span>${i + 1}. ${window.DR.escapeHtml(les.titulo)}</span>
                      ${les.tienePdf ? '<span class="badge-mini">PDF incluido</span>' : ''}
                    </li>`
                  )
                  .join('');
                return `
                  <article class="syllabus-module">
                    <h3>${window.DR.escapeHtml(mod.titulo)}</h3>
                    ${mod.descripcion ? `<p class="syllabus-module-desc">${window.DR.escapeHtml(mod.descripcion)}</p>` : ''}
                    <ul class="syllabus-lessons">${lessonsHtml}</ul>
                  </article>
                `;
              })
              .join('')
          : '<p class="body-text">El temario se actualizará muy pronto.</p>';
      }
    } catch {
      // Sin D1 conectado o error de red -> mantenemos solo la tarjeta limpia de PRÓXIMAMENTE
      if (comingSoonView) comingSoonView.hidden = false;
      if (publishedView) publishedView.hidden = true;
    }
  }

  buyBtn?.addEventListener('click', async () => {
    if (!currentSession?.authenticated) {
      window.location.href = '/ingresar.html?next=/curso.html';
      return;
    }
    if (currentSession.enrolled) {
      window.location.href = '/mi-curso.html';
      return;
    }
    if (!currentSession.user?.emailVerified) {
      window.DR.showFeedback(
        buyFeedback,
        'Primero verificá tu correo electrónico con el enlace que te enviamos por mail.',
        false
      );
      if (verifyBanner) verifyBanner.hidden = false;
      return;
    }
    if (termsCheckbox && !termsCheckbox.checked) {
      window.DR.showFeedback(
        buyFeedback,
        'Marcá la casilla para aceptar los Términos y condiciones y la Política de privacidad.',
        false
      );
      return;
    }

    buyBtn.disabled = true;
    const prevText = buyBtn.textContent;
    buyBtn.textContent = 'Preparando Mercado Pago...';

    try {
      const res = await window.DR.apiRequest('/api/checkout/create', {
        method: 'POST',
        body: { termsAccepted: true },
      });
      if (res.checkoutUrl) {
        window.location.href = res.checkoutUrl;
      }
    } catch (err) {
      if (err.data?.alreadyEnrolled) {
        window.location.href = '/mi-curso.html';
        return;
      }
      window.DR.showFeedback(buyFeedback, err.message, false);
      buyBtn.disabled = false;
      buyBtn.textContent = prevText;
    }
  });

  resendVerifyBtn?.addEventListener('click', async () => {
    resendVerifyBtn.disabled = true;
    try {
      const res = await window.DR.apiRequest('/api/auth/resend-verification', { method: 'POST' });
      window.DR.showFeedback(buyFeedback, res.message, true);
    } catch (err) {
      window.DR.showFeedback(buyFeedback, err.message, false);
    } finally {
      resendVerifyBtn.disabled = false;
    }
  });

  waitlistForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = waitlistForm.querySelector('input[type="email"]');
    const btn = waitlistForm.querySelector('button[type="submit"]');
    const email = input ? input.value.trim() : '';
    if (!email) return;

    btn.disabled = true;
    try {
      const res = await window.DR.apiRequest('/api/waitlist', {
        method: 'POST',
        body: { email },
      });
      window.DR.showFeedback(waitlistFeedback, res.message, true);
      waitlistForm.reset();
    } catch {
      // Si todavía no conectaste D1, ofrecemos el aviso inmediato por WhatsApp sin mostrar error técnico
      window.DR.showFeedback(
        waitlistFeedback,
        'Para asegurarte el aviso ahora mismo, tocá el botón "Avisarme por WhatsApp" de abajo.',
        true
      );
    } finally {
      btn.disabled = false;
    }
  });

  // Acordeón FAQ cuando el curso esté publicado
  document.querySelectorAll('.faq-trigger').forEach((trigger) => {
    trigger.addEventListener('click', () => {
      const isExpanded = trigger.getAttribute('aria-expanded') === 'true';
      const panel = document.getElementById(trigger.getAttribute('aria-controls') || '');
      const item = trigger.closest('.faq-item');
      trigger.setAttribute('aria-expanded', String(!isExpanded));
      if (panel) panel.hidden = isExpanded;
      item?.classList.toggle('is-open', !isExpanded);
    });
  });

  init();
})();
