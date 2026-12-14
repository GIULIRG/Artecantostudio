/* ==========================================================================
   DANIEL RIGOLI · VOCAL COACH — Web Pública (index.html)
   ========================================================================== */

(() => {
  'use strict';

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.documentElement.classList.add('js-ready');

  window.DR.initSharedHeader();
  window.DR.hydrateHeaderAuth();

  /* ------------------------------------------------------------------------
     1. CARRUSEL DE FOTOS DEL HERO
  ------------------------------------------------------------------------ */
  const heroSlides = Array.from(document.querySelectorAll('.hero-slide'));
  if (heroSlides.length > 1 && !prefersReducedMotion) {
    let activeSlide = 0;
    window.setInterval(() => {
      heroSlides[activeSlide].classList.remove('is-active');
      activeSlide = (activeSlide + 1) % heroSlides.length;
      heroSlides[activeSlide].classList.add('is-active');
    }, 2200);
  }

  /* ------------------------------------------------------------------------
     2. ANIMACIONES SUAVES AL HACER SCROLL
  ------------------------------------------------------------------------ */
  const revealItems = Array.from(document.querySelectorAll('.reveal-item'));
  if (prefersReducedMotion || !('IntersectionObserver' in window)) {
    revealItems.forEach((el) => el.classList.add('is-visible'));
  } else {
    document.querySelectorAll('.reveal-group').forEach((group) => {
      group.querySelectorAll('.reveal-item').forEach((item, index) => {
        item.style.transitionDelay = `${Math.min(index * 75, 360)}ms`;
      });
    });

    const observer = new IntersectionObserver(
      (entries, obs) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            obs.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -30px 0px' }
    );
    revealItems.forEach((el) => observer.observe(el));
  }

  /* ------------------------------------------------------------------------
     3. ESTADO DINÁMICO DEL CURSO ONLINE (leído desde D1 via /api/course)
        - Publicado: muestra precio y botón "Comprar curso" -> /curso.html
        - No publicado: muestra "PRÓXIMAMENTE" + formulario lista de espera D1
  ------------------------------------------------------------------------ */
  const badgeEl = document.getElementById('home-course-badge');
  const titleEl = document.getElementById('home-course-title');
  const descEl = document.getElementById('home-course-desc');
  const priceWrapEl = document.getElementById('home-course-price-wrap');
  const priceEl = document.getElementById('home-course-price');
  const buyWrapEl = document.getElementById('home-course-buy-wrap');
  const waitlistWrapEl = document.getElementById('home-course-waitlist-wrap');
  const waitlistForm = document.getElementById('home-waitlist-form');
  const waitlistFeedback = document.getElementById('home-waitlist-feedback');

  async function hydrateCourseSection() {
    try {
      const data = await window.DR.apiRequest('/api/course');
      const course = data.course;
      if (!course) return;

      if (titleEl && course.titulo) {
        titleEl.textContent = course.titulo.toUpperCase();
      }
      if (descEl && course.descripcion) {
        descEl.textContent = course.descripcion;
      }

      if (course.publicado) {
        if (badgeEl) {
          badgeEl.textContent = 'YA DISPONIBLE';
          badgeEl.classList.add('is-available');
        }
        if (priceWrapEl && priceEl) {
          priceEl.textContent = window.DR.formatPrice(course.precio, course.moneda);
          priceWrapEl.hidden = false;
        }
        if (buyWrapEl) buyWrapEl.hidden = false;
        if (waitlistWrapEl) waitlistWrapEl.hidden = true;
      } else {
        if (badgeEl) {
          badgeEl.textContent = 'PRÓXIMAMENTE';
          badgeEl.classList.remove('is-available');
        }
        if (priceWrapEl) priceWrapEl.hidden = true;
        if (buyWrapEl) buyWrapEl.hidden = true;
        if (waitlistWrapEl) waitlistWrapEl.hidden = false;
      }
    } catch {
      // Fallback limpio si se abre estáticamente sin backend
      if (waitlistWrapEl) waitlistWrapEl.hidden = false;
      if (buyWrapEl) buyWrapEl.hidden = true;
    }
  }

  if (badgeEl) {
    hydrateCourseSection();
  }

  if (waitlistForm) {
    waitlistForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const input = waitlistForm.querySelector('input[type="email"]');
      const btn = waitlistForm.querySelector('button[type="submit"]');
      const email = input ? input.value.trim() : '';

      if (!email) return;
      if (btn) btn.disabled = true;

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
        if (btn) btn.disabled = false;
      }
    });
  }

  /* ------------------------------------------------------------------------
     4. ¿MITO O REALIDAD? (Tarjetas 3D flip)
  ------------------------------------------------------------------------ */
  document.querySelectorAll('.flip-card-inner').forEach((cardBtn) => {
    cardBtn.addEventListener('click', () => {
      const flipped = cardBtn.classList.toggle('is-flipped');
      cardBtn.setAttribute('aria-pressed', String(flipped));
    });
  });

  /* ------------------------------------------------------------------------
     5. PREGUNTAS FRECUENTES (Acordeón)
  ------------------------------------------------------------------------ */
  const faqTriggers = Array.from(document.querySelectorAll('.faq-trigger'));
  faqTriggers.forEach((trigger) => {
    trigger.addEventListener('click', () => {
      const isExpanded = trigger.getAttribute('aria-expanded') === 'true';
      const panelId = trigger.getAttribute('aria-controls');
      const panel = panelId ? document.getElementById(panelId) : null;
      const item = trigger.closest('.faq-item');

      faqTriggers.forEach((other) => {
        if (other !== trigger) {
          other.setAttribute('aria-expanded', 'false');
          const otherPanel = document.getElementById(other.getAttribute('aria-controls') || '');
          if (otherPanel) otherPanel.hidden = true;
          other.closest('.faq-item')?.classList.remove('is-open');
        }
      });

      const nextState = !isExpanded;
      trigger.setAttribute('aria-expanded', String(nextState));
      if (panel) panel.hidden = !nextState;
      item?.classList.toggle('is-open', nextState);
    });
  });

  /* ------------------------------------------------------------------------
     6. LIGHTBOX GALERÍA DE ALUMNOS
  ------------------------------------------------------------------------ */
  const lightbox = document.getElementById('lightbox');
  const lightboxImg = document.getElementById('lightbox-img');
  const lightboxCaption = document.getElementById('lightbox-caption');
  const lightboxClose = document.getElementById('lightbox-close');
  let lastTrigger = null;

  function openLightbox(src, caption, triggerEl) {
    if (!lightbox || !lightboxImg || !lightboxCaption) return;
    lastTrigger = triggerEl;
    lightboxImg.src = src;
    lightboxImg.alt = caption || 'Alumnos cantando en escenario';
    lightboxCaption.textContent = caption || '';
    lightbox.hidden = false;
    document.body.style.overflow = 'hidden';
    lightboxClose?.focus();
  }

  function closeLightbox() {
    if (!lightbox) return;
    lightbox.hidden = true;
    document.body.style.overflow = '';
    lastTrigger?.focus();
    lastTrigger = null;
  }

  document.querySelectorAll('.mosaic-trigger').forEach((trigger) => {
    trigger.addEventListener('click', () => {
      const src = trigger.getAttribute('data-lightbox');
      const caption = trigger.getAttribute('data-caption') || '';
      if (src) openLightbox(src, caption, trigger);
    });
  });

  lightboxClose?.addEventListener('click', closeLightbox);
  lightbox?.addEventListener('click', (e) => {
    if (e.target === lightbox) closeLightbox();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && lightbox && !lightbox.hidden) closeLightbox();
  });
})();
