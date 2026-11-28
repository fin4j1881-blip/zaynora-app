/* ============================================================
   ZAYNORA Bluetooth-Style Live Listen-Along Sync & Listener Menu
   - Click any live or shared track to pair with its host in real time
   - Automatically tracks seek, pause, resume & next track via SSE
   - Manual playback or Stop breaks the link cleanly
   - Hosts can inspect connected listeners from the footer Player Dock
   ============================================================ */

(function () {
    const lState = {
        followingHost: '',
        hostUser: null,
        myListeners: [],
        popoverOpen: false
    };

    const esc = (s) => M3UI.escapeHtml(s);

    function liveTrackFromUser(u) {
        if (!u || !u.media_id || u.status === 'offline') return null;
        return {
            track: {
                video_id: u.media_id,
                title: u.media_title || 'Medya İçeriği',
                author: u.media_author || 'YouTube',
                thumb: u.media_thumb || '',
                duration: u.media_duration || ''
            },
            pos: window.App.computeLivePosSec(u),
            isPaused: Boolean(u.media_is_paused)
        };
    }

    async function refreshState() {
        if (!window.App.state.me) {
            lState.followingHost = '';
            lState.hostUser = null;
            lState.myListeners = [];
            renderPlayerSyncButton();
            return;
        }
        try {
            const res = await window.App.api('/api/listen-sync/state');
            lState.followingHost = res.following_host || '';
            lState.hostUser = res.host_user || null;
            lState.myListeners = res.listeners || [];
            renderPlayerSyncButton();
            if (lState.popoverOpen) renderPopover();
        } catch (_) {}
    }

    async function connectToHost(hostUsername, fallbackTrack = null) {
        const A = window.App;
        const me = A.state.me;
        const localUser = (A.state.users || []).find((u) => u.username === hostUsername);

        if (!hostUsername) {
            if (fallbackTrack?.video_id) window.ZaynoraPlayer.play(fallbackTrack);
            return;
        }

        // Guest or clicking own shared track: play locally from live position or fallback
        if (!me || me.username === hostUsername) {
            const live = liveTrackFromUser(localUser);
            const showVid = Boolean(me?.auto_open_video);
            if (live) {
                window.ZaynoraPlayer.play(live.track, { startSeconds: live.pos, showVideo: showVid });
                if (live.isPaused) setTimeout(() => window.ZaynoraPlayer.pause(), 450);
            } else if (fallbackTrack?.video_id) {
                window.ZaynoraPlayer.play(fallbackTrack, { showVideo: showVid });
            }
            return;
        }

        try {
            const res = await A.api('/api/listen-sync/connect', {
                method: 'POST',
                body: JSON.stringify({ host: hostUsername })
            });
            lState.followingHost = res.following_host || hostUsername;
            lState.hostUser = res.host_user || localUser || null;
            lState.myListeners = res.my_listeners || lState.myListeners;

            const showVid = Boolean(me.auto_open_video);
            const live = liveTrackFromUser(lState.hostUser);
            if (live) {
                window.ZaynoraPlayer.play(live.track, { startSeconds: live.pos, showVideo: showVid, fromSync: true });
                if (live.isPaused) setTimeout(() => window.ZaynoraPlayer.pause(), 480);
            } else if (fallbackTrack?.video_id) {
                window.ZaynoraPlayer.play(fallbackTrack, { showVideo: showVid, fromSync: true });
            }

            renderPlayerSyncButton();
            if (lState.popoverOpen) renderPopover();
            const hostName = lState.hostUser?.display_name || hostUsername;
            M3UI.showToast({ title: 'Canlı dinlemeye bağlandın', body: `${hostName} ile eşzamanlı çalınıyor`, icon: 'bluetooth_connected' });
        } catch (err) {
            if (fallbackTrack?.video_id) window.ZaynoraPlayer.play(fallbackTrack);
            else M3UI.showToast({ title: 'Bağlantı kurulamadı', body: err.message, icon: 'error' });
        }
    }

    function connectFromCard(el) {
        if (!el) return;
        const sender = el.dataset.sender || '';
        const video_id = el.dataset.vid || '';
        const title = el.dataset.title || '';
        const author = el.dataset.author || '';
        const thumb = el.dataset.thumb || '';
        connectToHost(sender, video_id ? { video_id, title, author, thumb } : null);
    }

    async function disconnect(silent = false) {
        if (!lState.followingHost) return;
        const oldHost = lState.followingHost;
        lState.followingHost = '';
        lState.hostUser = null;
        renderPlayerSyncButton();
        if (lState.popoverOpen) renderPopover();
        if (window.App.state.me) {
            try {
                await window.App.api('/api/listen-sync/disconnect', { method: 'POST', body: '{}' });
            } catch (_) {}
        }
        if (!silent && oldHost) {
            M3UI.showToast({ title: 'Canlı dinleme bağlantısı kesildi', icon: 'bluetooth_disabled' });
        }
    }

    function onLocalManualAction() {
        if (lState.followingHost) {
            disconnect(false);
        }
    }

    function handlePlaybackEvent(data) {
        if (!data || !lState.followingHost) return;
        if (String(data.host || '').toLowerCase() !== String(lState.followingHost).toLowerCase()) return;
        const hostName = lState.hostUser?.display_name || data.host;
        if (data.clear || !data.media_id) {
            window.ZaynoraPlayer.pause();
            M3UI.showToast({ title: `${hostName} oynatmayı durdurdu`, icon: 'pause_circle' });
            return;
        }
        if (lState.hostUser) {
            lState.hostUser.media_id = data.media_id;
            lState.hostUser.media_title = data.title || lState.hostUser.media_title;
            lState.hostUser.media_author = data.author || lState.hostUser.media_author;
            lState.hostUser.media_thumb = data.thumb || lState.hostUser.media_thumb;
            lState.hostUser.media_is_paused = Boolean(data.is_paused);
            lState.hostUser.media_started_at_ms = data.started_at_ms || Date.now();
            lState.hostUser.media_position_sec = data.position_sec || 0;
        }
        const pos = data.is_paused
            ? Math.max(0, data.position_sec || 0)
            : Math.max(0, Math.floor((Date.now() - (data.started_at_ms || Date.now())) / 1000));
        const cur = window.ZaynoraPlayer.getCurrentTrack();
        if (!cur || cur.video_id !== data.media_id) {
            window.ZaynoraPlayer.play({
                video_id: data.media_id,
                title: data.title || 'Medya İçeriği',
                author: data.author || 'YouTube',
                thumb: data.thumb || '',
                duration: data.duration || ''
            }, { startSeconds: pos, showVideo: Boolean(window.App.state.me?.auto_open_video), fromSync: true });
            if (data.is_paused) setTimeout(() => window.ZaynoraPlayer.pause(), 480);
            else if (cur && cur.video_id !== data.media_id) {
                M3UI.showToast({ title: `${hostName} yeni parçaya geçti`, body: data.title || 'Medya İçeriği', icon: 'bluetooth_connected' });
            }
            return;
        }
        const localPos = window.ZaynoraPlayer.getCurrentSeconds();
        if (Math.abs(localPos - pos) > 2.5) {
            window.ZaynoraPlayer.seekTo(pos, { fromSync: true });
        }
        if (data.is_paused) window.ZaynoraPlayer.pause();
        else window.ZaynoraPlayer.resume();
    }

    // Fallback reconciliation whenever App.state.users refreshes so followers NEVER stay stuck on an old song
    function syncFromUsersSnapshot(users) {
        if (!lState.followingHost || !Array.isArray(users)) return;
        const host = users.find((u) => String(u.username || '').toLowerCase() === String(lState.followingHost).toLowerCase());
        if (!host) return;
        lState.hostUser = host;
        if (host.status === 'offline' || !host.media_id) return;
        const cur = window.ZaynoraPlayer.getCurrentTrack();
        if (!cur || cur.video_id !== host.media_id) {
            handlePlaybackEvent({
                host: host.username,
                media_id: host.media_id,
                title: host.media_title,
                author: host.media_author,
                thumb: host.media_thumb,
                duration: host.media_duration,
                position_sec: host.media_position_sec,
                is_paused: host.media_is_paused,
                started_at_ms: host.media_started_at_ms,
                clear: false
            });
        }
    }

    function tickSharedTrackCards() {
        const A = window.App;
        if (!A || !Array.isArray(A.state?.users)) return;
        document.querySelectorAll('.shared-track-wrap[data-sender][data-vid]').forEach((card) => {
            const sender = card.getAttribute('data-sender') || '';
            const vid = card.getAttribute('data-vid') || '';
            if (!sender || !vid) return;
            const liveUser = A.state.users.find((u) => u.username === sender);
            const isLiveOnThis = Boolean(liveUser && liveUser.status !== 'offline' && liveUser.media_id === vid);
            const subEl = card.querySelector('.shared-track-sub');
            const icoEl = card.querySelector('.shared-track-ico');
            if (subEl) {
                subEl.classList.toggle('is-live', isLiveOnThis);
                if (isLiveOnThis) {
                    const posLabel = window.ZaynoraPlayer.fmtTime(A.computeLivePosSec(liveUser));
                    const txt = liveUser.media_is_paused
                        ? `Duraklatıldı · ${posLabel} konumundan bağlan`
                        : `Canlı · ${posLabel} konumundan bağlan`;
                    let dot = subEl.querySelector('.live-dot-mini');
                    let span = subEl.querySelector('span:not(.live-dot-mini)');
                    if (!dot) {
                        subEl.innerHTML = `<span class="live-dot-mini"></span><span>${esc(txt)}</span>`;
                    } else if (span && span.textContent !== txt) {
                        span.textContent = txt;
                    }
                } else {
                    const idleTxt = 'Tıkla — Canlı eşzamanlı dinle';
                    if (subEl.querySelector('.live-dot-mini') || subEl.textContent.trim() !== idleTxt) {
                        subEl.innerHTML = `<span>${idleTxt}</span>`;
                    }
                }
            }
            if (icoEl) {
                const want = isLiveOnThis ? 'bluetooth_searching' : 'play_circle';
                if (icoEl.textContent !== want) icoEl.textContent = want;
            }
        });
    }

    function handleRosterEvent(data) {
        if (!data) return;
        if (Array.isArray(data.listeners)) {
            lState.myListeners = data.listeners;
        }
        if (data.role === 'listener') {
            if (data.reason === 'host_offline') {
                lState.followingHost = '';
                lState.hostUser = null;
                M3UI.showToast({ title: 'Dinleme bağlantısı sona erdi', body: 'Yayıncı çevrimdışı oldu.', icon: 'bluetooth_disabled' });
            } else if (data.following_host !== undefined) {
                lState.followingHost = data.following_host || '';
                lState.hostUser = data.host_user || null;
            }
        }
        renderPlayerSyncButton();
        if (lState.popoverOpen) renderPopover();
    }

    function renderPlayerSyncButton() {
        const btn = document.getElementById('pdSyncBtn');
        if (!btn) return;
        const count = lState.myListeners.length;
        const isFollowing = Boolean(lState.followingHost);
        const hostName = lState.hostUser?.display_name || lState.followingHost;

        btn.classList.toggle('active', isFollowing || count > 0);
        btn.title = isFollowing ? `Bağlı: ${hostName}` : 'Dinleyenler & Canlı Bağlantı';
        btn.innerHTML = isFollowing
            ? `<span class="ms-icon">bluetooth_connected</span>${count ? `<span class="ls-count-badge">${count}</span>` : ''}`
            : `<span class="ms-icon">bluetooth_audio</span>${count ? `<span class="ls-count-badge">${count}</span>` : ''}`;
    }

    function closePopover() {
        lState.popoverOpen = false;
        const pop = document.getElementById('listenSyncPopover');
        if (pop) pop.classList.add('hidden');
    }

    function togglePopover() {
        const pop = document.getElementById('listenSyncPopover');
        if (!pop) return;
        lState.popoverOpen = !lState.popoverOpen;
        if (!lState.popoverOpen) {
            pop.classList.add('hidden');
            return;
        }
        renderPopover();
        pop.classList.remove('hidden');
        const btn = document.getElementById('pdSyncBtn');
        if (btn) {
            const r = btn.getBoundingClientRect();
            const pw = Math.min(310, window.innerWidth - 24);
            pop.style.left = `${Math.max(12, Math.min(window.innerWidth - pw - 12, r.right - pw))}px`;
        }
    }

    function renderPopover() {
        const pop = document.getElementById('listenSyncPopover');
        if (!pop) return;
        const A = window.App;
        const host = lState.hostUser || (lState.followingHost ? (A.state.users || []).find((u) => u.username === lState.followingHost) : null);
        const listeners = lState.myListeners || [];

        const hostSection = lState.followingHost ? `
            <div class="ls-pop-section">
                <div class="ls-pop-title">BAĞLI OLDUĞUN KİŞİ</div>
                <div class="ls-pop-row" onclick="ZaynoraListenSync.closePopover();App.openProfileModal('${esc(lState.followingHost)}')">
                    ${A.renderAvatarWithDot(host || { username: lState.followingHost, display_name: lState.followingHost, status: 'online' }, 32)}
                    <div class="ls-pop-meta">
                        <strong>${esc(host?.display_name || lState.followingHost)}</strong>
                        <span>@${esc(lState.followingHost)}</span>
                    </div>
                    <button type="button" class="m3-btn m3-btn-tonal small" onclick="event.stopPropagation();ZaynoraListenSync.disconnect()">Kes</button>
                </div>
            </div>` : '';

        const listenersHtml = listeners.length
            ? listeners.map((u) => `
                <div class="ls-pop-row" onclick="ZaynoraListenSync.closePopover();App.openProfileModal('${esc(u.username)}')">
                    ${A.renderAvatarWithDot(u, 32)}
                    <div class="ls-pop-meta">
                        <strong>${esc(u.display_name || u.username)}</strong>
                        <span>@${esc(u.username)} · Seninle dinliyor</span>
                    </div>
                    <span class="ms-icon" style="font-size:17px;color:var(--md-online);">bluetooth_connected</span>
                </div>`).join('')
            : `<div class="ls-pop-empty">Şu an parçana bağlı dinleyici yok. Sohbetten veya profil kartından parça paylaştığında bağlananlar burada görünür.</div>`;

        pop.innerHTML = `
            <div class="ls-pop-head">
                <div style="display:flex;align-items:center;gap:7px;">
                    <span class="ms-icon" style="font-size:18px;color:var(--md-primary);">bluetooth_audio</span>
                    <strong>Canlı Dinleme</strong>
                </div>
                <button type="button" class="m3-icon-btn xs" onclick="ZaynoraListenSync.closePopover()"><span class="ms-icon">close</span></button>
            </div>
            ${hostSection}
            <div class="ls-pop-section">
                <div class="ls-pop-title">SANA BAĞLI DİNLEYİCİLER (${listeners.length})</div>
                <div class="ls-pop-list">${listenersHtml}</div>
            </div>
            ${window.ZaynoraSocial?.renderPartyLinkBlock?.() || ''}`;
        A.activateAvatarDecorations(pop, { hoverSelector: '.ls-pop-row' });
    }

    function renderSharedTrackCard(opts) {
        const A = window.App;
        const sender = opts.sender || '';
        const liveUser = (A.state.users || []).find((u) => u.username === sender);
        const sharer = liveUser || {
            username: sender,
            display_name: opts.senderDisplay || sender,
            avatar_url: opts.senderAvatar || '',
            avatar_color: opts.senderColor || '#5B76E8',
            status: 'online'
        };
        const thumb = opts.mediaThumb || `https://i.ytimg.com/vi/${opts.mediaId}/hqdefault.jpg`;
        const isLiveOnThis = Boolean(liveUser && liveUser.status !== 'offline' && liveUser.media_id === opts.mediaId);
        const posLabel = isLiveOnThis ? window.ZaynoraPlayer.fmtTime(A.computeLivePosSec(liveUser)) : '';
        const subText = isLiveOnThis
            ? `Canlı · ${posLabel} konumundan bağlan`
            : 'Tıkla — Canlı eşzamanlı dinle';

        return `
            <div class="shared-track-wrap"
                 data-sender="${esc(sender)}"
                 data-vid="${esc(opts.mediaId)}"
                 data-title="${esc(opts.mediaTitle || 'Paylaşılan Parça')}"
                 data-author="${esc(opts.mediaAuthor || '')}"
                 data-thumb="${esc(thumb)}"
                 onclick="ZaynoraListenSync.connectFromCard(this)">
                <div class="shared-track-main">
                    <img src="${esc(thumb)}" alt="">
                    <div class="shared-track-copy">
                        <div class="shared-track-title">${esc(opts.mediaTitle || 'Paylaşılan Parça')}</div>
                        <div class="shared-track-sub ${isLiveOnThis ? 'is-live' : ''}">
                            ${isLiveOnThis ? `<span class="live-dot-mini"></span>` : ''}
                            <span>${esc(subText)}</span>
                        </div>
                    </div>
                    <span class="ms-icon shared-track-ico">${isLiveOnThis ? 'bluetooth_searching' : 'play_circle'}</span>
                </div>
                ${sender ? `
                    <div class="shared-track-sharer" onclick="event.stopPropagation();App.openProfileModal('${esc(sender)}')" title="Profilini Görüntüle">
                        ${A.renderAvatarWithDot(sharer, 22)}
                        <span class="shared-track-sharer-name">${esc(sharer.display_name || sender)}</span>
                        <span class="shared-track-sharer-tag">@${esc(sender)}</span>
                        <span class="shared-track-sync-pill"><span class="ms-icon">link</span> Bağlan</span>
                    </div>` : ''}
            </div>`;
    }

    document.addEventListener('pointerdown', (e) => {
        if (!lState.popoverOpen) return;
        const pop = document.getElementById('listenSyncPopover');
        const btn = document.getElementById('pdSyncBtn');
        if (pop && !pop.contains(e.target) && (!btn || !btn.contains(e.target))) {
            closePopover();
        }
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && lState.popoverOpen) closePopover();
    });

    window.ZaynoraListenSync = {
        state: lState,
        refreshState,
        connectToHost,
        connectFromCard,
        disconnect,
        onLocalManualAction,
        handlePlaybackEvent,
        handleRosterEvent,
        syncFromUsersSnapshot,
        tickSharedTrackCards,
        renderPlayerSyncButton,
        togglePopover,
        closePopover,
        renderSharedTrackCard
    };
})();
