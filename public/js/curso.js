/* ==========================================================================
   Página de venta del curso (/curso.html)
   ========================================================================== */

(() => {
  'use strict';

  window.DR.initSharedHeader();

  const badgeEl = document.getElementById('course-badge');
  const titleEl = document.getElementById('course-title');
  const descEl = document.getElementById('course-desc');
  const priceEl = document.getElementById('course-price');
  const priceHintEl = document.getElementById('course-price-hint');
  const buyBtn = document.getElementById('buy-course-btn');
  const buyFeedback = document.getElementById('buy-feedback');
  const termsWrap = document.getElementById('terms-check-wrap');
  const termsCheckbox = document.getElementById('terms-accept-checkbox');
  const verifyBanner = document.getElementById('verify-email-banner');
  const resendVerifyBtn = document.getElementById('resend-verify-btn');
  const waitlistBox = document.getElementById('course-waitlist-box');
  const waitlistForm = document.getElementById('course-waitlist-form');
  const waitlistFeedback = document.getElementById('course-waitlist-feedback');
  const syllabusEl = document.getElementById('syllabus-list');

  let currentSession = null;

  async function init() {
    currentSession = await window.DR.hydrateHeaderAuth();

    try {
      const data = await window.DR.apiRequest('/api/course');
      const { course, modules } = data;

      if (titleEl) titleEl.textContent = course.titulo;
      if (descEl) descEl.textContent = course.descripcion;

      if (course.publicado) {
        if (priceEl) priceEl.textContent = window.DR.formatPrice(course.precio, course.moneda);
        if (priceHintEl) priceHintEl.textContent = 'Pago único en pesos argentinos vía Mercado Pago';
        if (badgeEl) {
          badgeEl.textContent = 'INSCRIPCIÓN ABIERTA';
          badgeEl.classList.add('is-available');
        }
        if (buyBtn) {
          buyBtn.hidden = false;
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
        if (waitlistBox) waitlistBox.hidden = true;
      } else {
        if (priceEl) priceEl.textContent = 'PRÓXIMAMENTE';
        if (priceHintEl) priceHintEl.textContent = 'Estamos preparando el lanzamiento del curso grabado';
        if (badgeEl) {
          badgeEl.textContent = 'PRÓXIMAMENTE';
          badgeEl.classList.remove('is-available');
        }
        if (buyBtn) buyBtn.hidden = true;
        if (termsWrap) termsWrap.hidden = true;
        if (waitlistBox) waitlistBox.hidden = false;
      }

      if (syllabusEl && modules.length) {
        syllabusEl.innerHTML = modules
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
          .join('');
      }
    } catch {
      // Si todavía no se conectó D1, mantenemos el estado limpio de "PRÓXIMAMENTE" y el temario base del HTML
      if (badgeEl) badgeEl.textContent = 'PRÓXIMAMENTE';
      if (priceEl) priceEl.textContent = 'PRÓXIMAMENTE';
      if (waitlistBox) waitlistBox.hidden = false;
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
    } catch (err) {
      window.DR.showFeedback(waitlistFeedback, err.message, false);
    } finally {
      btn.disabled = false;
    }
  });

  // Acordeón FAQ en /curso.html
  const faqTriggers = Array.from(document.querySelectorAll('.faq-trigger'));
  faqTriggers.forEach((trigger) => {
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
