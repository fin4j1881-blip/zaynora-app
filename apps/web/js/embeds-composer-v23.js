/* ============================================================
   ZAYNORA v23: Rich Embed Renderer & Composer Modal,
   Ctrl+V Clipboard Multi-Image Paste & Upload Progress,
   and Sleek Quick Yes/No Delete Confirmation Modal
   ============================================================ */
window.ZaynoraEmbedsV23 = (() => {
    'use strict';
    const esc = (s) => M3UI.escapeHtml(s);

    /* ==================== 1. RICH EMBED RENDERER (v36 Markdown + Links + Internal Buttons) ==================== */
    function formatEmbedMarkdown(rawTxt, allowBlocks = true) {
        const src = String(rawTxt || '');
        if (!src) return '';
        const tokens = [];
        const hold = (html) => { const idx = tokens.push(html) - 1; return `\u0000TK${idx}\u0000`; };

        // 1) Fenced code blocks ```lang\n...```
        let s = src;
        if (allowBlocks) {
            s = s.replace(/```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g, (_, _lang, code) =>
                hold(`<pre class="se-pre"><code>${esc(code.replace(/\n$/, ''))}</code></pre>`));
        }
        // 2) Inline code `...` (handles adjacent `` `/a``/b` `` cleanly with distinct pills!)
        s = s.replace(/`([^`\n]+)`/g, (_, code) => hold(`<code class="se-code">${esc(code)}</code>`));
        // 3) Markdown links [Label](https://...)
        s = s.replace(/\[([^\]\n]{1,120})\]\((https?:\/\/[^\s)<>"]+)\)/g, (_, label, url) =>
            hold(`<a class="se-md-link" href="${esc(url)}" data-safe-href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`));

        // Escape remaining raw HTML safely
        s = esc(s);
        // 4) Inline text formatting: bold+italic, bold, italic, underline, strikethrough
        s = s.replace(/\*\*\*([^*\n]+)\*\*\*/g, '<strong><em>$1</em></strong>');
        s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
        s = s.replace(/__([^_\n]+)__/g, '<u>$1</u>');
        s = s.replace(/~~([^~\n]+)~~/g, '<s>$1</s>');
        s = s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
        // 5) Raw URLs not already tokenized
        s = s.replace(/(https?:\/\/[^\s<>"'`]+)/g, (u) =>
            `<a class="se-md-link" href="${u}" data-safe-href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);

        if (window.ZaynoraEmbeds?.highlightMentionsHtml) s = window.ZaynoraEmbeds.highlightMentionsHtml(s);
        if (window.ZaynoraEmojis?.renderInline) s = window.ZaynoraEmojis.renderInline(s);
        s = s.replace(/\n/g, '<br>');

        // Restore protected tokens (and add subtle spacing between back-to-back inline code pills)
        s = s.replace(/\u0000TK(\d+)\u0000/g, (_, i) => tokens[Number(i)] || '');
        s = s.replace(/<\/code><code class="se-code">/g, '</code> <code class="se-code">');
        return s;
    }

    function renderEmbedButtonsHtml(btns, msgCtx) {
        if (!Array.isArray(btns) || !btns.length) return '';
        const sender = esc(msgCtx?.sender || '');
        const commId = Number(msgCtx?.community_id || 0);
        const chId = Number(msgCtx?.channel_id || 0);
        const msgId = Number(msgCtx?.id || 0);
        return `<div class="se-buttons-row">${btns.slice(0, 6).map((b) => {
            const st = ['danger', 'secondary', 'success', 'link'].includes(b.style) ? b.style : 'primary';
            const em = b.emoji ? `<span class="bot-btn-em">${esc(b.emoji)}</span>` : '';
            if (b.url && /^https?:\/\//i.test(b.url)) {
                return `<a class="bot-comp-btn is-link is-embed-btn" href="${esc(b.url)}" data-safe-href="${esc(b.url)}" target="_blank" rel="noopener noreferrer">${em}<span>${esc(b.label || 'Bağlantı')}</span><span class="ms-icon" style="font-size:14px;">open_in_new</span></a>`;
            }
            const dis = b.disabled ? ' disabled' : '';
            const onclick = sender
                ? `ZaynoraSlash.clickButton('${sender}', ${commId}, ${chId}, ${msgId}, '${esc(b.custom_id || '')}')`
                : '';
            return `<button type="button" class="bot-comp-btn is-${st} is-embed-btn"${dis}${onclick ? ` onclick="${onclick}"` : ''}>${em}<span>${esc(b.label || 'Buton')}</span></button>`;
        }).join('')}</div>`;
    }

    function renderEmbedsHtml(rawJson, msgCtx = null) {
        if (!rawJson) return '';
        let list = [];
        try { list = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson; } catch (_) { return ''; }
        if (!Array.isArray(list) || !list.length) return '';
        return `<div class="zaynora-embeds-stack">${list.map((em) => {
            const col = /^#[0-9a-fA-F]{6}$/.test(em.color || '') ? em.color : '#7C9BFF';
            const fmt = (txt, blk = true) => formatEmbedMarkdown(txt, blk);
            const titleInner = fmt(em.title || '', false);
            const titleHtml = em.title
                ? (em.url ? `<a class="se-title" href="${esc(em.url)}" data-safe-href="${esc(em.url)}" target="_blank" rel="noopener noreferrer">${titleInner}</a>` : `<div class="se-title">${titleInner}</div>`)
                : '';
            const authorInner = `${em.author_icon ? `<img src="${esc(em.author_icon)}" alt="">` : ''}<span>${esc(em.author_name || '')}</span>`;
            const authorHtml = em.author_name
                ? (em.author_url ? `<a class="se-author" href="${esc(em.author_url)}" data-safe-href="${esc(em.author_url)}" target="_blank" rel="noopener noreferrer">${authorInner}</a>` : `<div class="se-author">${authorInner}</div>`)
                : '';
            const fieldsHtml = Array.isArray(em.fields) && em.fields.length
                ? `<div class="se-fields">${em.fields.map((f) => `
                    <div class="se-field ${f.inline ? 'is-inline' : ''}">
                        <div class="se-field-name">${fmt(f.name || '', false)}</div>
                        <div class="se-field-val">${fmt(f.value || '', true)}</div>
                    </div>`).join('')}</div>` : '';
            const btnsHtml = renderEmbedButtonsHtml(em.buttons || em.components, msgCtx);
            const tsText = em.timestamp ? (() => {
                const d = new Date(em.timestamp);
                return Number.isNaN(d.getTime()) ? em.timestamp : d.toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
            })() : '';
            const footerHtml = (em.footer || tsText)
                ? `<div class="se-footer">${em.footer_icon ? `<img class="se-footer-icon" src="${esc(em.footer_icon)}" alt="">` : ''}<span>${fmt(em.footer || '', false)}${em.footer && tsText ? ' · ' : ''}${esc(tsText)}</span></div>`
                : '';
            return `
                <div class="zaynora-embed-card" style="--em-col:${col};">
                    <div class="se-main">
                        <div class="se-body">
                            ${authorHtml}
                            ${titleHtml}
                            ${em.description ? `<div class="se-desc">${fmt(em.description, true)}</div>` : ''}
                            ${fieldsHtml}
                        </div>
                        ${em.thumbnail_url ? `<img class="se-thumb" src="${esc(em.thumbnail_url)}" alt="" loading="lazy">` : ''}
                    </div>
                    ${em.image_url ? `<img class="se-image" src="${esc(em.image_url)}" alt="" loading="lazy" data-safe-file="${esc(em.image_url)}" data-safe-name="Embed Görseli" data-safe-kind="image">` : ''}
                    ${btnsHtml}
                    ${footerHtml}
                </div>`;
        }).join('')}</div>`;
    }

    /* ==================== 2. EMBED COMPOSER MODAL ==================== */
    const emDraft = { title: '', description: '', color: '#7C9BFF', url: '', image_url: '', footer: '', fields: [] };

    function ensureModalHost(id, cls = '') {
        let m = document.getElementById(id);
        if (!m) {
            m = document.createElement('div');
            m.id = id;
            m.className = 'm3-modal-backdrop';
            m.onclick = (e) => { if (e.target === m) M3UI.closeModal(id); };
            m.innerHTML = `<div class="m3-modal-dialog ${cls}" id="${id}Dialog"></div>`;
            document.body.appendChild(m);
        }
        return m.querySelector(`#${id}Dialog`);
    }

    function openEmbedComposer() {
        emDraft.title = ''; emDraft.description = ''; emDraft.color = '#7C9BFF';
        emDraft.url = ''; emDraft.image_url = ''; emDraft.footer = ''; emDraft.fields = [];
        renderEmbedComposer();
        M3UI.openModal('embedComposerModal');
    }

    function syncEmbedDraftFromDom() {
        const g = (id) => document.getElementById(id)?.value || '';
        emDraft.title = g('emcTitle');
        emDraft.description = g('emcDesc');
        emDraft.color = g('emcColor') || '#7C9BFF';
        emDraft.url = g('emcUrl');
        emDraft.image_url = g('emcImg');
        emDraft.footer = g('emcFooter');
        emDraft.fields = emDraft.fields.map((f, i) => ({
            name: g(`emcFn${i}`),
            value: g(`emcFv${i}`),
            inline: Boolean(document.getElementById(`emcFi${i}`)?.checked)
        }));
    }

    function updateEmbedPreviewOnly() {
        syncEmbedDraftFromDom();
        const pv = document.getElementById('emcLivePreview');
        if (!pv) return;
        const clean = { ...emDraft, fields: emDraft.fields.filter((f) => f.name.trim() || f.value.trim()) };
        const hasAny = clean.title.trim() || clean.description.trim() || clean.image_url.trim() || clean.fields.length;
        pv.innerHTML = hasAny ? renderEmbedsHtml([clean]) : `<div class="emc-pv-empty">Önizleme için başlık veya açıklama yaz...</div>`;
    }

    function renderEmbedComposer() {
        const box = ensureModalHost('embedComposerModal', 'emc-dialog');
        box.innerHTML = `
            <div class="modal-header">
                <div><h2>Embed Mesaj Oluştur</h2><p>Başlık, renk şeridi, alanlar ve görselle zengin kart gönder.</p></div>
                <button type="button" class="m3-icon-btn" onclick="M3UI.closeModal('embedComposerModal')"><span class="ms-icon">close</span></button>
            </div>
            <div class="emc-grid">
                <div class="emc-form">
                    <div style="display:flex;gap:10px;align-items:flex-end;">
                        <label class="m3-field" style="flex:1;"><span>Başlık</span><input type="text" id="emcTitle" class="m3-input" maxlength="180" value="${esc(emDraft.title)}" placeholder="Örn: Haftalık Etkinlik Duyurusu" oninput="ZaynoraEmbedsV23.updateEmbedPreviewOnly()"></label>
                        <label class="m3-field" style="width:74px;"><span>Renk</span><input type="color" id="emcColor" value="${esc(emDraft.color)}" style="width:100%;height:40px;border:1px solid var(--md-outline-variant);border-radius:10px;background:transparent;cursor:pointer;" oninput="ZaynoraEmbedsV23.updateEmbedPreviewOnly()"></label>
                    </div>
                    <label class="m3-field"><span>Açıklama</span><textarea id="emcDesc" class="m3-textarea" rows="3" maxlength="2000" placeholder="Embed detaylarını buraya yaz..." oninput="ZaynoraEmbedsV23.updateEmbedPreviewOnly()">${esc(emDraft.description)}</textarea></label>
                    <div class="ep-form-grid">
                        <label class="m3-field"><span>Başlık Linki (Opsiyonel)</span><input type="url" id="emcUrl" class="m3-input" value="${esc(emDraft.url)}" placeholder="https://..." oninput="ZaynoraEmbedsV23.updateEmbedPreviewOnly()"></label>
                        <label class="m3-field"><span>Görsel URL (Opsiyonel)</span><input type="url" id="emcImg" class="m3-input" value="${esc(emDraft.image_url)}" placeholder="https://... veya /uploads/..." oninput="ZaynoraEmbedsV23.updateEmbedPreviewOnly()"></label>
                    </div>
                    <label class="m3-field"><span>Alt Bilgi (Footer)</span><input type="text" id="emcFooter" class="m3-input" maxlength="140" value="${esc(emDraft.footer)}" placeholder="ZAYNORA Duyuru" oninput="ZaynoraEmbedsV23.updateEmbedPreviewOnly()"></label>
                    <div style="display:flex;align-items:center;justify-content:space-between;margin-top:6px;">
                        <span style="font-size:12px;font-weight:700;color:var(--md-on-surface-variant);">ALANLAR (${emDraft.fields.length}/8)</span>
                        ${emDraft.fields.length < 8 ? `<button type="button" class="m3-btn m3-btn-tonal small" onclick="ZaynoraEmbedsV23.addEmbedField()"><span class="ms-icon">add</span><span>Alan Ekle</span></button>` : ''}
                    </div>
                    ${emDraft.fields.map((f, i) => `
                        <div class="emc-field-row">
                            <input type="text" id="emcFn${i}" class="m3-input" placeholder="Alan adı" value="${esc(f.name)}" oninput="ZaynoraEmbedsV23.updateEmbedPreviewOnly()">
                            <input type="text" id="emcFv${i}" class="m3-input" placeholder="Değer" value="${esc(f.value)}" oninput="ZaynoraEmbedsV23.updateEmbedPreviewOnly()">
                            <label class="emc-inline-chk"><input type="checkbox" id="emcFi${i}" ${f.inline ? 'checked' : ''} onchange="ZaynoraEmbedsV23.updateEmbedPreviewOnly()"><span>Yan</span></label>
                            <button type="button" class="m3-icon-btn xs" onclick="ZaynoraEmbedsV23.removeEmbedField(${i})"><span class="ms-icon">close</span></button>
                        </div>`).join('')}
                </div>
                <div class="emc-preview-col">
                    <div style="font-size:11px;font-weight:800;letter-spacing:.06em;color:var(--md-on-surface-variant);margin-bottom:8px;">CANLI ÖNİZLEME</div>
                    <div id="emcLivePreview"></div>
                </div>
            </div>
            <div class="form-error" id="emcErr"></div>
            <div class="modal-footer">
                <button type="button" class="m3-btn m3-btn-text" onclick="M3UI.closeModal('embedComposerModal')">Vazgeç</button>
                <button type="button" class="m3-btn m3-btn-filled" onclick="ZaynoraEmbedsV23.submitEmbedMessage()"><span class="ms-icon">send</span><span>Embed Gönder</span></button>
            </div>`;
        updateEmbedPreviewOnly();
    }

    function addEmbedField() { syncEmbedDraftFromDom(); emDraft.fields.push({ name: '', value: '', inline: true }); renderEmbedComposer(); }
    function removeEmbedField(i) { syncEmbedDraftFromDom(); emDraft.fields.splice(i, 1); renderEmbedComposer(); }

    async function submitEmbedMessage() {
        syncEmbedDraftFromDom();
        const comm = window.ZaynoraCommunities?.state?.activeDetail?.community;
        const chId = window.ZaynoraCommunities?.state?.activeTextChannelId;
        if (!comm || !chId) return;
        const clean = { ...emDraft, fields: emDraft.fields.filter((f) => f.name.trim() || f.value.trim()) };
        if (!clean.title.trim() && !clean.description.trim() && !clean.image_url.trim() && !clean.fields.length) {
            const el = document.getElementById('emcErr');
            if (el) el.textContent = 'En az bir başlık, açıklama, görsel veya alan girin.';
            return;
        }
        try {
            await window.App.api(`/api/communities/${encodeURIComponent(comm.public_id)}/channels/${chId}/messages`, {
                method: 'POST',
                body: JSON.stringify({ content: '', embed: clean })
            });
            M3UI.closeModal('embedComposerModal');
        } catch (err) {
            const el = document.getElementById('emcErr');
            if (el) el.textContent = err.message;
        }
    }

    /* ==================== 3. CTRL+V CLIPBOARD MULTI-IMAGE PASTE & QUEUE ==================== */
    const queues = { comm: [], dm: [] }; // [{ file, url, name }]
    const uploading = { comm: false, dm: false };
    const progress = { comm: '', dm: '' };

    function renderPasteTray(target) {
        const hostId = target === 'comm' ? 'commMultiPasteBar' : 'dmMultiPasteBar';
        let host = document.getElementById(hostId);
        const anchor = target === 'comm'
            ? document.querySelector('.comm-composer-wrap')
            : document.getElementById('dmComposer');
        if (!anchor) return;
        if (!host) {
            host = document.createElement('div');
            host.id = hostId;
            host.className = 'multi-paste-tray hidden';
            // Always place ABOVE the composer row as a clean full-width strip!
            if (anchor.parentNode) anchor.parentNode.insertBefore(host, anchor);
            else anchor.prepend(host);
        }
        const items = queues[target];
        if (!items.length && !uploading[target]) {
            host.classList.add('hidden');
            host.innerHTML = '';
            return;
        }
        host.classList.remove('hidden');
        host.innerHTML = `
            <div class="mpt-head">
                <span class="mpt-count"><span class="ms-icon" style="font-size:15px;">photo_library</span><span>Yüklenecek Görseller (${items.length}/4)</span></span>
                ${uploading[target]
                ? `<div class="mpt-progress"><span class="ms-icon mpt-spin">progress_activity</span><span>${esc(progress[target] || 'Yükleniyor...')}</span></div>`
                : `<button type="button" class="mpt-clear-btn" onclick="ZaynoraEmbedsV23.clearQueue('${target}')">Temizle</button>`}
            </div>
            <div class="mpt-thumbs">
                ${items.map((it, idx) => `
                    <div class="mpt-chip">
                        ${it.url ? `<img src="${esc(it.url)}" alt="">` : `<span class="ms-icon">attach_file</span>`}
                        <span class="mpt-name">${esc(it.name)}</span>
                        ${!uploading[target] ? `<button type="button" class="mpt-rm" onclick="ZaynoraEmbedsV23.removeQueuedFile('${target}',${idx})"><span class="ms-icon">close</span></button>` : ''}
                    </div>`).join('')}
            </div>`;
    }

    function addFiles(target, fileList) {
        if (target === 'comm') {
            const detail = window.ZaynoraCommunities?.state?.activeDetail;
            const chId = window.ZaynoraCommunities?.state?.activeTextChannelId || 0;
            if (detail && chId && window.ZaynoraCommRoles?.canAttachFilesInChannel && !window.ZaynoraCommRoles.canAttachFilesInChannel(detail, chId)) {
                return;
            }
        }
        const arr = Array.from(fileList || []).filter(Boolean);
        if (!arr.length) return;
        const maxQ = 4;
        let skipped = 0;
        arr.forEach((file) => {
            if (queues[target].length >= maxQ) { skipped++; return; }
            const url = file.type && file.type.startsWith('image/') ? URL.createObjectURL(file) : '';
            queues[target].push({ file, url, name: file.name || `gorsel_${Date.now()}.png` });
        });
        if (skipped > 0) {
            M3UI.showToast({ title: 'Yükleme Sınırı', body: `Aynı anda en fazla ${maxQ} görsel yükleyebilirsin.`, icon: 'info' });
        }
        renderPasteTray(target);
    }

    function removeQueuedFile(target, idx) {
        const it = queues[target][idx];
        if (it?.url) URL.revokeObjectURL(it.url);
        queues[target].splice(idx, 1);
        renderPasteTray(target);
    }

    function clearQueue(target) {
        queues[target].forEach((it) => { if (it.url) URL.revokeObjectURL(it.url); });
        queues[target] = [];
        renderPasteTray(target);
    }

    async function flushUploadAndSend(target, caption) {
        if (uploading[target] || !queues[target].length) return false;
        const list = queues[target].slice();
        uploading[target] = true;
        const total = list.length;
        const tok = localStorage.getItem('zaynora_token') || '';
        try {
            if (target === 'comm') {
                const comm = window.ZaynoraCommunities?.state?.activeDetail?.community;
                const chId = window.ZaynoraCommunities?.state?.activeTextChannelId;
                if (!comm || !chId) return false;
                for (let i = 0; i < total; i++) {
                    progress.comm = total > 1 ? `Yükleniyor... (${i + 1}/${total})` : 'Yükleniyor...';
                    renderPasteTray('comm');
                    const fd = new FormData();
                    fd.append('file', list[i].file);
                    const upRes = await fetch(`/api/communities/${encodeURIComponent(comm.public_id)}/upload?channel_id=${chId}`, {
                        method: 'POST', headers: tok ? { Authorization: `Bearer ${tok}` } : {}, body: fd
                    });
                    const att = await upRes.json().catch(() => ({}));
                    if (!upRes.ok) throw new Error(att.error || 'Dosya yüklenemedi.');
                    await window.App.api(`/api/communities/${encodeURIComponent(comm.public_id)}/channels/${chId}/messages`, {
                        method: 'POST',
                        body: JSON.stringify({
                            content: i === 0 ? caption : '',
                            attachment_url: att.url || '',
                            attachment_name: att.name || '',
                            attachment_size: att.size || 0,
                            attachment_type: att.type || ''
                        })
                    });
                }
            } else {
                const peer = window.ZaynoraRoomsDM?.state?.activeDMUser;
                if (!peer) return false;
                for (let i = 0; i < total; i++) {
                    progress.dm = total > 1 ? `Yükleniyor... (${i + 1}/${total})` : 'Yükleniyor...';
                    renderPasteTray('dm');
                    const fd = new FormData();
                    fd.append('file', list[i].file);
                    const upRes = await fetch('/api/dm/upload', {
                        method: 'POST', headers: tok ? { Authorization: `Bearer ${tok}` } : {}, body: fd
                    });
                    const att = await upRes.json().catch(() => ({}));
                    if (!upRes.ok) throw new Error(att.error || 'Dosya yüklenemedi.');
                    const msg = await window.App.api('/api/dm/send', {
                        method: 'POST',
                        body: JSON.stringify({
                            receiver: peer,
                            content: i === 0 ? caption : '',
                            attachment_url: att.url || '',
                            attachment_name: att.name || '',
                            attachment_size: att.size || 0,
                            attachment_type: att.type || ''
                        })
                    });
                    if (msg?.id && !window.ZaynoraRoomsDM.state.dmMessages.some((x) => x.id === msg.id)) {
                        window.ZaynoraRoomsDM.state.dmMessages.push(msg);
                    }
                }
                window.ZaynoraRoomsDM?.renderDMThread?.();
                window.ZaynoraRoomsDM?.refreshConversations?.();
            }
            clearQueue(target);
            return true;
        } catch (err) {
            M3UI.showToast({ title: 'Yükleme Hatası', body: err.message, icon: 'error' });
            return true;
        } finally {
            uploading[target] = false;
            progress[target] = '';
            renderPasteTray(target);
        }
    }

    document.addEventListener('paste', (e) => {
        const t = e.target;
        if (!t || (t.id !== 'commMsgInput' && t.id !== 'dmMessageInput')) return;
        const items = Array.from(e.clipboardData?.items || []);
        const imgs = [];
        items.forEach((it) => {
            if (it.kind === 'file' && it.type.startsWith('image/')) {
                const f = it.getAsFile();
                if (f) imgs.push(f);
            }
        });
        if (!imgs.length) return;
        e.preventDefault();
        addFiles(t.id === 'commMsgInput' ? 'comm' : 'dm', imgs);
    });

    /* ==================== 4. QUICK YES/NO DELETE CONFIRM MODAL ==================== */
    let pendingConfirmFn = null;
    function confirmQuickDelete({ title, body, confirmLabel = 'Evet, Sil', onConfirm }) {
        pendingConfirmFn = onConfirm;
        const box = ensureModalHost('quickConfirmModal', 'qcm-dialog');
        box.innerHTML = `
            <div class="modal-header">
                <div><h2 style="color:var(--md-dnd);">${esc(title || 'Silme Onayı')}</h2><p>${esc(body || 'Bu işlem geri alınamaz.')}</p></div>
                <button type="button" class="m3-icon-btn" onclick="M3UI.closeModal('quickConfirmModal')"><span class="ms-icon">close</span></button>
            </div>
            <div class="modal-footer">
                <button type="button" class="m3-btn m3-btn-tonal" onclick="M3UI.closeModal('quickConfirmModal')">Hayır</button>
                <button type="button" class="m3-btn m3-btn-filled" style="background:#ef4444;color:#fff;" onclick="ZaynoraEmbedsV23.runQuickConfirm()">${esc(confirmLabel)}</button>
            </div>`;
        M3UI.openModal('quickConfirmModal');
    }

    async function runQuickConfirm() {
        const fn = pendingConfirmFn;
        pendingConfirmFn = null;
        M3UI.closeModal('quickConfirmModal');
        if (typeof fn === 'function') await fn();
    }

    /* ==================== 5. SAFE EXTERNAL LINK & FILE WARNING MODAL ("Dikkat!") ==================== */
    let pendingSafeAction = null;

    function openSafeActionModal({ kind = 'link', url = '', name = '' } = {}) {
        const cleanUrl = String(url || '').trim();
        if (!cleanUrl) return;
        pendingSafeAction = { kind, url: cleanUrl, name: String(name || '').trim() };
        let hostLabel = '';
        try {
            const u = new URL(cleanUrl, window.location.origin);
            hostLabel = u.origin === window.location.origin ? 'ZAYNORA Dosya Sunucusu' : u.hostname;
        } catch (_) {
            hostLabel = 'Harici Adres';
        }
        const isFile = kind === 'file';
        const isImg = kind === 'image';
        const heading = isFile ? 'Dikkat! Dosya İndirme Uyarısı' : isImg ? 'Dikkat! Görsel Bağlantısı' : 'Dikkat! Harici Bağlantı';
        const subtitle = isFile
            ? 'Kullanıcılar tarafından paylaşılan dosyalar zararlı yazılım içerebilir. Yalnızca güvendiğin kişilerin dosyalarını indir veya aç.'
            : isImg
                ? 'Bu görseli yeni sekmede tam boyutta açmak üzeresin. Kaynağına güvendiğinden emin ol.'
                : 'ZAYNORA dışındaki bir web sitesine yönlendiriliyorsun. Şüpheli bağlantılara şifre veya kişisel bilgi girme.';
        const ctaLabel = isFile ? 'İndir / Aç' : isImg ? 'Yeni Sekmede Aç' : 'Bağlantıya Git';
        const ctaIcon = isFile ? 'download' : 'open_in_new';

        const box = ensureModalHost('safeActionModal', 'qcm-dialog safe-warn-dialog');
        box.innerHTML = `
            <div class="safe-warn-head">
                <div class="safe-warn-ico"><span class="ms-icon">warning</span></div>
                <div style="flex:1;min-width:0;">
                    <h2>${esc(heading)}</h2>
                    <p>${esc(subtitle)}</p>
                </div>
                <button type="button" class="m3-icon-btn" onclick="M3UI.closeModal('safeActionModal')"><span class="ms-icon">close</span></button>
            </div>
            <div class="safe-warn-box">
                <div class="safe-warn-meta">
                    <span class="ms-icon" style="font-size:15px;">${isFile ? 'description' : isImg ? 'image' : 'public'}</span>
                    <strong>${esc(name || hostLabel)}</strong>
                    ${name && hostLabel ? `<span class="safe-warn-host">${esc(hostLabel)}</span>` : ''}
                </div>
                <div class="safe-warn-url mono">${esc(cleanUrl)}</div>
            </div>
            <div class="modal-footer">
                <button type="button" class="m3-btn m3-btn-tonal" onclick="M3UI.closeModal('safeActionModal')">Vazgeç</button>
                <button type="button" class="m3-btn m3-btn-filled safe-warn-go" onclick="ZaynoraEmbedsV23.confirmSafeAction()">
                    <span class="ms-icon">${ctaIcon}</span><span>${esc(ctaLabel)}</span>
                </button>
            </div>`;
        M3UI.openModal('safeActionModal');
    }

    function confirmSafeAction() {
        const act = pendingSafeAction;
        pendingSafeAction = null;
        M3UI.closeModal('safeActionModal');
        if (!act?.url) return;
        if (act.kind === 'file') {
            const a = document.createElement('a');
            a.href = act.url;
            if (act.name) a.download = act.name;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            document.body.appendChild(a);
            a.click();
            a.remove();
            return;
        }
        window.open(act.url, '_blank', 'noopener,noreferrer');
    }

    if (!window._zaynoraSafeClickBound) {
        window._zaynoraSafeClickBound = true;
        document.addEventListener('click', (e) => {
            if (e.target.closest?.('.embed-dismiss-btn')) return;
            const fileEl = e.target.closest?.('[data-safe-file]');
            if (fileEl) {
                e.preventDefault();
                e.stopPropagation();
                const kind = fileEl.getAttribute('data-safe-kind') || 'file';
                const url = fileEl.getAttribute('data-safe-file') || fileEl.getAttribute('href') || '';
                const name = fileEl.getAttribute('data-safe-name') || '';
                if (kind === 'image' && window.ZaynoraReactionsV25?.openImageLightbox) {
                    window.ZaynoraReactionsV25.openImageLightbox(url, name || 'Görsel');
                    return;
                }
                openSafeActionModal({ kind, url, name });
                return;
            }
            const linkEl = e.target.closest?.('[data-safe-href]');
            if (linkEl) {
                e.preventDefault();
                e.stopPropagation();
                openSafeActionModal({
                    kind: 'link',
                    url: linkEl.getAttribute('data-safe-href') || linkEl.getAttribute('href') || '',
                    name: linkEl.getAttribute('data-safe-name') || ''
                });
            }
        });
    }

    return {
        renderEmbedsHtml,
        openEmbedComposer,
        updateEmbedPreviewOnly,
        addEmbedField,
        removeEmbedField,
        submitEmbedMessage,
        addFiles,
        removeQueuedFile,
        clearQueue,
        hasPendingImages: (target) => queues[target]?.length > 0 || uploading[target],
        flushUploadAndSend,
        confirmQuickDelete,
        runQuickConfirm,
        openSafeActionModal,
        confirmSafeAction
    };
})();
