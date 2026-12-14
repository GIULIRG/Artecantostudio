/* ==========================================================================
   Panel de Administración de Daniel Rigoli (/admin.html)
   ========================================================================== */

(() => {
  'use strict';

  window.DR.initSharedHeader();

  const loadingEl = document.getElementById('admin-loading');
  const deniedEl = document.getElementById('admin-denied');
  const shellEl = document.getElementById('admin-shell');
  const feedbackEl = document.getElementById('admin-feedback');
  const logoutBtn = document.getElementById('admin-logout-btn');

  // Forms
  const courseForm = document.getElementById('admin-course-form');
  const moduleForm = document.getElementById('admin-module-form');
  const lessonForm = document.getElementById('admin-lesson-form');
  const pdfFileInput = document.getElementById('lesson-pdf-file');
  const uploadPdfBtn = document.getElementById('upload-pdf-btn');

  // Containers
  const modulesListEl = document.getElementById('admin-modules-list');
  const lessonsListEl = document.getElementById('admin-lessons-list');
  const lessonModuleSelect = document.getElementById('lesson-module-select');
  const studentsBody = document.getElementById('admin-students-body');
  const purchasesBody = document.getElementById('admin-purchases-body');
  const waitlistBody = document.getElementById('admin-waitlist-body');
  const refundsBody = document.getElementById('admin-refunds-body');
  const auditBody = document.getElementById('admin-audit-body');

  let state = null;

  function notify(msg, ok = true) {
    window.DR.showFeedback(feedbackEl, msg, ok);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Tabs
  document.querySelectorAll('.admin-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const targetId = tab.getAttribute('data-tab');
      document.querySelectorAll('.admin-tab').forEach((t) => t.classList.remove('is-active'));
      document.querySelectorAll('.admin-panel').forEach((p) => (p.hidden = true));
      tab.classList.add('is-active');
      const panel = document.getElementById(targetId || '');
      if (panel) panel.hidden = false;
    });
  });

  async function loadOverview() {
    state = await window.DR.apiRequest('/api/admin/overview');
    renderAll();
  }

  function renderAll() {
    if (!state) return;

    // 1. Curso
    if (courseForm && state.course) {
      courseForm.titulo.value = state.course.titulo;
      courseForm.descripcion.value = state.course.descripcion;
      courseForm.precio.value = state.course.precio;
      courseForm.publicado.checked = Boolean(state.course.publicado);
    }

    // 2. Select de módulos para clases
    if (lessonModuleSelect) {
      lessonModuleSelect.innerHTML = state.modules
        .map((m) => `<option value="${window.DR.escapeHtml(m.id)}">${m.orden}. ${window.DR.escapeHtml(m.titulo)}</option>`)
        .join('');
    }

    // 3. Lista de módulos
    if (modulesListEl) {
      modulesListEl.innerHTML = state.modules
        .map(
          (m) => `
          <div class="admin-list-item">
            <div>
              <strong>#${m.orden} · ${window.DR.escapeHtml(m.titulo)}</strong>
              <p class="field-hint">${window.DR.escapeHtml(m.descripcion)}</p>
            </div>
            <div class="admin-item-actions">
              <button type="button" class="btn btn-outline btn-sm" data-edit-module="${window.DR.escapeHtml(m.id)}">Editar</button>
              <button type="button" class="btn btn-danger btn-sm" data-del-module="${window.DR.escapeHtml(m.id)}">Eliminar</button>
            </div>
          </div>`
        )
        .join('');

      modulesListEl.querySelectorAll('[data-edit-module]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const mod = state.modules.find((x) => x.id === btn.getAttribute('data-edit-module'));
          if (!mod || !moduleForm) return;
          moduleForm.id.value = mod.id;
          moduleForm.orden.value = mod.orden;
          moduleForm.titulo.value = mod.titulo;
          moduleForm.descripcion.value = mod.descripcion;
          moduleForm.titulo.focus();
        });
      });

      modulesListEl.querySelectorAll('[data-del-module]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-del-module');
          if (!confirm('¿Eliminar este módulo y todas sus clases?')) return;
          try {
            await window.DR.apiRequest(`/api/admin/modules?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
            notify('Módulo eliminado.');
            await loadOverview();
          } catch (err) {
            notify(err.message, false);
          }
        });
      });
    }

    // 4. Lista de clases
    if (lessonsListEl) {
      const modMap = new Map(state.modules.map((m) => [m.id, m.titulo]));
      lessonsListEl.innerHTML = state.lessons
        .map(
          (l) => `
          <div class="admin-list-item">
            <div>
              <strong>#${l.orden} · ${window.DR.escapeHtml(l.titulo)}</strong>
              <p class="field-hint">Módulo: ${window.DR.escapeHtml(modMap.get(l.module_id) || l.module_id)}</p>
              <p class="field-hint">
                Stream ID: ${l.stream_video_id ? window.DR.escapeHtml(l.stream_video_id) : 'Sin video'} ·
                PDF R2: ${l.pdf_key ? window.DR.escapeHtml(l.pdf_nombre || l.pdf_key) : 'Sin PDF'}
              </p>
            </div>
            <div class="admin-item-actions">
              <button type="button" class="btn btn-outline btn-sm" data-edit-lesson="${window.DR.escapeHtml(l.id)}">Editar</button>
              <button type="button" class="btn btn-danger btn-sm" data-del-lesson="${window.DR.escapeHtml(l.id)}">Eliminar</button>
            </div>
          </div>`
        )
        .join('');

      lessonsListEl.querySelectorAll('[data-edit-lesson]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const les = state.lessons.find((x) => x.id === btn.getAttribute('data-edit-lesson'));
          if (!les || !lessonForm) return;
          lessonForm.id.value = les.id;
          lessonForm.module_id.value = les.module_id;
          lessonForm.orden.value = les.orden;
          lessonForm.titulo.value = les.titulo;
          lessonForm.descripcion.value = les.descripcion;
          lessonForm.stream_video_id.value = les.stream_video_id;
          lessonForm.pdf_key.value = les.pdf_key;
          lessonForm.pdf_nombre.value = les.pdf_nombre;
          lessonForm.titulo.focus();
        });
      });

      lessonsListEl.querySelectorAll('[data-del-lesson]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-del-lesson');
          if (!confirm('¿Eliminar esta clase?')) return;
          try {
            await window.DR.apiRequest(`/api/admin/lessons?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
            notify('Clase eliminada.');
            await loadOverview();
          } catch (err) {
            notify(err.message, false);
          }
        });
      });
    }

    // 5. Alumnos y acceso manual
    if (studentsBody) {
      studentsBody.innerHTML = state.students
        .map((s) => {
          const isActive = s.enrollment_estado === 'active';
          return `
            <tr>
              <td><strong>${window.DR.escapeHtml(s.nombre)}</strong><br/><span class="field-hint">${window.DR.escapeHtml(s.email)}</span></td>
              <td>${window.DR.escapeHtml(s.rol)}</td>
              <td><span class="pill pill-${window.DR.escapeHtml(s.enrollment_estado)}">${window.DR.escapeHtml(s.enrollment_estado)}</span></td>
              <td>
                <button
                  type="button"
                  class="btn ${isActive ? 'btn-danger' : 'btn-primary'} btn-sm"
                  data-toggle-enroll="${window.DR.escapeHtml(s.id)}"
                  data-next-state="${isActive ? 'revoked' : 'active'}"
                >
                  ${isActive ? 'Quitar acceso' : 'Dar acceso'}
                </button>
              </td>
            </tr>`;
        })
        .join('');

      studentsBody.querySelectorAll('[data-toggle-enroll]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const userId = btn.getAttribute('data-toggle-enroll');
          const estado = btn.getAttribute('data-next-state');
          try {
            await window.DR.apiRequest('/api/admin/enrollment', {
              method: 'POST',
              body: { userId, estado },
            });
            notify(estado === 'active' ? 'Acceso habilitado.' : 'Acceso revocado.');
            await loadOverview();
          } catch (err) {
            notify(err.message, false);
          }
        });
      });
    }

    // 6. Compras
    if (purchasesBody) {
      purchasesBody.innerHTML = state.purchases.length
        ? state.purchases
            .map(
              (p) => `
              <tr>
                <td>${window.DR.escapeHtml(p.user_nombre)}<br/><span class="field-hint">${window.DR.escapeHtml(p.user_email)}</span></td>
                <td>${window.DR.formatPrice(p.monto, p.moneda)}</td>
                <td><span class="pill pill-${window.DR.escapeHtml(p.estado)}">${window.DR.escapeHtml(p.estado)}</span></td>
                <td>${window.DR.escapeHtml(p.mp_payment_id || '-')}</td>
                <td>${new Date(p.fecha).toLocaleDateString('es-AR')}</td>
              </tr>`
            )
            .join('')
        : '<tr><td colspan="5">Todavía no hay compras registradas.</td></tr>';
    }

    // 7. Lista de espera
    if (waitlistBody) {
      waitlistBody.innerHTML = state.waitlist.length
        ? state.waitlist
            .map(
              (w) => `
              <tr>
                <td>${window.DR.escapeHtml(w.email)}</td>
                <td>${new Date(w.fecha).toLocaleDateString('es-AR')}</td>
              </tr>`
            )
            .join('')
        : '<tr><td colspan="2">Todavía no hay correos en la lista de espera.</td></tr>';
    }

    // 8. Arrepentimientos
    if (refundsBody) {
      const refunds = state.refunds || [];
      refundsBody.innerHTML = refunds.length
        ? refunds
            .map((r) => {
              const isResolved = r.estado === 'resolved';
              return `
                <tr>
                  <td><strong>${window.DR.escapeHtml(r.codigo)}</strong><br/><span class="field-hint">${new Date(r.fecha).toLocaleDateString('es-AR')}</span></td>
                  <td>${window.DR.escapeHtml(r.nombre)}<br/><span class="field-hint">${window.DR.escapeHtml(r.email)}</span></td>
                  <td><span class="field-hint">Op: ${window.DR.escapeHtml(r.operacion || '-')}</span><br/>${window.DR.escapeHtml(r.motivo || '-')}</td>
                  <td><span class="pill pill-${isResolved ? 'approved' : 'pending'}">${isResolved ? 'resuelto' : 'pendiente'}</span></td>
                  <td>
                    ${
                      isResolved
                        ? `<span class="field-hint">Resuelto</span>`
                        : `<button type="button" class="btn btn-danger btn-sm" data-resolve-refund="${window.DR.escapeHtml(r.id)}">Marcar resuelto y quitar acceso</button>`
                    }
                  </td>
                </tr>`;
            })
            .join('')
        : '<tr><td colspan="5">No hay solicitudes de arrepentimiento.</td></tr>';

      refundsBody.querySelectorAll('[data-resolve-refund]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const refundId = btn.getAttribute('data-resolve-refund');
          if (!confirm('¿Marcar este trámite como resuelto y revocar el acceso al curso de esta persona?')) return;
          try {
            await window.DR.apiRequest('/api/admin/refunds', {
              method: 'POST',
              body: { refundId, revokeAccess: true },
            });
            notify('Solicitud marcada como resuelta y acceso actualizado.');
            await loadOverview();
          } catch (err) {
            notify(err.message, false);
          }
        });
      });
    }

    // 9. Auditoría
    if (auditBody) {
      const logs = state.auditLogs || [];
      auditBody.innerHTML = logs.length
        ? logs
            .map(
              (a) => `
              <tr>
                <td>${new Date(a.fecha).toLocaleString('es-AR')}</td>
                <td><strong>${window.DR.escapeHtml(a.action)}</strong></td>
                <td>${window.DR.escapeHtml(a.actor_email || '-')}</td>
                <td>${window.DR.escapeHtml(a.ip || '-')}</td>
                <td class="field-hint">${window.DR.escapeHtml(a.details || '-')}</td>
              </tr>`
            )
            .join('')
        : '<tr><td colspan="5">Todavía no hay eventos registrados.</td></tr>';
    }
  }

  // Guardar configuración del curso
  courseForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await window.DR.apiRequest('/api/admin/course', {
        method: 'PUT',
        body: {
          titulo: courseForm.titulo.value.trim(),
          descripcion: courseForm.descripcion.value.trim(),
          precio: Number(courseForm.precio.value),
          publicado: courseForm.publicado.checked,
        },
      });
      notify('Datos del curso actualizados.');
      await loadOverview();
    } catch (err) {
      notify(err.message, false);
    }
  });

  // Guardar módulo (crear o editar)
  moduleForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = moduleForm.id.value.trim();
    const payload = {
      id: id || undefined,
      orden: Number(moduleForm.orden.value),
      titulo: moduleForm.titulo.value.trim(),
      descripcion: moduleForm.descripcion.value.trim(),
    };
    try {
      await window.DR.apiRequest('/api/admin/modules', {
        method: id ? 'PUT' : 'POST',
        body: payload,
      });
      moduleForm.reset();
      moduleForm.id.value = '';
      notify(id ? 'Módulo actualizado.' : 'Módulo creado.');
      await loadOverview();
    } catch (err) {
      notify(err.message, false);
    }
  });

  document.getElementById('reset-module-btn')?.addEventListener('click', () => {
    moduleForm?.reset();
    if (moduleForm) moduleForm.id.value = '';
  });

  // Subir PDF privado a R2
  uploadPdfBtn?.addEventListener('click', async () => {
    const file = pdfFileInput?.files?.[0];
    if (!file) {
      notify('Primero elegí un archivo PDF en tu computadora.', false);
      return;
    }

    uploadPdfBtn.disabled = true;
    const prev = uploadPdfBtn.textContent;
    uploadPdfBtn.textContent = 'Subiendo a R2...';

    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await window.DR.apiRequest('/api/admin/upload-pdf', {
        method: 'POST',
        body: fd,
      });
      if (lessonForm) {
        lessonForm.pdf_key.value = res.pdfKey;
        lessonForm.pdf_nombre.value = res.pdfNombre;
      }
      notify('PDF subido al bucket privado R2. Ahora tocá "Guardar clase".');
    } catch (err) {
      notify(err.message, false);
    } finally {
      uploadPdfBtn.disabled = false;
      uploadPdfBtn.textContent = prev;
    }
  });

  // Guardar clase (crear o editar)
  lessonForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = lessonForm.id.value.trim();
    const payload = {
      id: id || undefined,
      module_id: lessonForm.module_id.value,
      orden: Number(lessonForm.orden.value),
      titulo: lessonForm.titulo.value.trim(),
      descripcion: lessonForm.descripcion.value.trim(),
      stream_video_id: lessonForm.stream_video_id.value.trim(),
      pdf_key: lessonForm.pdf_key.value.trim(),
      pdf_nombre: lessonForm.pdf_nombre.value.trim(),
    };

    try {
      await window.DR.apiRequest('/api/admin/lessons', {
        method: id ? 'PUT' : 'POST',
        body: payload,
      });
      lessonForm.reset();
      lessonForm.id.value = '';
      notify(id ? 'Clase actualizada.' : 'Clase creada.');
      await loadOverview();
    } catch (err) {
      notify(err.message, false);
    }
  });

  document.getElementById('reset-lesson-btn')?.addEventListener('click', () => {
    lessonForm?.reset();
    if (lessonForm) lessonForm.id.value = '';
  });

  logoutBtn?.addEventListener('click', async () => {
    await window.DR.apiRequest('/api/auth/logout', { method: 'POST' });
    window.location.href = '/';
  });

  async function init() {
    const session = await window.DR.hydrateHeaderAuth();
    if (!session.authenticated) {
      window.location.href = '/ingresar.html?next=/admin.html';
      return;
    }
    try {
      await loadOverview();
      if (loadingEl) loadingEl.hidden = true;
      if (shellEl) shellEl.hidden = false;
    } catch (err) {
      if (loadingEl) loadingEl.hidden = true;
      if (deniedEl) deniedEl.hidden = false;
    }
  }

  init();
})();
