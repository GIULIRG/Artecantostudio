/* ==========================================================================
   Área de Alumnos (/mi-curso.html)
   - Reproductor Cloudflare Stream con tokens firmados (expiran en 10 min)
   - Marca de agua dinámica (mail del alumno que cambia de posición cada 25s)
   - Bloqueo de clic derecho sobre el reproductor
   - Progreso (% completado) + descarga de PDF desde R2 privado
   ========================================================================== */

(() => {
  'use strict';

  window.DR.initSharedHeader();

  const loadingState = document.getElementById('classroom-loading');
  const lockedState = document.getElementById('classroom-locked');
  const classroomMain = document.getElementById('classroom-main');

  const greetingEl = document.getElementById('student-greeting');
  const progressTextEl = document.getElementById('progress-text');
  const progressPercentEl = document.getElementById('progress-percent');
  const progressFillEl = document.getElementById('progress-fill');
  const sidebarEl = document.getElementById('lesson-sidebar');

  const videoStage = document.getElementById('video-stage');
  const videoContainer = document.getElementById('video-player-container');
  const watermarkEl = document.getElementById('video-watermark');
  const lessonTitleEl = document.getElementById('lesson-title');
  const lessonDescEl = document.getElementById('lesson-desc');
  const toggleDoneBtn = document.getElementById('toggle-done-btn');
  const pdfDownloadLink = document.getElementById('pdf-download-link');
  const logoutBtn = document.getElementById('logout-btn');
  const adminShortcut = document.getElementById('admin-shortcut');

  let courseData = null;
  let allLessons = [];
  let activeLessonId = null;
  let watermarkTimer = null;

  // Desactivar clic derecho sobre el reproductor (disuasivo)
  videoStage?.addEventListener('contextmenu', (e) => e.preventDefault());

  function moveWatermark() {
    if (!watermarkEl) return;
    const top = Math.floor(10 + Math.random() * 72);
    const left = Math.floor(8 + Math.random() * 60);
    watermarkEl.style.top = `${top}%`;
    watermarkEl.style.left = `${left}%`;
  }

  function startWatermark(email) {
    if (!watermarkEl) return;
    watermarkEl.textContent = email;
    watermarkEl.hidden = false;
    moveWatermark();
    if (watermarkTimer) clearInterval(watermarkTimer);
    watermarkTimer = window.setInterval(moveWatermark, 25_000); // cada 25 segundos
  }

  function updateProgressUI() {
    const total = allLessons.length;
    const completed = allLessons.filter((l) => l.completado).length;
    const percent = total > 0 ? Math.round((completed / total) * 100) : 0;

    if (progressTextEl) progressTextEl.textContent = `${completed} de ${total} clases vistas`;
    if (progressPercentEl) progressPercentEl.textContent = `${percent}%`;
    if (progressFillEl) progressFillEl.style.width = `${percent}%`;
  }

  function renderSidebar() {
    if (!sidebarEl || !courseData) return;

    sidebarEl.innerHTML = courseData.modules
      .map((mod) => {
        const itemsHtml = mod.lessons
          .map((les) => {
            const isActive = les.id === activeLessonId;
            return `
              <button
                type="button"
                class="lesson-btn ${isActive ? 'is-active' : ''} ${les.completado ? 'is-done' : ''}"
                data-lesson-id="${window.DR.escapeHtml(les.id)}"
              >
                <span class="lesson-check" aria-hidden="true">${les.completado ? '✓' : ''}</span>
                <span>${window.DR.escapeHtml(les.titulo)}</span>
              </button>
            `;
          })
          .join('');

        return `
          <div class="sidebar-module">
            <h3 class="sidebar-module-title">${window.DR.escapeHtml(mod.titulo)}</h3>
            <div class="sidebar-lessons">${itemsHtml}</div>
          </div>
        `;
      })
      .join('');

    sidebarEl.querySelectorAll('.lesson-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-lesson-id');
        if (id) selectLesson(id);
      });
    });
  }

  async function selectLesson(lessonId) {
    const lesson = allLessons.find((l) => l.id === lessonId);
    if (!lesson) return;

    activeLessonId = lesson.id;
    renderSidebar();

    if (lessonTitleEl) lessonTitleEl.textContent = lesson.titulo;
    if (lessonDescEl) lessonDescEl.textContent = lesson.descripcion || 'Disfrutá esta clase y practicá a tu ritmo.';

    if (toggleDoneBtn) {
      toggleDoneBtn.textContent = lesson.completado ? '✓ Clase marcada como vista' : 'Marcar clase como vista';
      toggleDoneBtn.className = `btn ${lesson.completado ? 'btn-outline' : 'btn-primary'} btn-sm`;
    }

    if (pdfDownloadLink) {
      if (lesson.tienePdf) {
        pdfDownloadLink.hidden = false;
        pdfDownloadLink.href = `/api/pdf/${encodeURIComponent(lesson.id)}`;
        pdfDownloadLink.textContent = `Descargar PDF · ${lesson.pdfNombre}`;
      } else {
        pdfDownloadLink.hidden = true;
      }
    }

    if (!videoContainer) return;

    if (!lesson.tieneVideo) {
      videoContainer.innerHTML = `
        <div class="video-placeholder">
          <p><strong>Video en preparación</strong></p>
          <p>Daniel todavía no subió el video de esta clase. Volvé pronto.</p>
        </div>
      `;
      return;
    }

    videoContainer.innerHTML = `
      <div class="video-placeholder">
        <p>Cargando video protegido...</p>
      </div>
    `;

    try {
      const signed = await window.DR.apiRequest(`/api/video-token/${encodeURIComponent(lesson.id)}`);
      const iframe = document.createElement('iframe');
      iframe.src = signed.iframeUrl;
      iframe.allow = 'accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture';
      iframe.allowFullscreen = true;
      iframe.title = lesson.titulo;
      videoContainer.innerHTML = '';
      videoContainer.appendChild(iframe);
      startWatermark(signed.watermarkText || courseData.user.email);
    } catch (err) {
      videoContainer.innerHTML = `
        <div class="video-placeholder">
          <p>${window.DR.escapeHtml(err.message)}</p>
        </div>
      `;
    }
  }

  toggleDoneBtn?.addEventListener('click', async () => {
    const lesson = allLessons.find((l) => l.id === activeLessonId);
    if (!lesson) return;

    const nextState = !lesson.completado;
    toggleDoneBtn.disabled = true;

    try {
      await window.DR.apiRequest('/api/student/progress', {
        method: 'POST',
        body: { lessonId: lesson.id, completado: nextState },
      });
      lesson.completado = nextState;
      updateProgressUI();
      renderSidebar();
      toggleDoneBtn.textContent = nextState ? '✓ Clase marcada como vista' : 'Marcar clase como vista';
      toggleDoneBtn.className = `btn ${nextState ? 'btn-outline' : 'btn-primary'} btn-sm`;
    } catch (err) {
      alert(err.message);
    } finally {
      toggleDoneBtn.disabled = false;
    }
  });

  logoutBtn?.addEventListener('click', async () => {
    logoutBtn.disabled = true;
    try {
      await window.DR.apiRequest('/api/auth/logout', { method: 'POST' });
    } finally {
      window.location.href = '/';
    }
  });

  // Eliminar cuenta (Ley 25.326)
  const openDeleteBtn = document.getElementById('open-delete-account-btn');
  const cancelDeleteBtn = document.getElementById('cancel-delete-account-btn');
  const deleteForm = document.getElementById('delete-account-form');
  const deleteFeedback = document.getElementById('delete-account-feedback');

  openDeleteBtn?.addEventListener('click', () => {
    if (deleteForm) deleteForm.hidden = false;
  });

  cancelDeleteBtn?.addEventListener('click', () => {
    if (deleteForm) {
      deleteForm.hidden = true;
      deleteForm.reset();
    }
  });

  deleteForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = deleteForm.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      await window.DR.apiRequest('/api/student/delete-account', {
        method: 'POST',
        body: {
          password: deleteForm.password.value,
          confirm: deleteForm.confirm.value.trim(),
        },
      });
      window.location.href = '/';
    } catch (err) {
      window.DR.showFeedback(deleteFeedback, err.message, false);
      btn.disabled = false;
    }
  });

  async function init() {
    const session = await window.DR.hydrateHeaderAuth();
    if (!session.authenticated) {
      window.location.href = '/ingresar.html?next=/mi-curso.html';
      return;
    }

    try {
      courseData = await window.DR.apiRequest('/api/student/course');
      allLessons = courseData.modules.flatMap((m) => m.lessons);

      if (loadingState) loadingState.hidden = true;
      if (classroomMain) classroomMain.hidden = false;

      if (greetingEl) greetingEl.textContent = `Hola, ${courseData.user.nombre}`;
      if (adminShortcut && courseData.user.rol === 'admin') {
        adminShortcut.hidden = false;
      }

      startWatermark(courseData.user.email);
      updateProgressUI();

      // Abrir la primera clase no completada, o la primera de todas
      const nextLesson = allLessons.find((l) => !l.completado) || allLessons[0];
      if (nextLesson) {
        await selectLesson(nextLesson.id);
      } else {
        renderSidebar();
      }
    } catch (err) {
      if (loadingState) loadingState.hidden = true;
      if (err.status === 401) {
        window.location.href = '/ingresar.html?next=/mi-curso.html';
        return;
      }
      if (lockedState) lockedState.hidden = false;
    }
  }

  init();
})();
