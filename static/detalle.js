(function () {
    'use strict';

    const no = window.ORDEN_NO || '';
    let vista = window.ORDEN_VISTA || 'mias';
    let firmaCanvas = null;
    let firmaCtx = null;
    let firmaDibujando = false;
    let puedeEditar = false;
    let puedeSubirAdjuntos = false;

    function $(id) { return document.getElementById(id); }

    function escapeHtml(texto) {
        return String(texto == null ? '' : texto)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function fila(etiqueta, valor) {
        if (valor == null || valor === '') return '';
        return '<div><dt>' + escapeHtml(etiqueta) + '</dt><dd>' + escapeHtml(valor) + '</dd></div>';
    }

    function siNo(valor) {
        if (valor === true) return 'Sí';
        if (valor === false) return 'No';
        return '';
    }

    function setOrdenFasttab(id, visible) {
        const el = $(id);
        if (el) el.hidden = !visible;
    }

    function mediosTrabajoVisibles(orden) {
        if (!orden || !orden.dosier) return false;
        return Boolean(orden.camion) || orden.escalera === true ||
            orden.linea_de_vida === true || orden.lineaDeVida === true;
    }

    function textoResumen(texto, max) {
        max = max || 72;
        const t = String(texto || '').trim();
        if (!t) return '';
        return t.length > max ? t.slice(0, max) + '…' : t;
    }

    function initOrdenFasttabs() {
        const mobileMq = window.matchMedia('(max-width: 768px)');
        document.querySelectorAll('.orden-fasttab .fasttab-toggle').forEach(function (button) {
            button.addEventListener('click', function () {
                const pane = button.closest('.orden-fasttab');
                if (!pane || pane.hidden) return;
                const collapsed = pane.classList.toggle('is-collapsed');
                button.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
                if (!collapsed && mobileMq.matches) {
                    document.querySelectorAll('.orden-fasttab').forEach(function (otro) {
                        if (otro !== pane && !otro.hidden) {
                            otro.classList.add('is-collapsed');
                            const btn = otro.querySelector('.fasttab-toggle');
                            if (btn) btn.setAttribute('aria-expanded', 'false');
                        }
                    });
                }
            });
        });
        function aplicarModoMovil() {
            if (!mobileMq.matches) return;
            document.querySelectorAll('.orden-fasttab').forEach(function (pane) {
                if (pane.hidden) return;
                const abierto = pane.id === 'fasttab-datos';
                pane.classList.toggle('is-collapsed', !abierto);
                const btn = pane.querySelector('.fasttab-toggle');
                if (btn) btn.setAttribute('aria-expanded', abierto ? 'true' : 'false');
            });
        }
        aplicarModoMovil();
        if (mobileMq.addEventListener) {
            mobileMq.addEventListener('change', aplicarModoMovil);
        }
    }

    function entradaBitacora(entry) {
        if (!entry || typeof entry !== 'object') return { fecha: '', usuario: '', texto: '' };
        return {
            fecha: String(entry.fecha || entry.Fecha || '').trim(),
            usuario: String(entry.usuario || entry.Usuario || '').trim(),
            texto: String(entry.texto || entry.Texto || entry.comentario || '').trim(),
        };
    }

    function mimeAdjunto(extension) {
        const tipos = {
            jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
            mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4', wav: 'audio/wav',
            webm: 'audio/webm', ogg: 'audio/ogg', aac: 'audio/aac',
            pdf: 'application/pdf', txt: 'text/plain',
        };
        return tipos[String(extension || '').toLowerCase()] || 'application/octet-stream';
    }

    function urlHttp(url) {
        try {
            const parsed = new URL(String(url || ''), window.location.origin);
            return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : '';
        } catch (_) {
            return '';
        }
    }

    function pintarAdjuntos(adjuntos) {
        const bloque = $('bloque-adjuntos');
        const lista = $('detalle-adjuntos');
        const ayuda = $('adjuntos-ayuda');
        const subida = $('adjuntos-subida');
        const visible = adjuntos.length || puedeSubirAdjuntos;
        setOrdenFasttab('fasttab-adjuntos', visible);
        if ($('resumen-adjuntos')) {
            $('resumen-adjuntos').textContent = adjuntos.length
                ? adjuntos.length + ' archivo' + (adjuntos.length === 1 ? '' : 's')
                : (puedeSubirAdjuntos ? 'Puedes subir archivos' : '');
        }
        if (bloque) bloque.hidden = !visible;
        if (ayuda) ayuda.hidden = !puedeSubirAdjuntos;
        if (subida) subida.hidden = !puedeSubirAdjuntos;
        if (!adjuntos.length) {
            lista.innerHTML = puedeSubirAdjuntos
                ? '<p class="muted">Aún no hay fotos ni archivos en esta orden.</p>'
                : '';
            return;
        }
        lista.innerHTML = adjuntos.map(function (adjunto, index) {
            const nombre = adjunto.nombre || ('Adjunto ' + (index + 1));
            const extension = String(adjunto.extension || '').toLowerCase().replace(/^\./, '');
            const mime = mimeAdjunto(extension);
            const esImagen = adjunto.tipo === 'image' || mime.indexOf('image/') === 0;
            const esAudio = mime.indexOf('audio/') === 0;
            const externa = urlHttp(adjunto.url);
            const dataUrl = adjunto.contenido ? ('data:' + mime + ';base64,' + adjunto.contenido) : '';
            const origen = externa || dataUrl;
            let contenido = '<span class="adjunto-icono"><i class="fa fa-paperclip"></i></span>';
            if (esImagen && origen) {
                contenido = '<img src="' + escapeHtml(origen) + '" alt="' + escapeHtml(nombre) + '" loading="lazy">';
            } else if (esAudio && origen) {
                contenido = '<audio controls preload="metadata" src="' + escapeHtml(origen) + '"></audio>';
            }
            const nombreCompleto = extension && !String(nombre).toLowerCase().endsWith('.' + extension)
                ? nombre + '.' + extension
                : nombre;
            const enlace = origen
                ? '<a class="adjunto-enlace" href="' + escapeHtml(origen) + '" target="_blank" rel="noopener"' +
                    (externa ? '' : ' download="' + escapeHtml(nombreCompleto) + '"') + '>' +
                    '<i class="fa fa-external-link-alt"></i> Abrir</a>'
                : '<span class="muted">No disponible</span>';
            return '<article class="adjunto-card">' + contenido +
                '<div class="adjunto-pie"><strong>' + escapeHtml(nombreCompleto) + '</strong>' + enlace + '</div></article>';
        }).join('');
    }

    function initFirmaCanvas() {
        firmaCanvas = $('firma-canvas');
        if (!firmaCanvas) return;
        firmaCtx = firmaCanvas.getContext('2d');
        firmaCtx.strokeStyle = '#003366';
        firmaCtx.lineWidth = 2;
        firmaCtx.lineCap = 'round';
        firmaCtx.lineJoin = 'round';

        function pos(e) {
            const rect = firmaCanvas.getBoundingClientRect();
            const scaleX = firmaCanvas.width / rect.width;
            const scaleY = firmaCanvas.height / rect.height;
            const src = e.touches ? e.touches[0] : e;
            return {
                x: (src.clientX - rect.left) * scaleX,
                y: (src.clientY - rect.top) * scaleY,
            };
        }

        function start(e) {
            firmaDibujando = true;
            const p = pos(e);
            firmaCtx.beginPath();
            firmaCtx.moveTo(p.x, p.y);
            e.preventDefault();
        }

        function move(e) {
            if (!firmaDibujando) return;
            const p = pos(e);
            firmaCtx.lineTo(p.x, p.y);
            firmaCtx.stroke();
            e.preventDefault();
        }

        function end() {
            firmaDibujando = false;
        }

        firmaCanvas.addEventListener('mousedown', start);
        firmaCanvas.addEventListener('mousemove', move);
        firmaCanvas.addEventListener('mouseup', end);
        firmaCanvas.addEventListener('mouseleave', end);
        firmaCanvas.addEventListener('touchstart', start, { passive: false });
        firmaCanvas.addEventListener('touchmove', move, { passive: false });
        firmaCanvas.addEventListener('touchend', end);

        $('btn-firma-limpiar').addEventListener('click', function () {
            firmaCtx.clearRect(0, 0, firmaCanvas.width, firmaCanvas.height);
        });
    }

    function canvasTieneTrazo() {
        if (!firmaCtx || !firmaCanvas) return false;
        const data = firmaCtx.getImageData(0, 0, firmaCanvas.width, firmaCanvas.height).data;
        for (let i = 3; i < data.length; i += 4) {
            if (data[i] > 0) return true;
        }
        return false;
    }

    function pintar(data) {
        const orden = data.orden || data;
        $('detalle').hidden = false;
        $('detalle-titulo').textContent = orden.idQr || ('OT-' + (orden.no || no));
        $('detalle-estado').textContent = orden.estado || orden.Estado || '';
        const datosHtml =
            fila('Descripción', orden.descripcion || orden.Descripcion) +
            fila('Dosier', orden.dosier) +
            fila('Recurso', orden.recurso || orden.Recurso) +
            fila('Dirección', orden.direccion || orden.Direccion) +
            fila('Tipo', orden.tipo || orden.Tipo) +
            fila('Firma', orden.firmaFirmada ? (orden.fechaFirmaTecnico || 'Registrada') : '');
        $('detalle-datos').innerHTML = datosHtml;
        if ($('resumen-datos')) {
            $('resumen-datos').textContent = textoResumen(orden.descripcion || orden.Descripcion || orden.dosier);
        }

        puedeEditar = data.puedeEditar === true && vista === 'mias';
        puedeSubirAdjuntos = data.puedeSubirAdjuntos === true && vista === 'mias';

        const textoDosier = orden.textoDosier || orden.descripcionPeticion || '';
        setOrdenFasttab('fasttab-dosier', Boolean(textoDosier));
        $('texto-dosier').textContent = textoDosier;
        if ($('resumen-dosier')) $('resumen-dosier').textContent = textoResumen(textoDosier);

        const descripcionAmpliada = orden.descripcionAmpliada || orden.descripcion || '';
        const bloqueDesc = $('bloque-descripcion-orden');
        const inputDesc = $('descripcion-ampliada');
        const hayDesc = Boolean(String(descripcionAmpliada || '').trim() || puedeEditar);
        setOrdenFasttab('fasttab-descripcion', hayDesc);
        if (bloqueDesc) bloqueDesc.hidden = !hayDesc;
        if ($('resumen-descripcion')) {
            $('resumen-descripcion').textContent = textoResumen(descripcionAmpliada);
        }
        if (inputDesc) {
            inputDesc.value = descripcionAmpliada || '';
            inputDesc.readOnly = !puedeEditar;
            inputDesc.classList.toggle('solo-lectura', !puedeEditar);
        }

        const bitacora = data.bitacora || orden.bitacora || [];
        const bloqueBitacora = $('bloque-bitacora');
        const listaBitacora = $('lista-bitacora');
        const inputBitacora = $('bitacora-nueva');
        const labelBitacora = $('label-bitacora-nueva');
        const tieneBitacora = Array.isArray(bitacora) && bitacora.length > 0;
        const muestraBitacora = tieneBitacora || puedeEditar;
        setOrdenFasttab('fasttab-bitacora', muestraBitacora);
        if (bloqueBitacora) bloqueBitacora.hidden = !muestraBitacora;
        if ($('resumen-bitacora')) {
            $('resumen-bitacora').textContent = tieneBitacora
                ? bitacora.length + ' entrada' + (bitacora.length === 1 ? '' : 's')
                : (puedeEditar ? 'Puedes añadir notas' : '');
        }
        if (listaBitacora) {
            if (!tieneBitacora) {
                listaBitacora.innerHTML = '<li class="muted">Sin entradas todavía.</li>';
            } else {
                listaBitacora.innerHTML = bitacora.map(function (raw) {
                    const entry = entradaBitacora(raw);
                    const partesMeta = [];
                    if (entry.fecha) {
                        partesMeta.push('<span class="bitacora-fecha"><i class="fa fa-clock" aria-hidden="true"></i> ' +
                            escapeHtml(entry.fecha) + '</span>');
                    } else if (entry.texto || entry.usuario) {
                        partesMeta.push('<span class="bitacora-fecha bitacora-fecha-sin">Sin fecha registrada</span>');
                    }
                    if (entry.usuario) {
                        partesMeta.push('<span class="bitacora-usuario"><i class="fa fa-user" aria-hidden="true"></i> ' +
                            escapeHtml(entry.usuario) + '</span>');
                    }
                    const metaHtml = partesMeta.length
                        ? '<div class="bitacora-meta">' + partesMeta.join('') + '</div>'
                        : '';
                    return '<li>' + metaHtml + '<p class="bitacora-texto">' + escapeHtml(entry.texto) + '</p></li>';
                }).join('');
            }
        }
        if (inputBitacora) {
            inputBitacora.value = '';
            inputBitacora.hidden = !puedeEditar;
        }
        if (labelBitacora) labelBitacora.hidden = !puedeEditar;

        pintarAdjuntos(data.adjuntos || orden.adjuntos || []);

        const mediosVis = mediosTrabajoVisibles(orden);
        setOrdenFasttab('fasttab-medios', mediosVis);
        const dlMedios = $('detalle-medios-trabajo');
        if (dlMedios) {
            dlMedios.innerHTML = mediosVis
                ? fila('Camión', orden.camion || '') +
                fila('Escalera', siNo(orden.escalera)) +
                fila('Línea de vida', siNo(orden.linea_de_vida != null ? orden.linea_de_vida : orden.lineaDeVida))
                : '';
        }
        if ($('resumen-medios')) {
            const partes = [];
            if (orden.camion) partes.push(String(orden.camion));
            if (orden.escalera) partes.push('Escalera');
            if (orden.linea_de_vida || orden.lineaDeVida) partes.push('Línea de vida');
            $('resumen-medios').textContent = partes.join(', ');
        }

        const lineas = data.lineas || orden.lineas || [];
        if ($('resumen-materiales')) {
            $('resumen-materiales').textContent = lineas.length
                ? lineas.length + ' línea' + (lineas.length === 1 ? '' : 's')
                : 'Sin materiales';
        }
        const cuerpo = $('detalle-lineas');
        if (!lineas.length) {
            cuerpo.innerHTML = '<tr><td colspan="3">Sin líneas</td></tr>';
        } else {
            cuerpo.innerHTML = lineas.map(function (lin) {
                const desc = lin.descripcion || lin.Descripcion || lin.nombre || '';
                const cantidad = lin.cantidad != null ? lin.cantidad : (lin.Cantidad || 0);
                const numeroLinea = lin.linea != null ? lin.linea : '';
                const cantidadHtml = puedeEditar
                    ? '<div class="cantidad-editor"><input class="cantidad-input" type="text" inputmode="decimal"' +
                        ' pattern="[0-9]*[.,]?[0-9]*" data-linea="' + escapeHtml(numeroLinea) + '"' +
                        ' value="' + escapeHtml(cantidad) + '" placeholder="0"' +
                        ' aria-label="Escribir cantidad de ' + escapeHtml(desc) + '">' +
                        '<i class="fa fa-pen" aria-hidden="true"></i></div>'
                    : escapeHtml(cantidad);
                return '<tr><td>' + escapeHtml(lin.codigo || lin.Codigo || '') + '</td>' +
                    '<td>' + escapeHtml(desc) + '</td>' +
                    '<td>' + cantidadHtml + '</td></tr>';
            }).join('');
        }
        $('aviso-edicion').hidden = !puedeEditar || !lineas.length;
        $('cabecera-cantidad').textContent = puedeEditar ? 'Cantidad (editable)' : 'Cantidad';
        cuerpo.querySelectorAll('.cantidad-input').forEach(function (input) {
            input.addEventListener('focus', function () { input.select(); });
        });
        const puedeGuardarTexto = puedeEditar && Boolean($('bloque-descripcion-orden') && !$('bloque-descripcion-orden').hidden);
        $('acciones-edicion').hidden = !puedeEditar || (!lineas.length && !puedeGuardarTexto);
        $('btn-finalizar').hidden = data.puedeFinalizar !== true || vista !== 'mias' || !lineas.length;

        const firmada = orden.firmaFirmada === true || data.firmaFirmada === true;
        const puedeFirmar = data.puedeFirmar === true && vista === 'mias' && !firmada;
        $('bloque-firma').hidden = !puedeFirmar;
        $('firma-ok').hidden = !firmada;
        $('btn-firmar').hidden = !puedeFirmar;

        const puede = data.puedeValorar === true ||
            (vista === 'supervisar' && data.puedeValorar !== false && (orden.estado || 'Abierto') === 'Abierto');
        $('btn-valorar').hidden = !puede;
        if ($('resumen-firma')) {
            let rf = '';
            if (firmada) rf = 'Firmada';
            else if (puedeFirmar) rf = 'Pendiente de firma';
            else if (puede) rf = 'Valoración supervisor';
            $('resumen-firma').textContent = rf;
        }
        if (vista === 'supervisar') $('enlace-volver').setAttribute('href', '/supervisar');
    }

    async function cargar() {
        const error = $('detalle-error');
        error.hidden = true;
        try {
            const res = await fetch('/api/ordenes/' + encodeURIComponent(no) + '?vista=' + encodeURIComponent(vista));
            const data = await res.json();
            if (res.status === 401) return;
            if (!res.ok || data.success === false) throw new Error(data.error || data.mensaje || 'No se ha podido abrir la orden');
            if (window.OrdenesAuth && data.esSupervisor) window.OrdenesAuth.mostrarSupervisor(true);
            pintar(data);
        } catch (e) {
            error.textContent = e.message || String(e);
            error.hidden = false;
        }
    }

    async function firmar() {
        if (!canvasTieneTrazo()) {
            alert('Dibuja tu firma antes de confirmar.');
            return;
        }
        if (!confirm('¿Registrar la firma en esta orden de trabajo?')) return;
        const boton = $('btn-firmar');
        boton.disabled = true;
        const error = $('detalle-error');
        error.hidden = true;
        try {
            const firma = firmaCanvas.toDataURL('image/png');
            const res = await fetch('/api/ordenes/' + encodeURIComponent(no) + '/firmar', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ firma: firma }),
            });
            const data = await res.json();
            if (!res.ok || data.success === false) throw new Error(data.error || 'No se pudo firmar');
            await cargar();
        } catch (e) {
            error.textContent = e.message || String(e);
            error.hidden = false;
            boton.disabled = false;
        }
    }

    function leerLineas() {
        return Array.from(document.querySelectorAll('.cantidad-input')).map(function (input) {
            if (!input.dataset.linea) throw new Error('Falta el identificador de una línea.');
            const cantidad = Number(String(input.value).trim().replace(',', '.'));
            if (!Number.isFinite(cantidad) || cantidad < 0) {
                throw new Error('Revisa las cantidades: deben ser números iguales o mayores que cero.');
            }
            return { linea: Number(input.dataset.linea), cantidad: cantidad };
        });
    }

    async function actualizar(finalizar) {
        if (!puedeEditar) return;
        if (finalizar && !confirm('¿Finalizar esta orden? Ya no podrás modificar sus cantidades y pasará al supervisor.')) {
            return;
        }
        const error = $('detalle-error');
        const mensaje = $('detalle-mensaje');
        const btnGuardar = $('btn-guardar');
        const btnFinalizar = $('btn-finalizar');
        error.hidden = true;
        mensaje.hidden = true;
        btnGuardar.disabled = true;
        btnFinalizar.disabled = true;
        try {
            const payload = { lineas: leerLineas(), finalizar: finalizar };
            const inputDesc = $('descripcion-ampliada');
            const inputBitacora = $('bitacora-nueva');
            if (inputDesc && !inputDesc.readOnly) {
                payload.descripcion_ampliada = inputDesc.value || '';
            }
            if (inputBitacora && !inputBitacora.hidden) {
                const nota = String(inputBitacora.value || '').trim();
                if (nota) payload.bitacora_nueva = nota;
            }
            const res = await fetch('/api/ordenes/' + encodeURIComponent(no), {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            const data = await res.json();
            if (!res.ok || data.success === false) {
                throw new Error(data.error || data.mensaje || 'No se pudo actualizar la orden');
            }
            if (finalizar) {
                window.location.assign('/');
                return;
            }
            mensaje.textContent = data.mensaje || 'Cambios guardados.';
            mensaje.hidden = false;
            await cargar();
        } catch (e) {
            error.textContent = e.message || String(e);
            error.hidden = false;
        } finally {
            btnGuardar.disabled = false;
            btnFinalizar.disabled = false;
        }
    }

    function leerArchivoComoDataUrl(file) {
        return new Promise(function (resolve, reject) {
            const reader = new FileReader();
            reader.onload = function () { resolve(reader.result); };
            reader.onerror = function () { reject(new Error('No se pudo leer el archivo.')); };
            reader.readAsDataURL(file);
        });
    }

    async function subirAdjunto(file) {
        if (!file || !puedeSubirAdjuntos) return;
        const indicador = $('adjunto-subiendo');
        const error = $('detalle-error');
        const mensaje = $('detalle-mensaje');
        error.hidden = true;
        mensaje.hidden = true;
        if (indicador) indicador.hidden = false;
        try {
            const dataUrl = await leerArchivoComoDataUrl(file);
            const res = await fetch('/api/ordenes/' + encodeURIComponent(no) + '/adjuntos', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    nombre: file.name || 'foto.jpg',
                    mimeType: file.type || 'application/octet-stream',
                    tipoMedio: (file.type || '').indexOf('image/') === 0 ? 'image' : 'document',
                    contenido: dataUrl,
                }),
            });
            const data = await res.json();
            if (!res.ok || data.success === false) {
                throw new Error(data.error || data.mensaje || 'No se pudo subir el archivo');
            }
            mensaje.textContent = data.mensaje || 'Archivo subido correctamente.';
            mensaje.hidden = false;
            await cargar();
        } catch (e) {
            error.textContent = e.message || String(e);
            error.hidden = false;
        } finally {
            if (indicador) indicador.hidden = true;
        }
    }

    function onAdjuntoSeleccionado(event) {
        const input = event.target;
        const file = input.files && input.files[0];
        input.value = '';
        if (file) subirAdjunto(file);
    }

    async function valorar() {
        if (!confirm('¿Dar el ok a esta orden? Dejará de aparecer para el operario.')) return;
        const boton = $('btn-valorar');
        boton.disabled = true;
        try {
            const res = await fetch('/api/ordenes/' + encodeURIComponent(no) + '/valorar', { method: 'POST' });
            const data = await res.json();
            if (!res.ok || data.success === false) throw new Error(data.error || 'No se pudo valorar');
            window.location.assign('/supervisar');
        } catch (e) {
            const error = $('detalle-error');
            error.textContent = e.message || String(e);
            error.hidden = false;
            boton.disabled = false;
        }
    }

    document.addEventListener('DOMContentLoaded', function () {
        initOrdenFasttabs();
        initFirmaCanvas();
        $('btn-guardar').addEventListener('click', function () { actualizar(false); });
        $('btn-finalizar').addEventListener('click', function () { actualizar(true); });
        $('btn-firmar').addEventListener('click', firmar);
        $('btn-valorar').addEventListener('click', valorar);
        const btnFoto = $('btn-adjunto-foto');
        const btnArchivo = $('btn-adjunto-archivo');
        const inputFoto = $('adjunto-input-foto');
        const inputArchivo = $('adjunto-input-archivo');
        if (btnFoto && inputFoto) {
            btnFoto.addEventListener('click', function () { inputFoto.click(); });
            inputFoto.addEventListener('change', onAdjuntoSeleccionado);
        }
        if (btnArchivo && inputArchivo) {
            btnArchivo.addEventListener('click', function () { inputArchivo.click(); });
            inputArchivo.addEventListener('change', onAdjuntoSeleccionado);
        }
        if (window.OrdenesAuth) window.OrdenesAuth.onReady(cargar);
    });
})();
