/* ============================================================
   ZAYNORA Core Application Controller
   - Bootstrap, SPA URL Routing (/playlist/*, /topluluk/*, /davet/*)
   - SSE Event Router, Resizable/Collapsible Sidebar + Smooth Tooltip
   - Discover Cards (No Action Rows), YouTube Search, Profile & Store
   ============================================================ */

(function () {
    const DEFAULT_SHORTCUTS = {
        togglePlay: 'Space',
        seekBack: 'ArrowLeft',
        seekFwd: 'ArrowRight',
        mute: 'KeyM',
        volUp: 'ArrowUp',
        volDown: 'ArrowDown',
        toggleVideo: ''
    };

    const BANNER_PRESETS = {
        'preset:slate': 'linear-gradient(135deg, #1E2433 0%, #313E5E 100%)',
        'preset:ocean': 'linear-gradient(135deg, #16324F 0%, #246A73 100%)',
        'preset:amber': 'linear-gradient(135deg, #3D261C 0%, #9E5B3B 100%)',
        'preset:plum': 'linear-gradient(135deg, #2D213F 0%, #6A498E 100%)',
        'preset:graphite': 'linear-gradient(135deg, #1B1E23 0%, #444C5C 100%)',
        'preset:rose': 'linear-gradient(135deg, #3B202C 0%, #8C4A62 100%)'
    };

    const ACCENT_COLORS = ['#5B76E8', '#3EA88A', '#D9854E', '#A17CE8', '#DE6B8F', '#4E9CD6'];

    const state = {
        me: null,
        token: localStorage.getItem('zaynora_token') || '',
        theme: localStorage.getItem('zaynora_theme') || 'dark',
        contextMode: 'home',
        users: [],
        rooms: [],
        statusModes: [],
        effects: [],
        friendsState: { friends: [], incoming: [], outgoing: [], blocked: [] },
        view: 'discover',
        discoverFilter: 'all',
        searchQuery: '',
        ytResults: [],
        ytSearched: false,
        authMode: 'login',
        sseSource: null,
        lastUserSearchKey: '',
        lastUserSearchTime: 0,
        editState: { banner_url: '', avatar_url: '', accent_color: '#5B76E8', active_effect: 'none', active_avatar_decor: 'none' },
        editAvatarSelect: null,
        editEffectSelect: null,
        statusSelectInst: null,
        shortcuts: loadShortcuts(),
        rebindingAction: null,
        gifPickerContext: null,
        gifPickerTimer: null,
        selectedStorePreview: null
    };

    function loadShortcuts() {
        try {
            const raw = JSON.parse(localStorage.getItem('zaynora_shortcuts') || 'null') || {};
            if (!localStorage.getItem('zaynora_sc_v24') && raw.toggleVideo === 'KeyV') { raw.toggleVideo = ''; localStorage.setItem('zaynora_shortcuts', JSON.stringify(raw)); localStorage.setItem('zaynora_sc_v24', '1'); }
            return { ...DEFAULT_SHORTCUTS, ...raw };
        } catch (_) { return { ...DEFAULT_SHORTCUTS }; }
    }

    const esc = (s) => M3UI.escapeHtml(s);

    async function api(url, opts = {}) {
        const headers = { ...(opts.headers || {}) };
        if (state.token) headers.Authorization = `Bearer ${state.token}`;
        if (!(opts.body instanceof FormData) && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
        const res = await fetch(url, { ...opts, headers });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'İşlem gerçekleştirilemedi.');
        return data;
    }

    function statusInfo(id) { return state.statusModes.find((s) => s.id === id) || { id: id || 'offline', label: id === 'online' ? 'Çevrimiçi' : id === 'dnd' ? 'Rahatsız Etmeyin' : 'Offline' }; }
    function effectInfo(id) { return state.effects.find((e) => e.id === id) || null; }

    function getBannerCss(user) {
        const b = user?.banner_url || '';
        if (b.startsWith('preset:') && BANNER_PRESETS[b]) return `background-image: ${BANNER_PRESETS[b]};`;
        if (b) return `background-image: url('${esc(b)}');`;
        const col = (user?.accent_color && user.accent_color !== 'transparent') ? user.accent_color : ((user?.avatar_color && user.avatar_color !== 'transparent') ? user.avatar_color : '#5B76E8');
        return `background-image: linear-gradient(135deg, #161C2E 0%, ${esc(col)} 100%);`;
    }

    function renderAvatar(user, size = 40, extraClass = '') {
        const initial = esc((user?.display_name || user?.username || '?')[0].toUpperCase());
        const isTr = user?.avatar_color === 'transparent' || user?.accent_color === 'transparent';
        const bg = isTr ? (user?.avatar_url ? 'transparent' : '#313E5E') : esc(user?.avatar_color || '#5B76E8');
        const inner = user?.avatar_url ? `<img src="${esc(user.avatar_url)}" alt="${esc(user.username || '')}">` : initial;
        const decorId = user?.active_avatar_decor;
        const imgDecor = decorId && decorId !== 'none' ? window.ZaynoraCosmeticCatalog?.getAvatarDecor?.(decorId) : null;
        let decor = '';
        if (imgDecor) {
            const scaleCls = (imgDecor.scalePercent === 224 ? ' is-scale-224' : (imgDecor.scalePercent === 168 ? ' is-scale-168' : ''))
                + (imgDecor.cleanShadow ? ' is-clean-shadow' : '');
            const img = `<img class="avatar-decor-img${scaleCls}" src="${esc(imgDecor.imageUrl)}" alt="" decoding="async" loading="lazy" data-avatar-decor-img="${esc(decorId)}">`;
            decor = imgDecor.posterUrl
                ? `<picture><source media="(prefers-reduced-motion: reduce)" srcset="${esc(imgDecor.posterUrl)}">${img}</picture>`
                : img;
        } else if (decorId && decorId !== 'none') {
            decor = `<canvas class="avatar-decor-canvas" data-avatar-decor="${esc(decorId)}"></canvas>`;
        }
        return `<div class="avatar-decor-host" style="width:${size}px;height:${size}px;"><div class="avatar-circle ${extraClass} ${isTr && user?.avatar_url ? 'is-transparent-av' : ''}" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.4)}px;background:${bg};">${inner}</div>${decor}</div>`;
    }

    function renderAvatarWithDot(user, size = 40, extraClass = '') { const st = esc(user?.status || 'offline'); return `<div class="avatar-presence-wrap">${renderAvatar(user, size, extraClass)}<span class="presence-dot ${st}" title="${esc(statusInfo(st).label)}"></span></div>`; }

    function activateAvatarDecorations(container, opts = {}) {
        if (!container) return;
        if (opts.hoverSelector) { window.ZaynoraDecorations.bindHoverContainer(container, opts.hoverSelector); return; }
        requestAnimationFrame(() => container.querySelectorAll('canvas[data-avatar-decor]').forEach((cv) => { const id = cv.getAttribute('data-avatar-decor'); if (id && id !== 'none') window.ZaynoraDecorations.start(cv, id, { loop: true }); }));
    }

    function computeLivePosSec(u) {
        if (!u || !u.media_id) return 0;
        if (u.media_is_paused) return Math.max(0, u.media_position_sec || 0);
        const startedMs = u.media_started_at_ms || ((u.media_started_at || 0) * 1000);
        if (!startedMs) return Math.max(0, u.media_position_sec || 0);
        let pos = Math.max(0, Math.floor((Date.now() - startedMs) / 1000));
        if (u.media_duration_sec > 0) pos = Math.min(pos, u.media_duration_sec);
        return pos;
    }

    function friendRelation(username) {
        if (!state.me || !username) return 'none';
        if ((state.friendsState.blocked || []).some((u) => u.username === username)) return 'blocked_by_me';
        if (state.friendsState.blocked_by_peers && state.friendsState.blocked_by_peers[username]) return 'blocked_by_peer';
        if ((state.friendsState.friends || []).some((u) => u.username === username)) return 'friend';
        if ((state.friendsState.incoming || []).some((u) => u.username === username)) return 'incoming';
        if ((state.friendsState.outgoing || []).some((u) => u.username === username)) return 'outgoing';
        return 'none';
    }

    function formatKeyCode(code) {
        if (!code) return '—';
        if (code === 'Space') return 'SPACE';
        if (code === 'ArrowLeft') return 'SOL OK';
        if (code === 'ArrowRight') return 'SAĞ OK';
        if (code === 'ArrowUp') return 'YUKARI OK';
        if (code === 'ArrowDown') return 'AŞAĞI OK';
        return code.replace(/^Key/, '').replace(/^Digit/, '');
    }

    /* ICON RAIL TOOLTIPS, RESIZABLE CONTEXT SIDEBAR & MOBILE DRAWER */
    function initRailBehavior() {
        const savedCtxW = Number(localStorage.getItem('zaynora_ctx_w')) || 256;
        document.documentElement.style.setProperty('--ctx-rail-w', `${Math.max(210, Math.min(340, savedCtxW))}px`);

        const ctxResizer = document.getElementById('ctxResizer');
        if (ctxResizer) {
            let resizing = false;
            ctxResizer.addEventListener('pointerdown', (e) => {
                if (window.innerWidth <= 860) return;
                resizing = true;
                document.body.classList.add('resizing-ctx');
                ctxResizer.setPointerCapture(e.pointerId);
            });
            ctxResizer.addEventListener('pointermove', (e) => {
                if (!resizing) return;
                const w = Math.max(210, Math.min(340, Math.round(e.clientX - 72)));
                document.documentElement.style.setProperty('--ctx-rail-w', `${w}px`);
            });
            const endResize = (e) => {
                if (!resizing) return;
                resizing = false;
                document.body.classList.remove('resizing-ctx');
                const cur = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--ctx-rail-w'), 10) || 256;
                localStorage.setItem('zaynora_ctx_w', String(Math.max(210, Math.min(340, cur))));
                if (e && ctxResizer.hasPointerCapture?.(e.pointerId)) ctxResizer.releasePointerCapture(e.pointerId);
            };
            ctxResizer.addEventListener('pointerup', endResize);
            ctxResizer.addEventListener('pointercancel', endResize);
        }

        const rail = document.getElementById('navRail');
        const tip = document.getElementById('railTooltip');
        let activeTipEl = null;

        const hideTip = () => {
            activeTipEl = null;
            tip?.classList.remove('is-visible');
        };

        if (rail && tip) {
            rail.addEventListener('pointerover', (e) => {
                if (window.innerWidth <= 860) { hideTip(); return; }
                const target = e.target.closest('[data-tooltip]');
                if (!target) { hideTip(); return; }
                if (activeTipEl === target) return;
                activeTipEl = target;
                const r = target.getBoundingClientRect();
                const label = target.getAttribute('data-tooltip') || '';
                if (target.dataset.discover === '1') {
                    tip.innerHTML = `<span class="rail-tip-discover-ico" title="Keşfette Listeleniyor"><span class="ms-icon">explore</span></span><span>${esc(label)}</span>`;
                } else {
                    tip.textContent = label;
                }
                tip.style.left = `${Math.round(r.right + 12)}px`;
                tip.style.top = `${Math.round(r.top + r.height / 2)}px`;
                tip.classList.add('is-visible');
            });
            rail.addEventListener('pointerleave', hideTip);
            rail.addEventListener('scroll', hideTip, true);
        }

        window.addEventListener('resize', () => {
            if (window.innerWidth > 860) closeMobileContextDrawer();
        });
    }

    function enrichAvatarUser(u) {
        if (!u) return u;
        const uname = u.username || u.sender;
        const live = uname ? state.users.find((x) => x.username === uname) : null;
        if (!live) return u;
        return {
            ...u,
            username: live.username,
            display_name: u.display_name || live.display_name,
            avatar_url: live.avatar_url !== undefined ? live.avatar_url : u.avatar_url,
            avatar_color: live.avatar_color || u.avatar_color,
            active_avatar_decor: live.active_avatar_decor || u.active_avatar_decor || 'none',
            active_nameplate: live.active_nameplate || u.active_nameplate || 'none', name_font: live.name_font || u.name_font || 'default', name_gradient: live.name_gradient || u.name_gradient || 'none', badges: live.badges || u.badges || [],
            is_bot: Boolean(live.is_bot || u.is_bot)
        };
    }

    function openMobileHomeDrawer() {
        setContextMode('home');
        toggleMobileContextDrawer(true);
    }

    function setContextMode(mode) {
        state.contextMode = mode === 'community' ? 'community' : 'home';
        const isComm = state.contextMode === 'community';
        document.getElementById('contextHomePane')?.classList.toggle('hidden', isComm);
        document.getElementById('contextCommunityPane')?.classList.toggle('hidden', !isComm);
        document.getElementById('homeRailBtn')?.classList.toggle('active', !isComm);
    }

    function goHome() {
        setContextMode('home');
        if (state.view !== 'discover') navigate('discover');
        window.ZaynoraRoomsDM?.renderDMPeerList?.();
    }

    function toggleMobileContextDrawer(force) {
        const next = typeof force === 'boolean' ? force : !document.body.classList.contains('mob-ctx-open');
        document.body.classList.toggle('mob-ctx-open', next);
        document.getElementById('mobDrawerBackdrop')?.classList.toggle('hidden', !next);
    }

    function closeMobileContextDrawer() {
        document.body.classList.remove('mob-ctx-open');
        document.getElementById('mobDrawerBackdrop')?.classList.add('hidden');
    }

    /* URL ROUTING */
    function viewToUrl(view) {
        switch (view) {
            case 'landing': return '/';
            case 'discover': return '/kesfet';
            case 'youtube': return '/youtube';
            case 'bots': return '/botlar';
            case 'playlists':
                if (window.ZaynoraPlaylists?.state.activePlaylist) return `/playlist/${encodeURIComponent(window.ZaynoraPlaylists.state.activePlaylist.public_id)}`;
                return '/playlistler';
            case 'communities': return '/topluluklar';
            case 'community-detail': {
                const cs = window.ZaynoraCommunities?.state;
                if (cs?.activeDetail?.community) {
                    const chId = cs.activeMode === 'voice' ? cs.activeVoiceChannelId : cs.activeTextChannelId;
                    return `/server/${encodeURIComponent(cs.activeDetail.community.public_id)}${chId ? '/' + chId : ''}`;
                }
                return '/topluluklar';
            }
            case 'rooms': return '/odalar';
            case 'room-detail': return window.ZaynoraRoomsDM?.state.activeRoomDetail ? `/oda/${window.ZaynoraRoomsDM.state.activeRoomDetail.room.id}` : '/odalar';
            case 'dm': {
                const peerUname = window.ZaynoraRoomsDM?.state.activeDMUser;
                const peer = peerUname ? (state.users.find((u) => u.username === peerUname) || window.ZaynoraRoomsDM.state.conversations.find((c) => c.username === peerUname)) : null;
                return peer?.public_id ? `/dm/${peer.public_id}` : '/dm';
            }
            case 'friends': return '/arkadaslar';
            case 'store': return '/magaza';
            default: return '/kesfet';
        }
    }

    function syncUrl(replace = false) {
        if (state.view !== 'dm') document.querySelectorAll('#dmPeerList .dm-peer-item.active').forEach((r) => r.classList.remove('active'));
        const target = viewToUrl(state.view);
        if (window.location.pathname === target) return;
        if (replace) history.replaceState({ view: state.view }, '', target); else history.pushState({ view: state.view }, '', target);
    }

    async function hydrateRouteFromPath(pathname) {
        const p = (pathname || '/').replace(/\/+$/, '') || '/';
        if (p.startsWith('/parti/') && window.ZaynoraSocial && await window.ZaynoraSocial.handlePartyRoute(p)) return;
        if (p.startsWith('/davet/')) {
            const code = decodeURIComponent(p.slice(7));
            await window.ZaynoraCommunities.joinByInviteCode(code, true);
            return;
        }
        if (p.startsWith('/server/') || p.startsWith('/topluluk/')) {
            const segs = (p.startsWith('/server/') ? p.slice(8) : p.slice(10)).split('/').filter(Boolean);
            const pubID = decodeURIComponent(segs[0] || '');
            const chID = Number(segs[1] || 0) || 0;
            setContextMode('community');
            await window.ZaynoraCommunities.openCommunity(pubID, { pushUrl: false, channelId: chID });
            if (p.startsWith('/topluluk/')) history.replaceState(null, '', `/server/${encodeURIComponent(pubID)}${chID ? '/' + chID : ''}`);
            return;
        }
        if (!state.me) {
            navigate('landing', { replaceUrl: true, skipUrl: true });
            return;
        }
        if (p.startsWith('/playlist/')) {
            const plID = decodeURIComponent(p.slice(10));
            await window.ZaynoraPlaylists.openPlaylist(plID, false);
            return;
        }
        if (p.startsWith('/playlistler')) { window.ZaynoraPlaylists.state.activePlaylist = null; navigate('playlists', { replaceUrl: true }); return; }
        if (p.startsWith('/topluluklar')) { navigate('communities', { replaceUrl: true }); return; }
        if (p.startsWith('/oda/')) {
            const id = Number(p.slice(5));
            if (id > 0) { await window.ZaynoraRoomsDM.openRoom(id, { replaceUrl: true }); return; }
        }
        if (p.startsWith('/dm/')) {
            const seg = decodeURIComponent(p.slice(4));
            const peer = state.users.find((u) => u.public_id === seg || u.username === seg);
            if (peer) await window.ZaynoraRoomsDM.selectDMPeer(peer.username, { syncUrl: false });
            navigate('dm', { replaceUrl: true });
            return;
        }
        if (p === '/dm') { navigate('dm', { replaceUrl: true }); return; }
        if (p.startsWith('/youtube')) { navigate('youtube', { replaceUrl: true }); return; }
        if (p.startsWith('/botlar')) { navigate('bots', { replaceUrl: true }); return; }
        if (p.startsWith('/odalar')) { navigate('rooms', { replaceUrl: true }); return; }
        if (p.startsWith('/arkadaslar')) { navigate('friends', { replaceUrl: true }); return; }
        if (p.startsWith('/magaza')) { navigate('store', { replaceUrl: true }); return; }
        if (p.startsWith('/ayarlar')) { navigate('discover', { replaceUrl: true }); window.ZaynoraSettingsModal?.open?.('account'); return; }
        navigate('discover', { replaceUrl: true });
    }

    async function init() {
        applyTheme(state.theme);
        initRailBehavior();
        window.ZaynoraPlayer.setSyncHandler(handlePlayerSyncEvent);

        try {
            const boot = await api('/api/bootstrap');
            state.me = boot.me || null;
            state.mePrivate = { email: boot.me?.email || '', birth_date: boot.me?.birth_date || '' };
            state.users = boot.users || [];
            state.rooms = boot.rooms || [];
            state.statusModes = boot.status_modes || [];
            state.effects = window.ZaynoraCosmeticCatalog
                ? window.ZaynoraCosmeticCatalog.mergeIntoStoreEffects(boot.effects || [])
                : (boot.effects || []);
            state.friendsState = boot.friends_state || { friends: [], incoming: [], outgoing: [], blocked: [] };
            state.isAdminDemo = Boolean(boot.is_admin_demo);
        } catch (err) {
            M3UI.showToast({ title: 'Bağlantı hatası', body: err.message, icon: 'wifi_off' });
        }

        renderUserControls();
        renderFriendBadges();
        connectSSE();
        await Promise.all([
            window.ZaynoraRoomsDM.refreshConversations(),
            window.ZaynoraPlaylists.refreshPlaylists(),
            window.ZaynoraCommunities.refreshCommunities(),
            window.ZaynoraCommExtras?.refreshMyEmojis?.(),
            window.ZaynoraStickersV37?.refreshMyStickers?.(),
            window.ZaynoraEmbeds?.refreshMentions?.(),
            window.ZaynoraListenSync?.refreshState?.()
        ]);
        window.ZaynoraCommunityAdmin?.renderSidebarCommunities?.();
        await hydrateRouteFromPath(window.location.pathname);
        if (state.me) window.ZaynoraSocial?.refreshChest?.();

        window.addEventListener('popstate', () => hydrateRouteFromPath(window.location.pathname));

        const gifSearchEl = document.getElementById('gifSearchInput');
        if (gifSearchEl) {
            gifSearchEl.addEventListener('input', () => {
                clearTimeout(state.gifPickerTimer);
                state.gifPickerTimer = setTimeout(() => window.ZaynoraProfileStore?.loadKlipyGifs(gifSearchEl.value.trim()), 320);
            });
        }

        document.addEventListener('pointerdown', (e) => {
            const pop = document.getElementById('gifPickerPopover');
            if (pop && !pop.classList.contains('hidden') && !pop.contains(e.target) && !e.target.closest('[onclick*="toggleGifPicker"]')) {
                window.ZaynoraProfileStore?.closeGifPicker();
            }
        });

        document.addEventListener('keydown', handleGlobalKeydown);
        setInterval(tickLiveMediaProgress, 1000);

        window.addEventListener('beforeunload', () => {
            window.ZaynoraVoice.leave(true);
            if (state.me && state.token) {
                navigator.sendBeacon('/api/presence/offline', new Blob([JSON.stringify({ token: state.token })], { type: 'application/json' }));
            }
        });
    }

    function handleGlobalKeydown(e) {
        if (state.rebindingAction) {
            e.preventDefault();
            e.stopPropagation();
            if (e.code === 'Escape') { state.rebindingAction = null; window.ZaynoraRoomsDM.renderSettings(); return; }
            state.shortcuts[state.rebindingAction] = e.code;
            localStorage.setItem('zaynora_shortcuts', JSON.stringify(state.shortcuts));
            state.rebindingAction = null;
            window.ZaynoraRoomsDM.renderSettings();
            M3UI.showToast({ title: 'Kısayol güncellendi', body: formatKeyCode(e.code), icon: 'keyboard' });
            return;
        }
        const tag = (e.target.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea' || e.target.isContentEditable) return;
        if (document.querySelector('.m3-modal-backdrop.is-open')) return;
        const sc = state.shortcuts;
        if (e.code === sc.togglePlay && window.ZaynoraPlayer.getCurrentTrack()) { e.preventDefault(); window.ZaynoraPlayer.togglePlay(); }
        else if (e.code === sc.seekBack && window.ZaynoraPlayer.getCurrentTrack()) { e.preventDefault(); window.ZaynoraPlayer.seekBy(-5); }
        else if (e.code === sc.seekFwd && window.ZaynoraPlayer.getCurrentTrack()) { e.preventDefault(); window.ZaynoraPlayer.seekBy(5); }
        else if (e.code === sc.mute && window.ZaynoraPlayer.getCurrentTrack()) { e.preventDefault(); window.ZaynoraPlayer.toggleMute(); }
        else if (e.code === sc.volUp && window.ZaynoraPlayer.getCurrentTrack()) { e.preventDefault(); window.ZaynoraPlayer.adjustVolume(10); }
        else if (e.code === sc.volDown && window.ZaynoraPlayer.getCurrentTrack()) { e.preventDefault(); window.ZaynoraPlayer.adjustVolume(-10); }
        else if (sc.toggleVideo && e.code === sc.toggleVideo && window.ZaynoraPlayer.getCurrentTrack()) { e.preventDefault(); window.ZaynoraPlayer.toggleVideoStage(); }
    }

    function tickLiveMediaProgress() {
        document.querySelectorAll('[data-live-user]').forEach((el) => {
            const u = state.users.find((x) => x.username === el.getAttribute('data-live-user'));
            if (!u || !u.media_id || u.status === 'offline') return;
            const pos = computeLivePosSec(u);
            const dur = u.media_duration_sec || 0;
            const timeEl = el.querySelector('.live-progress-time');
            const fillEl = el.querySelector('.live-progress-fill');
            if (timeEl) timeEl.textContent = dur > 0 ? `${window.ZaynoraPlayer.fmtTime(pos)} / ${window.ZaynoraPlayer.fmtTime(dur)}` : `${window.ZaynoraPlayer.fmtTime(pos)} CANLI`;
            if (fillEl && dur > 0) fillEl.style.width = `${Math.min(100, (pos / dur) * 100)}%`;
        });
        window.ZaynoraListenSync?.tickSharedTrackCards?.();
    }

    function handlePlayerSyncEvent(ev) {
        const hasListeners = Boolean(window.ZaynoraListenSync?.state?.myListeners?.length);
        if (!state.me || (!state.me.share_activity && !hasListeners)) return;
        if (ev.event !== 'stop' && !ev.track?.video_id) return;
        api('/api/media/now-playing', {
            method: 'POST',
            body: JSON.stringify({
                media_id: ev.track?.video_id || '',
                title: ev.track?.title || '',
                author: ev.track?.author || '',
                thumb: ev.track?.thumb || '',
                duration: ev.track?.duration || '',
                position_sec: ev.positionSec || 0,
                duration_sec: ev.durationSec || 0,
                is_paused: Boolean(ev.isPaused),
                clear: ev.event === 'stop'
            })
        }).catch(() => {});
    }

    /* SSE REALTIME ENGINE */
    function connectSSE() {
        if (state.sseSource) { state.sseSource.close(); state.sseSource = null; }
        const q = state.token ? `?token=${encodeURIComponent(state.token)}` : '';
        const es = new EventSource(`/api/events${q}`);
        es.onmessage = (evt) => {
            try { handleSSEEvent(JSON.parse(evt.data)); } catch (_) {}
        };
        es.onerror = () => { setTimeout(() => { if (state.sseSource === es) connectSSE(); }, 4000); };
        state.sseSource = es;
    }

    function handleSSEEvent(msg) {
        const { type, data } = msg;
        if (type === 'users_changed') scheduleRefreshUsers();
        else if (type === 'rooms_changed') refreshRooms();
        else if (type === 'friends_changed') refreshFriends();
        else if (type === 'friend_request') {
            refreshFriends();
            if (state.me && state.me.status !== 'dnd') {
                M3UI.showToast({ title: `${data.display_name || data.from} arkadaşlık isteği gönderdi`, icon: 'person_add', onClick: () => navigate('friends') });
            }
        }
        else if (type === 'new_dm') window.ZaynoraRoomsDM.handleIncomingDM(data);
        else if (type === 'dm_updated') window.ZaynoraRoomsDM?.handleDMUpdated?.(data);
        else if (type === 'dm_deleted') window.ZaynoraRoomsDM.handleDMDeleted(data);
        else if (type === 'dm_read') window.ZaynoraRoomsDM.refreshConversations();
        else if (type === 'dm_typing') window.ZaynoraRoomsDM.handleDMTyping(data.from);
        else if (type === 'room_chat') {
            if (window.ZaynoraRoomsDM.state.activeRoomDetail?.room?.id === data.room_id) window.ZaynoraRoomsDM.appendRoomChatMessage(data);
        }
        else if (type === 'room_chat_deleted') {
            if (window.ZaynoraRoomsDM.state.activeRoomDetail?.room?.id === data.room_id) window.ZaynoraRoomsDM.handleRoomChatDeleted(data.id);
        }
        else if (type === 'room_media') {
            if (window.ZaynoraRoomsDM.state.activeRoomDetail?.room?.id === data.room.id) {
                const prevId = window.ZaynoraRoomsDM.state.activeRoomDetail.room.media_id;
                window.ZaynoraRoomsDM.state.activeRoomDetail.room = data.room;
                window.ZaynoraRoomsDM.renderRoomDetail();
                window.ZaynoraRoomsDM.syncRoomPlayer(data.room, prevId !== data.room.media_id);
            }
        }
        else if (type === 'room_queue' || type === 'room_participants') {
            if (window.ZaynoraRoomsDM.state.activeRoomDetail?.room?.id === data.room_id) window.ZaynoraRoomsDM.refreshActiveRoomReadOnly(data.room_id);
        }
        else if (type === 'room_kicked') {
            if (window.ZaynoraRoomsDM.state.activeRoomDetail?.room?.id === data.room_id) {
                window.ZaynoraPlayer.detachTheaterTarget();
                window.ZaynoraRoomsDM.state.activeRoomDetail = null;
                navigate('rooms');
                M3UI.showToast({ title: 'Odadan çıkarıldın', body: 'Oda kurucusu seni odadan çıkardı.', icon: 'gavel' });
            }
        }
        else if (type === 'room_reaction') window.ZaynoraRoomsDM.spawnReactionEmoji(data.emoji);
        else if (type === 'room_closed') {
            refreshRooms();
            if (window.ZaynoraRoomsDM.state.activeRoomDetail?.room?.id === data.room_id) {
                window.ZaynoraPlayer.detachTheaterTarget();
                window.ZaynoraRoomsDM.state.activeRoomDetail = null;
                navigate('rooms');
                M3UI.showToast({ title: 'Oda kapatıldı', icon: 'info' });
            }
        }
        else if (type === 'community_changed') window.ZaynoraCommunities.onSSEChanged(data);
        else if (type === 'communities_discover_changed') window.ZaynoraCommunities?.refreshCommunities?.();
        else if (type === 'dm_call_ring') window.ZaynoraDMCall?.handleRingEvent?.(data);
        else if (type === 'dm_call_roster') window.ZaynoraDMCall?.handleRosterEvent?.(data);
        else if (type === 'dm_call_ended') window.ZaynoraDMCall?.handleEndedEvent?.(data);
        else if (type === 'dm_call_signal') window.ZaynoraDMCall?.handleSignalEvent?.(data);
        else if (type === 'community_deleted') window.ZaynoraCommunities.onSSEDeleted(data);
        else if (type === 'community_removed') window.ZaynoraCommunities.onSSERemoved(data);
        else if (type === 'community_message') window.ZaynoraCommunities.onSSEMessage(data);
        else if (type === 'community_msg_deleted') window.ZaynoraCommunities.onSSEMsgDeleted(data);
        else if (type === 'community_msg_updated') window.ZaynoraCommunities?.onSSEMsgUpdated?.(data);
        else if (type === 'community_msg_reactions') window.ZaynoraReactionsV25?.onSSEReactions?.(data);
        else if (type === 'voice_roster') window.ZaynoraVoice.handleRosterUpdate(data);
        else if (type === 'voice_moved') window.ZaynoraVoice?.handleVoiceMoved?.(data);
        else if (type === 'voice_channel_deleted') window.ZaynoraVoice?.handleChannelDeleted?.(data);
        else if (type === 'voice_kicked') { window.ZaynoraVoice?.leave?.(true); M3UI.showToast({ title: 'Sesli kanaldan çıkarıldın', icon: 'call_end' }); }
        else if (type === 'voice_moderated') window.ZaynoraVoice?.handleVoiceModerated?.(data);
        else if (type === 'bot_presence') window.ZaynoraCommunities?.handleBotPresence?.(data);
        else if (type === 'mention_notify') window.ZaynoraEmbeds?.handleMentionEvent?.(data);
        else if (type === 'bot_modal') window.ZaynoraSlash?.handleBotModalEvent?.(data);
        else if (type === 'bot_ephemeral') window.ZaynoraSlash?.handleEphemeralMessage?.(data);
        else if (type === 'commands_updated') window.ZaynoraSlash?.onCommandsUpdated?.(data);
        else if (type === 'voice_bot_play') window.ZaynoraVoiceBot?.handlePlay?.(data);
        else if (type === 'voice_bot_speak') window.ZaynoraVoiceBot?.handleSpeak?.(data);
        else if (type === 'voice_bot_stop') window.ZaynoraVoiceBot?.handleStop?.(data);
        else if (type === 'rtc_signal') window.ZaynoraVoice.handleSignal(data);
        else if (type === 'store_changed') { if (state.view === 'store') window.ZaynoraPremiumStoreV36?.renderStore?.(true); else window.ZaynoraPremiumStoreV36?.loadCatalog?.(true); }
        else if (type === 'listen_sync_playback' || type === 'listen_sync_roster') window.ZaynoraListenSync?.[type === 'listen_sync_playback' ? 'handlePlaybackEvent' : 'handleRosterEvent']?.(data);
    }
    let _ruTimer = 0, _ruBusy = false, _ruQueued = false;
    function scheduleRefreshUsers() { if (!_ruTimer) _ruTimer = setTimeout(() => { _ruTimer = 0; refreshUsers(); }, 350); }
    async function refreshUsers() {
        if (_ruBusy) { _ruQueued = true; return; }
        _ruBusy = true;
        try {
            state.users = await api('/api/users');
            if (state.me) { const prevP = state.me.premium, updatedMe = state.users.find((u) => u.username === state.me.username); if (updatedMe) { if (!updatedMe.premium && prevP) updatedMe.premium = prevP; state.me = updatedMe; } }
            if (state.view === 'discover') renderDiscover();
            renderUserControls(); window.ZaynoraRoomsDM.renderDMPeerList(); window.ZaynoraCommunities?.refreshMemberStatuses?.();
            window.ZaynoraListenSync?.syncFromUsersSnapshot?.(state.users);
            window.ZaynoraListenSync?.tickSharedTrackCards?.();
            if (state.view === 'dm') window.ZaynoraRoomsDM.updateDMThreadHeaderAndRestriction();
            if (state.view === 'bots') window.ZaynoraBots?.refreshBots?.();
            const openProfile = document.getElementById('profileModal')?.classList.contains('is-open');
            if (openProfile && window.currentOpenProfileUser) {
                const fresh = state.users.find((u) => u.username === window.currentOpenProfileUser);
                if (fresh) window.ZaynoraProfileStore?.populateProfileModal(fresh, null, { keepDecorCanvas: true, keepTab: true });
                else api(`/api/users/${encodeURIComponent(window.currentOpenProfileUser)}`).then((botU) => {
                    if (botU && window.currentOpenProfileUser === botU.username) window.ZaynoraProfileStore?.populateProfileModal(botU, null, { keepDecorCanvas: true, keepTab: true });
                }).catch(() => {});
            }
        } catch (_) {} finally { _ruBusy = false; if (_ruQueued) { _ruQueued = false; scheduleRefreshUsers(); } }
    }

    async function refreshRooms() { try { state.rooms = await api('/api/rooms'); window.ZaynoraRoomsDM.renderRooms(); } catch (_) {} }
    async function refreshFriends() {
        if (!state.me) return;
        try {
            state.friendsState = await api('/api/friends'); renderFriendBadges();
            if (state.view === 'friends') window.ZaynoraRoomsDM.renderFriends();
            if (state.view === 'dm') window.ZaynoraRoomsDM.updateDMThreadHeaderAndRestriction();
        } catch (_) {}
    }
    function renderFriendBadges() {
        const n = state.friendsState.incoming?.length || 0, show = n > 0 && Boolean(state.me), label = n > 9 ? '+9' : String(n);
        [document.getElementById('friendsNavBadge'), ...document.querySelectorAll('[data-sync-badge="friends"]')].forEach((b) => {
            if (!b) return;
            if (show) { b.textContent = label; b.classList.remove('hidden'); } else b.classList.add('hidden');
        });
    }

    function applyTheme(theme) {
        state.theme = theme;
        localStorage.setItem('zaynora_theme', theme);
        document.documentElement.setAttribute('data-theme', theme);
    }

    function toggleTheme() {
        applyTheme(state.theme === 'dark' ? 'light' : 'dark');
        renderUserControls();
        if (state.view === 'settings') window.ZaynoraRoomsDM.renderSettings();
    }

    function renderUserControls() {
        const dock = document.getElementById('sidebarUserDock');
        const mobNav = document.getElementById('mobileAccountNav');

        if (mobNav) {
            mobNav.innerHTML = state.me
                ? `<span class="m3-nav-pill">${renderAvatarWithDot(state.me, 24)}</span><span class="m3-nav-label">Profil</span>`
                : `<span class="m3-nav-pill"><span class="ms-icon">login</span></span><span class="m3-nav-label">Giriş</span>`;
        }
        if (!dock) return;

        if (!state.me) {
            dock.innerHTML = `
                <div class="sud-guest-actions">
                    <button class="m3-btn m3-btn-filled full small" onclick="App.openAuthModal('login')"><span class="ms-icon">login</span><span>Giriş Yap</span></button>
                    <button class="m3-btn m3-btn-tonal full small" onclick="App.openAuthModal('register')">Ücretsiz Katıl</button>
                </div>`;
            window.ZaynoraUX?.updateGuestLockUI?.();
            return;
        }

        dock.innerHTML = `
            <div class="sud-row-top">
                <div class="sud-profile-hit" onclick="App.openProfileModal('${esc(state.me.username)}')" title="Profilini Görüntüle">
                    ${renderAvatarWithDot(state.me, 36)}
                    <div class="sud-names">
                        <div class="sud-display">${window.ZaynoraUX ? window.ZaynoraUX.renderStyledName(state.me) : esc(state.me.display_name)}</div>
                        <div class="sud-sub">@${esc(state.me.username)}</div>
                    </div>
                </div>
                <div class="sud-icon-group">
                    <button class="m3-icon-btn" onclick="App.openEditProfileModal()" title="Profili Düzenle"><span class="ms-icon">edit</span></button>
                    <button class="m3-icon-btn" onclick="ZaynoraSettingsModal.open('account')" title="Platform Ayarları"><span class="ms-icon">settings</span></button>
                    <button class="m3-icon-btn" onclick="App.logout()" title="Çıkış Yap"><span class="ms-icon">logout</span></button>
                </div>
            </div>
            <div class="sud-status-row"><div id="statusSelectMount"></div></div>
            <button type="button" class="dock-status-btn" onclick="ZaynoraRichChat.openCustomStatusModal()" title="Özel Durum Belirle">
                <span class="ms-icon" style="font-size:15px;">mood</span>
                <span>${state.me.custom_status ? (window.ZaynoraRichChat?.formatInlineEmojisOnly ? window.ZaynoraRichChat.formatInlineEmojisOnly(state.me.custom_status) : esc(state.me.custom_status)) : 'Özel durum belirle...'}</span>
            </button>`;
        window.ZaynoraUX?.updateGuestLockUI?.();

        activateAvatarDecorations(dock);
        state.statusSelectInst = new M3UI.M3Select(document.getElementById('statusSelectMount'), {
            compact: true,
            preferUp: true,
            value: state.me.status || 'online',
            options: state.statusModes.map((s) => ({ value: s.id, label: s.label, dotColor: s.color })),
            onChange: changeStatus
        });
    }

    async function changeStatus(status) {
        try {
            const res = await api('/api/presence/status', { method: 'POST', body: JSON.stringify({ status }) });
            state.me = res.user;
            if (status === 'offline') {
                window.ZaynoraVoice.leave(true);
                window.ZaynoraPlayer.stop();
            }
            renderUserControls();
            refreshUsers();
            M3UI.showToast({ title: 'Durum güncellendi', body: statusInfo(status).label, icon: 'radio_button_checked' });
        } catch (err) {
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }

    function openAuthModal(mode = 'login') {
        setAuthMode(mode);
        document.getElementById('authError').textContent = '';
        M3UI.openModal('authModal');
    }

    function setAuthMode(mode) {
        state.authMode = mode;
        document.querySelectorAll('#authTabs .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
        document.getElementById('authDisplayWrap').classList.toggle('hidden', mode === 'login');
        document.getElementById('authRegisterExtras')?.classList.toggle('hidden', mode === 'login');
        document.getElementById('authSubmitBtn').textContent = mode === 'login' ? 'Giriş Yap' : 'Hesap Oluştur';
        const hint = document.getElementById('authUsernameHint');
        if (hint) hint.classList.toggle('hidden', mode === 'login');
        if (mode === 'register') validateUsernameLive();
    }

    function validateUsernameLive() {
        const hint = document.getElementById('authUsernameHint');
        if (!hint) return;
        if (state.authMode === 'login') { hint.classList.add('hidden'); return; }
        hint.classList.remove('hidden');
        const val = document.getElementById('authUsername').value.trim();
        if (!val) {
            hint.style.color = '';
            hint.textContent = 'Yalnızca İngilizce harfler (a-z), rakam (0-9), nokta ve alt çizgi (_) · 3-16 karakter.';
            return;
        }
        const ok = /^[a-zA-Z0-9._]{3,16}$/.test(val);
        hint.style.color = ok ? 'var(--md-online)' : 'var(--md-dnd)';
        hint.textContent = ok ? 'Kullanıcı adı biçimi uygun.' : 'Yalnızca İngilizce karakterler (a-z, 0-9, ., _) ve 3-16 karakter.';
    }

    async function submitAuth() {
        const username = document.getElementById('authUsername').value.trim();
        const displayName = document.getElementById('authDisplayName').value.trim();
        const email = document.getElementById('authEmail')?.value.trim() || '';
        const birthDate = document.getElementById('authBirthDate')?.value.trim() || '';
        const password = document.getElementById('authPassword').value;
        const errEl = document.getElementById('authError');
        errEl.textContent = '';
        try {
            const endpoint = state.authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
            const res = await api(endpoint, { method: 'POST', body: JSON.stringify({ username, display_name: displayName, email, birth_date: birthDate, password }) });
            state.token = res.token;
            state.me = res.user;
            state.mePrivate = { email: res.user?.email || '', birth_date: res.user?.birth_date || '' };
            localStorage.setItem('zaynora_token', state.token);
            M3UI.closeModal('authModal');
            connectSSE();
            renderUserControls();
            await Promise.all([refreshUsers(), refreshRooms(), refreshFriends(), window.ZaynoraRoomsDM.refreshConversations(), window.ZaynoraPlaylists.refreshPlaylists(), window.ZaynoraCommunities.refreshCommunities(), window.ZaynoraCommExtras?.refreshMyEmojis?.(), window.ZaynoraStickersV37?.refreshMyStickers?.(), window.ZaynoraListenSync?.refreshState?.()]);
            window.ZaynoraCommunityAdmin?.renderSidebarCommunities?.();
            if (state.view === 'landing') navigate('discover', { replaceUrl: true });
            window.ZaynoraSocial?.consumePendingParty?.();
            window.ZaynoraSocial?.refreshChest?.();
            M3UI.showToast({ title: `Hoş geldin, ${state.me.display_name}!`, icon: 'check_circle' });
        } catch (err) {
            errEl.textContent = err.message;
        }
    }

    async function logout() {
        await window.ZaynoraVoice.leave(true);
        await window.ZaynoraListenSync?.disconnect?.(true);
        window.ZaynoraPlayer.stop({ fromSync: true });
        try { await api('/api/auth/logout', { method: 'POST' }); } catch (_) {}
        state.token = '';
        state.me = null;
        localStorage.removeItem('zaynora_token');
        connectSSE();
        renderUserControls();
        renderFriendBadges();
        await Promise.all([refreshUsers(), refreshRooms(), window.ZaynoraRoomsDM.refreshConversations(), window.ZaynoraPlaylists.refreshPlaylists(), window.ZaynoraCommunities.refreshCommunities(), window.ZaynoraListenSync?.refreshState?.()]);
        if (state.view !== 'landing') navigate('landing', { replaceUrl: true });
        window.ZaynoraCommunityAdmin?.renderSidebarCommunities?.();
        M3UI.showToast({ title: 'Oturum kapatıldı', icon: 'logout' });
    }

    function navigate(view, opts = {}) {
        closeMobileContextDrawer();
        if (view === 'settings') {
            window.ZaynoraSettingsModal?.open?.('account');
            return;
        }
        const guestLocked = new Set(['discover', 'youtube', 'playlists', 'communities', 'rooms', 'dm', 'friends', 'store', 'bots']);
        if (!state.me && guestLocked.has(view) && !opts.allowGuest) {
            openAuthModal('login');
            return;
        }
        setContextMode(view === 'community-detail' ? 'community' : 'home');
        const prevView = state.view;
        if (prevView === view && !opts.force) {
            if (view === 'playlists' && window.ZaynoraPlaylists?.state.activePlaylist) {
                window.ZaynoraPlaylists.backToDirectory();
            }
            return;
        }
        if (prevView === 'room-detail' && view !== 'room-detail') {
            window.ZaynoraRoomsDM.detachTheaterIfNeeded();
        }
        state.view = view;
        document.querySelectorAll('.view-section').forEach((s) => s.classList.add('hidden'));
        document.getElementById(`view-${view}`)?.classList.remove('hidden');

        const stage = document.getElementById('stageViewport');
        if (stage) stage.classList.toggle('fullbleed-view', view === 'dm' || view === 'community-detail');

        const navKey = view === 'room-detail' ? 'rooms' : (view === 'community-detail' ? 'communities' : view);
        document.querySelectorAll('.m3-nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === navKey));

        if (!opts.skipUrl) syncUrl(Boolean(opts.replaceUrl));
        window.scrollTo({ top: 0, behavior: 'instant' });

        if (view === 'landing') window.ZaynoraUX?.renderLanding?.();
        else if (view === 'discover') renderDiscover();
        else if (view === 'youtube' && !state.ytSearched) loadDefaultYouTube();
        else if (view === 'bots') window.ZaynoraBots?.refreshBots?.();
        else if (view === 'playlists') window.ZaynoraPlaylists.renderView();
        else if (view === 'communities') window.ZaynoraCommunities.renderDirectory();
        else if (view === 'community-detail') window.ZaynoraCommunities.renderSpaceDetail();
        else if (view === 'rooms') window.ZaynoraRoomsDM.renderRooms();
        else if (view === 'dm') {
            window.ZaynoraRoomsDM.refreshConversations();
            if (window.ZaynoraRoomsDM.state.activeDMUser) window.ZaynoraRoomsDM.selectDMPeer(window.ZaynoraRoomsDM.state.activeDMUser, { force: true, syncUrl: false });
            else window.ZaynoraRoomsDM.renderDMNoSelection?.();
        }
        else if (view === 'friends') window.ZaynoraRoomsDM.renderFriends();
        else if (view === 'store') window.ZaynoraProfileStore?.renderStore();
        window.ZaynoraCommunityAdmin?.renderSidebarCommunities?.();
    }

    function openMobileAccountAction() {
        if (state.me) window.ZaynoraProfileStore?.openProfileModal(state.me.username);
        else openAuthModal('login');
    }

    function clearSearch() {
        state.searchQuery = '';
        renderDiscover();
    }

    function setDiscoverFilter(f) {
        state.discoverFilter = f;
        document.querySelectorAll('#discoverStatusFilters .m3-chip').forEach((c) => c.classList.toggle('active', c.dataset.filter === f));
        renderDiscover();
    }

    function renderDiscover() {
        const grid = document.getElementById('usersGrid');
        if (!grid) return;
        const q = state.searchQuery.toLowerCase();
        const list = state.users.filter((u) => {
            if (state.discoverFilter === 'listening' && (!u.media_id || u.status === 'offline')) return false;
            else if (['online', 'dnd', 'offline'].includes(state.discoverFilter) && u.status !== state.discoverFilter) return false;
            if (!q) return true;
            return (u.display_name || '').toLowerCase().includes(q) || (u.username || '').toLowerCase().includes(q) || (u.media_title || '').toLowerCase().includes(q);
        });

        if (!list.length) {
            window.ZaynoraDecorations?.stopAllIn?.(grid);
            grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><span class="ms-icon">person_off</span><h3>Sonuç bulunamadı</h3></div>`;
            return;
        }

        window.ZaynoraDecorations?.stopAllIn?.(grid);
        if (window.ZaynoraProfilePopover?.renderDiscoverCardHtml) {
            grid.innerHTML = list.map((u) => window.ZaynoraProfilePopover.renderDiscoverCardHtml(u)).join('');
            activateAvatarDecorations(grid, { hoverSelector: '.s38-discover-pop-card' });
            requestAnimationFrame(() => {
                grid.querySelectorAll('canvas.s36-pop-card-fx[data-card-fx]').forEach((cv) => {
                    const fx = cv.getAttribute('data-card-fx');
                    if (fx && window.ZaynoraDecorations?.start) {
                        window.ZaynoraDecorations.start(cv, fx, { loop: true });
                    }
                });
            });
            return;
        }

        grid.innerHTML = list.map((u) => {
            const st = statusInfo(u.status);
            const pos = computeLivePosSec(u);
            const dur = u.media_duration_sec || 0;
            const pct = dur > 0 ? Math.min(100, (pos / dur) * 100) : 45;
            const timeLabel = dur > 0 ? `${window.ZaynoraPlayer.fmtTime(pos)} / ${window.ZaynoraPlayer.fmtTime(dur)}` : `${window.ZaynoraPlayer.fmtTime(pos)} CANLI`;
            const activeRoom = u.current_room_id ? state.rooms.find((r) => r.id === u.current_room_id) : null;

            const mediaBlock = u.media_id && u.status !== 'offline' ? `
                <div class="uc-media-box" data-live-user="${esc(u.username)}" onclick="event.stopPropagation();App.playLiveUserTrack('${esc(u.username)}')" title="Aynı saniyeden birlikte dinle">
                    <div class="uc-media-top">
                        <div class="uc-media-thumb">
                            <img src="${esc(u.media_thumb || `https://i.ytimg.com/vi/${u.media_id}/hqdefault.jpg`)}" alt="" loading="lazy">
                            <span class="uc-media-play-badge"><span class="ms-icon">play_arrow</span></span>
                        </div>
                        <div class="uc-media-meta">
                            <div class="uc-media-live-row ${u.media_is_paused ? 'paused' : ''}">
                                <span>${u.media_is_paused ? 'DURAKLATILDI' : 'CANLI DİNLİYOR'}</span>
                                ${!u.media_is_paused ? `<span class="eq-bars"><i></i><i></i><i></i></span>` : ''}
                            </div>
                            <div class="uc-media-title">${esc(u.media_title)}</div>
                            <div class="uc-media-author">${esc(u.media_author)}</div>
                        </div>
                    </div>
                    <div class="live-progress-wrap">
                        <div class="live-progress-bar"><div class="live-progress-fill" style="width:${pct}%"></div></div>
                        <span class="live-progress-time">${timeLabel}</span>
                    </div>
                </div>` : `
                <div class="uc-idle-box">
                    <span class="ms-icon" style="font-size:18px;">${activeRoom ? 'podcasts' : 'music_off'}</span>
                    <span>${activeRoom ? `Odada: ${esc(activeRoom.title)}` : 'Şu an aktif parça yok'}</span>
                </div>`;

            return `
                <article class="user-card" onclick="App.openProfileModal('${esc(u.username)}')" style="cursor:pointer;">
                    <div class="uc-banner-strip" style="${getBannerCss(u)}"></div>
                    <div class="uc-body">
                        <div class="uc-identity">
                            <div class="uc-avatar-border">${renderAvatarWithDot(u, 52)}</div>
                        </div>
                        <div class="uc-names">
                            <div class="uc-display-row">
                                <div class="uc-display">${window.ZaynoraUX ? window.ZaynoraUX.renderStyledName(u) : esc(u.display_name)}</div>
                                ${window.ZaynoraCommExtras?.renderBadgesHtml?.(u.badges, true) || ''}
                            </div>
                            <div class="uc-handle">@${esc(u.username)}</div>
                        </div>
                        <p class="uc-bio">${esc(u.bio || 'Henüz biyografi eklenmedi.')}</p>
                        ${mediaBlock}
                    </div>
                </article>`;
        }).join('');
        activateAvatarDecorations(grid, { hoverSelector: '.user-card' });
    }

    function playLiveUserTrack(username) {
        if (window.ZaynoraListenSync && state.me && username !== state.me.username) {
            window.ZaynoraListenSync.connectToHost(username);
            return;
        }
        const u = state.users.find((x) => x.username === username);
        if (!u || !u.media_id) return;
        window.ZaynoraPlayer.play({
            video_id: u.media_id, title: u.media_title, author: u.media_author, thumb: u.media_thumb, duration: u.media_duration
        }, { startSeconds: computeLivePosSec(u), showVideo: state.me?.auto_open_video || false });
    }

    function extractClientYTID(raw) {
        const s = String(raw || '').trim();
        if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s;
        const m = s.match(/(?:v=|\/embed\/|youtu\.be\/|\/shorts\/|\/live\/)([a-zA-Z0-9_-]{11})/);
        return m ? m[1] : '';
    }
    function buildDirectYTItem(vid) {
        return { video_id: vid, title: 'YouTube Parçası (IFrame)', author: 'Doğrudan IFrame Oynatma', duration: 'CANLI', thumb: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg` };
    }
    async function handleQuickShare() {
        const inp = document.getElementById('quickShareInput');
        const q = inp.value.trim();
        if (!q || !canRunClientSearch(q)) return;
        const directId = extractClientYTID(q);
        try {
            const list = await api(`/api/youtube/search?q=${encodeURIComponent(q)}`);
            if (list && list.length) { inp.value = ''; playTrack(list[0]); return; }
            if (directId) { inp.value = ''; playTrack(buildDirectYTItem(directId)); return; }
            M3UI.showToast({ title: 'Sonuç bulunamadı', icon: 'search_off' });
        } catch (err) {
            if (directId) { inp.value = ''; playTrack(buildDirectYTItem(directId)); M3UI.showToast({ title: 'Doğrudan IFrame ile açıldı', icon: 'play_circle' }); return; }
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }
    function canRunClientSearch(q, silent = false) {
        const clean = q.trim().toLowerCase(), now = Date.now();
        if (clean.length < 2) { if (!silent) M3UI.showToast({ title: 'En az 2 karakter yazın', icon: 'search' }); return false; }
        if (clean === state.lastUserSearchKey && now - state.lastUserSearchTime < 2200) return false;
        if (now - state.lastUserSearchTime < 850) { if (!silent) M3UI.showToast({ title: 'Lütfen arama yapmadan biraz bekleyin', icon: 'hourglass_top' }); return false; }
        state.lastUserSearchKey = clean; state.lastUserSearchTime = now; return true;
    }
    function loadDefaultYouTube() { searchYouTube('popüler türkçe şarkılar 2026', true, { skipInputFill: true }); }
    async function searchYouTube(customQuery, silent = false, opts = {}) {
        const inp = document.getElementById('ytQueryInput');
        const q = (customQuery !== undefined ? customQuery : inp.value).trim();
        if (customQuery !== undefined && inp && !opts.skipInputFill) inp.value = q;
        if (!q || !canRunClientSearch(q, silent)) return;
        state.ytSearched = true;
        const directId = extractClientYTID(q);
        const grid = document.getElementById('ytResultsGrid');
        grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><span class="ms-icon">hourglass_top</span><p>Aranıyor...</p></div>`;
        try {
            let res = await api(`/api/youtube/search?q=${encodeURIComponent(q)}`).catch(() => (directId ? [buildDirectYTItem(directId)] : null));
            if ((!res || !res.length) && directId) res = [buildDirectYTItem(directId)];
            if (!res) throw new Error('YouTube araması şu an yanıt vermiyor. Doğrudan YouTube linki yapıştırarak IFrame üzerinden hemen oynatabilirsiniz.');
            state.ytResults = res;
            grid.innerHTML = state.ytResults.map((item) => {
                const js = JSON.stringify(item).replace(/'/g, '&#39;');
                return `<article class="yt-card"><div class="yt-thumb-box" onclick='App.playTrack(${js})'><img src="${esc(item.thumb)}" alt="" loading="lazy">${item.duration ? `<span class="yt-duration-pill">${esc(item.duration)}</span>` : ''}</div><div class="yt-card-body"><div class="yt-card-title">${esc(item.title)}</div><div class="yt-card-meta">${esc(item.author)}</div><div class="yt-card-actions"><button class="m3-btn m3-btn-filled small" style="flex:1;" onclick='App.playTrack(${js})'>Oynat</button><button class="m3-icon-btn" onclick='ZaynoraPlayer.addToQueue(${js})' title="Sıraya Ekle"><span class="ms-icon">playlist_play</span></button><button class="m3-icon-btn" onclick='ZaynoraPlaylists.openAddTrackModal(${js})' title="Playliste Ekle"><span class="ms-icon">playlist_add</span></button></div></div></article>`;
            }).join('') || `<div class="empty-state" style="grid-column:1/-1;"><p>Sonuç yok</p></div>`;
        } catch (err) {
            grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><p>${esc(err.message)}</p></div>`;
        }
    }

    function playTrack(track, opts = {}) {
        const showVid = opts.showVideo !== undefined ? opts.showVideo : (state.me?.auto_open_video || false);
        window.ZaynoraPlayer.play(track, { ...opts, showVideo: showVid });
    }

    const psCall = (name) => (...args) => window.ZaynoraProfileStore?.[name]?.(...args);

    window.App = {
        state, BANNER_PRESETS, ACCENT_COLORS,
        esc: M3UI.escapeHtml,
        api, statusInfo, getStatusInfo: statusInfo, effectInfo, getBannerCss, renderAvatar, renderAvatarWithDot,
        renderStyledName: (u, overrideName, col) => (window.ZaynoraUX ? window.ZaynoraUX.renderStyledName(u, overrideName, col) : M3UI.escapeHtml(overrideName || u?.display_name || u?.username || '')),
        activateAvatarDecorations, enrichAvatarUser, computeLivePosSec, friendRelation, formatKeyCode,
        toggleRailCollapse: goHome, setContextMode, goHome, toggleMobileContextDrawer, closeMobileContextDrawer, openMobileHomeDrawer, openMobileServersDrawer: () => toggleMobileContextDrawer(true),
        syncUrl, navigate, openMobileAccountAction, clearSearch, setDiscoverFilter, renderDiscover,
        playLiveUserTrack, playFromUser: playLiveUserTrack, handleQuickShare, canRunClientSearch, searchYouTube, playTrack,
        openAuthModal, setAuthMode, validateUsernameLive, submitAuth, logout,
        openProfileModal: psCall('openProfileModal'), populateProfileModal: psCall('populateProfileModal'),
        openEditProfileModal: psCall('openEditProfileModal'), selectPresetBanner: psCall('selectPresetBanner'),
        selectAccentColor: psCall('selectAccentColor'), uploadProfileImage: psCall('uploadProfileImage'),
        saveProfile: psCall('saveProfile'), renderStore: psCall('renderStore'),
        previewEffectOnProfile: psCall('previewEffectOnProfile'), buyEffect: psCall('buyEffect'),
        equipEffect: psCall('equipEffect'), claimDailyCredits: psCall('claimDailyCredits'),
        toggleGifPicker: psCall('toggleGifPicker'), closeGifPicker: psCall('closeGifPicker'),
        loadKlipyGifs: psCall('loadKlipyGifs'), pickGif: psCall('pickGif'),
        openGifPicker: (ctx) => psCall('toggleGifPicker')(ctx, document.getElementById('dmAttachBtn') || document.body),
        saveSettings: (patch) => window.ZaynoraRoomsDM?.updateSetting?.(patch),
        copyText: (txt, msg) => window.ZaynoraRoomsDM?.copyText?.(txt, msg),
        openDeleteAccountModal: () => window.ZaynoraSettingsModal?.openDeleteAccountModal?.(),
        toggleTheme, connectSSE, refreshUsers, refreshRooms, refreshFriends, renderUserControls, renderAuthChrome: renderUserControls, renderFriendBadges,
        resetDefaultShortcuts: () => { state.shortcuts = { ...DEFAULT_SHORTCUTS }; localStorage.setItem('zaynora_shortcuts', JSON.stringify(state.shortcuts)); }
    };

    document.addEventListener('DOMContentLoaded', init);
})();
