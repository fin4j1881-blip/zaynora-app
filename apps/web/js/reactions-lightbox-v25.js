/* ============================================================
   ZAYNORA v25:
   - Discord-Style Message Reactions (PermAddReactions),
     Interactive Hover Tooltip -> Clickable Reactions Modal
     (Sorted Newest-to-Oldest Reactors)
   - Zoomable / Pannable Image Lightbox Modal for Uploaded Images
   ============================================================ */
window.ZaynoraReactionsV25 = (() => {
    'use strict';
    const esc = (s) => M3UI.escapeHtml(s);
    const QUICK_EMOJIS = ['👍', '❤️', '😂', '🔥', '🎉', '😮', '😢', '👀'];
    const ALL_EMOJIS = [
        '👍', '👎', '❤️', '🔥', '😂', '🤣', '😍', '🥰', '😎', '🤩', '🥳', '🎉',
        '👏', '🙌', '🙏', '💯', '✨', '⚡', '💎', '👑', '🎵', '🎧', '🎤', '🎸',
        '😮', '😢', '😭', '😡', '🤯', '🤔', '👀', '🫡', '🤝', '🫶', '💀', '🤡',
        '🚀', '🌟', '✅', '❌', '⚠️', '📌', '💬', '🎮', '🏆', '☕', '🍕', '🌙'
    ];

    let tipHideTimer = 0;
    let tipCtx = null; // { msgId, emoji }

    function canReactInActiveChannel(detail) {
        const d = detail || window.ZaynoraCommunities?.state?.activeDetail;
        const me = window.App?.state?.me?.username;
        if (!d || !me) return false;
        if (d.community?.owner_username === me) return true;
        const chId = window.ZaynoraCommunities?.state?.activeTextChannelId || 0;
        if (window.ZaynoraCommRoles?.canAddReactionsInChannel) {
            return window.ZaynoraCommRoles.canAddReactionsInChannel(d, chId);
        }
        return true;
    }

    function renderEmojiTokenHtml(emoji, detail) {
        const raw = String(emoji || '');
        if (raw.startsWith('custom:')) {
            const parts = raw.split(':');
            const name = parts[1] || 'emoji';
            const url = parts.slice(2).join(':');
            if (url && (url.startsWith('/uploads/') || url.startsWith('https://'))) {
                return `<img class="react-custom-img" src="${esc(url)}" alt=":${esc(name)}:" title=":${esc(name)}:">`;
            }
            return `:${esc(name)}:`;
        }
        const m = /^:([a-z0-9_]{2,24}):$/i.exec(raw);
        if (m) {
            const found = (detail?.emojis || []).find((e) => e.name.toLowerCase() === m[1].toLowerCase())
                || (window.ZaynoraCommExtras?.state?.myEmojis || []).find((e) => e.name.toLowerCase() === m[1].toLowerCase());
            if (found?.image_url) {
                return `<img class="react-custom-img" src="${esc(found.image_url)}" alt="${esc(raw)}" title="${esc(raw)}">`;
            }
        }
        return `<span class="react-uni">${esc(raw)}</span>`;
    }

    function emojiDisplayLabel(emoji) {
        const raw = String(emoji || '');
        if (raw.startsWith('custom:')) return `:${raw.split(':')[1] || 'emoji'}:`;
        return raw;
    }

    function renderActionBtnHtml(m, detail) {
        if (!m || m.is_system || !canReactInActiveChannel(detail)) return '';
        return `<button type="button" class="msg-react-btn" onclick="event.stopPropagation();ZaynoraReactionsV25.openQuickPicker(event, ${m.id})" title="Tepki Ekle"><span class="ms-icon" style="font-size:16px;">add_reaction</span></button>`;
    }

    function renderReactionsHtml(m, detail) {
        const list = Array.isArray(m?.reactions) ? m.reactions : [];
        if (!list.length) return `<div class="comm-reactions-bar is-empty" data-react-bar="${m.id}"></div>`;
        const me = (window.App?.state?.me?.username || '').toLowerCase();
        const canAdd = canReactInActiveChannel(detail);
        return `
            <div class="comm-reactions-bar" data-react-bar="${m.id}">
                ${list.map((r) => {
                    const reacted = (r.users || []).some((u) => (u.username || '').toLowerCase() === me);
                    return `
                        <button type="button"
                                class="comm-react-pill ${reacted ? 'is-me' : ''}"
                                data-react-msg="${m.id}"
                                data-react-emoji="${esc(r.emoji)}"
                                onclick="event.stopPropagation();ZaynoraReactionsV25.toggleReaction(${m.id}, this.getAttribute('data-react-emoji'))"
                                oncontextmenu="event.preventDefault();event.stopPropagation();ZaynoraReactionsV25.openReactionsModal(${m.id}, this.getAttribute('data-react-emoji'))">
                            ${renderEmojiTokenHtml(r.emoji, detail)}
                            <span class="react-cnt">${r.count || (r.users || []).length}</span>
                        </button>`;
                }).join('')}
                ${canAdd ? `<button type="button" class="comm-react-add-pill" onclick="event.stopPropagation();ZaynoraReactionsV25.openQuickPicker(event, ${m.id})" title="Tepki Ekle"><span class="ms-icon">add_reaction</span></button>` : ''}
            </div>`;
    }

    async function toggleReaction(msgId, emoji) {
        const pub = window.ZaynoraCommunities?.state?.activeDetail?.community?.public_id;
        if (!pub || !msgId || !emoji) return;
        if (!window.App?.state?.me) { window.App?.openAuthModal?.('login'); return; }
        closeQuickPicker();
        try {
            const res = await window.App.api(`/api/communities/${encodeURIComponent(pub)}/messages/${msgId}/reactions`, {
                method: 'POST',
                body: JSON.stringify({ emoji })
            });
            if (res && Array.isArray(res.reactions)) onSSEReactions(res);
        } catch (err) {
            M3UI.showToast({ title: 'Tepki eklenemedi', body: err.message, icon: 'error' });
        }
    }

    function onSSEReactions(data) {
        if (!data || !data.message_id) return;
        const cState = window.ZaynoraCommunities?.state;
        const target = (cState?.messages || []).find((m) => m.id === data.message_id);
        if (target) target.reactions = Array.isArray(data.reactions) ? data.reactions : [];
        const bar = document.querySelector(`[data-react-bar="${data.message_id}"]`);
        if (bar && target) {
            const wrap = document.createElement('div');
            wrap.innerHTML = renderReactionsHtml(target, cState.activeDetail);
            if (wrap.firstElementChild) bar.replaceWith(wrap.firstElementChild);
        }
    }

    /* ==================== QUICK REACTION PICKER ==================== */
    function closeQuickPicker() {
        document.getElementById('commReactionPickerPop')?.remove();
    }

    function openQuickPicker(ev, msgId) {
        const existing = document.getElementById('commReactionPickerPop');
        if (existing && Number(existing.dataset.msgId) === msgId) { existing.remove(); return; }
        closeQuickPicker();
        const detail = window.ZaynoraCommunities?.state?.activeDetail;
        const srvEmojis = detail?.emojis || [];
        const pop = document.createElement('div');
        pop.id = 'commReactionPickerPop';
        pop.className = 'react-picker-pop';
        pop.dataset.msgId = String(msgId);
        pop.innerHTML = `
            <div class="rpp-quick">
                ${QUICK_EMOJIS.map((em) => `<button type="button" class="rpp-btn" onclick="ZaynoraReactionsV25.toggleReaction(${msgId}, '${esc(em)}')">${em}</button>`).join('')}
            </div>
            ${srvEmojis.length ? `
                <div class="rpp-sec">SUNUCU EMOJİLERİ</div>
                <div class="rpp-grid">
                    ${srvEmojis.map((e) => {
                        const tok = `custom:${e.name}:${e.image_url}`;
                        return `<button type="button" class="rpp-btn" title=":${esc(e.name)}:" onclick="ZaynoraReactionsV25.toggleReaction(${msgId}, '${esc(tok)}')"><img src="${esc(e.image_url)}" alt=":${esc(e.name)}:"></button>`;
                    }).join('')}
                </div>` : ''}
            <div class="rpp-sec">STANDART EMOJİLER</div>
            <div class="rpp-grid">
                ${ALL_EMOJIS.map((em) => `<button type="button" class="rpp-btn" onclick="ZaynoraReactionsV25.toggleReaction(${msgId}, '${esc(em)}')">${em}</button>`).join('')}
            </div>`;
        document.body.appendChild(pop);
        const btn = ev?.currentTarget || ev?.target;
        const r = btn?.getBoundingClientRect?.() || { left: window.innerWidth / 2, top: window.innerHeight / 2, bottom: window.innerHeight / 2 };
        const pw = 304, ph = Math.min(340, pop.offsetHeight || 280);
        const left = Math.max(10, Math.min(window.innerWidth - pw - 10, r.left - pw + 40));
        const top = r.top > ph + 14 ? r.top - ph - 8 : Math.min(window.innerHeight - ph - 10, r.bottom + 8);
        pop.style.left = `${Math.round(left)}px`;
        pop.style.top = `${Math.round(top)}px`;
    }

    /* ==================== INTERACTIVE HOVER TOOLTIP -> CLICKABLE MODAL ==================== */
    function ensureTooltip() {
        let tip = document.getElementById('zaynoraReactTooltip');
        if (!tip) {
            tip = document.createElement('div');
            tip.id = 'zaynoraReactTooltip';
            tip.className = 'react-hover-tooltip';
            tip.addEventListener('pointerenter', () => clearTimeout(tipHideTimer));
            tip.addEventListener('pointerleave', () => scheduleHideTooltip());
            tip.addEventListener('click', (e) => {
                e.stopPropagation();
                if (tipCtx) openReactionsModal(tipCtx.msgId, tipCtx.emoji);
                hideTooltipNow();
            });
            document.body.appendChild(tip);
        }
        return tip;
    }

    function hideTooltipNow() {
        clearTimeout(tipHideTimer);
        document.getElementById('zaynoraReactTooltip')?.classList.remove('is-visible');
    }

    function scheduleHideTooltip() {
        clearTimeout(tipHideTimer);
        tipHideTimer = setTimeout(hideTooltipNow, 180);
    }

    function showReactionTooltip(pill) {
        clearTimeout(tipHideTimer);
        const msgId = Number(pill.getAttribute('data-react-msg') || 0);
        const emoji = pill.getAttribute('data-react-emoji') || '';
        const detail = window.ZaynoraCommunities?.state?.activeDetail;
        const msg = (window.ZaynoraCommunities?.state?.messages || []).find((m) => m.id === msgId);
        const rec = (msg?.reactions || []).find((x) => x.emoji === emoji);
        if (!rec) return;
        tipCtx = { msgId, emoji };
        const users = rec.users || [];
        const names = users.slice(0, 3).map((u) => u.display_name || u.username);
        const extra = Math.max(0, (rec.count || users.length) - names.length);
        const who = names.length
            ? `${names.join(', ')}${extra > 0 ? ` ve ${extra} kişi daha` : ''}`
            : `${rec.count || 0} kişi`;
        const tip = ensureTooltip();
        tip.innerHTML = `
            <div class="rht-row">
                <span class="rht-emoji">${renderEmojiTokenHtml(emoji, detail)}</span>
                <div class="rht-copy">
                    <div><strong>${esc(who)}</strong> ${esc(emojiDisplayLabel(emoji))} tepkisi verdi</div>
                    <div class="rht-cta">Kimlerin bastığını görmek için tıkla</div>
                </div>
            </div>`;
        tip.classList.add('is-visible');
        const pr = pill.getBoundingClientRect();
        const tr = tip.getBoundingClientRect();
        const left = Math.max(8, Math.min(window.innerWidth - tr.width - 8, pr.left + pr.width / 2 - tr.width / 2));
        const top = pr.top > tr.height + 12 ? pr.top - tr.height - 8 : Math.min(window.innerHeight - tr.height - 8, pr.bottom + 8);
        tip.style.left = `${Math.round(left)}px`;
        tip.style.top = `${Math.round(top)}px`;
    }

    /* ==================== DISCORD-STYLE REACTIONS DETAIL MODAL ==================== */
    let modalState = { msgId: 0, reactions: [], activeEmoji: '' };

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

    async function openReactionsModal(msgId, initialEmoji = '') {
        hideTooltipNow();
        const pub = window.ZaynoraCommunities?.state?.activeDetail?.community?.public_id;
        if (!pub || !msgId) return;
        const msg = (window.ZaynoraCommunities?.state?.messages || []).find((m) => m.id === msgId);
        modalState = { msgId, reactions: msg?.reactions || [], activeEmoji: initialEmoji };
        renderReactionsModal();
        M3UI.openModal('reactionsDetailModal');
        try {
            const res = await window.App.api(`/api/communities/${encodeURIComponent(pub)}/messages/${msgId}/reactions`);
            if (modalState.msgId !== msgId) return;
            modalState.reactions = Array.isArray(res?.reactions) ? res.reactions : [];
            if (!modalState.reactions.some((x) => x.emoji === modalState.activeEmoji)) {
                modalState.activeEmoji = modalState.reactions[0]?.emoji || '';
            }
            renderReactionsModal();
        } catch (_) {}
    }

    function selectModalEmoji(emoji) {
        modalState.activeEmoji = emoji;
        renderReactionsModal();
    }

    function renderReactionsModal() {
        const box = ensureModalHost('reactionsDetailModal', 'react-modal-dialog');
        const detail = window.ZaynoraCommunities?.state?.activeDetail;
        const list = modalState.reactions || [];
        if (!modalState.activeEmoji && list.length) modalState.activeEmoji = list[0].emoji;
        const active = list.find((x) => x.emoji === modalState.activeEmoji) || list[0] || null;
        const users = active?.users || []; // Already sorted newest -> oldest from backend!
        box.innerHTML = `
            <div class="modal-header" style="margin-bottom:12px;">
                <div><h2>Tepkiler</h2><p>En son tepki verenden eskiye doğru sıralanır.</p></div>
                <button type="button" class="m3-icon-btn" onclick="M3UI.closeModal('reactionsDetailModal')"><span class="ms-icon">close</span></button>
            </div>
            ${list.length ? `
                <div class="rm-layout">
                    <aside class="rm-sidebar">
                        ${list.map((r) => `
                            <button type="button" class="rm-emoji-tab ${r.emoji === active?.emoji ? 'active' : ''}" data-rm-emoji="${esc(r.emoji)}" onclick="ZaynoraReactionsV25.selectModalEmoji(this.getAttribute('data-rm-emoji'))">
                                ${renderEmojiTokenHtml(r.emoji, detail)}
                                <span class="rm-cnt">${r.count || (r.users || []).length}</span>
                            </button>`).join('')}
                    </aside>
                    <div class="rm-users">
                        ${users.length ? users.map((u) => {
                            const full = window.App.enrichAvatarUser(u);
                            const styled = window.ZaynoraUX ? window.ZaynoraUX.renderStyledName(full, u.display_name || u.username) : esc(u.display_name || u.username);
                            return `
                                <div class="rm-user-row" onclick="M3UI.closeModal('reactionsDetailModal');App.openProfileModal('${esc(u.username)}')">
                                    ${window.App.renderAvatar(full, 36)}
                                    <div class="rm-user-copy">
                                        <div class="rm-user-disp">${styled}</div>
                                        <div class="rm-user-sub">@${esc(u.username)} · ${esc(u.reacted_at || '')}</div>
                                    </div>
                                </div>`;
                        }).join('') : `<div class="empty-state" style="padding:28px;"><p>Bu tepkiyi veren kimse kalmadı.</p></div>`}
                    </div>
                </div>` : `<div class="empty-state" style="padding:28px;"><p>Bu mesajda henüz tepki yok.</p></div>`}`;
        window.App?.activateAvatarDecorations?.(box);
    }

    /* ==================== ZOOMABLE IMAGE LIGHTBOX MODAL ==================== */
    const lb = { url: '', name: '', scale: 1, x: 0, y: 0, dragging: false, lx: 0, ly: 0 };

    function applyLightboxTransform() {
        const img = document.getElementById('snLbImg');
        const pct = document.getElementById('snLbPct');
        if (img) {
            img.style.transform = `translate(${lb.x}px, ${lb.y}px) scale(${lb.scale})`;
            img.style.cursor = lb.scale > 1.01 ? (lb.dragging ? 'grabbing' : 'grab') : 'zoom-in';
        }
        if (pct) pct.textContent = `${Math.round(lb.scale * 100)}%`;
    }

    function setLightboxZoom(next) {
        lb.scale = Math.max(0.5, Math.min(5, Number(next) || 1));
        if (lb.scale <= 1.01) { lb.x = 0; lb.y = 0; }
        applyLightboxTransform();
    }

    function openImageLightbox(url, name = 'Görsel') {
        const clean = String(url || '').trim();
        if (!clean) return;
        lb.url = clean; lb.name = name || 'Görsel'; lb.scale = 1; lb.x = 0; lb.y = 0; lb.dragging = false;
        let m = document.getElementById('imageLightboxModal');
        if (!m) {
            m = document.createElement('div');
            m.id = 'imageLightboxModal';
            m.className = 'm3-modal-backdrop sn-lb-backdrop';
            m.onclick = (e) => { if (e.target === m || e.target.id === 'snLbStage') M3UI.closeModal('imageLightboxModal'); };
            document.body.appendChild(m);
        }
        m.innerHTML = `
            <div class="sn-lb-shell">
                <div class="sn-lb-topbar">
                    <div class="sn-lb-title" title="${esc(lb.name)}">${esc(lb.name)}</div>
                    <div class="sn-lb-tools">
                        <button type="button" class="m3-icon-btn" title="Uzaklaştır" onclick="ZaynoraReactionsV25.stepLightboxZoom(-0.3)"><span class="ms-icon">zoom_out</span></button>
                        <span class="sn-lb-pct mono" id="snLbPct">100%</span>
                        <button type="button" class="m3-icon-btn" title="Yakınlaştır" onclick="ZaynoraReactionsV25.stepLightboxZoom(0.3)"><span class="ms-icon">zoom_in</span></button>
                        <button type="button" class="m3-icon-btn" title="Sıfırla" onclick="ZaynoraReactionsV25.resetLightboxZoom()"><span class="ms-icon">fit_screen</span></button>
                        <button type="button" class="m3-icon-btn" title="İndir / Orijinali Aç" onclick="ZaynoraEmbedsV23.openSafeActionModal({kind:'file',url:ZaynoraReactionsV25.getLightboxUrl(),name:ZaynoraReactionsV25.getLightboxName()})"><span class="ms-icon">download</span></button>
                        <button type="button" class="m3-icon-btn" title="Kapat" onclick="M3UI.closeModal('imageLightboxModal')"><span class="ms-icon">close</span></button>
                    </div>
                </div>
                <div class="sn-lb-stage" id="snLbStage">
                    <img id="snLbImg" src="${esc(clean)}" alt="${esc(lb.name)}" draggable="false">
                </div>
            </div>`;
        const stage = m.querySelector('#snLbStage');
        const img = m.querySelector('#snLbImg');
        stage.addEventListener('wheel', (e) => {
            e.preventDefault();
            setLightboxZoom(lb.scale + (e.deltaY < 0 ? 0.22 : -0.22));
        }, { passive: false });
        img.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            setLightboxZoom(lb.scale > 1.2 ? 1 : 2.2);
        });
        img.addEventListener('pointerdown', (e) => {
            if (lb.scale <= 1.01) return;
            e.preventDefault();
            lb.dragging = true; lb.lx = e.clientX; lb.ly = e.clientY;
            img.setPointerCapture?.(e.pointerId);
            applyLightboxTransform();
        });
        img.addEventListener('pointermove', (e) => {
            if (!lb.dragging) return;
            lb.x += e.clientX - lb.lx;
            lb.y += e.clientY - lb.ly;
            lb.lx = e.clientX; lb.ly = e.clientY;
            applyLightboxTransform();
        });
        const stopDrag = () => { if (lb.dragging) { lb.dragging = false; applyLightboxTransform(); } };
        img.addEventListener('pointerup', stopDrag);
        img.addEventListener('pointercancel', stopDrag);
        M3UI.openModal('imageLightboxModal');
        applyLightboxTransform();
    }

    if (!window._zaynoraReactionsV25Bound) {
        window._zaynoraReactionsV25Bound = true;
        document.addEventListener('pointerover', (e) => {
            const pill = e.target.closest?.('.comm-react-pill[data-react-msg]');
            if (pill) showReactionTooltip(pill);
        });
        document.addEventListener('pointerout', (e) => {
            const pill = e.target.closest?.('.comm-react-pill[data-react-msg]');
            if (pill && !pill.contains(e.relatedTarget)) scheduleHideTooltip();
        });
        document.addEventListener('pointerdown', (e) => {
            const pop = document.getElementById('commReactionPickerPop');
            if (pop && !pop.contains(e.target) && !e.target.closest?.('.msg-react-btn') && !e.target.closest?.('.comm-react-add-pill')) {
                pop.remove();
            }
        });
        document.addEventListener('scroll', () => hideTooltipNow(), true);
    }

    return {
        renderActionBtnHtml,
        renderReactionsHtml,
        toggleReaction,
        onSSEReactions,
        openQuickPicker,
        openReactionsModal,
        selectModalEmoji,
        openImageLightbox,
        stepLightboxZoom: (d) => setLightboxZoom(lb.scale + d),
        resetLightboxZoom: () => { lb.x = 0; lb.y = 0; setLightboxZoom(1); },
        getLightboxUrl: () => lb.url,
        getLightboxName: () => lb.name
    };
})();
