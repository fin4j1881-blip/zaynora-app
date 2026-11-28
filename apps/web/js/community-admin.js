/* ============================================================
   ZAYNORA Community Administration, Member Context Menu & Screen Picker
   - Tabbed Community Settings Modal (Logo, Banner, Info & Bans)
   - Right-Click Member Context Menu (Profile, DM, Kick, Ban Reason Modal)
   - Pre-Share Screen Quality & Source Modal (Resolution, FPS, Audio)
   ============================================================ */

(function () {
    const COMM_COLORS = ['#5B76E8', '#3B82F6', '#10B981', '#EC4899', '#F59E0B', '#8B5CF6'];
    const esc = (s) => M3UI.escapeHtml(s);

    const aState = {
        settingsTab: 'general',
        targetDetail: null,
        draft: null,
        saving: false,
        uploading: false,
        confirmDelete: false,
        errMsg: '',
        banTarget: null,
        ctxMessage: null,
        screenOpts: {
            surface: 'monitor',
            height: 720,
            fps: 30,
            withAudio: true
        }
    };

    function getActiveDetail() {
        return window.ZaynoraCommunities?.state?.activeDetail || null;
    }

    function getSettingsDetail() {
        return aState.targetDetail || getActiveDetail();
    }

    function positionAndShowContextMenu(ev, html) {
        const menu = document.getElementById('commContextMenu');
        if (!menu) return;
        menu.innerHTML = html;
        menu.classList.remove('hidden');
        const mw = menu.offsetWidth || 220;
        const mh = menu.offsetHeight || 190;
        const left = Math.max(8, Math.min(ev.clientX, window.innerWidth - mw - 8));
        const top = Math.max(8, Math.min(ev.clientY, window.innerHeight - mh - 8));
        menu.style.left = `${left}px`;
        menu.style.top = `${top}px`;
    }

    function renderSidebarCommunities() {
        if (window.ZaynoraServerFolders?.renderSidebarRail) {
            window.ZaynoraServerFolders.renderSidebarRail();
            window.ZaynoraEmbeds?.applyRailMentionBadges?.();
            return;
        }
    }

    function syncDraftFromInputs() {
        if (!aState.draft) return;
        const nameEl = document.getElementById('csName');
        const descEl = document.getElementById('csDesc');
        if (nameEl) aState.draft.name = nameEl.value;
        if (descEl) aState.draft.description = descEl.value;
    }

    function initSettingsFromDetail(detail, tab = 'general', askDelete = false) {
        const me = window.App.state.me;
        const isOwner = Boolean(detail && me && detail.community.owner_username === me.username);
        const canBan = Boolean(detail && me && window.ZaynoraCommRoles?.canBan?.(detail));
        if (!isOwner && !canBan) return;
        const c = detail.community;
        aState.targetDetail = detail;
        const validTabs = ['general', 'roles', 'emojis', 'stickers', 'guild_tag', 'logs', 'discover', 'bans'];
        if (!isOwner) aState.settingsTab = validTabs.includes(tab) && (tab === 'bans' || tab === 'logs') ? tab : 'bans';
        else aState.settingsTab = validTabs.includes(tab) ? tab : 'general';
        aState.confirmDelete = Boolean(askDelete);
        aState.saving = false;
        aState.uploading = false;
        aState.errMsg = '';
        aState.draft = {
            name: c.name || '',
            description: c.description || '',
            icon_color: c.icon_color || '#5B76E8',
            icon_url: c.icon_url || '',
            banner_url: c.banner_url || '',
            is_public: Boolean(c.is_public),
            show_boost_bar: c.show_boost_bar !== false,
            welcome_channel_id: Number(c.welcome_channel_id || 0),
            boost_channel_id: Number(c.boost_channel_id || 0),
            vanity_invite: c.invite_code || ''
        };
        if (window.ZaynoraCommExtras) window.ZaynoraCommExtras.state.logsLoadedFor = '';
        renderSettingsModal();
        M3UI.openModal('communitySettingsModal');
    }

    function openSettingsModal(tab = 'general') {
        initSettingsFromDetail(getActiveDetail(), tab, false);
    }

    async function openSettingsModalForCommunity(pubID, tab = 'general', askDelete = false) {
        const cur = getActiveDetail();
        if (cur?.community?.public_id === pubID) {
            initSettingsFromDetail(cur, tab, askDelete);
            return;
        }
        try {
            const detail = await window.App.api(`/api/communities/${encodeURIComponent(pubID)}`);
            initSettingsFromDetail(detail, tab, askDelete);
        } catch (err) {
            M3UI.showToast({ title: 'Topluluk yüklenemedi', body: err.message, icon: 'error' });
        }
    }

    function setSettingsTab(tab) {
        syncDraftFromInputs();
        const vanEl = document.getElementById('csVanityInvite');
        if (vanEl && aState.draft) aState.draft.vanity_invite = vanEl.value;
        const valid = ['general', 'roles', 'emojis', 'stickers', 'guild_tag', 'logs', 'discover', 'bans'];
        aState.settingsTab = valid.includes(tab) ? tab : 'general';
        renderSettingsModal();
    }

    function syncUpdatedDetail(updated) {
        aState.targetDetail = updated;
        if (getActiveDetail()?.community?.public_id === updated?.community?.public_id) {
            window.ZaynoraCommunities.state.activeDetail = updated;
            window.ZaynoraCommunities.renderSpaceDetail();
        }
    }

    function setDraftColor(col) {
        syncDraftFromInputs();
        if (aState.draft) aState.draft.icon_color = col;
        renderSettingsModal();
    }

    function setDraftPublic(flag) {
        syncDraftFromInputs();
        if (aState.draft) aState.draft.is_public = Boolean(flag);
        renderSettingsModal();
    }

    async function uploadCommAsset(input, kind) {
        let file = input?.files?.[0];
        if (!file || !aState.draft) return;
        input.value = '';
        if (window.ZaynoraImageCropper?.cropFile) {
            file = await window.ZaynoraImageCropper.cropFile(file, kind === 'icon'
                ? { title: 'Sunucu Logosunu Kırp', shape: 'rounded' }
                : { title: 'Sunucu Bannerını Kırp', shape: 'banner' });
            if (!file) return;
        }
        syncDraftFromInputs();
        aState.uploading = true;
        aState.errMsg = '';
        renderSettingsModal();
        try {
            const fd = new FormData();
            fd.append('file', file);
            const res = await window.App.api('/api/upload', { method: 'POST', body: fd });
            if (kind === 'icon') aState.draft.icon_url = res.url;
            else aState.draft.banner_url = res.url;
            M3UI.showToast({ title: kind === 'icon' ? 'Logo yüklendi' : 'Banner yüklendi', icon: 'image' });
        } catch (err) {
            aState.errMsg = err.message;
        } finally {
            aState.uploading = false;
            renderSettingsModal();
        }
    }

    function clearCommAsset(kind) {
        if (!aState.draft) return;
        syncDraftFromInputs();
        if (kind === 'icon') aState.draft.icon_url = '';
        else aState.draft.banner_url = '';
        renderSettingsModal();
    }

    async function rotateInviteInSettings() {
        const detail = getSettingsDetail();
        if (!detail) return;
        const pubID = detail.community.public_id;
        try {
            const res = await window.App.api(`/api/communities/${encodeURIComponent(pubID)}/invite-rotate`, { method: 'POST' });
            detail.community.invite_code = res.invite_code;
            const cur = getActiveDetail();
            if (cur?.community?.public_id === pubID) {
                cur.community.invite_code = res.invite_code;
                window.ZaynoraCommunities.renderSpaceDetail();
            }
            await window.ZaynoraCommunities.refreshCommunities();
            renderSettingsModal();
            M3UI.showToast({ title: 'Yeni davet kodu üretildi', body: res.invite_code, icon: 'refresh' });
        } catch (err) {
            aState.errMsg = err.message;
            renderSettingsModal();
        }
    }

    async function saveSettings() {
        const detail = getSettingsDetail();
        if (!detail || !aState.draft || aState.saving) return;
        const pubID = detail.community.public_id;
        syncDraftFromInputs();
        const name = (aState.draft.name || '').trim();
        if (name.length < 2) {
            aState.errMsg = 'Topluluk adı en az 2 karakter olmalıdır.';
            renderSettingsModal();
            return;
        }
        const vanEl = document.getElementById('csVanityInvite');
        if (vanEl && aState.draft) aState.draft.vanity_invite = vanEl.value.trim();
        aState.saving = true;
        aState.errMsg = '';
        renderSettingsModal();
        try {
            const updated = await window.App.api(`/api/communities/${encodeURIComponent(pubID)}/settings`, {
                method: 'POST',
                body: JSON.stringify({
                    name,
                    description: (aState.draft.description || '').trim(),
                    icon_color: aState.draft.icon_color,
                    icon_url: aState.draft.icon_url,
                    banner_url: aState.draft.banner_url,
                    is_public: aState.draft.is_public,
                    show_boost_bar: aState.draft.show_boost_bar,
                    welcome_channel_id: aState.draft.welcome_channel_id || 0,
                    boost_channel_id: aState.draft.boost_channel_id || 0,
                    vanity_invite: (detail.community.boost_level || 0) >= 3 ? (aState.draft.vanity_invite || '') : undefined
                })
            });
            aState.targetDetail = updated;
            if (getActiveDetail()?.community?.public_id === pubID) {
                window.ZaynoraCommunities.state.activeDetail = updated;
                window.ZaynoraCommunities.renderSpaceDetail();
            }
            await window.ZaynoraCommunities.refreshCommunities();
            M3UI.closeModal('communitySettingsModal');
            M3UI.showToast({ title: 'Topluluk ayarları kaydedildi', icon: 'check_circle' });
        } catch (err) {
            aState.errMsg = err.message;
            aState.saving = false;
            renderSettingsModal();
        }
    }

    async function handleDeleteStep() {
        if (!aState.confirmDelete) {
            aState.confirmDelete = true;
            renderSettingsModal();
            return;
        }
        const detail = getSettingsDetail();
        const pubID = detail?.community?.public_id;
        M3UI.closeModal('communitySettingsModal');
        if (!pubID) return;
        try {
            await window.App.api(`/api/communities/${encodeURIComponent(pubID)}`, { method: 'DELETE' });
            aState.targetDetail = null;
            if (getActiveDetail()?.community?.public_id === pubID) {
                window.ZaynoraCommunities.state.activeDetail = null;
                if (window.App.state.view === 'community-detail') window.App.navigate('communities');
            }
            await window.ZaynoraCommunities.refreshCommunities();
            M3UI.showToast({ title: 'Topluluk kapatıldı', icon: 'delete_forever' });
        } catch (err) {
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }

    async function unbanFromSettings(username) {
        const detail = getSettingsDetail();
        if (!detail) return;
        const pubID = detail.community.public_id;
        try {
            await window.App.api(`/api/communities/${encodeURIComponent(pubID)}/unban`, {
                method: 'POST',
                body: JSON.stringify({ username })
            });
            const fresh = await window.App.api(`/api/communities/${encodeURIComponent(pubID)}`);
            aState.targetDetail = fresh;
            if (getActiveDetail()?.community?.public_id === pubID) {
                window.ZaynoraCommunities.state.activeDetail = fresh;
                window.ZaynoraCommunities.renderSpaceDetail();
            }
            M3UI.showToast({ title: 'Yasak kaldırıldı', icon: 'verified_user' });
            if (document.getElementById('communitySettingsModal')?.classList.contains('is-open')) {
                renderSettingsModal();
            }
        } catch (err) {
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }

    function renderSettingsModal() {
        const box = document.getElementById('communitySettingsDialog');
        const detail = getSettingsDetail();
        if (!box || !detail || !aState.draft) return;
        const c = detail.community;
        const d = aState.draft;
        const bans = detail.bans || [];
        const initial = esc((d.name || c.name || '?')[0].toUpperCase());
        const bannerStyle = d.banner_url
            ? `background-image:linear-gradient(180deg,rgba(11,13,18,.28),rgba(11,13,18,.82)),url('${esc(d.banner_url)}');background-size:cover;background-position:center;`
            : `background:linear-gradient(135deg,#161B2A 0%,${esc(d.icon_color)} 100%);`;
        const inviteUrl = `${location.origin}/davet/${c.invite_code}`;

        const me = window.App.state.me;
        const isOwner = Boolean(me && c.owner_username === me.username);
        const rolesCount = (detail.roles || []).length;

        const deleteBtnHtml = `
            <button type="button" class="m3-btn m3-btn-outlined small" style="color:var(--md-dnd);border-color:color-mix(in srgb,var(--md-dnd) 45%,transparent);" onclick="ZaynoraCommunityAdmin.handleDeleteStep()">
                <span class="ms-icon">delete_forever</span>
                <span>${aState.confirmDelete ? 'Emin misin? Kalıcı Sil' : 'Topluluğu Sil'}</span>
            </button>`;

        const generalHtml = `
            <div class="modal-header" style="margin-bottom:14px;">
                <div><h2>Genel &amp; Görünüm</h2><p>${esc(c.name)} için isim, logo, banner ve davet ayarları.</p></div>
                <button class="m3-icon-btn" onclick="M3UI.closeModal('communitySettingsModal')"><span class="ms-icon">close</span></button>
            </div>
            <div class="cs-preview-banner" style="${bannerStyle}">
                <div class="comm-emblem ${d.icon_url ? 'has-img' : ''}" style="background:${d.icon_color === 'transparent' ? 'transparent' : esc(d.icon_color)};">
                    ${d.icon_url ? `<img src="${esc(d.icon_url)}" alt="">` : initial}
                </div>
                <div style="min-width:0;flex:1;">
                    <strong style="display:block;font-size:16px;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(d.name || 'Topluluk')}</strong>
                    <span class="mono" style="font-size:11.5px;color:rgba(255,255,255,0.78);">${esc(c.public_id)} · ${d.is_public ? 'Açık Topluluk' : 'Davetli Topluluk'}</span>
                </div>
            </div>

            <div class="cs-upload-row">
                <label class="m3-btn m3-btn-tonal small">
                    <span class="ms-icon">upload</span>
                    <span>${aState.uploading ? 'Yükleniyor...' : 'Logo Yükle'}</span>
                    <input type="file" accept="image/*" hidden onchange="ZaynoraCommunityAdmin.uploadCommAsset(this, 'icon')">
                </label>
                ${d.icon_url ? `<button type="button" class="m3-btn m3-btn-text small" onclick="ZaynoraCommunityAdmin.clearCommAsset('icon')">Logoyu Kaldır</button>` : ''}
                ${(c.boost_level || 0) >= 1 ? `
                    <label class="m3-btn m3-btn-tonal small">
                        <span class="ms-icon">wallpaper</span>
                        <span>Banner Yükle (PNG/JPG/GIF)</span>
                        <input type="file" accept="image/*" hidden onchange="ZaynoraCommunityAdmin.uploadCommAsset(this, 'banner')">
                    </label>` : `
                    <button type="button" class="m3-btn m3-btn-outlined small" onclick="M3UI.closeModal('communitySettingsModal');ZaynoraCommExtras.openBoostModal()">
                        <span class="ms-icon">lock</span><span>Banner İçin 1. Seviye (2 Takviye)</span>
                    </button>`}
                ${d.banner_url ? `<button type="button" class="m3-btn m3-btn-text small" onclick="ZaynoraCommunityAdmin.clearCommAsset('banner')">Bannerı Kaldır</button>` : ''}
            </div>

            <label class="m3-field">
                <span>Topluluk Adı</span>
                <input type="text" id="csName" class="m3-input" maxlength="80" value="${esc(d.name)}">
            </label>

            <label class="m3-field">
                <span>Açıklama</span>
                <textarea id="csDesc" class="m3-textarea" rows="2" maxlength="260">${esc(d.description)}</textarea>
            </label>

            <div class="ep-form-grid">
                <div class="m3-field">
                    <span>Görünürlük</span>
                    <div class="m3-segmented">
                        <button type="button" class="seg-btn ${d.is_public ? 'active' : ''}" onclick="ZaynoraCommunityAdmin.setDraftPublic(true)">Açık</button>
                        <button type="button" class="seg-btn ${!d.is_public ? 'active' : ''}" onclick="ZaynoraCommunityAdmin.setDraftPublic(false)">Davetli</button>
                    </div>
                </div>
                <div class="m3-field">
                    <span>Simge Rengi</span>
                    <div class="color-dots">
                        <button type="button" class="color-dot-btn is-transparent ${d.icon_color === 'transparent' ? 'active' : ''}" title="Arkaplan Yok (Şeffaf)" onclick="ZaynoraCommunityAdmin.setDraftColor('transparent')"></button>
                        ${COMM_COLORS.map((col) => `<button type="button" class="color-dot-btn ${col === d.icon_color ? 'active' : ''}" style="background:${col};" onclick="ZaynoraCommunityAdmin.setDraftColor('${col}')"></button>`).join('')}
                    </div>
                </div>
            </div>

            <div class="ep-form-grid">
                <div class="m3-field">
                    <span>Hoş Geldin Kanalı</span>
                    <div id="csWelcomeChMount"></div>
                </div>
                <div class="m3-field">
                    <span>Takviye Bildirim Kanalı</span>
                    <div id="csBoostChMount"></div>
                </div>
            </div>

            <div class="cs-perm-row" style="margin-bottom:12px;" onclick="ZaynoraCommunityAdmin.toggleShowBoostBar()">
                <div>
                    <strong>Kanallar Başlığında Takviye Barını Göster</strong>
                    <span>Açıkken sol kanallar panelinin üstünde takviye seviye çubuğu görünür.</span>
                </div>
                <div class="m3-switch ${d.show_boost_bar ? 'is-on' : ''}"><span class="m3-switch-thumb"></span></div>
            </div>

            ${(c.boost_level || 0) >= 3 ? `
                <label class="m3-field">
                    <span>Özel Davet Kodu (3. Seviye Özelliği)</span>
                    <input type="text" id="csVanityInvite" class="m3-input mono" maxlength="20" value="${esc(d.vanity_invite)}">
                </label>` : ''}

            <div class="cs-invite-box">
                <div style="min-width:0;flex:1;">
                    <span style="display:block;font-size:11px;color:var(--md-on-surface-variant);">Davet Kodu</span>
                    <strong class="mono">${esc(c.invite_code)}</strong>
                </div>
                <button type="button" class="m3-btn m3-btn-tonal small" onclick="ZaynoraRoomsDM.copyText('${esc(inviteUrl)}', 'Davet bağlantısı kopyalandı')">Kopyala</button>
                <button type="button" class="m3-icon-btn" onclick="ZaynoraCommunityAdmin.rotateInviteInSettings()" title="Yeni Kod Üret"><span class="ms-icon">refresh</span></button>
            </div>

            ${aState.errMsg ? `<div class="form-error">${esc(aState.errMsg)}</div>` : ''}

            <div class="modal-footer" style="justify-content:space-between;">
                ${aState.confirmDelete ? deleteBtnHtml : '<span></span>'}
                <div style="display:flex;gap:8px;">
                    <button type="button" class="m3-btn m3-btn-text" onclick="M3UI.closeModal('communitySettingsModal')">Vazgeç</button>
                    <button type="button" class="m3-btn m3-btn-filled" ${aState.saving ? 'disabled' : ''} onclick="ZaynoraCommunityAdmin.saveSettings()">Değişiklikleri Kaydet</button>
                </div>
            </div>`;

        const rolesPaneHtml = `
            <div class="modal-header" style="margin-bottom:14px;">
                <div><h2>Roller &amp; İzinler</h2><p>Rol oluştur, izinleri yapılandır ve üyeleri sağ listede ayrı grupla.</p></div>
                <button class="m3-icon-btn" onclick="M3UI.closeModal('communitySettingsModal')"><span class="ms-icon">close</span></button>
            </div>
            ${window.ZaynoraCommRoles ? window.ZaynoraCommRoles.renderRolesTabHtml(detail) : ''}`;

        const bansHtml = `
            <div class="modal-header" style="margin-bottom:14px;">
                <div><h2>Yasaklı Üyeler (${bans.length})</h2><p>Topluluktan yasaklanan kullanıcıların engelini buradan kaldırabilirsin.</p></div>
                <button class="m3-icon-btn" onclick="M3UI.closeModal('communitySettingsModal')"><span class="ms-icon">close</span></button>
            </div>
            <div class="cs-bans-list">
                ${bans.length ? bans.map((b) => `
                    <div class="cs-ban-row">
                        ${window.App.renderAvatar(b, 36)}
                        <div style="min-width:0;flex:1;">
                            <div style="font-weight:600;font-size:13.5px;">${esc(b.display_name || b.username)} <span style="font-size:11.5px;color:var(--md-on-surface-variant);">@${esc(b.username)}</span></div>
                            <div style="font-size:12px;color:var(--md-on-surface-variant);">${esc(b.reason || 'Sebep belirtilmedi')} · ${esc(b.created_at)}</div>
                        </div>
                        <button type="button" class="m3-btn m3-btn-tonal small" onclick="ZaynoraCommunityAdmin.unbanFromSettings('${esc(b.username)}')">Yasağı Kaldır</button>
                    </div>`).join('') : `
                    <div class="empty-state" style="padding:28px 16px;">
                        <span class="ms-icon">verified_user</span>
                        <h3>Yasaklı üye yok</h3>
                        <p>Topluluktan yasakladığın kişiler burada listelenir.</p>
                    </div>`}
            </div>
            <div class="modal-footer">
                <button type="button" class="m3-btn m3-btn-tonal" onclick="M3UI.closeModal('communitySettingsModal')">Kapat</button>
            </div>`;

        const emojisTabHtml = window.ZaynoraStickersV37 ? window.ZaynoraStickersV37.renderEmojisTableTabHtml(detail) : (window.ZaynoraCommExtras ? window.ZaynoraCommExtras.renderEmojisTabHtml(detail) : '');
        const stickersTabHtml = window.ZaynoraStickersV37 ? window.ZaynoraStickersV37.renderStickersTabHtml(detail) : '';
        const guildTagTabHtml = `
            <div class="modal-header" style="margin-bottom:14px;">
                <div><h2>GUILD TAG (Sunucu Etiketi)</h2><p>3. Seviye (14+ Takviye) sunuculara özel profil etiketi.</p></div>
                <button class="m3-icon-btn" onclick="M3UI.closeModal('communitySettingsModal')"><span class="ms-icon">close</span></button>
            </div>
            ${window.ZaynoraProfilePopover?.renderGuildTagSettingsTab?.(detail) || ''}`;
        const logsTabHtml = window.ZaynoraCommExtras ? window.ZaynoraCommExtras.renderAuditLogsTabHtml(detail) : '';
        const discoverTabHtml = window.ZaynoraCommExtras ? window.ZaynoraCommExtras.renderDiscoverAppTabHtml(detail) : '';

        const activeRight = aState.settingsTab === 'roles' ? rolesPaneHtml
            : aState.settingsTab === 'emojis' ? emojisTabHtml
            : aState.settingsTab === 'stickers' ? stickersTabHtml
            : aState.settingsTab === 'guild_tag' ? guildTagTabHtml
            : aState.settingsTab === 'logs' ? logsTabHtml
            : aState.settingsTab === 'discover' ? discoverTabHtml
            : aState.settingsTab === 'bans' ? bansHtml : generalHtml;

        const emojiCnt = (detail.emojis || []).length;
        const stickerCnt = (detail.stickers || []).length;
        box.innerHTML = `
            <div class="cs-layout">
                <nav class="cs-left-nav">
                    <div class="cs-left-head">
                        <div class="cs-left-title">${esc(c.name)}</div>
                        <button type="button" class="m3-icon-btn cs-mob-close-btn" onclick="M3UI.closeModal('communitySettingsModal')"><span class="ms-icon">close</span></button>
                    </div>
                    <div class="cs-nav-list">
                    ${isOwner ? `
                        <button type="button" class="cs-nav-btn ${aState.settingsTab === 'general' ? 'active' : ''}" onclick="ZaynoraCommunityAdmin.setSettingsTab('general')">
                            <span class="ms-icon">tune</span><span>Genel &amp; Görünüm</span>
                        </button>
                        <button type="button" class="cs-nav-btn ${aState.settingsTab === 'roles' ? 'active' : ''}" onclick="ZaynoraCommunityAdmin.setSettingsTab('roles')">
                            <span class="ms-icon">verified_user</span><span>Roller (${rolesCount})</span>
                        </button>
                        <button type="button" class="cs-nav-btn ${aState.settingsTab === 'emojis' ? 'active' : ''}" onclick="ZaynoraCommunityAdmin.setSettingsTab('emojis')">
                            <span class="ms-icon">add_reaction</span><span>Emojiler (${emojiCnt}/${c.emoji_limit || 10})</span>
                        </button>
                        <button type="button" class="cs-nav-btn ${aState.settingsTab === 'stickers' ? 'active' : ''}" onclick="ZaynoraCommunityAdmin.setSettingsTab('stickers')">
                            <span class="ms-icon">sticky_note_2</span><span>Çıkartmalar (${stickerCnt}/${c.sticker_limit || 10})</span>
                        </button>
                        <button type="button" class="cs-nav-btn ${aState.settingsTab === 'guild_tag' ? 'active' : ''}" onclick="ZaynoraCommunityAdmin.setSettingsTab('guild_tag')">
                            <span class="ms-icon">loyalty</span><span>GUILD TAG</span>
                        </button>
                        <button type="button" class="cs-nav-btn ${aState.settingsTab === 'discover' ? 'active' : ''}" onclick="ZaynoraCommunityAdmin.setSettingsTab('discover')">
                            <span class="ms-icon">explore</span><span>Keşfet Başvurusu</span>
                        </button>` : ''}
                    <button type="button" class="cs-nav-btn ${aState.settingsTab === 'logs' ? 'active' : ''}" onclick="ZaynoraCommunityAdmin.setSettingsTab('logs')">
                        <span class="ms-icon">receipt_long</span><span>Topluluk Logları</span>
                    </button>
                    <button type="button" class="cs-nav-btn ${aState.settingsTab === 'bans' ? 'active' : ''}" onclick="ZaynoraCommunityAdmin.setSettingsTab('bans')">
                        <span class="ms-icon">gavel</span><span>Yasaklar (${bans.length})</span>
                    </button>
                    ${isOwner ? `
                        <button type="button" class="cs-nav-btn danger" onclick="ZaynoraCommunityAdmin.setSettingsTab('general');ZaynoraCommunityAdmin.handleDeleteStep()">
                            <span class="ms-icon">delete_forever</span><span>${aState.confirmDelete ? 'Onayla: Sil' : 'Topluluğu Sil'}</span>
                        </button>` : ''}
                    </div>
                </nav>
                <div class="cs-right-pane">${activeRight}</div>
            </div>`;

        if (aState.settingsTab === 'general' && isOwner) {
            const textChOpts = [
                { value: '0', label: 'Kapalı (Sistem Mesajı Yok)' },
                ...(detail.channels || []).filter((ch) => ch.kind === 'text').map((ch) => ({ value: String(ch.id), label: `# ${ch.name}` }))
            ];
            const wMount = document.getElementById('csWelcomeChMount');
            const bMount = document.getElementById('csBoostChMount');
            if (wMount) new M3UI.M3Select(wMount, { value: String(d.welcome_channel_id || 0), options: textChOpts, onChange: (v) => { aState.draft.welcome_channel_id = Number(v); } });
            if (bMount) new M3UI.M3Select(bMount, { value: String(d.boost_channel_id || 0), options: textChOpts, onChange: (v) => { aState.draft.boost_channel_id = Number(v); } });
        }
    }

    /* RIGHT-CLICK MEMBER CONTEXT MENU */
    function closeMemberContextMenu() {
        const menu = document.getElementById('commContextMenu');
        if (menu) {
            menu.classList.add('hidden');
            menu.innerHTML = '';
        }
    }

    function openMemberContextMenu(ev, username) {
        ev.preventDefault();
        ev.stopPropagation();
        const detail = getActiveDetail();
        if (!detail) return;
        const member = (detail.members || []).find((m) => m.username === username);
        const me = window.App.state.me;
        const isOwner = Boolean(me && detail.community.owner_username === me.username);
        const canKick = Boolean(me && (isOwner || window.ZaynoraCommRoles?.canKick?.(detail)));
        const canBan = Boolean(me && (isOwner || window.ZaynoraCommRoles?.canBan?.(detail)));
        const canVoiceKick = Boolean(me && (isOwner || window.ZaynoraCommRoles?.canDisconnectVoice?.(detail)));
        const canNick = Boolean(me && (isOwner || me.username === username || window.ZaynoraCommRoles?.canManageNicknames?.(detail)) && (username !== detail.community.owner_username || isOwner));
        const canVoiceMute = Boolean(me && (isOwner || window.ZaynoraCommRoles?.canMuteMembers?.(detail)) && username !== detail.community.owner_username);
        const canVoiceDeafen = Boolean(me && (isOwner || window.ZaynoraCommRoles?.canDeafenMembers?.(detail)) && username !== detail.community.owner_username);
        let voicePeer = null;
        Object.values(window.ZaynoraCommunities?.state?.voiceRosters || {}).forEach((arr) => {
            const hit = (arr || []).find((p) => p.username === username);
            if (hit) voicePeer = hit;
        });
        const inVoice = Boolean(voicePeer);
        const display = member?.display_name || username;
        const customRoles = (detail.roles || []).filter((r) => !r.is_everyone);
        const mRoleSet = new Set(member?.role_ids || []);

        positionAndShowContextMenu(ev, `
            <div class="ctx-head">${esc(display)}</div>
            <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();App.openProfileModal('${esc(username)}')">
                <span class="ms-icon">person</span><span>Profili Görüntüle</span>
            </button>
            ${canNick ? `
                <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraRichChat.openNicknameModal('${esc(username)}', '${esc(member?.nickname || '')}')">
                    <span class="ms-icon">badge</span><span>Takma Adı Değiştir</span>
                </button>` : ''}
            ${me && me.username !== username ? `
                <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraRoomsDM.openDMWith('${esc(username)}')">
                    <span class="ms-icon">chat_bubble</span><span>Mesaj Gönder</span>
                </button>` : ''}
            <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraCommunityAdmin.copyUserIdByUsername('${esc(username)}')">
                <span class="ms-icon">fingerprint</span><span>Kullanıcı ID'sini Kopyala</span>
            </button>
            ${me && me.username !== username && inVoice ? (() => {
                const isB = Boolean(member?.is_bot);
                const lm = window.ZaynoraVoice?.isPeerLocallyMuted?.(username, isB);
                const volHtml = window.ZaynoraVoiceVolumes?.renderPeerVolumeControlHtml?.(username, isB) || '';
                return `<div class="ctx-divider"></div>${volHtml}<button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();const m=ZaynoraVoice.togglePeerLocalMute('${esc(username)}', ${isB});M3UI.showToast({title:m?'Sadece sende susturuldu':'Sesi tekrar açıldı',icon:m?'volume_off':'volume_up'})">
                    <span class="ms-icon">${lm ? 'volume_up' : 'volume_off'}</span><span>${lm ? 'Sesini Aç (Sadece Bende)' : 'Sesini Kapat (Sadece Bende)'}</span>
                </button>`;
            })() : ''}
            ${inVoice && (canVoiceMute || canVoiceDeafen) && me?.username !== username ? `
                <div class="ctx-divider"></div>
                ${canVoiceMute ? `
                    <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraCommunities.moderateVoiceMember('${esc(username)}', { server_muted: ${!voicePeer.server_muted} })">
                        <span class="ms-icon">${voicePeer.server_muted ? 'mic' : 'mic_off'}</span><span>${voicePeer.server_muted ? 'Sunucu Susturmasını Kaldır' : 'Sunucuda Sustur (Mikrofon)'}</span>
                    </button>` : ''}
                ${canVoiceDeafen ? `
                    <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraCommunities.moderateVoiceMember('${esc(username)}', { server_deafened: ${!voicePeer.server_deafened} })">
                        <span class="ms-icon">${voicePeer.server_deafened ? 'headset_mic' : 'headset_off'}</span><span>${voicePeer.server_deafened ? 'Sunucu Sağırlaştırmasını Kaldır' : 'Sunucuda Hoparlör Kapat'}</span>
                    </button>` : ''}` : ''}
            ${isOwner ? `
                <div class="ctx-divider"></div>
                <div class="ctx-sub-wrap ${ev.clientX < 280 ? 'open-right' : 'open-left'}" onclick="event.stopPropagation();this.classList.toggle('is-open')">
                    <button type="button" class="ctx-item ctx-sub-trigger">
                        <span class="ms-icon">verified_user</span>
                        <span style="flex:1;text-align:left;">Roller</span>
                        <span class="ms-icon" style="font-size:17px;">chevron_right</span>
                    </button>
                    <div class="ctx-sub-menu" onclick="event.stopPropagation()">
                        <div class="ctx-head">Roller (${customRoles.length})</div>
                        <div class="ctx-roles-scroll">
                            <div class="ctx-role-toggle" style="opacity:.75;cursor:default;">
                                <span style="width:9px;height:9px;border-radius:50%;background:#94A3B8;flex-shrink:0;"></span>
                                <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">@everyone</span>
                                <span style="font-size:10.5px;font-weight:700;color:var(--md-on-surface-variant);">Otomatik</span>
                            </div>
                            ${customRoles.map((r) => {
                                const has = mRoleSet.has(r.id);
                                return `
                                    <button type="button" class="ctx-role-toggle" onclick="ZaynoraCommRoles.toggleMemberContextRole('${esc(username)}', ${r.id}, ${!has})">
                                        <span style="width:9px;height:9px;border-radius:50%;background:${esc(r.color || '#94A3B8')};flex-shrink:0;"></span>
                                        <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(r.name)}</span>
                                        <span class="ms-icon" style="font-size:16px;color:${has ? 'var(--md-primary)' : 'transparent'};">check</span>
                                    </button>`;
                            }).join('')}
                        </div>
                    </div>
                </div>` : ''}
            ${(canKick || canBan || (canVoiceKick && inVoice)) && username !== detail.community.owner_username && username !== me?.username ? `
                <div class="ctx-divider"></div>
                ${canVoiceKick && inVoice ? `
                    <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraCommunities.voiceKickMember('${esc(username)}')">
                        <span class="ms-icon">call_end</span><span>Sesli Kanaldan At</span>
                    </button>` : ''}
                ${canKick ? `
                    <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraCommunities.kickMember('${esc(username)}')">
                        <span class="ms-icon">person_remove</span><span>Topluluktan At</span>
                    </button>` : ''}
                ${canBan ? `
                    <button type="button" class="ctx-item danger" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraCommunityAdmin.openBanModal('${esc(username)}')">
                        <span class="ms-icon">block</span><span>Topluluktan Yasakla</span>
                    </button>` : ''}` : ''}`);
    }

    function openCommunityContextMenu(ev, pubID) {
        ev.preventDefault();
        ev.stopPropagation();
        const comm = (window.ZaynoraCommunities?.state?.mine || []).find((c) => c.public_id === pubID)
            || (getActiveDetail()?.community?.public_id === pubID ? getActiveDetail().community : null);
        if (!comm) return;
        const me = window.App.state.me;
        const isOwner = Boolean(me && comm.owner_username === me.username);
        const inviteUrl = `${location.origin}/davet/${comm.invite_code || comm.public_id}`;

        const isMuted = Boolean(window.ZaynoraEmbeds?.isCommunityMuted?.(pubID));
        positionAndShowContextMenu(ev, `
            <div class="ctx-head">${esc(comm.name)}</div>
            <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraEmbeds.markCommunityRead('${esc(pubID)}')">
                <span class="ms-icon">done_all</span><span>Okundu Olarak İşaretle</span>
            </button>
            <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraEmbeds.toggleCommunityMute('${esc(pubID)}')">
                <span class="ms-icon">${isMuted ? 'notifications_active' : 'notifications_off'}</span><span>${isMuted ? 'Bildirimleri Aç' : 'Bildirimleri Sustur'}</span>
            </button>
            <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraRoomsDM.copyText('${esc(inviteUrl)}', 'Davet bağlantısı kopyalandı')">
                <span class="ms-icon">link</span><span>Davet Bağlantısını Kopyala</span>
            </button>
            <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraRoomsDM.copyText('${esc(pubID)}', 'Sunucu ID kopyalandı')">
                <span class="ms-icon">fingerprint</span><span>Sunucu ID'sini Kopyala</span>
            </button>
            ${isOwner ? `
                <div class="ctx-divider"></div>
                <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraCommunityAdmin.openCreateChannelForCommunity('${esc(pubID)}')">
                    <span class="ms-icon">add_circle</span><span>Kanal / Salon Ekle</span>
                </button>
                <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraCommunityAdmin.openSettingsModalForCommunity('${esc(pubID)}', 'general')">
                    <span class="ms-icon">settings</span><span>Topluluğu Yönet</span>
                </button>
                <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraCommunityAdmin.openSettingsModalForCommunity('${esc(pubID)}', 'bans')">
                    <span class="ms-icon">gavel</span><span>Yasaklıları Yönet</span>
                </button>
                <div class="ctx-divider"></div>
                <button type="button" class="ctx-item danger" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraCommunityAdmin.openSettingsModalForCommunity('${esc(pubID)}', 'general', true)">
                    <span class="ms-icon">delete_forever</span><span>Topluluğu Sil</span>
                </button>` : me ? `
                <div class="ctx-divider"></div>
                <button type="button" class="ctx-item danger" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraCommunityAdmin.leaveCommunityByID('${esc(pubID)}')">
                    <span class="ms-icon">logout</span><span>Topluluktan Ayrıl</span>
                </button>` : ''}`);
    }

    function openMessageContextMenu(ev, msgId) {
        if (ev.target.closest('a, button, input')) return;
        ev.preventDefault();
        ev.stopPropagation();
        const detail = getActiveDetail();
        const msgs = window.ZaynoraCommunities?.state?.messages || [];
        const m = msgs.find((x) => x.id === msgId);
        if (!m || !detail) return;
        aState.ctxMessage = m;

        const me = window.App.state.me;
        const senderUser = (window.App.state.users || []).find((u) => u.username === m.sender);
        const isOwner = Boolean(me && detail.community.owner_username === me.username);
        const canDel = Boolean(me && (m.sender === me.username || isOwner || window.ZaynoraCommRoles?.canManageMessages?.(detail)));
        const canKick = Boolean(me && (isOwner || window.ZaynoraCommRoles?.canKick?.(detail)) && m.sender !== detail.community.owner_username && m.sender !== me.username);
        const canBan = Boolean(me && (isOwner || window.ZaynoraCommRoles?.canBan?.(detail)) && m.sender !== detail.community.owner_username && m.sender !== me.username);
        const modOwner = canKick || canBan;

        positionAndShowContextMenu(ev, `
            <div class="ctx-head">${esc(m.display_name || m.sender)}</div>
            ${m.content ? `
                <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.copyCtxMessageText()">
                    <span class="ms-icon">content_copy</span><span>Mesaj Metnini Kopyala</span>
                </button>` : ''}
            <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraRoomsDM.copyText('${m.id}', 'Mesaj ID kopyalandı')">
                <span class="ms-icon">tag</span><span>Mesaj ID'sini Kopyala</span>
            </button>
            ${senderUser?.public_id ? `
                <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraRoomsDM.copyText('${esc(senderUser.public_id)}', 'Kullanıcı ID kopyalandı')">
                    <span class="ms-icon">badge</span><span>Kullanıcı ID'sini Kopyala</span>
                </button>` : ''}
            <div class="ctx-divider"></div>
            <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();App.openProfileModal('${esc(m.sender)}')">
                <span class="ms-icon">person</span><span>Profili Görüntüle</span>
            </button>
            ${me && me.username !== m.sender ? `
                <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraRoomsDM.openDMWith('${esc(m.sender)}')">
                    <span class="ms-icon">chat_bubble</span><span>Mesaj Gönder</span>
                </button>` : ''}
            ${m.media_id ? `
                <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.connectFromCtxMsg()">
                    <span class="ms-icon">bluetooth_audio</span><span>Birlikte Dinle (Bağlan)</span>
                </button>` : ''}
            ${(canDel || modOwner) ? `<div class="ctx-divider"></div>` : ''}
            ${canDel ? `
                <button type="button" class="ctx-item danger" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraCommunities.deleteMessage(${m.id})">
                    <span class="ms-icon">delete</span><span>Mesajı Sil</span>
                </button>` : ''}
            ${canKick ? `
                <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraCommunities.kickMember('${esc(m.sender)}')">
                    <span class="ms-icon">person_remove</span><span>Topluluktan At</span>
                </button>` : ''}
            ${canBan ? `
                <button type="button" class="ctx-item danger" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraCommunityAdmin.openBanModal('${esc(m.sender)}')">
                    <span class="ms-icon">block</span><span>Topluluktan Yasakla</span>
                </button>` : ''}`);
    }

    function copyCtxMessageText() {
        const txt = aState.ctxMessage?.content || '';
        closeMemberContextMenu();
        if (txt) window.ZaynoraRoomsDM.copyText(txt, 'Mesaj kopyalandı');
    }

    async function copyUserIdByUsername(username, knownId = '') {
        if (knownId) {
            window.ZaynoraRoomsDM.copyText(String(knownId), 'Kullanıcı ID kopyalandı');
            return;
        }
        const uname = String(username || '').toLowerCase();
        if (!uname) return;
        const me = window.App?.state?.me;
        let pub = (me && (me.username || '').toLowerCase() === uname) ? me.public_id : '';
        if (!pub) {
            const u = (window.App?.state?.users || []).find((x) => (x.username || '').toLowerCase() === uname);
            if (u?.public_id) pub = u.public_id;
        }
        if (!pub) {
            const mem = (getActiveDetail()?.members || []).find((m) => (m.username || '').toLowerCase() === uname);
            if (mem?.public_id) pub = mem.public_id;
        }
        if (!pub) {
            const conv = (window.ZaynoraRoomsDM?.state?.conversations || []).find((c) => (c.username || '').toLowerCase() === uname);
            if (conv?.public_id) pub = conv.public_id;
        }
        if (!pub) {
            try {
                const fresh = await window.App.api(`/api/users/${encodeURIComponent(username)}`);
                if (fresh?.public_id) pub = fresh.public_id;
            } catch (_) {}
        }
        if (pub) window.ZaynoraRoomsDM.copyText(String(pub), 'Kullanıcı ID kopyalandı');
        else M3UI.showToast({ title: 'ID alınamadı', icon: 'error' });
    }

    function openUserIdOnlyContextMenu(ev, username, displayName = '', knownPubId = '') {
        if (!username) return;
        ev.preventDefault();
        ev.stopPropagation();
        const me = window.App?.state?.me;
        positionAndShowContextMenu(ev, `
            <div class="ctx-head">${esc(displayName || username)}</div>
            <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();App.openProfileModal('${esc(username)}')">
                <span class="ms-icon">person</span><span>Profili Görüntüle</span>
            </button>
            ${me && me.username !== username ? `
                <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraRoomsDM.openDMWith('${esc(username)}')">
                    <span class="ms-icon">chat_bubble</span><span>Mesaj Gönder</span>
                </button>` : ''}
            <div class="ctx-divider"></div>
            <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraCommunityAdmin.copyUserIdByUsername('${esc(username)}', '${esc(knownPubId)}')">
                <span class="ms-icon">fingerprint</span><span>Kullanıcı ID'sini Kopyala</span>
            </button>`);
    }

    function connectFromCtxMsg() {
        const m = aState.ctxMessage;
        closeMemberContextMenu();
        if (!m || !m.media_id) return;
        window.ZaynoraListenSync?.connectToHost?.(m.sender, {
            video_id: m.media_id,
            title: m.media_title || 'Paylaşılan Parça',
            thumb: m.media_thumb || ''
        });
    }

    async function openCreateChannelForCommunity(pubID) {
        if (getActiveDetail()?.community?.public_id !== pubID) {
            await window.ZaynoraCommunities.openCommunity(pubID);
        }
        window.ZaynoraCommunities.openCreateChannelModal();
    }

    async function leaveCommunityByID(pubID) {
        if (getActiveDetail()?.community?.public_id === pubID) {
            await window.ZaynoraCommunities.leaveCurrent();
            return;
        }
        try {
            await window.App.api(`/api/communities/${encodeURIComponent(pubID)}/leave`, { method: 'POST' });
            if (window.ZaynoraCommunities?.state?.mine) {
                window.ZaynoraCommunities.state.mine = window.ZaynoraCommunities.state.mine.filter((c) => c.public_id !== pubID);
                renderSidebarCommunities();
            }
            await window.ZaynoraCommunities.refreshCommunities();
            M3UI.showToast({ title: 'Topluluktan ayrıldın', icon: 'logout' });
        } catch (err) {
            M3UI.showToast({ title: 'Ayrılınamadı', body: err.message, icon: 'error' });
        }
    }

    function openBanModal(username) {
        const detail = getActiveDetail();
        const box = document.getElementById('commBanDialog');
        if (!detail || !box) return;
        const member = (detail.members || []).find((m) => m.username === username);
        aState.banTarget = username;
        box.innerHTML = `
            <div class="modal-header">
                <div>
                    <h2>Üyeyi Yasakla</h2>
                    <p><strong>${esc(member?.display_name || username)}</strong> topluluktan çıkarılıp yasaklanacak.</p>
                </div>
                <button class="m3-icon-btn" onclick="M3UI.closeModal('commBanModal')"><span class="ms-icon">close</span></button>
            </div>
            <label class="m3-field">
                <span>Yasaklama Sebebi (İsteğe Bağlı)</span>
                <input type="text" id="commBanReasonInput" class="m3-input" maxlength="140" placeholder="ör: Kurallara aykırı davranış" onkeydown="if(event.key==='Enter') ZaynoraCommunityAdmin.submitBanModal()">
            </label>
            <div class="modal-footer">
                <button type="button" class="m3-btn m3-btn-text" onclick="M3UI.closeModal('commBanModal')">Vazgeç</button>
                <button type="button" class="m3-btn m3-btn-filled" style="background:var(--md-dnd);color:#fff;" onclick="ZaynoraCommunityAdmin.submitBanModal()">Yasakla</button>
            </div>`;
        M3UI.openModal('commBanModal');
    }

    async function submitBanModal() {
        const target = aState.banTarget;
        if (!target) return;
        const reason = (document.getElementById('commBanReasonInput')?.value || '').trim();
        M3UI.closeModal('commBanModal');
        await window.ZaynoraCommunities.banMember(target, reason);
        aState.banTarget = null;
    }

    /* SCREEN SHARE QUALITY & SOURCE PICKER MODAL */
    function openScreenShareModal(mode = 'voice') {
        aState.screenShareMode = mode === 'dm' ? 'dm' : 'voice';
        renderScreenShareModal();
        M3UI.openModal('screenShareModal');
    }

    function setScreenOpt(key, val) {
        aState.screenOpts[key] = val;
        renderScreenShareModal();
    }

    function renderScreenShareModal() {
        const box = document.getElementById('screenShareDialog');
        if (!box) return;
        const o = aState.screenOpts;
        const card = (key, val, title, sub, active) =>
            `<button type="button" class="ss-option-card ${active ? 'active' : ''}" onclick="ZaynoraCommunityAdmin.setScreenOpt('${key}', ${typeof val === 'string' ? `'${val}'` : val})"><strong>${title}</strong><span>${sub}</span></button>`;

        box.innerHTML = `
            <div class="modal-header">
                <div>
                    <h2>Ekran Paylaşımı Ayarları</h2>
                    <p>Yayın kaynağını, çözünürlüğü, FPS değerini ve ekran sesini seç.</p>
                </div>
                <button class="m3-icon-btn" onclick="M3UI.closeModal('screenShareModal')"><span class="ms-icon">close</span></button>
            </div>

            <div class="m3-field">
                <label>Paylaşım Türü</label>
                <div class="ss-option-grid">
                    ${card('surface', 'monitor', 'Tüm Ekran', 'Masaüstü', o.surface === 'monitor')}
                    ${card('surface', 'window', 'Pencere', 'Tek uygulama', o.surface === 'window')}
                    ${card('surface', 'browser', 'Sekme', 'Tarayıcı', o.surface === 'browser')}
                </div>
            </div>

            <div class="ep-form-grid">
                <div class="m3-field">
                    <label>Çözünürlük</label>
                    <div class="ss-option-grid">
                        ${card('height', 480, '480p', 'Veri tasarrufu', o.height === 480)}
                        ${card('height', 720, '720p', 'HD Netlik', o.height === 720)}
                        ${card('height', 1080, '1080p', 'Full HD', o.height === 1080)}
                    </div>
                </div>
                <div class="m3-field">
                    <label>Kare Hızı</label>
                    <div class="ss-option-grid">
                        ${card('fps', 15, '15 FPS', 'Sunum', o.fps === 15)}
                        ${card('fps', 30, '30 FPS', 'Dengeli', o.fps === 30)}
                        ${card('fps', 60, '60 FPS', 'Akıcı Oyun', o.fps === 60)}
                    </div>
                </div>
            </div>

            <div class="m3-field">
                <label>Ekran Sesi</label>
                <div class="ss-option-grid" style="grid-template-columns:1fr 1fr;">
                    ${card('withAudio', true, 'Sesli Paylaş', 'Sistem / sekme sesi açık', o.withAudio === true)}
                    ${card('withAudio', false, 'Sessiz Paylaş', 'Yalnızca görüntü', o.withAudio === false)}
                </div>
            </div>

            <div class="ss-hint-banner">
                <span class="ms-icon">volume_up</span>
                <span>Tarayıcı penceresinde "Sistem / Sekme sesini paylaş" seçeneğini açık tutarak diğer üyelerin sesi duyup ses seviyesini ayarlamasını sağlayabilirsin.</span>
            </div>

            <div class="modal-footer">
                <button type="button" class="m3-btn m3-btn-text" onclick="M3UI.closeModal('screenShareModal')">İptal</button>
                <button type="button" class="m3-btn m3-btn-filled" onclick="ZaynoraCommunityAdmin.launchScreenShare()">
                    <span class="ms-icon">screen_share</span>
                    <span>Ekran Seç ve Paylaş</span>
                </button>
            </div>`;
    }

    function toggleShowBoostBar() {
        syncDraftFromInputs();
        if (aState.draft) aState.draft.show_boost_bar = !aState.draft.show_boost_bar;
        renderSettingsModal();
    }

    function launchScreenShare() {
        M3UI.closeModal('screenShareModal');
        if (aState.screenShareMode === 'dm') {
            window.ZaynoraDMCall?.startScreenShare?.({ ...aState.screenOpts });
        } else {
            window.ZaynoraVoice?.startScreenShare?.({ ...aState.screenOpts });
        }
    }

    document.addEventListener('pointerdown', (e) => {
        const menu = document.getElementById('commContextMenu');
        if (menu && !menu.classList.contains('hidden') && !menu.contains(e.target)) {
            closeMemberContextMenu();
        }
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeMemberContextMenu();
    });
    window.addEventListener('blur', closeMemberContextMenu);
    window.addEventListener('scroll', closeMemberContextMenu, true);

    window.ZaynoraCommunityAdmin = {
        renderSidebarCommunities,
        openSettingsModal,
        openSettingsModalForCommunity,
        getSettingsDetail,
        rerenderSettingsModal: () => {
            const sels = ['#communitySettingsDialog .cs-right-pane', '#communitySettingsDialog .cs-roles-list', '#communitySettingsDialog .cs-roles-editor', '#communitySettingsDialog .cs-role-editor', '#communitySettingsDialog .cs-content-body', '#communitySettingsDialog'];
            const saved = sels.map((s) => [s, document.querySelector(s)?.scrollTop || 0]);
            renderSettingsModal();
            const restore = () => saved.forEach(([s, top]) => { const el = document.querySelector(s); if (el && top > 0) el.scrollTop = top; });
            restore();
            requestAnimationFrame(restore);
        },
        syncUpdatedDetail,
        setSettingsTab,
        setDraftColor,
        setDraftPublic,
        toggleShowBoostBar,
        uploadCommAsset,
        clearCommAsset,
        rotateInviteInSettings,
        saveSettings,
        handleDeleteStep,
        unbanFromSettings,
        openMemberContextMenu,
        openCommunityContextMenu,
        openMessageContextMenu,
        openUserIdOnlyContextMenu,
        copyUserIdByUsername,
        copyCtxMessageText,
        connectFromCtxMsg,
        openCreateChannelForCommunity,
        leaveCommunityByID,
        closeMemberContextMenu,
        openBanModal,
        submitBanModal,
        openScreenShareModal,
        setScreenOpt,
        launchScreenShare
    };
})();
