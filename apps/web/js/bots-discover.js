/* ZAYNORA — Botları Keşfet ve Sunucuya Doğrudan Bot Kurulumu */
window.ZaynoraBots = (() => {
    'use strict';

    const PRESET_TAGS = ['Tümü', 'Müzik', 'Moderasyon', 'Eğlence', 'Yardımcı', 'Ekonomi', 'Ses', 'Oyun'];
    const BOT_PERM_DEFS = [
        { bit: 1, name: 'Kanalları Görüntüle', desc: 'Metin ve ses kanallarını okuyabilir.' },
        { bit: 2, name: 'Mesaj Gönder', desc: 'Kanallara mesaj ve komut yanıtı gönderebilir.' },
        { bit: 4, name: 'Mesajları Yönet', desc: 'Diğer üyelerin mesajlarını silebilir.' },
        { bit: 8, name: 'Kanalları Yönet', desc: 'Kanal ve kategori ayarlarını düzenleyebilir.' },
        { bit: 16, name: 'Üyeleri At (Kick)', desc: 'Kurucu dışındaki üyeleri çıkarabilir.' },
        { bit: 32, name: 'Üyeleri Yasakla (Ban)', desc: 'Üyeleri topluluktan kalıcı yasaklayabilir.' }
    ];

    const bState = {
        bots: [],
        loading: false,
        query: '',
        tag: 'Tümü',
        searchTimer: null,
        installBot: null,
        selectedCommunityId: '',
        installPerms: 3,
        installing: false,
        installErr: ''
    };

    const esc = (s) => M3UI.escapeHtml(s);

    async function refreshBots() {
        bState.loading = true;
        renderBots();
        try {
            const params = new URLSearchParams();
            if (bState.query.trim()) params.set('q', bState.query.trim());
            if (bState.tag && bState.tag !== 'Tümü') params.set('tag', bState.tag);
            const qs = params.toString();
            const res = await window.App.api('/api/bots/discover' + (qs ? `?${qs}` : ''));
            bState.bots = Array.isArray(res) ? res : [];
        } catch (err) {
            bState.bots = [];
        } finally {
            bState.loading = false;
            renderBots();
        }
    }

    function setTag(tag) {
        bState.tag = tag || 'Tümü';
        renderTagBar();
        refreshBots();
    }

    function onSearchInput(val) {
        bState.query = val || '';
        clearTimeout(bState.searchTimer);
        bState.searchTimer = setTimeout(() => refreshBots(), 240);
    }

    function renderTagBar() {
        const bar = document.getElementById('botsTagChips');
        if (!bar) return;
        bar.innerHTML = PRESET_TAGS.map((t) => `
            <button type="button" class="m3-chip ${bState.tag === t ? 'active' : ''}" onclick="ZaynoraBots.setTag('${esc(t)}')">
                ${t === 'Tümü' ? '<span class="ms-icon">apps</span>' : '<span class="ms-icon">sell</span>'}
                <span>${esc(t)}</span>
            </button>`).join('');
    }

    function renderBots() {
        renderTagBar();
        const grid = document.getElementById('botsDiscoverGrid');
        if (!grid) return;
        if (bState.loading && !bState.bots.length) {
            grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><span class="ms-icon">smart_toy</span><h3>Botlar yükleniyor...</h3></div>`;
            return;
        }
        if (!bState.bots.length) {
            grid.innerHTML = `
                <div class="empty-state" style="grid-column:1/-1;">
                    <span class="ms-icon">smart_toy</span>
                    <h3>Eşleşen herkese açık bot bulunamadı</h3>
                    <p>Geliştirici portalından (/api) kendi botunu oluşturup herkese açık hale getirebilirsin.</p>
                    <a class="m3-btn m3-btn-tonal" href="/api" style="margin-top:8px;">
                        <span class="ms-icon">code</span><span>Bot Geliştirici Portalı</span>
                    </a>
                </div>`;
            return;
        }

        grid.innerHTML = bState.bots.map((b) => {
            const online = Boolean(b.is_online_ws || b.status === 'online');
            const bannerStyle = b.banner_url
                ? `background-image:url('${esc(b.banner_url)}');background-size:cover;background-position:center;`
                : `background:linear-gradient(135deg, ${esc(b.avatar_color || '#5865F2')}bb, rgba(124,155,255,0.22));`;
            const avInner = b.avatar_url
                ? `<img src="${esc(b.avatar_url)}" alt="${esc(b.display_name)}">`
                : `<span>${esc((b.display_name || 'B')[0].toUpperCase())}</span>`;
            const tags = (b.tags && b.tags.length ? b.tags : []).slice(0, 4);
            const desc = b.short_description || b.bio || 'ZAYNORA Topluluk Botu';

            return `
                <article class="bot-discover-card" onclick="App.openProfileModal('${esc(b.bot_username)}')">
                    <div class="bot-card-banner" style="${bannerStyle}"></div>
                    <div class="bot-card-body">
                        <div class="bot-card-top">
                            <div class="bot-card-avatar-wrap">
                                <div class="bot-card-avatar" style="background:${esc(b.avatar_color || '#5865F2')};">${avInner}</div>
                                <span class="presence-dot ${online ? 'online' : 'offline'}" title="${online ? 'Çevrimiçi' : 'Çevrimdışı'}"></span>
                            </div>
                            <span class="bot-live-pill bot-live-inline ${online ? 'is-online' : 'is-offline'}">
                                <span class="bot-live-dot"></span>
                                <span>${online ? 'Çevrimiçi' : 'Çevrimdışı'}</span>
                            </span>
                        </div>
                        <div class="bot-card-idmeta" style="margin-top:6px;">
                            <div class="bot-card-name-row">
                                <strong>${esc(b.display_name)}</strong>
                                <span class="bot-badge">BOT</span>
                                ${window.ZaynoraCommExtras?.renderBadgesHtml?.(b.badges, true) || ''}
                            </div>
                            <div class="bot-card-handle">${esc(b.bot_tag || ('@' + b.bot_username))}</div>
                        </div>

                        <p class="bot-card-desc">${esc(desc)}</p>

                        <div class="bot-card-foot">
                            <div class="bot-card-actions" onclick="event.stopPropagation()">
                                <button type="button" class="m3-btn m3-btn-tonal small" onclick="App.openProfileModal('${esc(b.bot_username)}')">Profil</button>
                                <button type="button" class="m3-btn m3-btn-filled small" onclick="ZaynoraBots.openInstallModal('${esc(b.public_id)}')">
                                    <span class="ms-icon">add_circle</span><span>Sunucuya Ekle</span>
                                </button>
                            </div>
                        </div>
                    </div>
                </article>`;
        }).join('');
    }

    async function openInstallModal(botPublicID) {
        if (!window.App.state.me) {
            window.App.openAuthModal('login');
            M3UI.showToast({ title: 'Giriş gerekli', body: 'Botu sunucuya eklemek için hesabına giriş yap.', icon: 'login' });
            return;
        }
        try {
            const [botInfo] = await Promise.all([
                window.App.api(`/api/dev/bots/${encodeURIComponent(botPublicID)}/public`),
                window.ZaynoraCommunities?.refreshCommunities?.()
            ]);
            bState.installBot = botInfo;
            bState.installPerms = Number(botInfo.default_permissions || 3);
            bState.installErr = '';
            bState.installing = false;
            const me = window.App.state.me;
            const owned = (window.ZaynoraCommunities?.state?.mine || []).filter((c) => c.owner_username === me.username);
            bState.selectedCommunityId = owned[0]?.public_id || '';
            renderInstallModal();
            M3UI.openModal('botInstallModal');
        } catch (err) {
            M3UI.showToast({ title: 'Bot açılamadı', body: err.message, icon: 'error' });
        }
    }

    function selectInstallCommunity(pubID) {
        bState.selectedCommunityId = pubID;
        bState.installErr = '';
        renderInstallModal();
    }

    function toggleInstallPerm(bit) {
        bState.installPerms ^= bit;
        renderInstallModal();
    }

    function renderInstallModal() {
        const root = document.getElementById('botInstallModalBody');
        const bot = bState.installBot;
        if (!root || !bot) return;
        const me = window.App.state.me;
        const owned = (window.ZaynoraCommunities?.state?.mine || []).filter((c) => c.owner_username === me?.username);
        const avInner = bot.avatar_url
            ? `<img src="${esc(bot.avatar_url)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:14px;">`
            : `<span>${esc((bot.display_name || 'B')[0].toUpperCase())}</span>`;

        root.innerHTML = `
            <div class="bot-install-head">
                <div class="bot-card-avatar" style="width:48px;height:48px;background:${esc(bot.avatar_color || '#5865F2')};">${avInner}</div>
                <div style="min-width:0;flex:1;">
                    <div style="display:flex;align-items:center;gap:6px;">
                        <strong style="font-size:16px;">${esc(bot.display_name)}</strong>
                        <span class="bot-badge">BOT</span>
                    </div>
                    <div style="font-size:12.5px;color:var(--md-on-surface-variant);">${esc(bot.bot_tag || ('@' + bot.bot_username))} · Geliştirici: @${esc(bot.owner_username)}</div>
                </div>
            </div>

            <div style="font-size:12px;font-weight:700;color:var(--md-on-surface-variant);margin:14px 0 8px;">KURULUM YAPILACAK TOPLULUĞU SEÇ</div>
            ${owned.length ? `
                <div class="bot-comm-pick-list">
                    ${owned.map((c) => {
                        const sel = bState.selectedCommunityId === c.public_id;
                        return `
                            <button type="button" class="bot-comm-pick-item ${sel ? 'is-selected' : ''}" onclick="ZaynoraBots.selectInstallCommunity('${esc(c.public_id)}')">
                                <span class="bot-comm-pick-dot" style="background:${esc(c.icon_color || '#5B76E8')};">${esc((c.name || 'T')[0].toUpperCase())}</span>
                                <span style="flex:1;min-width:0;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(c.name)}</span>
                                <span class="ms-icon" style="color:${sel ? 'var(--md-primary)' : 'transparent'};">check_circle</span>
                            </button>`;
                    }).join('')}
                </div>` : `
                <div style="padding:12px;border-radius:12px;background:rgba(248,113,113,0.1);border:1px solid rgba(248,113,113,0.25);font-size:13px;color:var(--md-on-surface);">
                    Kurucusu olduğun bir topluluk bulunamadı. Önce Topluluklar sayfasından bir sunucu oluşturabilirsin.
                </div>`}

            <div style="font-size:12px;font-weight:700;color:var(--md-on-surface-variant);margin:16px 0 8px;">VERİLECEK BOT İZİNLERİ</div>
            <div style="display:flex;flex-direction:column;gap:6px;max-height:210px;overflow-y:auto;">
                ${BOT_PERM_DEFS.map((p) => {
                    const on = (bState.installPerms & p.bit) !== 0;
                    return `
                        <div class="cs-perm-row" onclick="ZaynoraBots.toggleInstallPerm(${p.bit})">
                            <div>
                                <strong>${p.name}</strong>
                                <span>${p.desc}</span>
                            </div>
                            <div class="m3-switch ${on ? 'is-on' : ''}"><span class="m3-switch-thumb"></span></div>
                        </div>`;
                }).join('')}
            </div>

            ${bState.installErr ? `<div class="form-error" style="margin-top:10px;">${esc(bState.installErr)}</div>` : ''}
            <div class="modal-footer" style="margin-top:14px;">
                <button type="button" class="m3-btn m3-btn-text" onclick="M3UI.closeModal('botInstallModal')">Vazgeç</button>
                <button type="button" class="m3-btn m3-btn-filled" ${(!owned.length || !bState.selectedCommunityId || bState.installing) ? 'disabled' : ''} onclick="ZaynoraBots.submitInstall()">
                    <span class="ms-icon">download_done</span>
                    <span>${bState.installing ? 'Ekleniyor...' : 'Yetkilendir ve Ekle'}</span>
                </button>
            </div>`;
    }

    async function submitInstall() {
        const bot = bState.installBot;
        if (!bot || !bState.selectedCommunityId) return;
        bState.installing = true;
        bState.installErr = '';
        renderInstallModal();
        try {
            await window.App.api(`/api/dev/bots/${encodeURIComponent(bot.public_id)}/install`, {
                method: 'POST',
                body: JSON.stringify({ community_public_id: bState.selectedCommunityId, permissions: bState.installPerms })
            });
            bState.installing = false;
            M3UI.closeModal('botInstallModal');
            M3UI.showToast({ title: 'Bot sunucuya eklendi', body: `${bot.display_name} topluluğa katıldı.`, icon: 'smart_toy' });
            refreshBots();
            await window.ZaynoraCommunities?.refreshCommunities?.();
            if (window.ZaynoraCommunities?.state?.activeDetail?.community?.public_id === bState.selectedCommunityId) {
                window.ZaynoraCommunities.openCommunity(bState.selectedCommunityId, { pushUrl: false });
            }
        } catch (err) {
            bState.installing = false;
            bState.installErr = err.message;
            renderInstallModal();
        }
    }

    return {
        state: bState,
        refreshBots,
        renderBots,
        setTag,
        onSearchInput,
        openInstallModal,
        selectInstallCommunity,
        toggleInstallPerm,
        submitInstall
    };
})();
