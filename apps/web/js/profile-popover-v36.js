/* ============================================================
   ZAYNORA v37:
   1. Clean Single-Layer Discord-Style Mini Profile Popover Card
      (Custom Card Bg Color/Gradient, Badges Underneath Username,
       Animated Badge Tooltips, Quick DM Opens DM Thread Silently)
   2. Uniform Dark Discord-Style GUILD TAG Pill (Max 4 Chars, No Color Picker)
   3. Profile Editor -> Searchable Compact Guild Tag Dropdown
   ============================================================ */
window.ZaynoraProfilePopover = (() => {
    'use strict';
    const esc = (s) => M3UI.escapeHtml(s);

    const FALLBACK_TAG_ICONS = [
        { id: 1, slug: 'bolt', name: 'Şimşek', icon: 'bolt', image_url: '' },
        { id: 2, slug: 'shield', name: 'Kalkan', icon: 'shield', image_url: '' },
        { id: 3, slug: 'workspace_premium', name: 'Taç', icon: 'workspace_premium', image_url: '' },
        { id: 4, slug: 'local_fire_department', name: 'Alev', icon: 'local_fire_department', image_url: '' },
        { id: 5, slug: 'diamond', name: 'Elmas', icon: 'diamond', image_url: '' },
        { id: 6, slug: 'star', name: 'Yıldız', icon: 'star', image_url: '' },
        { id: 7, slug: 'military_tech', name: 'Madalya', icon: 'military_tech', image_url: '' },
        { id: 8, slug: 'rocket_launch', name: 'Roket', icon: 'rocket_launch', image_url: '' },
        { id: 9, slug: 'music_note', name: 'Müzik', icon: 'music_note', image_url: '' },
        { id: 10, slug: 'favorite', name: 'Kalp', icon: 'favorite', image_url: '' },
        { id: 11, slug: 'gavel', name: 'Çekiç', icon: 'gavel', image_url: '' },
        { id: 12, slug: 'auto_awesome', name: 'Parıltı', icon: 'auto_awesome', image_url: '' }
    ];

    let activePopover = null;
    let activeGuildCard = null;
    let tagIconsCache = null;
    let tagIconsLoadedAt = 0;
    let tagIconsFetching = false;
    const tagDraft = { text: '', badge: 'bolt', loadedFor: '' };

    function isImgBadge(val) {
        const s = String(val || '').trim();
        return s.startsWith('/uploads/') || s.startsWith('http://') || s.startsWith('https://');
    }

    function renderBadgeGlyph(badge) {
        const val = String(badge || 'bolt').trim() || 'bolt';
        if (isImgBadge(val)) {
            return `<img class="gt-icon-img" src="${esc(val)}" alt="" loading="lazy">`;
        }
        return `<span class="ms-icon">${esc(val)}</span>`;
    }

    function getCardBgStyle(cardBg) {
        const v = String(cardBg || '').trim();
        if (!v) return '';
        if (/^#[0-9a-fA-F]{6}$/.test(v)) {
            return `--card-custom-bg:${v};background:${v};`;
        }
        const m = /^grad:(#[0-9a-fA-F]{6}):(#[0-9a-fA-F]{6})$/.exec(v);
        if (m) {
            return `--card-custom-bg:linear-gradient(180deg, ${m[1]} 0%, ${m[2]} 100%);background:linear-gradient(180deg, ${m[1]} 0%, ${m[2]} 100%);`;
        }
        return '';
    }

    /* ==================== 1. UNIFORM DARK DISCORD-STYLE GUILD TAG PILL ==================== */
    function renderGuildTagHtml(tag, extraCls = '') {
        if (!tag || !tag.text) return '';
        const pubId = tag.public_id || '';
        const clickAttr = pubId
            ? `onclick="event.stopPropagation();ZaynoraProfilePopover.openGuildCard(event,'${esc(pubId)}')" role="button" tabindex="0"`
            : '';
        return `<span class="zaynora-guild-tag ${extraCls}" title="${esc(tag.community_name || 'Sunucu Etiketi')} — Sunucu kartını aç" ${clickAttr}>${renderBadgeGlyph(tag.badge)}<span>${esc(tag.text)}</span></span>`;
    }

    async function ensureTagIconsLoaded(rerenderOnLoad = false) {
        const fresh = tagIconsCache && (Date.now() - tagIconsLoadedAt) < 15000;
        if (fresh || tagIconsFetching) return tagIconsCache || FALLBACK_TAG_ICONS;
        tagIconsFetching = true;
        try {
            const list = await window.App.api('/api/guild-tag-icons');
            if (Array.isArray(list) && list.length) {
                tagIconsCache = list;
                tagIconsLoadedAt = Date.now();
            }
        } catch (_) {
            if (!tagIconsCache) tagIconsCache = FALLBACK_TAG_ICONS;
        } finally {
            tagIconsFetching = false;
        }
        if (rerenderOnLoad) window.ZaynoraCommunityAdmin?.rerenderSettingsModal?.();
        return tagIconsCache || FALLBACK_TAG_ICONS;
    }

    function invalidateTagIconsCache() { tagIconsCache = null; }

    function positionFloating(el, ev, anchorEl, prefW = 340, prefH = 440) {
        if (window.innerWidth <= 640) {
            el.classList.add('is-mobile-sheet');
            el.style.left = '';
            el.style.top = '';
            return;
        }
        el.classList.remove('is-mobile-sheet');
        const rect = anchorEl?.getBoundingClientRect?.() || {
            left: ev?.clientX || 200, right: ev?.clientX || 200,
            top: ev?.clientY || 120, bottom: ev?.clientY || 140
        };
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const actualW = el.offsetWidth || prefW;
        const actualH = Math.min(el.offsetHeight || prefH, vh - 24);
        let left = rect.left - actualW - 14;
        if (left < 12) left = rect.right + 14;
        if (left + actualW > vw - 12) left = Math.max(12, vw - actualW - 12);
        let top = rect.top - 18;
        if (top + actualH > vh - 12) top = Math.max(12, vh - actualH - 12);
        top = Math.max(12, top);
        el.style.left = `${Math.round(left)}px`;
        el.style.top = `${Math.round(top)}px`;
    }

    function close() {
        if (activePopover) {
            window.ZaynoraDecorations?.stopAllIn?.(activePopover);
            activePopover.remove();
            activePopover = null;
        }
        document.getElementById('s36PopBackdrop')?.remove();
        document.getElementById('zaynoraBadgeTooltip')?.classList.remove('is-visible');
    }

    function closeGuildCard() {
        if (activeGuildCard) { activeGuildCard.remove(); activeGuildCard = null; }
    }

    /* ==================== 2. DISCORD-STYLE SINGLE-LAYER PROFILE POPOVER ==================== */
    async function open(username, ev, anchorEl = null) {
        if (!username) return;
        if (ev) ev.stopPropagation();
        close();
        closeGuildCard();

        const A = window.App;
        const me = A.state.me;
        const known = (A.state.users || []).find((u) => u.username === username)
            || (me?.username === username ? me : null);
        const detail = window.ZaynoraCommunities?.state?.activeDetail || null;
        const commMember = detail ? (detail.members || []).find((m) => m.username === username) : null;

        let u = known ? { ...known } : {
            username,
            display_name: commMember?.display_name || username,
            avatar_url: commMember?.avatar_url || '',
            avatar_color: commMember?.avatar_color || '#7C9BFF',
            accent_color: commMember?.avatar_color || '#7C9BFF',
            active_avatar_decor: commMember?.active_avatar_decor || 'none',
            active_nameplate: commMember?.active_nameplate || 'none',
            name_font: commMember?.name_font || 'default',
            name_gradient: commMember?.name_gradient || 'none',
            card_bg_color: '',
            status: commMember?.status || 'offline',
            is_bot: Boolean(commMember?.is_bot),
            badges: commMember?.badges || [],
            guild_tag: commMember?.guild_tag || null
        };

        if (window.innerWidth <= 640) {
            const bd = document.createElement('div');
            bd.id = 's36PopBackdrop';
            bd.className = 's36-pop-backdrop';
            bd.onclick = () => close();
            document.body.appendChild(bd);
        }

        const pop = document.createElement('div');
        pop.className = 's36-profile-popover';
        pop.setAttribute('data-pop-user', username);
        document.body.appendChild(pop);
        activePopover = pop;

        const renderInner = (userObj) => {
            if (!activePopover || activePopover !== pop) return;
            window.ZaynoraDecorations?.stopAllIn?.(pop);

            const effName = (commMember?.nickname || '').trim() || userObj.display_name || userObj.username;
            const nickDiff = commMember?.nickname && commMember.nickname.trim() && commMember.nickname.trim() !== userObj.display_name;
            const styledUser = { ...userObj, display_name: effName };
            const bannerCss = A.getBannerCss(userObj);
            const customCardBg = getCardBgStyle(userObj.card_bg_color);
            const hasCardFx = Boolean(window.ZaynoraDecorations?.hasCardEffect?.(userObj.active_effect));
            const isSpriteFx = hasCardFx && Boolean(window.ZaynoraDecorations?.isWebGLSpriteEffect?.(userObj.active_effect));
            const tagHtml = renderGuildTagHtml(userObj.guild_tag || commMember?.guild_tag);
            const badgesList = Array.isArray(userObj.badges) && userObj.badges.length ? userObj.badges : (commMember?.badges || []);
            const badgesHtml = window.ZaynoraCommExtras?.renderBadgesHtml?.(badgesList, false) || '';
            const customStatusHtml = userObj.custom_status
                ? (window.ZaynoraRichChat?.formatInlineEmojisOnly ? window.ZaynoraRichChat.formatInlineEmojisOnly(userObj.custom_status) : esc(userObj.custom_status))
                : '';

            const memberRoles = (commMember && Array.isArray(detail?.roles))
                ? (detail.roles || [])
                    .filter((r) => !r.is_everyone && (commMember.role_ids || []).includes(r.id))
                    .sort((a, b) => (b.position - a.position) || (b.id - a.id))
                : [];
            const isOwnerRole = Boolean(detail && detail.community?.owner_username === userObj.username);
            const isMe = Boolean(me && me.username === userObj.username);
            const canDM = Boolean(me && !isMe);
            const isVerifiedBot = Boolean(userObj.is_bot && badgesList.some((b) => b.slug === 'verified_bot'));

            pop.innerHTML = `
                <div class="s36-pop-card s37-discord-card ${customCardBg ? 'has-custom-bg' : ''}" style="${customCardBg}">
                    ${hasCardFx ? (isSpriteFx
                        ? `<div class="s36-pop-card-fx uc-effect-clip" id="s36PopCardFx"></div>`
                        : `<canvas class="s36-pop-card-fx" id="s36PopCardFx"></canvas>`) : ''}
                    <div class="s36-pop-banner" style="${bannerCss}">
                        <div class="s36-pop-banner-scrim"></div>
                        <button type="button" class="s36-pop-close" onclick="ZaynoraProfilePopover.close()" title="Kapat">
                            <span class="ms-icon">close</span>
                        </button>
                    </div>
                    <div class="s36-pop-body s37-unified-body">
                        <div class="s36-pop-av-row">
                            <button type="button" class="s36-pop-av-btn" title="Tam Profili Aç" onclick="ZaynoraProfilePopover.openFullProfile('${esc(userObj.username)}')">
                                ${A.renderAvatarWithDot(userObj, 78)}
                            </button>
                        </div>

                        <div class="s36-pop-ident">
                            <button type="button" class="s36-pop-name-btn" title="Tam Profili Aç" onclick="ZaynoraProfilePopover.openFullProfile('${esc(userObj.username)}')">
                                ${A.renderStyledName(styledUser, effName)}
                            </button>
                            ${userObj.is_bot ? `<span class="bot-badge ${isVerifiedBot ? 'is-verified' : ''}">${isVerifiedBot ? '<span class="ms-icon">check</span>' : ''}BOT</span>` : ''}
                            ${tagHtml}
                        </div>

                        <div class="s37-pop-handle-line">@${esc(userObj.username)}${nickDiff ? ` · ${esc(userObj.display_name)}` : ''}</div>

                        ${badgesHtml ? `<div class="s37-pop-badges-tray">${badgesHtml}</div>` : ''}

                        ${customStatusHtml ? `<div class="s37-pop-status-line">${customStatusHtml}</div>` : ''}

                        ${userObj.media_id && userObj.status !== 'offline' ? `
                            <div class="s36-pop-music">
                                <img src="${esc(userObj.media_thumb || '')}" alt="">
                                <div style="min-width:0;flex:1;">
                                    <div class="s36-pop-music-k">${userObj.media_is_paused ? 'DURAKLATILDI' : 'DİNLİYOR'}</div>
                                    <div class="s36-pop-music-t">${esc(userObj.media_title || 'Müzik')}</div>
                                    <div class="s36-pop-music-a">${esc(userObj.media_author || 'YouTube')}</div>
                                </div>
                                <button type="button" class="m3-icon-btn xs" title="Birlikte Dinle / Çal" onclick="ZaynoraProfilePopover.close();App.playFromUser('${esc(userObj.username)}')">
                                    <span class="ms-icon">play_arrow</span>
                                </button>
                            </div>` : ''}

                        ${userObj.bio ? `<p class="s37-pop-bio">${esc(userObj.bio)}</p>` : ''}

                        ${(isOwnerRole || memberRoles.length) ? `
                            <div class="s37-roles-box">
                                <div class="s36-pop-sec-lbl">ROLLER</div>
                                <div class="s36-pop-roles">
                                    ${isOwnerRole ? `<span class="s36-role-chip is-owner"><i style="background:#F59E0B;"></i>Kurucu</span>` : ''}
                                    ${memberRoles.map((r) => `<span class="s36-role-chip"><i style="background:${esc(r.color || '#94A3B8')};"></i>${esc(r.name)}</span>`).join('')}
                                </div>
                            </div>` : ''}

                        <div class="s37-pop-foot-row">
                            ${canDM ? `
                                <form class="s36-pop-dm-form" onsubmit="ZaynoraProfilePopover.sendQuickDM(event,'${esc(userObj.username)}')">
                                    <input type="text" class="s36-pop-dm-input" id="s36QuickDmInput" maxlength="600" placeholder="Mesaj @${esc(userObj.username)}" autocomplete="off">
                                    <button type="submit" class="m3-icon-btn xs" title="Gönder"><span class="ms-icon">send</span></button>
                                </form>` : (isMe ? `
                                <button type="button" class="m3-btn m3-btn-tonal small s38-edit-self-btn" style="flex:1;" onclick="ZaynoraProfilePopover.close();App.openEditProfileModal()">
                                    <span class="ms-icon">edit</span><span>Profili Düzenle</span>
                                </button>` : `<div style="flex:1;"></div>`)}
                            <button type="button" class="s37-pop-full-ico" title="Tam Profili Görüntüle" onclick="ZaynoraProfilePopover.openFullProfile('${esc(userObj.username)}')">
                                <span class="ms-icon">person</span>
                            </button>
                        </div>
                    </div>
                </div>`;

            positionFloating(pop, ev, anchorEl, 336, 440);
            A.activateAvatarDecorations(pop);
            requestAnimationFrame(() => {
                const cFx = document.getElementById('s36PopCardFx');
                if (cFx && hasCardFx) {
                    window.ZaynoraDecorations?.start?.(cFx, userObj.active_effect, isSpriteFx
                        ? { oneShot: true, playMode: 'always', hostEl: cFx }
                        : { loop: true });
                }
                positionFloating(pop, ev, anchorEl, 336, 440);
            });
        };

        renderInner(u);
        try {
            const fresh = await A.api(`/api/users/${encodeURIComponent(username)}`);
            if (fresh && activePopover === pop) renderInner(fresh);
        } catch (_) { }
    }

    function openFullProfile(username) {
        close();
        window.App?.openProfileModal?.(username);
    }

    async function sendQuickDM(ev, receiver) {
        ev.preventDefault();
        ev.stopPropagation();
        const form = ev.currentTarget || ev.target;
        const inp = form?.querySelector?.('.s36-pop-dm-input') || document.getElementById('s36QuickDmInput');
        const content = (inp?.value || '').trim();
        if (!content) return;
        inp.disabled = true;
        try {
            await window.App.api('/api/dm/send', {
                method: 'POST',
                body: JSON.stringify({ receiver, content })
            });
            inp.value = '';
            close();
            await window.ZaynoraRoomsDM?.openDMWith?.(receiver);
        } catch (err) {
            M3UI.showToast({ title: 'Mesaj Gönderilemedi', body: err.message, icon: 'error' });
        } finally {
            if (inp) inp.disabled = false;
        }
    }

    function renderDiscoverCardHtml(userObj) {
        const A = window.App;
        const me = A.state.me;
        const bannerCss = A.getBannerCss(userObj);
        const customCardBg = getCardBgStyle(userObj.card_bg_color);
        const hasCardFx = Boolean(window.ZaynoraDecorations?.hasCardEffect?.(userObj.active_effect));
        const isSpriteFx = hasCardFx && Boolean(window.ZaynoraDecorations?.isWebGLSpriteEffect?.(userObj.active_effect));
        const tagHtml = renderGuildTagHtml(userObj.guild_tag);
        const badgesList = Array.isArray(userObj.badges) ? userObj.badges : [];
        const badgesHtml = window.ZaynoraCommExtras?.renderBadgesHtml?.(badgesList, false) || '';
        const customStatusHtml = userObj.custom_status
            ? (window.ZaynoraRichChat?.formatInlineEmojisOnly ? window.ZaynoraRichChat.formatInlineEmojisOnly(userObj.custom_status) : esc(userObj.custom_status))
            : '';
        const isMe = Boolean(me && me.username === userObj.username);
        const canDM = Boolean(me && !isMe);
        const isVerifiedBot = Boolean(userObj.is_bot && badgesList.some((b) => b.slug === 'verified_bot'));
        const activeRoom = userObj.current_room_id ? (A.state.rooms || []).find((r) => r.id === userObj.current_room_id) : null;

        let musicHtml = '';
        if (userObj.media_id && userObj.status !== 'offline') {
            const pos = A.computeLivePosSec ? A.computeLivePosSec(userObj) : 0;
            const dur = userObj.media_duration_sec || 0;
            const pct = dur > 0 ? Math.min(100, (pos / dur) * 100) : 45;
            const timeLabel = dur > 0
                ? `${window.ZaynoraPlayer?.fmtTime?.(pos) || '0:00'} / ${window.ZaynoraPlayer?.fmtTime?.(dur) || '0:00'}`
                : `${window.ZaynoraPlayer?.fmtTime?.(pos) || '0:00'} CANLI`;
            musicHtml = `
                <div class="s36-pop-music s38-disc-music" data-live-user="${esc(userObj.username)}" onclick="event.stopPropagation();App.playLiveUserTrack('${esc(userObj.username)}')" title="Aynı saniyeden birlikte dinle">
                    <img src="${esc(userObj.media_thumb || `https://i.ytimg.com/vi/${userObj.media_id}/hqdefault.jpg`)}" alt="" loading="lazy">
                    <div style="min-width:0;flex:1;">
                        <div class="s36-pop-music-k">${userObj.media_is_paused ? 'DURAKLATILDI' : 'CANLI DİNLİYOR'}</div>
                        <div class="s36-pop-music-t">${esc(userObj.media_title || 'Müzik')}</div>
                        <div class="s36-pop-music-a">${esc(userObj.media_author || 'YouTube')}</div>
                        <div class="live-progress-wrap" style="margin-top:4px;">
                            <div class="live-progress-bar"><div class="live-progress-fill" style="width:${pct}%"></div></div>
                            <span class="live-progress-time">${timeLabel}</span>
                        </div>
                    </div>
                    <button type="button" class="m3-icon-btn xs" title="Birlikte Dinle / Çal" onclick="event.stopPropagation();App.playLiveUserTrack('${esc(userObj.username)}')">
                        <span class="ms-icon">play_arrow</span>
                    </button>
                </div>`;
        } else if (activeRoom) {
            musicHtml = `
                <div class="s36-pop-music s38-disc-room" onclick="event.stopPropagation();App.openRoomById?.(${activeRoom.id})">
                    <span class="ms-icon" style="color:var(--md-primary);font-size:22px;">podcasts</span>
                    <div style="min-width:0;flex:1;">
                        <div class="s36-pop-music-k">CANLI ODADA</div>
                        <div class="s36-pop-music-t">${esc(activeRoom.title)}</div>
                    </div>
                </div>`;
        }

        return `
            <article class="s36-pop-card s37-discord-card s38-discover-pop-card user-card ${customCardBg ? 'has-custom-bg' : ''}"
                     style="${customCardBg}"
                     onclick="App.openProfileModal('${esc(userObj.username)}')"
                     oncontextmenu="ZaynoraCommunityAdmin.openUserIdOnlyContextMenu(event, '${esc(userObj.username)}', '${esc(userObj.display_name || userObj.username)}', '${esc(userObj.public_id || '')}')">
                ${hasCardFx ? (isSpriteFx
                    ? `<div class="s36-pop-card-fx uc-effect-clip" data-card-effect="${esc(userObj.active_effect)}"></div>`
                    : `<canvas class="s36-pop-card-fx" data-card-fx="${esc(userObj.active_effect)}"></canvas>`) : ''}
                <div class="s36-pop-banner" style="${bannerCss}">
                    <div class="s36-pop-banner-scrim"></div>
                </div>
                <div class="s36-pop-body s37-unified-body">
                    <div class="s36-pop-av-row">
                        <button type="button" class="s36-pop-av-btn" title="Tam Profili Aç" onclick="event.stopPropagation();App.openProfileModal('${esc(userObj.username)}')">
                            ${A.renderAvatarWithDot(userObj, 76)}
                        </button>
                    </div>
                    <div class="s36-pop-ident">
                        <button type="button" class="s36-pop-name-btn" title="Tam Profili Aç" onclick="event.stopPropagation();App.openProfileModal('${esc(userObj.username)}')">
                            ${A.renderStyledName(userObj, userObj.display_name || userObj.username)}
                        </button>
                        ${userObj.is_bot ? `<span class="bot-badge ${isVerifiedBot ? 'is-verified' : ''}">${isVerifiedBot ? '<span class="ms-icon">check</span>' : ''}BOT</span>` : ''}
                        ${tagHtml}
                    </div>
                    <div class="s37-pop-handle-line">@${esc(userObj.username)}</div>
                    ${badgesHtml ? `<div class="s37-pop-badges-tray">${badgesHtml}</div>` : ''}
                    ${customStatusHtml ? `<div class="s37-pop-status-line">${customStatusHtml}</div>` : ''}
                    ${musicHtml}
                    ${userObj.bio ? `<p class="s37-pop-bio">${esc(userObj.bio)}</p>` : ''}
                    <div class="s37-pop-foot-row s38-disc-foot" onclick="event.stopPropagation()">
                        ${canDM ? `
                            <form class="s36-pop-dm-form" onsubmit="ZaynoraProfilePopover.sendQuickDM(event,'${esc(userObj.username)}')">
                                <input type="text" class="s36-pop-dm-input" maxlength="600" placeholder="Mesaj @${esc(userObj.username)}" autocomplete="off">
                                <button type="submit" class="m3-icon-btn xs" title="Gönder"><span class="ms-icon">send</span></button>
                            </form>` : (isMe ? `
                            <button type="button" class="m3-btn m3-btn-tonal small s38-edit-self-btn" style="flex:1;" onclick="event.stopPropagation();App.openEditProfileModal()">
                                <span class="ms-icon">edit</span><span>Profili Düzenle</span>
                            </button>` : `<div style="flex:1;"></div>`)}
                        <button type="button" class="s37-pop-full-ico" title="Tam Profili Görüntüle" onclick="event.stopPropagation();App.openProfileModal('${esc(userObj.username)}')">
                            <span class="ms-icon">person</span>
                        </button>
                    </div>
                </div>
            </article>`;
    }

    /* ==================== 3. SERVER MINI-PROFILE POPOVER (GUILD TAG CLICK) ==================== */
    async function openGuildCard(ev, pubId) {
        if (ev) ev.stopPropagation();
        closeGuildCard();
        if (!pubId) return;
        const anchor = ev?.currentTarget || ev?.target || null;
        const card = document.createElement('div');
        card.className = 's36-guild-popover';
        card.innerHTML = `<div class="s36-gp-loading">Sunucu bilgisi yükleniyor...</div>`;
        document.body.appendChild(card);
        activeGuildCard = card;
        positionFloating(card, ev, anchor, 310, 300);

        try {
            const g = await window.App.api(`/api/communities/${encodeURIComponent(pubId)}/card`);
            if (activeGuildCard !== card) return;
            const bg = g.banner_url
                ? `background-image:url('${esc(g.banner_url)}');background-size:cover;background-position:center;`
                : `background:linear-gradient(135deg, ${esc(g.icon_color || '#7C9BFF')}, #15192a);`;
            const iconHtml = g.icon_url
                ? `<img src="${esc(g.icon_url)}" alt="${esc(g.name)}">`
                : `<span>${esc((g.name || 'S')[0].toUpperCase())}</span>`;
            const tagPill = g.guild_tag_text ? renderGuildTagHtml({
                text: g.guild_tag_text, badge: g.guild_tag_badge, community_name: g.name
            }) : '';
            card.innerHTML = `
                <div class="s36-gp-banner" style="${bg}">
                    <button type="button" class="s36-pop-close" onclick="ZaynoraProfilePopover.closeGuildCard()"><span class="ms-icon">close</span></button>
                </div>
                <div class="s36-gp-body">
                    <div class="s36-gp-head">
                        <div class="s36-gp-ico" style="background:${esc(g.icon_color || '#7C9BFF')};">${iconHtml}</div>
                        <span class="s36-gp-lvl"><span class="ms-icon">bolt</span> ${g.boost_level || 0}. Seviye</span>
                    </div>
                    <div class="s36-gp-title-row">
                        <strong>${esc(g.name)}</strong>
                        ${tagPill}
                    </div>
                    <p class="s36-gp-desc">${esc(g.description || 'ZAYNORA Topluluğu')}</p>
                    <div class="s36-gp-stats">
                        <span><i style="background:#22C55E;"></i> ${g.online_count || 0} Çevrimiçi</span>
                        <span><i style="background:#94A3B8;"></i> ${g.members_count || 0} Üye</span>
                    </div>
                    <div class="s36-gp-actions">
                        ${g.is_member ? `
                            <button type="button" class="m3-btn m3-btn-filled small full" onclick="ZaynoraProfilePopover.closeGuildCard();ZaynoraProfilePopover.close();ZaynoraCommunities.openCommunity('${esc(g.public_id)}')">
                                <span class="ms-icon">forum</span><span>Sunucuyu Aç</span>
                            </button>` : (g.is_public ? `
                            <button type="button" class="m3-btn m3-btn-filled small full" onclick="ZaynoraProfilePopover.joinFromGuildCard('${esc(g.public_id)}')">
                                <span class="ms-icon">group_add</span><span>Sunucuya Katıl</span>
                            </button>` : `<div class="muted-hint" style="font-size:12px;">Bu sunucu yalnızca davetle katılıma açıktır.</div>`)}
                    </div>
                </div>`;
            positionFloating(card, ev, anchor, 310, 320);
        } catch (err) {
            if (activeGuildCard === card) card.innerHTML = `<div class="s36-gp-loading">${esc(err.message || 'Sunucu yüklenemedi')}</div>`;
        }
    }

    async function joinFromGuildCard(pubId) {
        try {
            await window.App.api(`/api/communities/${encodeURIComponent(pubId)}/join`, { method: 'POST' });
            closeGuildCard();
            close();
            await window.ZaynoraCommunities?.refreshCommunities?.();
            window.ZaynoraCommunities?.openCommunity?.(pubId);
            M3UI.showToast({ title: 'Topluluğa Katıldın!', icon: 'group_add' });
        } catch (err) {
            M3UI.showToast({ title: 'Katılınamadı', body: err.message, icon: 'error' });
        }
    }

    /* ==================== 4. LEVEL 3 SERVER "GUILD TAG" EDITOR TAB (MAX 4 CHARS, NO COLOR) ==================== */
    function renderGuildTagSettingsTab(detail) {
        const comm = detail?.community;
        if (!comm) return '';
        const boostCnt = Number(comm.boost_count || 0);
        const unlocked = Number(comm.boost_level || 0) >= 3;

        if (!unlocked) {
            const pct = Math.min(100, Math.round((boostCnt / 14) * 100));
            return `
                <div class="s36-gt-locked">
                    <div class="s36-gt-lock-orb"><span class="ms-icon">workspace_premium</span></div>
                    <h3>GUILD TAG — 3. Seviye Sunucu Özelliği</h3>
                    <p>Sunucuna özel 2-4 karakterli ve ikonlu bir <strong>GUILD TAG</strong> oluştur! Üyelerin bu etiketi profillerinde ve tüm sunucularda isimlerinin yanında sergileyebilir.</p>
                    <div class="s36-gt-prog">
                        <div class="s36-gt-prog-top"><span>Mevcut Takviye</span><strong class="mono">${boostCnt} / 14 Takviye</strong></div>
                        <div class="comm-boost-track"><div class="comm-boost-fill" style="width:${pct}%"></div></div>
                    </div>
                    <button type="button" class="m3-btn m3-btn-filled" onclick="M3UI.closeModal('communitySettingsModal');ZaynoraCommExtras.openBoostModal()">
                        <span class="ms-icon">bolt</span><span>Sunucuyu Takviye Et</span>
                    </button>
                </div>`;
        }

        if (!tagIconsCache || (Date.now() - tagIconsLoadedAt) >= 15000) ensureTagIconsLoaded(true);
        const icons = tagIconsCache || FALLBACK_TAG_ICONS;

        if (tagDraft.loadedFor !== comm.public_id) {
            tagDraft.loadedFor = comm.public_id;
            tagDraft.text = (comm.guild_tag_text || '').slice(0, 4);
            tagDraft.badge = comm.guild_tag_badge || 'bolt';
        }
        const me = window.App.state.me || { display_name: 'Kurucu', username: 'owner', avatar_color: '#7C9BFF' };
        const previewTag = { text: tagDraft.text || 'TAG', badge: tagDraft.badge, community_name: comm.name };
        const npCls = window.ZaynoraUX?.getNameplateClass?.(me) || '';
        const npBg = window.ZaynoraUX?.renderNameplateLayer?.(me) || '';

        return `
            <div class="s36-gt-editor">
                <div class="s36-gt-preview-box">
                    <div class="s36-gt-pv-lbl">CANLI ÖNİZLEME (SENİN PROFİLİNLE)</div>
                    <div class="s36-gt-pv-row ${npCls}" id="s36GtLiveRow">
                        ${npBg}
                        ${window.App.renderAvatar(me, 40)}
                        <div style="min-width:0;flex:1;">
                            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                                ${window.App.renderStyledName(me, me.display_name)}
                                <span id="s36GtLivePill">${renderGuildTagHtml(previewTag)}</span>
                            </div>
                            <span style="font-size:12px;color:var(--md-on-surface-variant);">@${esc(me.username)} · ${esc(comm.name)}</span>
                        </div>
                    </div>
                </div>

                <label class="m3-field">
                    <span>GUILD TAG Metni (Maks 4 Karakter · Harf/Rakam · Kaldırmak için boş bırak)</span>
                    <input type="text" id="s36GtTextInp" class="m3-input mono" maxlength="4" value="${esc(tagDraft.text)}"
                        placeholder="ÖRN: SNR, UMAY, CODE" style="text-transform:uppercase;font-weight:800;letter-spacing:.08em;"
                        oninput="ZaynoraProfilePopover.onTagDraftInput(this.value)">
                </label>

                <div class="m3-field" style="margin-top:12px;">
                    <span>Etiket İkonu (${icons.length} İkon)</span>
                    <div class="s36-gt-badge-grid">
                        ${icons.map((ic) => {
            const val = (ic.image_url && ic.image_url.trim()) ? ic.image_url.trim() : (ic.icon || 'bolt');
            const active = tagDraft.badge === val;
            return `
                                <button type="button" class="s36-gt-badge-btn ${active ? 'active' : ''}"
                                    title="${esc(ic.name || ic.slug)}"
                                    onclick="ZaynoraProfilePopover.setTagDraftBadge('${esc(val)}')">
                                    ${ic.image_url
                    ? `<img src="${esc(ic.image_url)}" alt="${esc(ic.name || '')}">`
                    : `<span class="ms-icon">${esc(ic.icon || 'bolt')}</span>`}
                                </button>`;
        }).join('')}
                    </div>
                </div>

                <div class="form-error" id="s36GtErr"></div>
                <div class="modal-footer" style="margin-top:14px;">
                    <button type="button" class="m3-btn m3-btn-filled" onclick="ZaynoraProfilePopover.saveGuildTag('${esc(comm.public_id)}')">
                        <span class="ms-icon">save</span><span>GUILD TAG'i Kaydet</span>
                    </button>
                </div>
            </div>`;
    }

    function updateTagLivePill() {
        const el = document.getElementById('s36GtLivePill');
        if (el) el.innerHTML = renderGuildTagHtml({ text: tagDraft.text || 'TAG', badge: tagDraft.badge });
    }

    function onTagDraftInput(val) {
        tagDraft.text = String(val || '').toUpperCase().replace(/[^A-Z0-9ÇĞİÖŞÜ]/g, '').slice(0, 4);
        const inp = document.getElementById('s36GtTextInp');
        if (inp && inp.value !== tagDraft.text) inp.value = tagDraft.text;
        updateTagLivePill();
    }

    function setTagDraftBadge(val) {
        tagDraft.badge = val;
        window.ZaynoraCommunityAdmin?.rerenderSettingsModal?.();
    }

    async function saveGuildTag(pubId) {
        const errEl = document.getElementById('s36GtErr');
        if (errEl) errEl.textContent = '';
        try {
            const updated = await window.App.api(`/api/communities/${encodeURIComponent(pubId)}/guild-tag`, {
                method: 'POST',
                body: JSON.stringify({ text: tagDraft.text, badge: tagDraft.badge, color: '#E2E8F0' })
            });
            window.ZaynoraCommunityAdmin?.syncUpdatedDetail?.(updated);
            M3UI.showToast({ title: 'GUILD TAG Güncellendi!', body: tagDraft.text ? `Etiket: [${tagDraft.text}]` : 'GUILD TAG kaldırıldı.', icon: 'verified' });
        } catch (err) {
            if (errEl) errEl.textContent = err.message;
        }
    }

    /* ==================== 5. PROFILE EDITOR COMPACT SEARCHABLE GUILD TAG DROPDOWN ==================== */
    async function mountProfileGuildTagPicker(mountEl, selectedCommId, onChange) {
        if (!mountEl) return;
        mountEl.innerHTML = `<div class="muted-hint" style="font-size:12px;">Sunucu etiketleri yükleniyor...</div>`;
        let tags = [];
        try { tags = await window.App.api('/api/me/available-guild-tags'); } catch (_) { }
        if (!Array.isArray(tags) || !tags.length) {
            mountEl.innerHTML = `<div class="muted-hint" style="font-size:12px;">Şu anda 3. Seviye (14+ Takviye) GUILD TAG tanımlı bir sunucuda bulunmuyorsun.</div>`;
            return;
        }
        let cur = Number(selectedCommId || 0);
        let isOpen = false;
        let query = '';

        const renderSrvThumb = (t) => {
            if (t.icon_url) return `<img class="s37-gt-srv-img" src="${esc(t.icon_url)}" alt="">`;
            const col = t.icon_color && t.icon_color !== 'transparent' ? t.icon_color : '#5B76E8';
            return `<span class="s37-gt-srv-init" style="background:${esc(col)};">${esc((t.community_name || 'S')[0].toUpperCase())}</span>`;
        };

        const paint = () => {
            const picked = tags.find((x) => Number(x.community_id) === cur) || null;
            const q = query.trim().toLowerCase();
            const filtered = tags.filter((t) => !q || (t.community_name || '').toLowerCase().includes(q) || (t.text || '').toLowerCase().includes(q));
            mountEl.innerHTML = `
                <div class="s37-gt-dropdown ${isOpen ? 'is-open' : ''}">
                    <button type="button" class="s37-gt-trigger" data-gt-toggle="1">
                        <div class="s37-gt-trig-val">
                            ${picked ? `${renderSrvThumb(picked)}<span class="s37-gt-srv-name">${esc(picked.community_name)}</span>${renderGuildTagHtml({ text: picked.text, badge: picked.badge })}` : `<span class="ms-icon" style="font-size:17px;opacity:.7;">block</span><span>Etiket Seçilmedi</span>`}
                        </div>
                        <span class="ms-icon s37-gt-chev">expand_more</span>
                    </button>
                    ${isOpen ? `
                        <div class="s37-gt-menu">
                            <div class="s37-gt-search">
                                <span class="ms-icon">search</span>
                                <input type="text" id="s37GtDropSearch" placeholder="Sunucu veya etiket ara..." value="${esc(query)}">
                            </div>
                            <div class="s37-gt-list">
                                <button type="button" class="s37-gt-opt ${cur === 0 ? 'active' : ''}" data-gt-cid="0">
                                    <span class="s37-gt-srv-init" style="background:rgba(255,255,255,0.08);"><span class="ms-icon" style="font-size:15px;">block</span></span>
                                    <span class="s37-gt-srv-name">Etiket Gösterme</span>
                                    ${cur === 0 ? `<span class="ms-icon s37-gt-chk">check</span>` : ''}
                                </button>
                                ${filtered.map((t) => `
                                    <button type="button" class="s37-gt-opt ${cur === Number(t.community_id) ? 'active' : ''}" data-gt-cid="${t.community_id}">
                                        ${renderSrvThumb(t)}
                                        <span class="s37-gt-srv-name">${esc(t.community_name)}</span>
                                        ${renderGuildTagHtml({ text: t.text, badge: t.badge })}
                                    </button>`).join('')}
                                ${!filtered.length ? `<div class="s37-gt-empty">Eşleşen sunucu etiketi yok.</div>` : ''}
                            </div>
                        </div>` : ''}
                </div>`;

            mountEl.querySelector('[data-gt-toggle]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                isOpen = !isOpen;
                paint();
                if (isOpen) setTimeout(() => document.getElementById('s37GtDropSearch')?.focus(), 20);
            });
            const sInp = mountEl.querySelector('#s37GtDropSearch');
            if (sInp) {
                sInp.addEventListener('click', (e) => e.stopPropagation());
                sInp.addEventListener('input', (e) => {
                    query = e.target.value || '';
                    paint();
                    const i2 = document.getElementById('s37GtDropSearch');
                    if (i2) { i2.focus(); i2.setSelectionRange(i2.value.length, i2.value.length); }
                });
            }
            mountEl.querySelectorAll('[data-gt-cid]').forEach((btn) => {
                btn.onclick = (e) => {
                    e.stopPropagation();
                    cur = Number(btn.getAttribute('data-gt-cid') || 0);
                    isOpen = false;
                    paint();
                    const p = tags.find((x) => Number(x.community_id) === cur) || null;
                    if (typeof onChange === 'function') onChange(cur, p);
                };
            });
        };
        paint();
    }

    if (!window._s36PopListeners) {
        window._s36PopListeners = true;
        document.addEventListener('pointerdown', (e) => {
            if (activeGuildCard && !activeGuildCard.contains(e.target) && !e.target.closest?.('.zaynora-guild-tag')) {
                closeGuildCard();
            }
            if (activePopover && !activePopover.contains(e.target) && !activeGuildCard?.contains(e.target)) {
                close();
            }
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') { closeGuildCard(); close(); }
        });
    }

    return {
        open,
        close,
        openFullProfile,
        sendQuickDM,
        renderDiscoverCardHtml,
        renderGuildTagHtml,
        renderBadgeGlyph,
        getCardBgStyle,
        openGuildCard,
        closeGuildCard,
        joinFromGuildCard,
        renderGuildTagSettingsTab,
        invalidateTagIconsCache,
        onTagDraftInput,
        setTagDraftBadge,
        saveGuildTag,
        mountProfileGuildTagPicker
    };
})();
