/* ============================================================
   ZAYNORA Profile Showcase, Edit Profile, Decorations Store,
   Daily Credits & KLIPY GIF Picker
   ============================================================ */

(function () {
    const esc = (s) => M3UI.escapeHtml(s);
    let storeFilter = 'all';

    function setStoreFilter(cat) {
        storeFilter = cat || 'all';
        renderStore();
    }

    async function openProfileModal(username) {
        const { state } = window.App;
        let u = state.users.find((x) => x.username === username);
        if (!u || u.is_bot) {
            try {
                const fetched = await window.App.api(`/api/users/${encodeURIComponent(username)}`);
                if (fetched && fetched.username) u = fetched;
            } catch (_) {}
        }
        if (!u) {
            M3UI.showToast({ title: 'Profil açılamadı', body: 'Kullanıcı veya bot bulunamadı.', icon: 'person_off' });
            return;
        }
        window.currentOpenProfileUser = username;
        M3UI.openModal('profileModal', {
            onClose: () => {
                window.currentOpenProfileUser = null;
                closeProfileEffects();
            }
        });
        populateProfileModal(u);
    }

    function closeProfileEffects() {
        window.ZaynoraDecorations.stop(
            document.getElementById('profileDecorCanvas'),
            document.getElementById('profileEffectClip')
        );
        window.ZaynoraDecorations.stopAllIn?.(document.getElementById('profileModalBody'));
        window.ZaynoraDecorations.applyFrameOverlay?.(document.getElementById('profileFrameOverlay'), 'none');
    }

    function applyCardBgToEl(el, cardBg) {
        if (!el) return;
        const v = String(cardBg || '').trim();
        if (/^#[0-9a-fA-F]{6}$/.test(v)) {
            el.style.background = v;
            el.classList.add('has-custom-card-bg');
        } else {
            const m = /^grad:(#[0-9a-fA-F]{6}):(#[0-9a-fA-F]{6})$/.exec(v);
            if (m) {
                el.style.background = `linear-gradient(180deg, ${m[1]} 0%, ${m[2]} 100%)`;
                el.classList.add('has-custom-card-bg');
            } else {
                el.style.background = '';
                el.classList.remove('has-custom-card-bg');
            }
        }
    }

    function populateProfileModal(u, overrideItem, opts = {}) {
        const A = window.App;
        const { state } = A;
        document.getElementById('pmBannerWrap').setAttribute('style', A.getBannerCss(u));
        applyCardBgToEl(document.querySelector('#profileModal .profile-dialog'), u.card_bg_color);
        const decorCanvas = document.getElementById('profileDecorCanvas');
        if (!opts.keepDecorCanvas) {
            const effId = overrideItem && overrideItem.category === 'card' ? overrideItem.id : (u.active_effect || 'none');
            const effectClip = document.getElementById('profileEffectClip');
            window.ZaynoraDecorations.stop(decorCanvas, effectClip);
            window.ZaynoraDecorations.applyFrameOverlay?.(document.getElementById('profileFrameOverlay'), effId);
            if (effId && effId !== 'none') {
                const isSprite = window.ZaynoraDecorations.isWebGLSpriteEffect?.(effId);
                const opts = isSprite
                    ? { loop: false, oneShot: true, playMode: 'always', hostEl: effectClip }
                    : { loop: true };
                requestAnimationFrame(() => requestAnimationFrame(() => window.ZaynoraDecorations.start(decorCanvas, effId, opts)));
            }
        }

        const isMe = state.me && state.me.username === u.username;
        const st = A.statusInfo(u.status);
        const rel = A.friendRelation(u.username);
        const body = document.getElementById('profileModalBody');

        let actionBtns = '';
        const isBot = Boolean(u.is_bot);
        if (isBot) {
            actionBtns = '';
        } else if (isMe) {
            actionBtns = `<div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button class="m3-btn m3-btn-tonal small" onclick="M3UI.closeModal('profileModal');App.openEditProfileModal()"><span class="ms-icon">edit</span><span>Profili Düzenle</span></button>
                <button class="m3-btn m3-btn-outlined small" onclick="ZaynoraSocial.copyPartyLink()" title="Linki açan herkes çaldığın parçaya katılır"><span class="ms-icon">celebration</span><span>Parti Linki</span></button>
            </div>`;
        } else if (rel === 'blocked_by_me') {
            actionBtns = `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                <button class="m3-btn m3-btn-tonal small" onclick="ZaynoraRoomsDM.unblockUser('${esc(u.username)}').then(()=>App.openProfileModal('${esc(u.username)}'))">
                    <span class="ms-icon">lock_open</span><span>Engeli Kaldır</span>
                </button>
            </div>`;
        } else {
            const fBtn = rel === 'friend'
                ? `<button class="m3-btn m3-btn-outlined small" onclick="ZaynoraRoomsDM.removeFriend('${esc(u.username)}')">Arkadaş</button>`
                : rel === 'incoming' ? `<button class="m3-btn m3-btn-filled small" onclick="ZaynoraRoomsDM.respondFriend('${esc(u.username)}','accept')">Kabul Et</button>`
                : rel === 'outgoing' ? `<button class="m3-btn m3-btn-outlined small">İstek Gönderildi</button>`
                : `<button class="m3-btn m3-btn-tonal small" onclick="ZaynoraRoomsDM.sendFriendRequest('${esc(u.username)}')">Arkadaş Ekle</button>`;
            actionBtns = `<div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button class="m3-btn m3-btn-filled small" onclick="ZaynoraRoomsDM.openDMWith('${esc(u.username)}')">Mesaj</button>
                ${fBtn}
                ${state.me ? `<button class="m3-icon-btn" onclick="ZaynoraRoomsDM.blockUser('${esc(u.username)}').then(()=>App.openProfileModal('${esc(u.username)}'))" title="Engelle"><span class="ms-icon">block</span></button>` : ''}
            </div>`;
        }

        const pos = A.computeLivePosSec(u);
        const dur = u.media_duration_sec || 0;
        const pct = dur > 0 ? Math.min(100, (pos / dur) * 100) : 45;
        const uForDecor = overrideItem && overrideItem.category === 'avatar' ? { ...u, active_avatar_decor: overrideItem.id } : u;
        const bioDesc = isBot
            ? (u.long_description || u.short_description || u.bio || 'ZAYNORA Topluluk Botu')
            : (u.bio || 'Müzik keşfinde.');
        const badgesHtml = window.ZaynoraCommExtras?.renderBadgesHtml?.(u.badges, false) || '';
        const csHtml = u.custom_status ? (window.ZaynoraRichChat?.formatInlineEmojisOnly ? window.ZaynoraRichChat.formatInlineEmojisOnly(u.custom_status) : esc(u.custom_status)) : '';
        const botActivity = isBot && u.status !== 'offline' ? (u.media_title || u.custom_status || '') : '';
        const showMutualTab = Boolean(state.me && (!isMe || isBot));
        if (!opts.keepTab) window._pmActiveTab = 'about';
        const activeTab = window._pmActiveTab || 'about';

        let serverRolesHtml = '';
        let serverNickname = '';
        if (state.view === 'community-detail' && window.ZaynoraCommunities?.state?.activeDetail) {
            const det = window.ZaynoraCommunities.state.activeDetail;
            const mem = (det.members || []).find((m) => m.username === u.username);
            if (mem) {
                serverNickname = (mem.nickname || '').trim();
                const roleSet = new Set(mem.role_ids || []);
                const userRoles = (det.roles || [])
                    .filter((r) => !r.is_everyone && roleSet.has(r.id))
                    .slice()
                    .sort((a, b) => (b.position - a.position) || (b.id - a.id));
                const isCommOwner = det.community?.owner_username === u.username;
                if (isCommOwner || userRoles.length) {
                    serverRolesHtml = `
                        <div class="pm-roles-block">
                            <div class="pm-roles-label">SUNUCU ROLLERİ</div>
                            <div class="pm-roles-list">
                                ${isCommOwner ? `<span class="pm-role-pill is-owner"><span class="ms-icon" style="font-size:13px;">workspace_premium</span><span>Kurucu</span></span>` : ''}
                                ${userRoles.map((r) => `<span class="pm-role-pill" style="--rc:${esc(r.color || '#94A3B8')};"><i class="pm-role-dot"></i><span>${esc(r.name)}</span></span>`).join('')}
                            </div>
                        </div>`;
                }
            }
        }

        const aboutHtml = `
            ${!isBot && csHtml ? `<div class="pm-custom-status-box"><span>${csHtml}</span></div>` : ''}
            ${botActivity ? `<div class="pm-bot-activity"><span class="ms-icon" style="font-size:17px;">graphic_eq</span><span>${esc(botActivity)}</span></div>` : ''}
            <p style="font-size:13.5px;color:var(--md-on-surface-variant);white-space:pre-line;">${esc(bioDesc)}</p>
            ${serverRolesHtml}
            ${!isBot && u.media_id && u.status !== 'offline' ? `
                <div class="pm-now-playing" data-live-user="${esc(u.username)}" onclick="App.playLiveUserTrack('${esc(u.username)}')">
                    <div class="pm-np-row">
                        <img src="${esc(u.media_thumb)}" alt="">
                        <div style="min-width:0;flex:1;">
                            <div class="uc-media-live-row">${u.media_is_paused ? 'DURAKLATILDI' : 'ŞU AN DİNLİYOR · BİRLİKTE OYNAT'}</div>
                            <div style="font-weight:700;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(u.media_title)}</div>
                            <div style="font-size:12px;color:var(--md-on-surface-variant);">${esc(u.media_author)}</div>
                        </div>
                        <span class="ms-icon" style="font-size:28px;color:var(--md-primary);">play_circle</span>
                    </div>
                    <div class="live-progress-wrap">
                        <div class="live-progress-bar"><div class="live-progress-fill" style="width:${pct}%"></div></div>
                        <span class="live-progress-time">${dur > 0 ? `${window.ZaynoraPlayer.fmtTime(pos)} / ${window.ZaynoraPlayer.fmtTime(dur)}` : `${window.ZaynoraPlayer.fmtTime(pos)} CANLI`}</span>
                    </div>
                </div>` : ''}
            ${!isBot && window.ZaynoraSocial ? window.ZaynoraSocial.musicShowcasePlaceholder(u.username) : ''}`;

        const uDisplayObj = serverNickname ? { ...u, display_name: serverNickname } : u;
        const subIdentity = isBot
            ? (serverNickname ? `${u.display_name} · ${u.bot_tag || ('@' + u.username)}` : (u.bot_tag || ('@' + u.username)))
            : (serverNickname ? `${u.display_name} · @${u.username}` : `@${u.username}`);

        body.innerHTML = `
            <div class="pm-avatar-row">
                <div class="pm-avatar-ring">${A.renderAvatarWithDot(uForDecor, 78)}</div>
                ${actionBtns}
            </div>
            <h2 style="font-size:22px;margin-bottom:2px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <span>${window.ZaynoraUX ? window.ZaynoraUX.renderStyledName(uDisplayObj) : esc(uDisplayObj.display_name)}</span>
                ${window.ZaynoraProfilePopover?.renderGuildTagHtml?.(u.guild_tag) || ''}
                ${isBot ? `<span class="bot-badge ${(u.badges || []).some((b) => b.slug === 'verified_bot') ? 'is-verified' : ''}">${(u.badges || []).some((b) => b.slug === 'verified_bot') ? '<span class="ms-icon">check</span>' : ''}BOT</span>` : ''}
                ${badgesHtml}
            </h2>
            <div style="font-size:13.5px;color:var(--md-on-surface-variant);margin-bottom:4px;font-family:${isBot ? 'ui-monospace,SFMono-Regular,Consolas,monospace' : 'inherit'};">
                ${esc(subIdentity)}
            </div>
            ${showMutualTab ? `
                <div class="pm-tabs">
                    <button type="button" class="pm-tab-btn ${activeTab === 'about' ? 'active' : ''}" onclick="ZaynoraProfileStore.setProfileTab('about', '${esc(u.username)}')">Hakkında</button>
                    <button type="button" class="pm-tab-btn ${activeTab === 'mutual' ? 'active' : ''}" id="pmMutualTabBtn" onclick="ZaynoraProfileStore.setProfileTab('mutual', '${esc(u.username)}')">Ortak Topluluklar</button>
                </div>` : ''}
            <div id="pmTabAbout" class="${activeTab === 'about' ? '' : 'hidden'}">${aboutHtml}</div>
            ${showMutualTab ? `<div id="pmTabMutual" class="${activeTab === 'mutual' ? '' : 'hidden'}"><div class="pm-mutual-list" id="pmMutualList"><span class="muted small">Yükleniyor...</span></div></div>` : ''}`;
        A.activateAvatarDecorations(body);
        if (!isBot) window.ZaynoraSocial?.hydrateMusicShowcase?.(u.username);
        if (showMutualTab && !opts.keepDecorCanvas) {
            A.api(`/api/users/${encodeURIComponent(u.username)}/mutual-communities`).then((list) => {
                if (window.currentOpenProfileUser !== u.username) return;
                const arr = Array.isArray(list) ? list : [];
                const btn = document.getElementById('pmMutualTabBtn');
                if (btn) btn.textContent = `Ortak Topluluklar (${arr.length})`;
                const box = document.getElementById('pmMutualList');
                if (!box) return;
                box.innerHTML = arr.length ? arr.map((c) => `
                    <div class="pm-mutual-row" onclick="M3UI.closeModal('profileModal');ZaynoraCommunities.openCommunity('${esc(c.public_id)}')">
                        <div class="comm-emblem" style="width:34px;height:34px;border-radius:10px;background:${esc(c.icon_color || '#5B76E8')};overflow:hidden;flex-shrink:0;">
                            ${c.icon_url ? `<img src="${esc(c.icon_url)}" style="width:100%;height:100%;object-fit:cover;">` : esc((c.name || 'S')[0].toUpperCase())}
                        </div>
                        <div style="flex:1;min-width:0;">
                            <div style="font-weight:700;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(c.name)}</div>
                            <div style="font-size:11.5px;color:var(--md-on-surface-variant);">${c.members_count || 0} üye</div>
                        </div>
                        <span class="ms-icon" style="font-size:18px;color:var(--md-on-surface-variant);">chevron_right</span>
                    </div>`).join('') : `<div style="font-size:13px;color:var(--md-on-surface-variant);padding:12px 4px;">Henüz ortak topluluğunuz yok.</div>`;
            }).catch(() => {});
        }
    }

    function setProfileTab(tab) {
        window._pmActiveTab = tab === 'mutual' ? 'mutual' : 'about';
        document.getElementById('pmTabAbout')?.classList.toggle('hidden', window._pmActiveTab !== 'about');
        document.getElementById('pmTabMutual')?.classList.toggle('hidden', window._pmActiveTab !== 'mutual');
        document.querySelectorAll('#profileModalBody .pm-tab-btn').forEach((b, i) => {
            b.classList.toggle('active', (i === 0 && window._pmActiveTab === 'about') || (i === 1 && window._pmActiveTab === 'mutual'));
        });
    }

    function isMePremium() {
        return Boolean(window.App?.state?.me?.premium?.active);
    }

    function requirePremiumNotice() {
        M3UI.showToast({
            title: 'ZAYNORA Premium Gerekli',
            body: 'Avatar süsü, kart efekti, isim fontu, renk gradyanı ve hazır banner temaları yalnızca ZAYNORA Premium üyelerine açıktır.',
            icon: 'workspace_premium'
        });
    }

    function applyPremiumFieldLock(elId, unlocked) {
        const el = document.getElementById(elId);
        if (!el) return;
        el.querySelector(':scope > .ep-prem-lock-overlay')?.remove();
        el.classList.toggle('is-prem-locked', !unlocked);
        if (!unlocked) {
            const ov = document.createElement('div');
            ov.className = 'ep-prem-lock-overlay';
            ov.innerHTML = `
                <button type="button" class="ep-prem-lock-pill" title="ZAYNORA Premium ile aç" onclick="M3UI.closeModal('editProfileModal');App.navigate('store');">
                    <span class="ms-icon">lock</span>
                    <span>ZAYNORA Premium</span>
                    <span class="ep-prem-arrow ms-icon">arrow_forward</span>
                </button>`;
            el.appendChild(ov);
        }
    }

    function openEditProfileModal() {
        const A = window.App;
        const { state, BANNER_PRESETS, ACCENT_COLORS } = A;
        if (!state.me) { A.openAuthModal('login'); return; }
        const premUnlocked = isMePremium();
        state.editState = {
            banner_url: state.me.banner_url || 'preset:slate',
            avatar_url: state.me.avatar_url || '',
            accent_color: state.me.accent_color || '#5B76E8',
            active_effect: state.me.active_effect || 'none',
            active_avatar_decor: state.me.active_avatar_decor || 'none',
            active_nameplate: state.me.active_nameplate || 'none',
            name_font: state.me.name_font || 'default',
            name_gradient: state.me.name_gradient || 'none',
            card_bg_color: state.me.card_bg_color || '',
            active_guild_tag_comm_id: Number(state.me.active_guild_tag_comm_id || state.me.guild_tag?.community_id || 0),
            guild_tag_preview: state.me.guild_tag || null
        };
        document.getElementById('epDisplayName').value = state.me.display_name || '';
        document.getElementById('epBio').value = state.me.bio || '';

        const owned = new Set(state.me.owned_effects || []);
        const trialId = window.ZaynoraSocial?.trialEffectId?.();
        if (trialId) owned.add(trialId);
        const avatarOpts = [{ id: 'none', name: 'Süs Yok', subtitle: 'Temiz profil logosu' }, ...state.effects.filter((e) => e.category === 'avatar' && owned.has(e.id))];
        const cardOpts = [{ id: 'none', name: 'Efekt Yok', subtitle: 'Sade profil kartı' }, ...state.effects.filter((e) => e.category === 'card' && owned.has(e.id))];
        const plateOpts = [{ id: 'none', name: 'Plaka Yok', subtitle: 'Sade üye satırı' }, ...state.effects.filter((e) => e.category === 'nameplate' && owned.has(e.id))];

        state.editAvatarSelect = new M3UI.M3Select(document.getElementById('editAvatarDecorMount'), {
            value: state.editState.active_avatar_decor,
            options: avatarOpts.map((e) => ({ value: e.id, label: e.name, subtitle: e.subtitle, icon: e.id === 'none' ? 'block' : 'face_retouching_natural' })),
            onChange: (val) => {
                if (!isMePremium()) { requirePremiumNotice(); return; }
                state.editState.active_avatar_decor = val; refreshEditPreview();
            }
        });
        state.editEffectSelect = new M3UI.M3Select(document.getElementById('editEffectSelectMount'), {
            value: state.editState.active_effect,
            options: cardOpts.map((e) => ({ value: e.id, label: e.name, subtitle: e.subtitle, icon: e.id === 'none' ? 'block' : 'auto_awesome' })),
            onChange: (val) => {
                if (!isMePremium()) { requirePremiumNotice(); return; }
                state.editState.active_effect = val; refreshEditPreview();
            }
        });
        const npMount = document.getElementById('editNameplateMount');
        if (npMount) {
            state.editPlateSelect = new M3UI.M3Select(npMount, {
                value: state.editState.active_nameplate,
                options: plateOpts.map((e) => ({ value: e.id, label: e.name, subtitle: e.subtitle, icon: e.id === 'none' ? 'block' : 'badge' })),
                onChange: (val) => { state.editState.active_nameplate = val; refreshEditPreview(); }
            });
        }
        const fontMount = document.getElementById('editNameFontMount');
        if (fontMount && window.ZaynoraUX) {
            fontMount.innerHTML = window.ZaynoraUX.NAME_FONTS.map((f) => `
                <button type="button" class="name-style-chip ${state.editState.name_font === f.id ? 'active' : ''}" data-nf="${f.id}" style="font-family:${f.css};" onclick="ZaynoraProfileStore.selectNameFont('${f.id}')">${esc(f.label.split(' ')[0])}</button>`).join('');
        }
        const gradMount = document.getElementById('editNameGradMount');
        if (gradMount && window.ZaynoraUX) {
            const curG = state.editState.name_gradient || 'none';
            const customMatch = /^custom:(#[0-9a-fA-F]{6}):(#[0-9a-fA-F]{6})$/.exec(curG);
            const leftCol = customMatch ? customMatch[1] : '#7C9BFF';
            const rightCol = customMatch ? customMatch[2] : '#F472B6';
            gradMount.innerHTML = `
                <div class="ep-custom-grad-bar">
                    <label class="ep-color-pick"><span>1. Renk</span><input type="color" id="epGradLeft" value="${leftCol}" oninput="ZaynoraProfileStore.updateCustomGrad()"></label>
                    <label class="ep-color-pick"><span>2. Renk</span><input type="color" id="epGradRight" value="${rightCol}" oninput="ZaynoraProfileStore.updateCustomGrad()"></label>
                    <button type="button" class="m3-btn m3-btn-tonal small" onclick="ZaynoraProfileStore.updateCustomGrad()">Uygula</button>
                </div>
                <div class="name-style-grid">
                    ${window.ZaynoraUX.NAME_GRADIENTS.map((g) => `
                        <button type="button" class="name-style-chip ${curG === g.id ? 'active' : ''}" data-ng="${g.id}" onclick="ZaynoraProfileStore.selectNameGrad('${g.id}')">
                            <span style="${g.bg ? `background:${g.bg};-webkit-background-clip:text;background-clip:text;color:transparent;font-weight:800;` : ''}">${esc(g.label)}</span>
                        </button>`).join('')}
                </div>`;
        }

        document.getElementById('bannerPresetList').innerHTML = Object.entries(BANNER_PRESETS).map(([k, bg]) => `
            <button type="button" class="preset-btn ${state.editState.banner_url === k ? 'active' : ''}" data-preset="${k}" style="background:${bg}" onclick="App.selectPresetBanner('${k}')"></button>`).join('');
        document.getElementById('accentColorSwatches').innerHTML = `
            <button type="button" class="color-dot-btn is-transparent-swatch ${state.editState.accent_color === 'transparent' ? 'active' : ''}" data-col="transparent" title="Arkaplan Yok (Şeffaf PNG için)" onclick="App.selectAccentColor('transparent')"><span class="ms-icon" style="font-size:15px;">block</span></button>
            ${ACCENT_COLORS.map((c) => `<button type="button" class="color-dot-btn ${state.editState.accent_color === c ? 'active' : ''}" data-col="${c}" style="background:${c}" onclick="App.selectAccentColor('${c}')"></button>`).join('')}`;
        const gtMount = document.getElementById('editGuildTagMount');
        if (gtMount && window.ZaynoraProfilePopover?.mountProfileGuildTagPicker) {
            window.ZaynoraProfilePopover.mountProfileGuildTagPicker(gtMount, state.editState.active_guild_tag_comm_id, (cid, tagObj) => {
                state.editState.active_guild_tag_comm_id = cid;
                state.editState.guild_tag_preview = tagObj;
                refreshEditPreview();
            });
        }

        const cardBgMount = document.getElementById('editCardBgMount');
        if (cardBgMount) {
            const curBg = state.editState.card_bg_color || '';
            const gm = /^grad:(#[0-9a-fA-F]{6}):(#[0-9a-fA-F]{6})$/.exec(curBg);
            const c1 = gm ? gm[1] : (/^#[0-9a-fA-F]{6}$/.test(curBg) ? curBg : '#181c2b');
            const c2 = gm ? gm[2] : '#0f111a';
            const PRESET_BGS = [
                ['', 'Varsayılan', ''],
                ['#141926', 'Gece', '#141926'],
                ['grad:#1e1b4b:#0f172a', 'İndigo', 'linear-gradient(135deg,#1e1b4b,#0f172a)'],
                ['grad:#3b0764:#111827', 'Ametist', 'linear-gradient(135deg,#3b0764,#111827)'],
                ['grad:#450a0a:#140e12', 'Yakut', 'linear-gradient(135deg,#450a0a,#140e12)'],
                ['grad:#064e3b:#0d1717', 'Zümrüt', 'linear-gradient(135deg,#064e3b,#0d1717)']
            ];
            cardBgMount.innerHTML = `
                <div class="ep-custom-grad-bar">
                    <label class="ep-color-pick"><span>1. Renk</span><input type="color" id="epCardBg1" value="${c1}" oninput="ZaynoraProfileStore.updateCardBg('grad')"></label>
                    <label class="ep-color-pick"><span>2. Renk</span><input type="color" id="epCardBg2" value="${c2}" oninput="ZaynoraProfileStore.updateCardBg('grad')"></label>
                    <button type="button" class="m3-btn m3-btn-tonal small" onclick="ZaynoraProfileStore.updateCardBg('solid')">Düz</button>
                    <button type="button" class="m3-btn m3-btn-text small" onclick="ZaynoraProfileStore.selectCardBg('')">Sıfırla</button>
                </div>
                <div class="name-style-grid">
                    ${PRESET_BGS.map(([val, lbl, bg]) => `
                        <button type="button" class="name-style-chip ${curBg === val ? 'active' : ''}" data-cbg="${esc(val)}" onclick="ZaynoraProfileStore.selectCardBg('${esc(val)}')">
                            ${bg ? `<i class="cbg-swatch" style="background:${bg};"></i>` : ''}<span>${lbl}</span>
                        </button>`).join('')}
                </div>`;
        }

        ['epFieldBannerPresets', 'epFieldAvatarDecor', 'epFieldCardEffect', 'epFieldNameFont', 'epFieldNameGrad', 'epFieldCardBg']
            .forEach((id) => applyPremiumFieldLock(id, premUnlocked));

        M3UI.openModal('editProfileModal', {
            onClose: () => {
                window.ZaynoraDecorations.stop(document.getElementById('editDecorPreviewCanvas'), document.getElementById('editEffectClip'));
                const fr = document.getElementById('editFrameOverlay');
                if (fr) { fr.classList.add('hidden'); fr.removeAttribute('src'); }
            }
        });
        refreshEditPreview();
    }

    function refreshEditPreview() {
        const A = window.App;
        const { state } = A;
        applyCardBgToEl(document.querySelector('#editProfileModal .ep-preview-card'), state.editState.card_bg_color);
        document.getElementById('epPreviewBanner').setAttribute('style', A.getBannerCss({ ...state.me, ...state.editState }));
        const avHost = document.getElementById('epPreviewAvatar');
        avHost.innerHTML = A.renderAvatar({ ...state.me, avatar_url: state.editState.avatar_url, avatar_color: state.editState.accent_color, active_avatar_decor: state.editState.active_avatar_decor }, 56, 'pm-avatar-ring');
        A.activateAvatarDecorations(avHost);
        const nameHost = document.getElementById('epPreviewName');
        if (nameHost) {
            const liveDisp = document.getElementById('epDisplayName')?.value.trim() || state.me?.display_name || 'Kullanıcı';
            const previewUser = { display_name: liveDisp, name_font: state.editState.name_font, name_gradient: state.editState.name_gradient };
            nameHost.innerHTML = `
                <div class="ep-preview-disp" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                    ${window.ZaynoraUX ? window.ZaynoraUX.renderStyledName(previewUser) : esc(liveDisp)}
                    ${window.ZaynoraProfilePopover?.renderGuildTagHtml?.(state.editState.guild_tag_preview) || ''}
                </div>
                <div class="ep-preview-handle">@${esc(state.me?.username || '')}</div>`;
        }
        const cv = document.getElementById('editDecorPreviewCanvas');
        const clip = document.getElementById('editEffectClip');
        const effId = state.editState.active_effect || 'none';
        const editFrameEl = document.getElementById('editFrameOverlay');
        if (editFrameEl) {
            const effMeta = window.ZaynoraCosmeticCatalog?.getProfileEffect?.(effId);
            const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
            const frameSrc = reduced ? (effMeta?.framePosterUrl || effMeta?.frameUrl) : (effMeta?.frameUrl || effMeta?.framePosterUrl);
            if (effId !== 'none' && frameSrc) {
                editFrameEl.src = frameSrc;
                editFrameEl.classList.remove('hidden');
            } else {
                editFrameEl.classList.add('hidden');
                editFrameEl.removeAttribute('src');
            }
        }
        window.ZaynoraDecorations.stop(cv, clip);
        if (effId !== 'none') {
            const isSprite = window.ZaynoraDecorations.isWebGLSpriteEffect?.(effId);
            const opts = isSprite ? { loop: false, oneShot: true, playMode: 'always', hostEl: clip } : { loop: true };
            requestAnimationFrame(() => window.ZaynoraDecorations.start(cv, effId, opts));
        }
    }

    function selectPresetBanner(key) {
        if (!isMePremium()) { requirePremiumNotice(); return; }
        window.App.state.editState.banner_url = key;
        document.querySelectorAll('.preset-btn').forEach((b) => b.classList.toggle('active', b.dataset.preset === key));
        refreshEditPreview();
    }

    function selectAccentColor(col) {
        window.App.state.editState.accent_color = col;
        document.querySelectorAll('.color-dot-btn').forEach((b) => b.classList.toggle('active', b.dataset.col === col));
        refreshEditPreview();
    }

    function selectNameFont(id) {
        if (!isMePremium()) { requirePremiumNotice(); return; }
        window.App.state.editState.name_font = id;
        document.querySelectorAll('#editNameFontMount .name-style-chip').forEach((b) => b.classList.toggle('active', b.dataset.nf === id));
        refreshEditPreview();
    }

    function selectNameGrad(id) {
        if (!isMePremium()) { requirePremiumNotice(); return; }
        window.App.state.editState.name_gradient = id;
        document.querySelectorAll('#editNameGradMount .name-style-chip').forEach((b) => b.classList.toggle('active', b.dataset.ng === id));
        refreshEditPreview();
    }

    function updateCustomGrad() {
        if (!isMePremium()) { requirePremiumNotice(); return; }
        const l = document.getElementById('epGradLeft')?.value || '#7C9BFF';
        const r = document.getElementById('epGradRight')?.value || '#F472B6';
        window.App.state.editState.name_gradient = `custom:${l}:${r}`;
        document.querySelectorAll('#editNameGradMount .name-style-chip').forEach((b) => b.classList.remove('active'));
        refreshEditPreview();
    }

    function selectCardBg(val) {
        if (val && !isMePremium()) { requirePremiumNotice(); return; }
        window.App.state.editState.card_bg_color = val || '';
        document.querySelectorAll('#editCardBgMount .name-style-chip').forEach((b) => b.classList.toggle('active', (b.getAttribute('data-cbg') || '') === (val || '')));
        refreshEditPreview();
    }

    function updateCardBg(mode) {
        if (!isMePremium()) { requirePremiumNotice(); return; }
        const c1 = document.getElementById('epCardBg1')?.value || '#181c2b';
        const c2 = document.getElementById('epCardBg2')?.value || '#0f111a';
        window.App.state.editState.card_bg_color = mode === 'solid' ? c1 : `grad:${c1}:${c2}`;
        document.querySelectorAll('#editCardBgMount .name-style-chip').forEach((b) => b.classList.remove('active'));
        refreshEditPreview();
    }

    async function uploadProfileImage(input, kind) {
        let file = input.files?.[0];
        if (!file) return;
        input.value = '';
        if (window.ZaynoraImageCropper?.cropFile) {
            file = await window.ZaynoraImageCropper.cropFile(file, kind === 'banner'
                ? { title: 'Profil Bannerını Kırp', shape: 'banner' }
                : { title: 'Profil Fotoğrafını Kırp', shape: 'circle' });
            if (!file) return;
        }
        const fd = new FormData();
        fd.append('file', file);
        fd.append('kind', kind);
        try {
            const res = await window.App.api('/api/upload', { method: 'POST', body: fd });
            if (kind === 'avatar') window.App.state.editState.avatar_url = res.url;
            else window.App.state.editState.banner_url = res.url;
            refreshEditPreview();
            M3UI.showToast({ title: 'Görsel yüklendi', icon: 'check' });
        } catch (err) {
            M3UI.showToast({ title: 'Yükleme hatası', body: err.message, icon: 'error' });
        }
    }

    async function saveProfile() {
        const A = window.App;
        const { state } = A;
        try {
            const res = await A.api('/api/profile', {
                method: 'POST',
                body: JSON.stringify({
                    display_name: document.getElementById('epDisplayName').value.trim(),
                    bio: document.getElementById('epBio').value.trim(),
                    avatar_url: state.editState.avatar_url,
                    banner_url: state.editState.banner_url,
                    accent_color: state.editState.accent_color,
                    avatar_color: state.editState.accent_color,
                    active_effect: state.editState.active_effect,
                    active_avatar_decor: state.editState.active_avatar_decor,
                    active_nameplate: state.editState.active_nameplate,
                    name_font: state.editState.name_font,
                    name_gradient: state.editState.name_gradient,
                    card_bg_color: state.editState.card_bg_color || '',
                    active_guild_tag_comm_id: Number(state.editState.active_guild_tag_comm_id || 0)
                })
            });
            state.me = res.user;
            M3UI.closeModal('editProfileModal');
            await A.refreshUsers();
            A.renderUserControls();
            M3UI.showToast({ title: 'Profil güncellendi', icon: 'check_circle' });
        } catch (err) {
            M3UI.showToast({ title: 'Kaydedilemedi', body: err.message, icon: 'error' });
        }
    }

    /* STORE & EQUIP (v36: Delegated to ZAYNORA Premium TL Store) */
    function renderStore() {
        if (window.ZaynoraPremiumStoreV36?.renderStore) {
            window.ZaynoraPremiumStoreV36.renderStore(false);
        }
    }

    function previewEffectOnProfile(id) {
        const A = window.App;
        const eff = A.effectInfo(id);
        const u = A.state.me || A.state.users[0];
        if (!eff || !u) return;
        M3UI.openModal('profileModal', { onClose: closeProfileEffects });
        populateProfileModal(u, eff);
    }

    async function buyEffect(id) {
        if (window.ZaynoraPremiumStoreV36?.openCheckout) {
            window.ZaynoraPremiumStoreV36.openCheckout({ item_type: 'cosmetic', item_id: id });
        }
    }

    async function equipEffect(id, category) {
        const A = window.App;
        if (!A.state.me) { A.openAuthModal('login'); return; }
        const eff = A.effectInfo(id);
        try {
            const res = await A.api('/api/store/equip', {
                method: 'POST',
                body: JSON.stringify({ effect_id: id, category: category || eff?.category || '' })
            });
            if (res.user) A.state.me = res.user;
            A.renderUserControls();
            renderStore();
            A.refreshUsers();
            M3UI.showToast({ title: 'Profil süsü güncellendi', icon: 'auto_awesome' });
        } catch (err) {
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }

    function claimDailyCredits() { window.App?.navigate?.('store'); }
    function loadCreditLogs() {}
    function toggleCreditLogs() {}

    /* KLIPY GIF PICKER */
    function toggleGifPicker(context, anchorBtn) {
        const pop = document.getElementById('gifPickerPopover');
        const { state } = window.App;
        if (!pop) return;
        if (!pop.classList.contains('hidden') && state.gifPickerContext === context) { closeGifPicker(); return; }
        state.gifPickerContext = context;
        const rect = anchorBtn.getBoundingClientRect();
        pop.classList.remove('hidden');
        const w = Math.min(340, window.innerWidth - 24);
        const h = 370;
        const left = Math.max(12, Math.min(window.innerWidth - w - 12, rect.left));
        const top = rect.top > h + 16 ? rect.top - h - 8 : Math.min(window.innerHeight - h - 12, rect.bottom + 8);
        pop.style.left = `${left}px`;
        pop.style.top = `${top}px`;
        const inp = document.getElementById('gifSearchInput');
        if (inp) { inp.value = ''; setTimeout(() => inp.focus(), 50); }
        loadKlipyGifs('');
    }

    function closeGifPicker() {
        document.getElementById('gifPickerPopover')?.classList.add('hidden');
        window.App.state.gifPickerContext = null;
    }

    async function loadKlipyGifs(query) {
        const grid = document.getElementById('gifPickerGrid');
        if (!grid) return;
        grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:24px;color:var(--md-on-surface-variant);">GIF'ler yükleniyor...</div>`;
        try {
            const url = query ? `/api/gifs/search?q=${encodeURIComponent(query)}` : '/api/gifs/trending';
            const gifs = await window.App.api(url);
            grid.innerHTML = (gifs || []).map((g) => `
                <button type="button" class="gp-item" onclick="App.pickGif('${esc(g.url)}')">
                    <img src="${esc(g.preview_url || g.url)}" alt="${esc(g.title)}" loading="lazy">
                </button>`).join('') || `<div style="grid-column:1/-1;text-align:center;padding:24px;">Sonuç bulunamadı</div>`;
        } catch (err) {
            grid.innerHTML = `<div style="grid-column:1/-1;padding:16px;color:var(--md-dnd);">${esc(err.message)}</div>`;
        }
    }

    function pickGif(gifUrl) {
        const ctx = window.App.state.gifPickerContext;
        closeGifPicker();
        if (ctx === 'dm') window.ZaynoraRoomsDM.sendDM('', gifUrl);
        else if (ctx === 'room' && window.ZaynoraRoomsDM.state.activeRoomDetail) window.ZaynoraRoomsDM.sendRoomChat(window.ZaynoraRoomsDM.state.activeRoomDetail.room.id, gifUrl);
        else if (ctx === 'community') window.ZaynoraCommunities.sendMessage(gifUrl, '');
    }

    window.ZaynoraProfileStore = {
        openProfileModal,
        populateProfileModal,
        setProfileTab,
        openEditProfileModal,
        refreshEditPreview,
        selectPresetBanner,
        selectAccentColor,
        selectNameFont,
        selectNameGrad,
        updateCustomGrad,
        selectCardBg,
        updateCardBg,
        uploadProfileImage,
        saveProfile,
        setStoreFilter,
        renderStore,
        previewEffectOnProfile,
        buyEffect,
        equipEffect,
        claimDailyCredits,
        loadCreditLogs,
        toggleCreditLogs,
        toggleGifPicker,
        closeGifPicker,
        loadKlipyGifs,
        pickGif
    };
})();
