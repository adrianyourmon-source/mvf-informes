// Conexión con el script de Google de MVF (versión 1.1: cuadro de informes semanales).
//  · Cada informe que se guarda llega solo al "Cuadro de informes semanales" del equipo.
//  · "Cerrar informe" genera el Word y lo envía a la carpeta de Drive; el informe queda cerrado.
//  · Desde el cuadro cualquier trabajador puede abrir, cerrar, reabrir o borrar un informe.
// Los envíos pasan por una cola local (IndexedDB) que se reintenta sola cuando vuelve la conexión.
(() => {
  const CONFIG_KEY = 'mvf-drive-config';
  const VERSIONS_KEY = 'mvf-shared-versions';
  const FINISHED_KEY = 'mvf-finished-reports';   // informes cerrados (o cerrándose) en este celular
  const DELETED_KEY = 'mvf-board-deleted';       // informes borrados del cuadro: no se vuelven a subir
  const DONE = ['sent', 'cancelled'];
  const base = window.MVF_DRIVE_CONFIG || {};
  const readJson = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key) || '') || fallback; } catch { return fallback; } };
  const writeJson = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };
  function driveConfig() {
    const saved = readJson(CONFIG_KEY, {});
    return { url: (saved.url || base.url || '').trim(), token: (saved.token || base.token || '').trim() };
  }
  const configured = () => { const config = driveConfig(); return !!(config.url && config.token); };
  let deviceId = localStorage.getItem('mvf-device-id');
  if (!deviceId) { deviceId = crypto.randomUUID(); localStorage.setItem('mvf-device-id', deviceId); }
  const sharedVersions = readJson(VERSIONS_KEY, {});
  const finishedReports = readJson(FINISHED_KEY, {});
  const deletedReports = readJson(DELETED_KEY, {});
  function setFinished(id, value) {
    if (!id) return;
    if (value) finishedReports[id] = true; else delete finishedReports[id];
    writeJson(FINISHED_KEY, finishedReports);
  }
  function setDeleted(id, value) {
    if (!id) return;
    if (value) deletedReports[id] = true; else delete deletedReports[id];
    writeJson(DELETED_KEY, deletedReports);
  }

  // ---------- Cola local ----------
  const queueDb = new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error('IndexedDB no disponible')); return; }
    const request = indexedDB.open('mvf-drive-queue', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('uploads', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('No se pudo abrir la cola de envíos'));
  });
  async function queueAction(mode, action) {
    const db = await queueDb;
    return new Promise((resolve, reject) => {
      const request = action(db.transaction('uploads', mode).objectStore('uploads'));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Error en la cola de envíos'));
    });
  }
  const allUploads = () => queueAction('readonly', store => store.getAll());
  const putUpload = item => queueAction('readwrite', store => store.put(item));
  const getUpload = id => queueAction('readonly', store => store.get(id));
  const pendingItems = async () => (await allUploads()).filter(item => !DONE.includes(item.status));

  // ---------- Llamada al script ----------
  let callCounter = 0;
  const waiting = new Map();
  window.MVFDrive = {
    onScript(callId, text) {
      const done = waiting.get(callId);
      waiting.delete(callId);
      if (!done) return;
      try { done(JSON.parse(text)); } catch { done({ ok: false, error: 'Respuesta inesperada del script.' }); }
    }
  };
  async function scriptCall(body) {
    const config = driveConfig();
    if (!config.url || !config.token) return { ok: false, error: 'Falta configurar Drive (toca el estado de envíos arriba).' };
    const payload = JSON.stringify(Object.assign({ token: config.token, device: deviceId }, body));
    if (window.MVFAndroid?.callScript) {
      const callId = 'c' + (++callCounter);
      const limit = body.action === 'upload' || body.action === 'saveDraft' ? 240000 : 90000;
      return new Promise(resolve => {
        const timer = setTimeout(() => { if (waiting.delete(callId)) resolve({ ok: false, error: 'Google tardó demasiado en responder. Inténtalo de nuevo.' }); }, limit);
        waiting.set(callId, result => { clearTimeout(timer); resolve(result); });
        try { window.MVFAndroid.callScript(callId, config.url, payload); }
        catch (error) { clearTimeout(timer); waiting.delete(callId); resolve({ ok: false, error: 'No se pudo conectar: ' + (error.message || error) }); }
      });
    }
    try {
      const response = await fetch(config.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: payload });
      return await response.json();
    } catch { return { ok: false, error: 'Sin conexión o servidor no disponible.' }; }
  }

  // ---------- Utilidades ----------
  const blobBase64 = blob => imageData(blob).then(data => data.split(',')[1]);
  function base64Blob(b64, type) {
    const bin = atob(b64); const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type });
  }
  const employeeName = () => employees.find(item => item.id === activeEmployeeId)?.name || '';
  const clientName = index => clients[Number(index)]?.name || '';

  function reportMeta() {
    const client = clients[Number($('company').value)] || {};
    const start = $('start').value || '';
    return {
      empresa: client.name || '', ruc: $('clientRuc')?.value || client.ruc || '',
      ordenServicio: $('order').value.trim(), numeroServicio: $('service').value.trim(),
      tipoTrabajo: $('customType').value.trim() || selectedType,
      fechaIntervencion: start ? start.slice(0, 10) : '', lugar: $('place').value.trim(),
      empleado: employeeName(), informeId: currentReportId || '',
      ordenCompra: ''   // la completa después el bot o la oficina
    };
  }
  // Nombre del Word en Drive: EMPRESA - Informe 007 - servicio corto - Empleado.docx
  // El número lo pone el script de Google (la app manda {N}), así no se repite entre celulares.
  const SHORT_COMPANY = { '20452614767':'CALERA','20104498044':'TEXTIL DEL VALLE','20102240040':'CHASQUI','20259572887':'ZAPLER',
    '20293847038':'CAMONES','20294866117':'BRANDE','20297939131':'BETA','20380336384':'EXALMAR','20506883301':'CMT DEL SUR',
    '20512868046':'COPEINCA','20522061035':'ROMEX','20554115226':'SHOUTE METAL','20610799869':'VIRU','20613982877':'TAMBO DE MORA' };
  const cleanName = value => String(value || '').replace(/[\\/:*?"<>|\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  function shortCompany(name, ruc) {
    if (SHORT_COMPANY[ruc]) return SHORT_COMPANY[ruc];
    const text = cleanName(name).toUpperCase()
      .replace(/(^|\s)(S\.?\s?A\.?\s?C\.?|S\.?\s?A\.?\s?A\.?|S\.?\s?R\.?\s?L\.?|E\.?\s?I\.?\s?R\.?\s?L\.?|S\.?\s?A\.?|BIC)(?=\s|$)/g, ' ')
      .replace(/[.,]/g, ' ').replace(/^\s*(LA|EL|LOS|LAS)\s+/, '').replace(/\s+/g, ' ').trim();
    return text.split(' ').slice(0, 3).join(' ') || 'SIN EMPRESA';
  }
  function shortWork(service, type) {
    let text = cleanName(service).replace(/^(el\s+|la\s+)?servicios?\s+(de\s+)?/i, '');
    if (!text) return cleanName(type) || 'Trabajo';
    if (text.length > 35) {
      text = text.slice(0, 36).replace(/\s+\S*$/, '');
      text = text.replace(/\s+(y|de|del|la|el|los|las|en|con|para|a|e)$/i, '');
    }
    return text.charAt(0).toUpperCase() + text.slice(1);
  }
  function driveName(meta, ext) {
    const employee = cleanName(meta.empleado);
    const parts = [shortCompany(meta.empresa, meta.ruc), 'Informe {N}',
      shortWork(meta.numeroServicio, meta.tipoTrabajo), employee ? employee.charAt(0).toUpperCase() + employee.slice(1) : 'Sin empleado'];
    return parts.join(' - ') + '.' + ext;
  }
  window.mvfDriveName = { shortCompany, shortWork, driveName };

  // Convierte un informe del historial (con fotos File) a texto JSON y viceversa.
  async function serializeRecord(record) {
    const photo = async file => ({ name: file.name || 'foto.jpg', type: file.type || 'image/jpeg', data: await blobBase64(file) });
    const tasksOut = [];
    for (const task of record.tasks || []) {
      const photos = [];
      for (const file of task.photos || []) photos.push(await photo(file));
      tasksOut.push({ description: task.description || '', observation: task.observation || '', photos });
    }
    const beforeAfterOut = { before: [], after: [] };
    for (const phase of ['before', 'after']) for (const file of record.beforeAfter?.[phase] || []) beforeAfterOut[phase].push(await photo(file));
    return JSON.stringify({ id: record.reportId, selectedType: record.selectedType, fields: record.fields, tasks: tasksOut, beforeAfter: beforeAfterOut });
  }
  function deserializeRecord(text) {
    const data = JSON.parse(text);
    const toFile = p => new File([base64Blob(p.data, p.type)], p.name || 'foto.jpg', { type: p.type || 'image/jpeg' });
    return {
      id: data.id, kind: 'report', reportId: data.id, employeeId: activeEmployeeId, savedAt: new Date().toISOString(),
      selectedType: data.selectedType, fields: data.fields || {},
      tasks: (data.tasks || []).map(task => ({ description: task.description, observation: task.observation, photos: (task.photos || []).map(toFile) })),
      beforeAfter: { before: (data.beforeAfter?.before || []).map(toFile), after: (data.beforeAfter?.after || []).map(toFile) }
    };
  }

  // ---------- Enviar al cuadro (automático) ----------
  // Se llama cada vez que se guarda un informe (botón Guardar, guardado automático, Nuevo informe, Cerrar).
  window.mvfShareReport = async record => {
    const reportId = record?.reportId || record?.id;
    if (!reportId || !driveConfig().url) return;
    if (finishedReports[reportId] || deletedReports[reportId]) return;   // cerrado o borrado: no se vuelve a subir
    const fields = record.fields || {};
    const item = {
      id: 'draft:' + reportId, kind: 'draft', reportId, record, status: 'pending', createdAt: new Date().toISOString(),
      meta: {
        titulo: fields.service || fields.order || 'Informe sin título', empresa: clientName(fields.company),
        ordenServicio: fields.order || '', numeroServicio: fields.service || '', fechaIntervencion: (fields.start || '').slice(0, 10),
        guardadoPor: employeeName()
      }
    };
    try { await putUpload(item); } catch (error) { console.error(error); return; }
    refreshStatus(); processQueue();
  };

  // ---------- Cerrar informe ----------
  let closing = false;
  async function closeCurrentReport() {
    if (closing) return false;
    if (!activeEmployeeId) { notify('Selecciona o agrega un empleado antes de cerrar.'); return false; }
    if (reportReadOnly) { notify('Este informe ya está cerrado.'); return false; }
    if (!hasReportContent()) { notify('El informe está vacío.'); return false; }
    if (!driveConfig().url) { notify('Falta configurar Drive.'); return false; }
    const title = $('service').value.trim() || $('order').value.trim() || 'este informe';
    if (!confirm(`¿Cerrar «${title}»?\n\nSe generará el Word y se enviará a Drive. Para cambiar algo después, habrá que reabrirlo.`)) return false;
    closing = true;
    try {
      return await withBusy('Guardando informe…', async () => {
        if (!await saveCurrentReport(true)) { notify('No se pudo guardar el informe antes de cerrarlo.'); return false; }
        let file;
        try { file = await buildWordFile(); }
        catch (error) { console.error(error); notify(error.message || 'No se pudo generar el Word.'); return false; }
        const reportId = currentReportId;
        const meta = reportMeta();
        meta.numeroInforme = '{N}';
        meta.cerradoPor = employeeName();
        const item = { id: crypto.randomUUID(), kind: 'word', reportId, employeeId: activeEmployeeId, name: driveName(meta, file.name.split('.').pop()),
          mime: file.mime, blob: file.blob, meta, status: 'pending', createdAt: new Date().toISOString() };
        try { await putUpload(item); }
        catch (error) { console.error(error); notify('No se pudo guardar en la cola de envío.'); return false; }
        setFinished(reportId, true);
        clearForm();
        await persistDraft();
        showView('editor');
        await refreshStatus();
        if (!navigator.onLine) {
          busyDone('Informe cerrado ✓');
          notify('Informe cerrado. Sin internet: el Word se enviará cuando vuelva la señal.');
          return true;
        }
        setBusyText('Enviando el informe a Drive…');
        const sent = await waitSent(item.id);
        if (sent?.status === 'sent') { busyDone('¡Informe enviado a Drive!'); notify('Informe cerrado y enviado a Drive.'); }
        else if (sent?.status === 'error') notify('Informe cerrado, pero no se pudo enviar ahora: ' + (sent.error || 'error') + ' Se reintentará solo.');
        else notify('Informe cerrado. El Word se sigue enviando en segundo plano.');
        return true;
      }, { scene: 'tuerca', leave: true });
    } finally { closing = false; }
  }

  // Espera a que el Word salga de la cola (o a que el trabajador pulse «Seguir en segundo plano»).
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function waitSent(id) {
    const limit = Date.now() + 300000;
    let kicks = 0;
    while (Date.now() < limit && !busyLeft) {
      const item = await getUpload(id).catch(() => null);
      if (!item || item.status !== 'pending') return item;
      if (!sending) { if (kicks++ >= 3) return item; processQueue(); }
      await sleep(1000);
    }
    return null;
  }

  // ---------- Enviar la cola ----------
  async function sendItem(item) {
    if (item.kind === 'draft') {
      const content = await serializeRecord(item.record);
      const result = await scriptCall({ action: 'saveDraft', draft: { id: item.reportId, baseVersion: sharedVersions[item.reportId] || 0, meta: item.meta, content } });
      if (!result.ok) return result;
      if (result.borrado || result.cerrado) return { ok: true, blocked: result.borrado ? 'borrado' : 'cerrado', por: result.por || '' };
      if (result.conflict) {
        // Otro compañero guardó antes: esta versión quedó en el cuadro como copia con otro id.
        sharedVersions[result.copyId] = result.version;
        if (currentReportId === item.reportId) currentReportId = result.copyId;
        const copy = Object.assign({}, item.record, { id: result.copyId, reportId: result.copyId });
        await putRecord(copy).catch(console.error);
        notify(`${result.otro || 'Otro compañero'} guardó este informe antes. Tu versión se guardó como copia en el cuadro.`);
      } else sharedVersions[item.reportId] = result.version;
      writeJson(VERSIONS_KEY, sharedVersions);
      return { ok: true };
    }
    const result = await scriptCall({ action: 'upload', uploadId: item.id, name: item.name, mime: item.mime, meta: item.meta, content: await blobBase64(item.blob) });
    if (result.ok && (result.yaCerrado || result.borrado)) return { ok: true, blocked: result.borrado ? 'borrado' : 'cerrado', por: result.por || '' };
    if (result.ok && item.reportId) setFinished(item.reportId, true);
    return { ok: !!result.ok, error: result.error, fileUrl: result.url };
  }

  let sending = false, runAgain = false;
  const warned = new Set();   // avisos de "ya cerrado / borrado": uno por informe
  function warnBlocked(reportId, reason, por) {
    if (warned.has(reportId + reason)) return;
    warned.add(reportId + reason);
    if (reason === 'cerrado') notify(`${por || 'Otro trabajador'} ya cerró este informe. Tus últimos cambios quedaron solo en este celular.`);
    else notify(`Este informe fue borrado del cuadro${por ? ' por ' + por : ''}. Tus cambios quedaron solo en este celular.`);
  }
  async function processQueue(manual = false) {
    if (sending) { runAgain = true; return; }
    if (!configured()) { if (manual) notify('Falta configurar Drive.'); await refreshStatus(); return; }
    let items;
    try { items = (await pendingItems()).sort((a, b) => a.createdAt.localeCompare(b.createdAt)); }
    catch (error) { console.error(error); return; }
    if (!items.length) { if (manual) notify('No hay nada pendiente de envío.'); await refreshStatus(); return; }
    if (!navigator.onLine) { if (manual) notify('Sin internet. Queda pendiente y se enviará solo.'); await refreshStatus(); return; }
    sending = true; runAgain = false; await refreshStatus();
    let words = 0, failed = 0, lastError = '', boardChanged = false;
    const stopped = new Map();   // informes cuyo envío al cuadro falló o fue rechazado en esta vuelta
    try {
      for (const queued of items) {
        // Releer por si se reemplazó mientras se enviaba otro (p. ej. el trabajador volvió a guardar).
        const item = await getUpload(queued.id).catch(() => queued);
        if (!item || DONE.includes(item.status)) continue;
        if (item.kind === 'word' && stopped.has(item.reportId)) {
          const reason = stopped.get(item.reportId);
          if (reason === 'error') continue;   // primero tiene que llegar el contenido final; se reintenta después
          // Otro trabajador ya lo cerró o lo borró: no se envía un segundo Word.
          Object.assign(item, { status: 'cancelled', error: reason === 'cerrado' ? 'Ya estaba cerrado' : 'Borrado del cuadro' });
          item.blob = null;
          await putUpload(item).catch(console.error);
          continue;
        }
        const result = await sendItem(item);
        const latest = await getUpload(item.id).catch(() => item);
        if (latest && latest.createdAt !== item.createdAt) continue;   // hay una versión más nueva en la cola
        if (result.ok && result.blocked) {
          stopped.set(item.reportId, result.blocked);
          Object.assign(item, { status: 'cancelled', error: result.blocked });
          item.record = null; item.blob = null;
          if (result.blocked === 'cerrado') {
            setFinished(item.reportId, true);
            if (currentReportId === item.reportId) setReadOnly(true);
          } else setDeleted(item.reportId, true);
          warnBlocked(item.reportId, result.blocked, result.por);
          boardChanged = true;
        } else if (result.ok) {
          Object.assign(item, { status: 'sent', sentAt: new Date().toISOString(), fileUrl: result.fileUrl || '', error: '' });
          item.blob = null; item.record = null;
          if (item.kind === 'word') words++;
          boardChanged = true;
        } else {
          if (item.kind === 'draft') stopped.set(item.reportId, 'error');
          Object.assign(item, { status: 'error', error: result.error || 'Error desconocido', tries: (item.tries || 0) + 1 });
          failed++; lastError = item.error;
        }
        await putUpload(item).catch(console.error);
        if (!result.ok && /clave|token|autoriz|publicado|direcci/i.test(result.error || '')) break;
      }
    } finally {
      sending = false;
    }
    await refreshStatus();
    if (words) notify(`${words} informe(s) cerrado(s) y enviados a Drive.`);
    else if (failed && manual) notify('No se pudo enviar: ' + lastError);
    if (boardChanged && activeView === 'board') renderBoard();
    if (typeof renderHistory === 'function') renderHistory();
    if (runAgain) { runAgain = false; setTimeout(() => processQueue(), 0); }
  }

  async function refreshStatus() {
    const box = $('driveStatus');
    if (!box) return;
    let pending = 0;
    try { pending = (await pendingItems()).length; } catch {}
    box.classList.toggle('pending', pending > 0);
    if (!configured()) box.textContent = 'Drive sin configurar';
    else if (sending) box.textContent = 'Enviando…';
    else if (pending) box.textContent = `${pending} por enviar`;
    else box.textContent = 'Todo enviado ✓';
  }

  // Estado de cada informe para el historial de este celular.
  window.mvfDriveStatusFor = async reportId => {
    try {
      if (deletedReports[reportId]) return 'Borrado del cuadro';
      const items = (await allUploads()).filter(item => item.reportId === reportId);
      const words = items.filter(item => item.kind === 'word');
      if (words.some(item => !DONE.includes(item.status))) return 'Cerrando…';
      if (finishedReports[reportId]) return 'Cerrado ✓';
      const draft = items.find(item => item.kind === 'draft');
      if (draft) return draft.status === 'sent' ? 'En el cuadro semanal' : draft.status === 'error' ? 'Sin enviar (se reintenta)' : 'Enviando al cuadro…';
      return '';
    } catch { return ''; }
  };

  // ---------- Abrir un informe del cuadro ----------
  async function closingHere(id) {
    const items = await allUploads().catch(() => []);
    return items.some(item => item.kind === 'word' && item.reportId === id && !DONE.includes(item.status));
  }
  async function hasLocalChanges(id) {
    if (currentReportId === id && hasUnsavedChanges()) return true;
    const draft = await getUpload('draft:' + id).catch(() => null);
    return !!(draft && !DONE.includes(draft.status));
  }
  let openingBoard = false;
  async function openBoardReport(id, quiet = false) {
    if (!activeEmployeeId) { notify('Selecciona tu nombre de empleado antes de abrir un informe.'); return false; }
    if (openingBoard) return false;
    openingBoard = true;
    try {
      if (await hasLocalChanges(id)) {
        // Este celular tiene cambios de ese informe que aún no llegan al cuadro: se abre su versión.
        if (currentReportId !== id) {
          const local = await getRecord(id).catch(() => null);
          if (!local) { notify('No se encontró la copia de este celular.'); return false; }
          await saveIfChanged(); await persistDraft();
          await applySnapshot(local); await persistDraft();
        }
        setReadOnly(reportIsClosed(id));
        showView('editor'); window.scrollTo({ top: 0, behavior: 'smooth' });
        if (!quiet) notify('Se abrió tu versión: tiene cambios que aún se están enviando al cuadro.');
        return true;
      }
      const result = await withBusy('Descargando informe…', () => scriptCall({ action: 'getDraft', id }));
      if (!result.ok) { notify(result.error || 'No se pudo descargar el informe.'); return false; }
      let record;
      try { record = deserializeRecord(result.content); }
      catch (error) { console.error(error); notify('El informe descargado está dañado.'); return false; }
      if (currentReportId !== id) { await saveIfChanged(); await persistDraft(); }
      setFinished(id, result.meta?.estado === 'cerrado' || await closingHere(id));
      setDeleted(id, false);
      try { await putRecord(record); } catch (error) { storageProblem(error); }
      sharedVersions[id] = result.meta?.version || 0;
      writeJson(VERSIONS_KEY, sharedVersions);
      await applySnapshot(record);
      await persistDraft();
      showView('editor');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (!quiet) notify(reportReadOnly ? 'Informe cerrado: solo lectura.' : `Informe de ${result.meta?.guardadoPor || 'un compañero'} abierto. Se guarda y se envía solo al cuadro.`);
      return true;
    } finally { openingBoard = false; }
  }

  // ---------- Reabrir y borrar ----------
  async function reopenReport(id, title) {
    if (!activeEmployeeId) { notify('Selecciona tu nombre de empleado antes de reabrir.'); return; }
    if (!confirm(`¿Reabrir «${title || 'este informe'}»?\n\nVolverá a estar abierto para editarlo. Al cerrarlo otra vez, el Word nuevo reemplazará al anterior.`)) return;
    if (await closingHere(id)) { notify('Este informe todavía se está cerrando en este celular. Espera a que el Word llegue a Drive.'); return; }
    if (!navigator.onLine) { notify('Necesitas internet para reabrir un informe.'); return; }
    const result = await withBusy('Reabriendo informe…', () => scriptCall({ action: 'reopenReport', id, por: employeeName() }));
    if (!result.ok) { notify(result.error || 'No se pudo reabrir.'); return; }
    setFinished(id, false);
    if (await openBoardReport(id, true)) notify('Informe reabierto. Ya puedes editarlo.');
    else renderBoard();
  }
  window.mvfReopenReport = reopenReport;

  async function cancelQueued(id) {
    for (const item of await allUploads().catch(() => [])) {
      if (item.reportId !== id || item.kind !== 'draft' || DONE.includes(item.status)) continue;
      Object.assign(item, { status: 'cancelled', error: 'Borrado del cuadro' });
      item.record = null;
      await putUpload(item).catch(console.error);
    }
  }
  async function deleteReport(id, title, closed, localOnly) {
    if (!activeEmployeeId) { notify('Selecciona tu nombre de empleado antes de borrar.'); return; }
    const extra = localOnly ? 'Todavía no llegó al cuadro: se cancela su envío. Sigue en el historial de este celular.'
      : 'Desaparece del cuadro para todo el equipo. Su archivo va a la papelera de Drive (se puede recuperar durante 30 días).'
        + (closed ? ' El Word ya enviado se conserva en la carpeta.' : '');
    if (!confirm(`¿Borrar «${title || 'este informe'}» del cuadro semanal?\n\n${extra}`)) return;
    if (!localOnly) {
      if (!navigator.onLine) { notify('Necesitas internet para borrar un informe del cuadro.'); return; }
      const result = await withBusy('Borrando informe…', () => scriptCall({ action: 'deleteReport', id, por: employeeName() }));
      if (!result.ok) { notify(result.error || 'No se pudo borrar.'); return; }
    }
    setDeleted(id, true);
    await cancelQueued(id);
    if (currentReportId === id) { clearForm(); await persistDraft(); }
    notify(localOnly ? 'Envío cancelado.' : 'Informe borrado del cuadro.');
    await refreshStatus();
    renderBoard();
    if (typeof renderHistory === 'function') renderHistory();
  }

  async function closeFromBoard(id) {
    if (currentReportId !== id || reportReadOnly) {
      if (!await openBoardReport(id, true)) return;
    } else showView('editor');
    if (reportReadOnly) { notify('Este informe ya está cerrado.'); return; }
    await closeCurrentReport();
  }

  // ---------- Cuadro de informes semanales ----------
  let boardWeek = '', boardActual = '', boardRequest = 0;
  let followCurrent = true;   // mirando "esta semana": al llegar el lunes pasa sola a la semana nueva
  const DAY = 86400000;
  const weekDate = week => { const [y, m, d] = week.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const weekKey = time => new Date(time).toISOString().slice(0, 10);
  const shortDate = time => new Date(time).toLocaleDateString('es-PE', { day: 'numeric', month: 'short', timeZone: 'UTC' }).replace('.', '');
  function weekLabel(week) {
    if (!week) return '';
    const start = weekDate(week);
    return `Semana del ${shortDate(start)} al ${shortDate(start + 6 * DAY)}`;
  }
  const when = value => value ? new Date(value).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' }) : '';
  function button(text, className, onclick) {
    const el = document.createElement('button'); el.type = 'button'; el.className = className; el.textContent = text;
    el.onclick = async () => { if (el.disabled) return; el.disabled = true; try { await onclick(); } finally { el.disabled = false; } };
    return el;
  }
  function boardRow(entry, closingIds, localOnly) {
    const row = document.createElement('article'); row.className = 'history-row board-row'; row.dataset.id = entry.id;
    const content = document.createElement('div');
    const title = document.createElement('strong'); title.textContent = entry.titulo || 'Informe sin título';
    const details = document.createElement('p');
    details.textContent = `${entry.empresa || 'Empresa sin identificar'} · ${entry.ordenServicio || 'Sin orden'}${entry.numeroInforme ? ' · N° ' + String(entry.numeroInforme).padStart(3, '0') : ''}`;
    const who = document.createElement('p');
    const isClosing = closingIds.has(entry.id);
    let state = entry.estado === 'cerrado' ? 'Cerrado' : 'Abierto';
    if (localOnly) { state = 'Por enviar'; who.textContent = `Guardado por ${entry.guardadoPor || '¿?'} en este celular · se enviará solo`; }
    else if (isClosing) { state = 'Cerrando…'; who.textContent = 'Cerrado en este celular · enviando el Word'; }
    else if (entry.estado === 'cerrado') who.textContent = `Cerrado por ${entry.cerradoPor || '¿?'} · ${when(entry.cerradoAt)}`;
    else {
      const parts = [`Creado por ${entry.creadoPor || entry.guardadoPor || '¿?'}`];
      if (entry.guardadoPor) parts.push(`editado por ${entry.guardadoPor} ${when(entry.savedAt)}`);
      if (entry.reabiertoAt) parts.push(`reabierto por ${entry.reabiertoPor || '¿?'}`);
      who.textContent = parts.join(' · ');
    }
    if (entry.id === currentReportId) who.textContent += ' · abierto ahora';
    const badge = document.createElement('span');
    badge.className = 'history-badge board-badge ' + (state === 'Cerrado' ? 'is-closed' : state === 'Abierto' ? 'is-open' : 'is-pending');
    badge.textContent = state; row.dataset.state = state;
    content.append(title, details, who, badge);
    const buttons = document.createElement('div'); buttons.className = 'history-buttons board-buttons';
    const name = entry.titulo || entry.ordenServicio || 'este informe';
    if (localOnly) {
      buttons.append(button('Abrir', 'secondary', () => openBoardReport(entry.id)),
        button('Borrar', 'secondary danger', () => deleteReport(entry.id, name, false, true)));
    } else if (isClosing) {
      buttons.append(button('Ver', 'secondary', () => openBoardReport(entry.id)));
    } else if (entry.estado === 'cerrado') {
      buttons.append(button('Ver', 'secondary', () => openBoardReport(entry.id)),
        button('Reabrir', 'secondary', () => reopenReport(entry.id, name)),
        button('Borrar', 'secondary danger', () => deleteReport(entry.id, name, true, false)));
    } else {
      buttons.append(button('Abrir', 'secondary', () => openBoardReport(entry.id)),
        button('Cerrar', 'primary', () => closeFromBoard(entry.id)),
        button('Borrar', 'secondary danger', () => deleteReport(entry.id, name, false, false)));
    }
    row.append(content, buttons);
    return row;
  }
  function boardMessage(text, loading = false) {
    const list = $('boardList'); if (!list) return;
    const p = document.createElement('p'); p.className = 'board-empty'; p.textContent = text;
    if (loading && window.mvfMiniLoader) { p.classList.add('board-loading'); p.prepend(window.mvfMiniLoader()); }
    list.replaceChildren(p);
  }
  function boardLoading(on) {
    const list = $('boardList'), refresh = $('boardRefresh');
    if (list) { if (on) list.setAttribute('aria-busy', 'true'); else list.removeAttribute('aria-busy'); }
    if (refresh) {
      refresh.disabled = on;
      refresh.replaceChildren(...(on && window.mvfMiniLoader ? [window.mvfMiniLoader(), ' Actualizando…'] : ['Actualizar']));
    }
  }
  function fillWeeks(weeks) {
    const select = $('boardWeeks'); if (!select) return;
    const list = weeks.map(item => item.semana);
    if (boardActual && !list.includes(boardActual)) list.push(boardActual);
    if (boardWeek && !list.includes(boardWeek)) list.push(boardWeek);
    list.sort().reverse();
    const counts = Object.fromEntries(weeks.map(item => [item.semana, item]));
    select.replaceChildren(...list.map(week => {
      const info = counts[week];
      const start = weekDate(week), range = `${shortDate(start)} – ${shortDate(start + 6 * DAY)}`;
      const count = info ? `${info.total}${info.abiertos ? ', ' + info.abiertos + (info.abiertos === 1 ? ' abierto' : ' abiertos') : ''}` : '0';
      const label = week === boardActual ? `Esta semana (${range})` : `${range} (${count})`;
      return new Option(label, week);
    }));
    select.value = boardWeek;
  }
  async function renderBoard() {
    const list = $('boardList');
    if (!list) return;
    if (!configured()) { boardMessage('Configura Drive para ver el cuadro de informes (toca el estado de envíos arriba).'); return; }
    const request = ++boardRequest;
    if (!list.children.length || list.querySelector('.board-empty')) boardMessage('Cargando cuadro de informes…', true);
    boardLoading(true);
    const result = await scriptCall({ action: 'listBoard', semana: followCurrent ? '' : boardWeek });
    if (request !== boardRequest) return;   // llegó una respuesta más nueva
    boardLoading(false);
    if (!result || !result.ok) {
      boardMessage((navigator.onLine ? 'No se pudo cargar el cuadro: ' : 'Sin internet: ') + ((result && result.error) || 'error') + ' Toca Actualizar para reintentar.');
      return;
    }
    boardWeek = result.semana; boardActual = result.actual;
    $('boardNext').disabled = boardWeek >= boardActual;
    fillWeeks(result.semanas || []);
    let queue = [];
    try { queue = await pendingItems(); } catch {}
    const closingIds = new Set(queue.filter(item => item.kind === 'word').map(item => item.reportId));
    const query = ($('boardSearch')?.value || '').trim().toLocaleLowerCase('es');
    const matches = entry => !query || [entry.titulo, entry.empresa, entry.ordenServicio, entry.numeroServicio, entry.guardadoPor, entry.creadoPor, entry.cerradoPor]
      .some(value => String(value || '').toLocaleLowerCase('es').includes(query));
    const known = new Set([...(result.informes || []), ...(result.anteriores || [])].map(entry => entry.id));
    // Informes guardados en este celular que todavía no llegan al cuadro (solo se ven en la semana actual).
    const localOnly = boardWeek === boardActual ? queue.filter(item => item.kind === 'draft' && !known.has(item.reportId) && !deletedReports[item.reportId])
      .map(item => ({ id: item.reportId, titulo: item.meta?.titulo, empresa: item.meta?.empresa, ordenServicio: item.meta?.ordenServicio, guardadoPor: item.meta?.guardadoPor })) : [];
    const sections = [];
    const older = (result.anteriores || []).filter(matches);
    if (older.length) sections.push(['Abiertos de semanas anteriores', older, false]);
    const current = [...localOnly.filter(matches).map(entry => [entry, true]), ...(result.informes || []).filter(matches).map(entry => [entry, false])];
    list.replaceChildren();
    for (const [heading, entries] of sections) {
      const h = document.createElement('h3'); h.className = 'board-section'; h.textContent = `${heading} (${entries.length})`;
      list.append(h, ...entries.map(entry => boardRow(entry, closingIds, false)));
    }
    const h = document.createElement('h3'); h.className = 'board-section';
    h.textContent = (boardWeek === boardActual ? 'Esta semana' : weekLabel(boardWeek)) + ` (${current.length})`;
    list.append(h);
    if (current.length) list.append(...current.map(([entry, local]) => boardRow(entry, closingIds, local)));
    else {
      const p = document.createElement('p'); p.className = 'board-empty';
      p.textContent = query ? 'Ningún informe coincide con la búsqueda.' : 'No hay informes en esta semana.';
      list.append(p);
    }
    window.MVFAnim?.list(list);
  }
  window.mvfRenderBoard = renderBoard;
  function goWeek(week) { boardWeek = week; followCurrent = !!boardActual && week >= boardActual; renderBoard(); }

  // ---------- Botones ----------
  $('closeReport').onclick = () => closeCurrentReport();
  $('driveStatus').onclick = () => {
    if (!driveConfig().token) {
      const entered = (window.prompt('Escribe el token de Drive (la clave que te dio MVF)') || '').trim();
      if (!entered) return;
      writeJson(CONFIG_KEY, Object.assign(readJson(CONFIG_KEY, {}), { token: entered }));
      notify('Token guardado.');
    }
    sendPending();
  };
  async function sendPending() {
    const pending = (await pendingItems().catch(() => [])).length;
    if (!pending || !configured() || !navigator.onLine) return processQueue(true);
    await withBusy(`Enviando ${pending === 1 ? 'el informe pendiente' : pending + ' informes pendientes'}…`, async () => {
      await processQueue(true);
      while (sending && !busyLeft) await sleep(700);
      if (!busyLeft && !(await pendingItems().catch(() => [1])).length) busyDone('¡Todo enviado!');
    }, { scene: 'tuerca', leave: true });
  }
  $('boardRefresh').onclick = () => renderBoard();
  $('boardPrev').onclick = () => { if (boardWeek) goWeek(weekKey(weekDate(boardWeek) - 7 * DAY)); };
  $('boardNext').onclick = () => { if (boardWeek && boardWeek < boardActual) goWeek(weekKey(weekDate(boardWeek) + 7 * DAY)); };
  $('boardWeeks').onchange = event => goWeek(event.target.value);
  $('boardSearch').addEventListener('input', () => { clearTimeout(window.__mvfBoardSearch); window.__mvfBoardSearch = setTimeout(renderBoard, 400); });
  window.addEventListener('online', () => processQueue());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) processQueue(); });
  setInterval(() => processQueue(), 90000);
  refreshStatus();
  setTimeout(() => processQueue(), 1500);
})();
