/* ==========================================================================
   DANIEL RIGOLI · VOCAL COACH — Interacciones Vanilla JS
   ========================================================================== */

/* --------------------------------------------------------------------------
   CONFIGURACIÓN DEL CURSO ONLINE (HOTMART)
   - Dejalo vacío ('') mientras esté en "PRÓXIMAMENTE" (el botón lleva a WhatsApp).
   - Pegá acá el link de pago de Hotmart cuando salga: automáticamente cambia
     la etiqueta a "YA DISPONIBLE" y el botón a "Comprar curso".
   -------------------------------------------------------------------------- */
const CURSO_URL = '';

const CURSO_WHATSAPP_URL =
  'https://wa.me/5493413683393?text=Hola%20Daniel!%20Quiero%20que%20me%20avises%20cuando%20salga%20el%20curso%20online';

(() => {
  'use strict';

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Activa animaciones progresivas solo cuando JS carga correctamente
  document.documentElement.classList.add('js-ready');

  /* ------------------------------------------------------------------------
     0. BOTÓN Y ETIQUETA DEL CURSO ONLINE (PRÓXIMAMENTE / HOTMART)
  ------------------------------------------------------------------------ */
  const cursoBadge = document.getElementById('curso-badge');
  const cursoCta = document.getElementById('curso-cta');

  if (cursoBadge && cursoCta) {
    const hotmartLink = CURSO_URL.trim();
    if (hotmartLink) {
      cursoBadge.textContent = 'YA DISPONIBLE';
      cursoBadge.classList.add('is-available');
      cursoCta.textContent = 'Comprar curso';
      cursoCta.href = hotmartLink;
      cursoCta.target = '_blank';
      cursoCta.rel = 'noopener noreferrer';
    } else {
      cursoBadge.textContent = 'PRÓXIMAMENTE';
      cursoBadge.classList.remove('is-available');
      cursoCta.textContent = 'Quiero que me avisen';
      cursoCta.href = CURSO_WHATSAPP_URL;
      cursoCta.target = '_blank';
      cursoCta.rel = 'noopener noreferrer';
    }
  }

  /* ------------------------------------------------------------------------
     1. HEADER FIJO AL HACER SCROLL
  ------------------------------------------------------------------------ */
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

  /* ------------------------------------------------------------------------
     2. MENÚ HAMBURGUESA MÓVIL
  ------------------------------------------------------------------------ */
  function setMobileMenu(open) {
    if (!menuToggle || !mobileMenu) return;
    mobileMenu.hidden = !open;
    menuToggle.setAttribute('aria-expanded', String(open));
    menuToggle.setAttribute('aria-label', open ? 'Cerrar menú de navegación' : 'Abrir menú de navegación');
    updateHeaderState();
  }

  if (menuToggle && mobileMenu) {
    menuToggle.addEventListener('click', () => {
      const isOpen = !mobileMenu.hidden;
      setMobileMenu(!isOpen);
    });

    mobileMenu.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => setMobileMenu(false));
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !mobileMenu.hidden) {
        setMobileMenu(false);
        menuToggle.focus();
      }
    });
  }

  /* ------------------------------------------------------------------------
     3. CARRUSEL DE FOTOS DEL HERO (rotación suave cada 2 segundos)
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
     4. ANIMACIONES SUAVES AL HACER SCROLL (IntersectionObserver)
  ------------------------------------------------------------------------ */
  const revealItems = Array.from(document.querySelectorAll('.reveal-item'));

  if (prefersReducedMotion || !('IntersectionObserver' in window)) {
    revealItems.forEach((el) => el.classList.add('is-visible'));
  } else {
    // Stagger sutil para elementos dentro de un mismo grupo
    document.querySelectorAll('.reveal-group').forEach((group) => {
      const items = group.querySelectorAll('.reveal-item');
      items.forEach((item, index) => {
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
     5. ¿MITO O REALIDAD? — TARJETAS QUE SE DAN VUELTA AL TOCARLAS
  ------------------------------------------------------------------------ */
  document.querySelectorAll('.flip-card-inner').forEach((cardBtn) => {
    cardBtn.addEventListener('click', () => {
      const flipped = cardBtn.classList.toggle('is-flipped');
      cardBtn.setAttribute('aria-pressed', String(flipped));
    });
  });

  /* ------------------------------------------------------------------------
     6. PREGUNTAS FRECUENTES — ACORDEÓN
  ------------------------------------------------------------------------ */
  const faqTriggers = Array.from(document.querySelectorAll('.faq-trigger'));

  faqTriggers.forEach((trigger) => {
    trigger.addEventListener('click', () => {
      const isExpanded = trigger.getAttribute('aria-expanded') === 'true';
      const panelId = trigger.getAttribute('aria-controls');
      const panel = panelId ? document.getElementById(panelId) : null;
      const item = trigger.closest('.faq-item');

      // Cerrar otras preguntas abiertas para mantener la vista ordenada
      faqTriggers.forEach((other) => {
        if (other !== trigger) {
          other.setAttribute('aria-expanded', 'false');
          const otherPanelId = other.getAttribute('aria-controls');
          const otherPanel = otherPanelId ? document.getElementById(otherPanelId) : null;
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
     7. LIGHTBOX SIMPLE PARA GALERÍA DE ALUMNOS
  ------------------------------------------------------------------------ */
  const lightbox = document.getElementById('lightbox');
  const lightboxImg = document.getElementById('lightbox-img');
  const lightboxCaption = document.getElementById('lightbox-caption');
  const lightboxClose = document.getElementById('lightbox-close');
  let lastFocusedTrigger = null;

  function openLightbox(src, caption, triggerEl) {
    if (!lightbox || !lightboxImg || !lightboxCaption) return;
    lastFocusedTrigger = triggerEl;
    lightboxImg.src = src;
    lightboxImg.alt = caption || 'Foto de alumnos en escenario';
    lightboxCaption.textContent = caption || '';
    lightbox.hidden = false;
    document.body.style.overflow = 'hidden';
    lightboxClose?.focus();
  }

  function closeLightbox() {
    if (!lightbox) return;
    lightbox.hidden = true;
    document.body.style.overflow = '';
    if (lastFocusedTrigger) {
      lastFocusedTrigger.focus();
      lastFocusedTrigger = null;
    }
  }

  document.querySelectorAll('.mosaic-trigger').forEach((trigger) => {
    trigger.addEventListener('click', () => {
      const src = trigger.getAttribute('data-lightbox');
      const caption = trigger.getAttribute('data-caption') || '';
      if (src) openLightbox(src, caption, trigger);
    });
  });

  lightboxClose?.addEventListener('click', closeLightbox);

  lightbox?.addEventListener('click', (event) => {
    if (event.target === lightbox) {
      closeLightbox();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && lightbox && !lightbox.hidden) {
      closeLightbox();
    }
  });
})();
