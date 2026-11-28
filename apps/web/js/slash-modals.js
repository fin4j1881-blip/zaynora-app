/* ZAYNORA Bot Interactions v2: Global & Guild Slash Commands (9 Option Types + Choices), Buttons, Select Menus, Modals & Ephemeral Replies */
window.ZaynoraSlash = (() => {
    'use strict';
    const esc = (s) => M3UI.escapeHtml(s);
    const state = {
        commands: [],
        loadedFor: '',
        activeCmd: null,
        activeModal: null,
        popupItems: [],
        popupIdx: 0,
        _selectVals: {}
    };

    async function loadCommunityCommands(pubID, force = false) {
        if (!pubID) { state.commands = []; state.loadedFor = ''; return; }
        if (!force && state.loadedFor === pubID && state.commands.length) return;
        state.loadedFor = pubID;
        try {
            const res = await window.App.api(`/api/communities/${encodeURIComponent(pubID)}/commands`);
            state.commands = Array.isArray(res) ? res : [];
        } catch (_) { state.commands = []; }
    }

    function onCommandsUpdated(data) {
        const curPub = window.ZaynoraCommunities?.state?.activeDetail?.community?.public_id || '';
        if (curPub && (!data?.public_id || data.public_id === curPub)) {
            loadCommunityCommands(curPub, true);
        }
    }

    function closeSlashPopup() {
        document.getElementById('slashAutocompletePop')?.remove();
        state.popupItems = [];
        state.popupIdx = 0;
    }

    function highlightSlashItem() {
        const pop = document.getElementById('slashAutocompletePop');
        if (!pop) return;
        const btns = pop.querySelectorAll('.mac-item[data-sidx]');
        btns.forEach((b, i) => {
            const active = i === state.popupIdx;
            b.classList.toggle('active', active);
            if (active) b.scrollIntoView({ block: 'nearest' });
        });
    }

    function renderSlashPopup(inp, list) {
        state.popupItems = list;
        if (state.popupIdx >= list.length) state.popupIdx = 0;
        let pop = document.getElementById('slashAutocompletePop');
        if (!pop) {
            pop = document.createElement('div');
            pop.id = 'slashAutocompletePop';
            pop.className = 'mention-ac-pop slash-ac-pop';
            document.body.appendChild(pop);
        }
        const r = inp.getBoundingClientRect();
        const w = Math.min(Math.max(460, Math.round(r.width * 0.96)), Math.min(720, window.innerWidth - 24));
        const left = Math.max(12, Math.min(r.left, window.innerWidth - w - 12));
        pop.style.left = `${left}px`;
        pop.style.bottom = `${Math.max(12, window.innerHeight - r.top + 8)}px`;
        pop.style.width = `${w}px`;
        pop.innerHTML = `<div class="mac-head">BOT SLASH KOMUTLARI (${list.length}) · <span style="opacity:.75;">TAB: Doldur · ENTER: Çalıştır</span></div>` + list.map((c, idx) => {
            const bName = c.bot_display || c.bot_username || 'Bot';
            const bAv = c.bot_avatar
                ? `<div class="slash-bot-av"><img src="${esc(c.bot_avatar)}" alt="${esc(bName)}"></div>`
                : `<div class="slash-bot-av" style="background:${esc(c.bot_color || '#7C9BFF')};">${esc(bName[0].toUpperCase())}</div>`;
            const optsHint = (c.options || []).map((o) => `<span class="slash-opt-chip">${esc(o.name)}${o.required ? '*' : ''}</span>`).join('');
            const scopeTag = c.guild_id ? `<span class="slash-scope-tag">Sunucu</span>` : '';
            const statusDot = `<span class="slash-status-dot ${c.bot_online ? 'is-on' : ''}" title="${c.bot_online ? 'Çevrimiçi' : 'Çevrimdışı'}"></span>`;
            return `
            <button type="button" class="mac-item ${idx === state.popupIdx ? 'active' : ''}" data-sidx="${idx}" onmouseenter="ZaynoraSlash.setHoverIdx(${idx})" onmousedown="event.preventDefault();ZaynoraSlash.openCommandRunner(${c.id})">
                ${bAv}
                <div style="min-width:0;flex:1;text-align:left;">
                    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                        <span class="mono slash-cmd-name">/${esc(c.name)}</span>
                        ${optsHint}
                        ${scopeTag}
                        <span class="slash-cmd-bot" style="margin-left:auto;display:inline-flex;align-items:center;gap:4px;">${statusDot}${esc(bName)}</span>
                    </div>
                    <div class="slash-cmd-desc">${esc(c.description || 'Bot komutu')}</div>
                </div>
            </button>`;
        }).join('');
    }

    async function handleSlashInput(inp) {
        if (!inp || inp.id !== 'commMsgInput') return;
        const val = inp.value || '';
        if (!val.startsWith('/')) { closeSlashPopup(); return; }
        const curPub = window.ZaynoraCommunities?.state?.activeDetail?.community?.public_id || '';
        if (curPub && (state.loadedFor !== curPub || !state.commands.length)) {
            await loadCommunityCommands(curPub, true);
            if (!inp.value.startsWith('/')) return;
        }
        if (!state.commands.length) { closeSlashPopup(); return; }
        const q = val.slice(1).split(/\s+/)[0].toLowerCase();
        const list = state.commands
            .filter((c) => !q || c.name.toLowerCase().includes(q) || (c.description || '').toLowerCase().includes(q))
            .sort((a, b) => {
                const aExact = a.name.toLowerCase() === q ? 0 : (a.name.toLowerCase().startsWith(q) ? 1 : 2);
                const bExact = b.name.toLowerCase() === q ? 0 : (b.name.toLowerCase().startsWith(q) ? 1 : 2);
                return aExact - bExact;
            })
            .slice(0, 40);
        if (!list.length) { closeSlashPopup(); return; }
        state.popupIdx = 0;
        renderSlashPopup(inp, list);
    }

    function executeFromInput(cmd, inp) {
        if (!cmd) return;
        const raw = (inp?.value || '').trim();
        const rest = raw.replace(new RegExp(`^/${cmd.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`, 'i'), '').trim();
        closeSlashPopup();
        if (inp) inp.value = '';
        const opts = cmd.options || [];
        if (!opts.length) {
            invokeSlash(cmd, {});
            return;
        }
        // If user typed inline argument (e.g. "/play Duman") and command has 1 simple option (or only 1 required simple option)
        const reqOpts = opts.filter((o) => o.required);
        const firstOpt = opts[0];
        const isSimple = (o) => o && ['string', 'number', 'integer', 'url'].includes(o.type) && !(Array.isArray(o.choices) && o.choices.length);
        if (rest && isSimple(firstOpt) && (opts.length === 1 || (reqOpts.length <= 1 && (!reqOpts.length || reqOpts[0].name === firstOpt.name)))) {
            let parsed = rest;
            if (firstOpt.type === 'integer') parsed = parseInt(rest, 10);
            else if (firstOpt.type === 'number') parsed = Number(rest);
            if ((firstOpt.type !== 'integer' && firstOpt.type !== 'number') || !Number.isNaN(parsed)) {
                invokeSlash(cmd, { [firstOpt.name]: parsed });
                return;
            }
        }
        openCommandRunner(cmd.id, rest);
    }

    function handleKeydown(e, inp) {
        if (!document.getElementById('slashAutocompletePop') || !state.popupItems.length) return false;
        if (e.key === 'ArrowDown') {
            e.preventDefault(); e.stopImmediatePropagation();
            state.popupIdx = (state.popupIdx + 1) % state.popupItems.length;
            highlightSlashItem();
            return true;
        }
        if (e.key === 'ArrowUp') {
            e.preventDefault(); e.stopImmediatePropagation();
            state.popupIdx = (state.popupIdx - 1 + state.popupItems.length) % state.popupItems.length;
            highlightSlashItem();
            return true;
        }
        if (e.key === 'Escape') {
            e.preventDefault(); e.stopImmediatePropagation();
            closeSlashPopup();
            return true;
        }
        if (e.key === 'Tab') {
            e.preventDefault(); e.stopImmediatePropagation();
            const cmd = state.popupItems[state.popupIdx] || state.popupItems[0];
            if (cmd && inp) {
                const suffix = (cmd.options && cmd.options.length) ? ' ' : '';
                const next = `/${cmd.name}${suffix}`;
                if ((inp.value || '').trim().toLowerCase() === `/${cmd.name.toLowerCase()}` && cmd.options?.length) {
                    executeFromInput(cmd, inp);
                    return true;
                }
                inp.value = next;
                inp.focus();
                try { inp.setSelectionRange(next.length, next.length); } catch (_) {}
                renderSlashPopup(inp, [cmd]);
            }
            return true;
        }
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault(); e.stopImmediatePropagation();
            const cmd = state.popupItems[state.popupIdx] || state.popupItems[0];
            if (cmd) executeFromInput(cmd, inp);
            return true;
        }
        return false;
    }

    const TYPE_LABELS = {
        string: 'Metin', number: 'Sayı', integer: 'Tam Sayı', boolean: 'Evet/Hayır',
        user: 'Kullanıcı', channel: 'Kanal', role: 'Rol', url: 'Link', file: 'Dosya'
    };

    function openCommandRunner(cmdId, prefillFirst = '') {
        closeSlashPopup();
        const cmd = state.commands.find((c) => c.id === cmdId);
        if (!cmd) return;
        const inp = document.getElementById('commMsgInput');
        if (inp) inp.value = '';
        if (!cmd.options || !cmd.options.length) {
            invokeSlash(cmd, {});
            return;
        }
        state.activeCmd = cmd;
        state._selectVals = {};
        const dlg = document.getElementById('botDynamicDialog');
        if (!dlg) return;
        const detail = window.ZaynoraCommunities?.state?.activeDetail || {};
        const members = detail.members || [];
        const channels = detail.channels || [];
        const roles = (detail.roles || []).filter((r) => !r.is_everyone);

        const usesSelect = (o) => (Array.isArray(o.choices) && o.choices.length > 0) || ['user', 'channel', 'role', 'boolean'].includes(o.type);
        dlg.innerHTML = `
            <div class="modal-header">
                <div>
                    <h2 class="mono">/${esc(cmd.name)}</h2>
                    <p>${esc(cmd.description || 'Komut parametrelerini doldur.')} · <strong>${esc(cmd.bot_display || cmd.bot_username)}</strong></p>
                </div>
                <button type="button" class="m3-icon-btn" onclick="M3UI.closeModal('botDynamicModal')"><span class="ms-icon">close</span></button>
            </div>
            <div class="bot-modal-fields" id="slashRunnerFields">
                ${cmd.options.map((o, idx) => {
                    const req = o.required ? ' <span style="color:#f87171;">*</span>' : '';
                    const lbl = TYPE_LABELS[o.type] || o.type;
                    if (usesSelect(o)) {
                        return `<div class="m3-field"><span>${esc(o.name)} (${esc(lbl)})${req}</span><div id="slashSelMount_${esc(o.name)}"></div><small class="field-hint">${esc(o.description || '')}</small></div>`;
                    }
                    if (o.type === 'file') {
                        return `<label class="m3-field"><span>${esc(o.name)} (Dosya)${req}</span><input type="file" class="m3-input" data-opt-name="${esc(o.name)}" data-opt-type="file"><small class="field-hint">${esc(o.description || '')}</small></label>`;
                    }
                    const inpType = (o.type === 'number' || o.type === 'integer') ? 'number' : (o.type === 'url' ? 'url' : 'text');
                    const stepAttr = o.type === 'integer' ? ' step="1"' : ' step="any"';
                    const ph = o.type === 'url' ? 'https://...' : ((o.type === 'number' || o.type === 'integer') ? '0' : 'Metin yazın...');
                    const initVal = (idx === 0 && prefillFirst) ? esc(prefillFirst) : '';
                    return `<label class="m3-field"><span>${esc(o.name)} (${esc(lbl)})${req}</span><input type="${inpType}"${inpType === 'number' ? stepAttr : ''} class="m3-input" data-opt-name="${esc(o.name)}" data-opt-type="${esc(o.type)}" value="${initVal}" placeholder="${ph}" onkeydown="if(event.key==='Enter'){event.preventDefault();ZaynoraSlash.submitCommandRunner();}"><small class="field-hint">${esc(o.description || '')}</small></label>`;
                }).join('')}
            </div>
            <div class="form-error" id="botDynErr"></div>
            <div class="modal-footer">
                <button type="button" class="m3-btn m3-btn-text" onclick="M3UI.closeModal('botDynamicModal')">İptal</button>
                <button type="button" class="m3-btn m3-btn-filled" onclick="ZaynoraSlash.submitCommandRunner()">
                    <span class="ms-icon">send</span><span>Komutu Çalıştır</span>
                </button>
            </div>`;

        cmd.options.filter(usesSelect).forEach((o) => {
            const mount = document.getElementById(`slashSelMount_${o.name}`);
            if (!mount) return;
            let opts = [];
            if (Array.isArray(o.choices) && o.choices.length) {
                opts = o.choices.map((ch) => ({ value: String(ch.value), label: ch.name || String(ch.value) }));
            } else if (o.type === 'boolean') {
                opts = [{ value: 'true', label: 'Evet (true)' }, { value: 'false', label: 'Hayır (false)' }];
            } else if (o.type === 'user') {
                opts = members.map((m) => ({ value: m.username, label: `${m.nickname || m.display_name} (@${m.username})` }));
            } else if (o.type === 'channel') {
                opts = channels.map((ch) => ({ value: String(ch.id), label: `${ch.kind === 'voice' ? '🔊' : '#'} ${ch.name}` }));
            } else if (o.type === 'role') {
                opts = roles.map((rl) => ({ value: String(rl.id), label: rl.name }));
            }
            if (!o.required) opts.unshift({ value: '', label: '— Seçilmedi —' });
            state._selectVals[o.name] = opts[0]?.value ?? '';
            new M3UI.M3Select(mount, { value: state._selectVals[o.name], options: opts, onChange: (v) => { state._selectVals[o.name] = v; } });
        });
        M3UI.openModal('botDynamicModal');
        setTimeout(() => dlg.querySelector('#slashRunnerFields input:not([type="file"])')?.focus(), 40);
    }

    async function submitCommandRunner() {
        const cmd = state.activeCmd;
        if (!cmd) return;
        const errEl = document.getElementById('botDynErr');
        if (errEl) errEl.textContent = '';
        const values = {};
        const usesSelect = (o) => (Array.isArray(o.choices) && o.choices.length > 0) || ['user', 'channel', 'role', 'boolean'].includes(o.type);
        for (const o of (cmd.options || [])) {
            if (usesSelect(o)) {
                const raw = state._selectVals?.[o.name] ?? '';
                if (o.required && raw === '') { if (errEl) errEl.textContent = `${o.name} zorunlu.`; return; }
                if (raw !== '') {
                    if (o.type === 'boolean') values[o.name] = raw === 'true';
                    else if (o.type === 'channel' || o.type === 'role' || o.type === 'integer') values[o.name] = parseInt(raw, 10);
                    else if (o.type === 'number') values[o.name] = Number(raw);
                    else values[o.name] = raw;
                }
                continue;
            }
            const el = document.querySelector(`#slashRunnerFields [data-opt-name="${CSS.escape(o.name)}"]`);
            if (o.type === 'file') {
                const f = el?.files?.[0];
                if (o.required && !f) { if (errEl) errEl.textContent = `${o.name} dosyası zorunlu.`; return; }
                if (f) {
                    const fd = new FormData();
                    fd.append('file', f);
                    const headers = window.App.state.token ? { Authorization: `Bearer ${window.App.state.token}` } : {};
                    const r = await fetch('/api/dm/upload', { method: 'POST', credentials: 'same-origin', headers, body: fd });
                    const up = await r.json();
                    if (!r.ok) { if (errEl) errEl.textContent = up.error || 'Dosya yüklenemedi'; return; }
                    values[o.name] = up;
                }
                continue;
            }
            const v = (el?.value || '').trim();
            if (o.required && !v) { if (errEl) errEl.textContent = `${o.name} zorunlu.`; return; }
            if (v && o.type === 'url' && !/^https?:\/\//i.test(v)) { if (errEl) errEl.textContent = `${o.name} geçerli bir http(s) linki olmalıdır.`; return; }
            if (v && (o.type === 'number' || o.type === 'integer') && Number.isNaN(Number(v))) { if (errEl) errEl.textContent = `${o.name} sayı olmalıdır.`; return; }
            if (v !== '') values[o.name] = o.type === 'integer' ? parseInt(v, 10) : (o.type === 'number' ? Number(v) : v);
        }
        M3UI.closeModal('botDynamicModal');
        invokeSlash(cmd, values);
    }

    async function invokeSlash(cmd, options) {
        const detail = window.ZaynoraCommunities?.state?.activeDetail;
        const chId = window.ZaynoraCommunities?.state?.activeTextChannelId || 0;
        if (!detail || !chId) return;
        try {
            await window.App.api('/api/interactions/invoke', {
                method: 'POST',
                body: JSON.stringify({
                    type: 'SLASH_COMMAND',
                    bot_username: cmd.bot_username,
                    community_id: detail.community.id,
                    channel_id: chId,
                    command_name: cmd.name,
                    options
                })
            });
        } catch (_) { /* Silent: never spam offline/network toasts */ }
    }

    function renderComponentsHtml(m) {
        if (!m || !m.components_json) return '';
        let comps = [];
        try { comps = JSON.parse(m.components_json); } catch (_) { return ''; }
        if (!Array.isArray(comps) || !comps.length) return '';
        const btns = [];
        const selects = [];
        comps.slice(0, 12).forEach((c) => {
            const t = String(c?.type || 'button').toLowerCase();
            if (t === 'select' || t === 'select_menu' || t === 'string_select') selects.push(c);
            else btns.push(c);
        });
        const msgId = Number(m.id || 0);
        let html = '';
        if (btns.length) {
            html += `<div class="bot-components-row">${btns.slice(0, 8).map((c) => {
                const em = c.emoji ? `<span class="bot-btn-em">${esc(c.emoji)}</span>` : '';
                if (c.url && /^https?:\/\//i.test(c.url)) {
                    return `<a class="bot-comp-btn is-link" href="${esc(c.url)}" data-safe-href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${em}<span>${esc(c.label || 'Bağlantı')}</span><span class="ms-icon" style="font-size:14px;">open_in_new</span></a>`;
                }
                const st = ['danger', 'secondary', 'success'].includes(c.style) ? c.style : 'primary';
                const dis = c.disabled ? ' disabled' : '';
                return `<button type="button" class="bot-comp-btn is-${st}"${dis} onclick="ZaynoraSlash.clickButton('${esc(m.sender)}', ${m.community_id || 0}, ${m.channel_id || 0}, ${msgId}, '${esc(c.custom_id || '')}')">${em}<span>${esc(c.label || 'Buton')}</span></button>`;
            }).join('')}</div>`;
        }
        if (selects.length) {
            html += selects.slice(0, 4).map((sel, idx) => {
                const opts = Array.isArray(sel.options) ? sel.options.slice(0, 25) : [];
                if (!opts.length) return '';
                const ph = sel.placeholder || 'Bir seçenek seçin...';
                const uid = `botsel_${msgId}_${idx}`;
                return `
                    <div class="bot-select-wrap" id="${uid}">
                        <button type="button" class="bot-select-trigger" onclick="event.stopPropagation();ZaynoraSlash.toggleSelectMenu('${uid}')">
                            <span class="bot-select-val">${esc(ph)}</span>
                            <span class="ms-icon">expand_more</span>
                        </button>
                        <div class="bot-select-menu hidden">
                            ${opts.map((o) => `
                                <button type="button" class="bot-select-opt" onclick="event.stopPropagation();ZaynoraSlash.pickSelectOption('${uid}','${esc(m.sender)}',${m.community_id || 0},${m.channel_id || 0},${msgId},'${esc(sel.custom_id || '')}','${esc(o.value ?? o.label ?? '')}','${esc(o.label || o.value || '')}')">
                                    <span class="bot-select-opt-lbl">${esc(o.label || o.value || 'Seçenek')}</span>
                                    ${o.description ? `<span class="bot-select-opt-desc">${esc(o.description)}</span>` : ''}
                                </button>`).join('')}
                        </div>
                    </div>`;
            }).join('');
        }
        return html;
    }

    function toggleSelectMenu(uid) {
        const wrap = document.getElementById(uid);
        if (!wrap) return;
        const menu = wrap.querySelector('.bot-select-menu');
        const wasOpen = menu && !menu.classList.contains('hidden');
        document.querySelectorAll('.bot-select-menu').forEach((el) => el.classList.add('hidden'));
        document.querySelectorAll('.bot-select-wrap.is-open').forEach((el) => el.classList.remove('is-open'));
        if (!wasOpen && menu) { menu.classList.remove('hidden'); wrap.classList.add('is-open'); }
    }

    async function pickSelectOption(uid, botUsername, commID, chID, msgID, customID, value, label) {
        const wrap = document.getElementById(uid);
        if (wrap) {
            const valEl = wrap.querySelector('.bot-select-val');
            if (valEl) valEl.textContent = label || value;
            wrap.querySelector('.bot-select-menu')?.classList.add('hidden');
            wrap.classList.remove('is-open');
        }
        try {
            await window.App.api('/api/interactions/invoke', {
                method: 'POST',
                body: JSON.stringify({
                    type: 'SELECT_MENU',
                    bot_username: botUsername,
                    community_id: commID,
                    channel_id: chID,
                    message_id: msgID || 0,
                    custom_id: customID,
                    values: [value]
                })
            });
        } catch (_) { /* Silent: no intrusive error toast on component click */ }
    }

    if (!window._zaynoraBotSelCloseBound) {
        window._zaynoraBotSelCloseBound = true;
        document.addEventListener('pointerdown', (e) => {
            if (!e.target.closest?.('.bot-select-wrap')) {
                document.querySelectorAll('.bot-select-menu').forEach((el) => el.classList.add('hidden'));
                document.querySelectorAll('.bot-select-wrap.is-open').forEach((el) => el.classList.remove('is-open'));
            }
        });
    }

    async function clickButton(botUsername, commID, chID, msgID, customID) {
        try {
            await window.App.api('/api/interactions/invoke', {
                method: 'POST',
                body: JSON.stringify({
                    type: 'BUTTON',
                    bot_username: botUsername,
                    community_id: commID,
                    channel_id: chID,
                    message_id: msgID || 0,
                    custom_id: customID
                })
            });
        } catch (_) { /* Silent: no intrusive error toast on button click */ }
    }

    function handleEphemeralMessage(m) {
        if (!m || !window.ZaynoraCommunities) return;
        const cState = window.ZaynoraCommunities.state;
        if (!cState?.activeDetail || cState.activeDetail.community?.id !== m.community_id || cState.activeTextChannelId !== m.channel_id) return;
        const scroll = document.getElementById('commMessagesScroll');
        if (!scroll) return;
        const textHtml = m.content
            ? (window.ZaynoraCommExtras ? window.ZaynoraCommExtras.formatMessageTextWithEmojis(m.content, cState.activeDetail.emojis) : esc(m.content))
            : '';
        const embedsHtml = window.ZaynoraEmbedsV23?.renderMessageEmbeds?.(m) || '';
        const compsHtml = renderComponentsHtml(m);
        const avHtml = window.App.renderAvatar({
            username: m.sender, display_name: m.display_name, avatar_url: m.avatar_url, avatar_color: m.avatar_color
        }, 36);
        const el = document.createElement('div');
        el.className = 'comm-msg-row comm-msg-ephemeral';
        el.innerHTML = `
            <div class="comm-msg-av-slot">${avHtml}</div>
            <div class="comm-msg-body">
                <div class="comm-msg-head">
                    <strong>${esc(m.display_name || m.sender)}</strong>
                    <span class="bot-badge">BOT</span>
                    <span class="comm-msg-time">${esc(m.created_at || '')}</span>
                </div>
                ${textHtml ? `<div class="comm-msg-text">${textHtml}</div>` : ''}
                ${embedsHtml}
                ${compsHtml}
                <div class="comm-ephemeral-foot">
                    <span class="ms-icon" style="font-size:14px;">visibility_off</span>
                    <span>Yalnızca sen görebilirsin</span>
                    <button type="button" onclick="this.closest('.comm-msg-ephemeral').remove()">Mesajı kapat</button>
                </div>
            </div>`;
        scroll.appendChild(el);
        scroll.scrollTop = scroll.scrollHeight;
    }

    function handleBotModalEvent(data) {
        if (!data || !data.modal) return;
        let mod = data.modal;
        if (typeof mod === 'string') { try { mod = JSON.parse(mod); } catch (_) { return; } }
        const fields = Array.isArray(mod.fields) ? mod.fields.slice(0, 6) : [];
        state.activeModal = { ...data, modal: mod, fields };
        const dlg = document.getElementById('botDynamicDialog');
        if (!dlg) return;
        dlg.innerHTML = `
            <div class="modal-header">
                <div>
                    <h2>${esc(mod.title || 'Bot Formu')}</h2>
                    <p>${esc(data.bot_display || data.bot_username)} tarafından istendi.</p>
                </div>
                <button type="button" class="m3-icon-btn" onclick="M3UI.closeModal('botDynamicModal')"><span class="ms-icon">close</span></button>
            </div>
            <div class="bot-modal-fields" id="botModalInputs">
                ${fields.map((f) => {
                    const req = f.required ? ' <span style="color:#f87171;">*</span>' : '';
                    const maxL = f.max_length || 400;
                    if (f.style === 'paragraph') {
                        return `<label class="m3-field"><span>${esc(f.label || f.id)}${req}</span><textarea class="m3-textarea" rows="3" maxlength="${maxL}" data-fid="${esc(f.id)}" placeholder="${esc(f.placeholder || '')}"></textarea></label>`;
                    }
                    return `<label class="m3-field"><span>${esc(f.label || f.id)}${req}</span><input type="text" class="m3-input" maxlength="${maxL}" data-fid="${esc(f.id)}" placeholder="${esc(f.placeholder || '')}"></label>`;
                }).join('')}
            </div>
            <div class="form-error" id="botDynErr"></div>
            <div class="modal-footer">
                <button type="button" class="m3-btn m3-btn-text" onclick="M3UI.closeModal('botDynamicModal')">İptal</button>
                <button type="button" class="m3-btn m3-btn-filled" onclick="ZaynoraSlash.submitBotModal()">Gönder</button>
            </div>`;
        M3UI.openModal('botDynamicModal');
    }

    async function submitBotModal() {
        const ctx = state.activeModal;
        if (!ctx) return;
        const errEl = document.getElementById('botDynErr');
        if (errEl) errEl.textContent = '';
        const values = {};
        for (const f of ctx.fields) {
            const el = document.querySelector(`#botModalInputs [data-fid="${CSS.escape(f.id)}"]`);
            const v = (el?.value || '').trim();
            if (f.required && !v) { if (errEl) errEl.textContent = `"${f.label || f.id}" alanı zorunludur.`; return; }
            values[f.id] = v;
        }
        M3UI.closeModal('botDynamicModal');
        try {
            await window.App.api('/api/interactions/invoke', {
                method: 'POST',
                body: JSON.stringify({
                    type: 'MODAL_SUBMIT',
                    bot_username: ctx.bot_username,
                    community_id: ctx.community_id,
                    channel_id: ctx.channel_id,
                    custom_id: ctx.modal.custom_id || '',
                    values
                })
            });
        } catch (_) { /* Silent */ }
    }

    document.addEventListener('input', (e) => {
        if (e.target && e.target.id === 'commMsgInput') handleSlashInput(e.target);
    });
    document.addEventListener('keydown', (e) => {
        if (e.target && e.target.id === 'commMsgInput') handleKeydown(e, e.target);
    }, true);
    document.addEventListener('pointerdown', (e) => {
        const pop = document.getElementById('slashAutocompletePop');
        if (pop && !pop.contains(e.target) && e.target?.id !== 'commMsgInput' && !e.target?.closest?.('[data-for="commMsgInput"]')) closeSlashPopup();
    });

    return {
        loadCommunityCommands,
        onCommandsUpdated,
        openCommandRunner,
        submitCommandRunner,
        handleKeydown,
        setHoverIdx: (idx) => { state.popupIdx = idx; highlightSlashItem(); },
        renderComponentsHtml,
        toggleSelectMenu,
        pickSelectOption,
        clickButton,
        handleEphemeralMessage,
        handleBotModalEvent,
        submitBotModal
    };
})();
