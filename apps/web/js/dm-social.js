/* ============================================================
   ZAYNORA Direct Messages, Friends, Blocks & Tabbed Settings
   ============================================================ */

(function () {
    window.ZaynoraRoomsDM = window.ZaynoraRoomsDM || {};
    const rdState = window.ZaynoraRoomsDM.state || {
        activeRoomDetail: null,
        roomTheaterMinimized: false,
        conversations: [],
        activeDMUser: null,
        dmLoadedFor: '',
        dmBadgesSig: '',
        dmPeersSig: '',
        dmHeaderSig: '',
        dmMessages: [],
        friendsTab: 'friends',
        settingsTab: 'account',
        typingTimer: null,
        lastTypingSent: 0
    };
    window.ZaynoraRoomsDM.state = rdState;

    const esc = (s) => M3UI.escapeHtml(s);

    async function refreshConversations() {
        if (!window.App.state.me) {
            rdState.conversations = [];
            renderDMBadges();
            renderDMPeerList();
            return;
        }
        if (rdState._convBusy) { rdState._convQueued = true; return; }
        rdState._convBusy = true;
        try {
            rdState.conversations = await window.App.api('/api/dm/conversations');
            renderDMBadges();
            renderDMPeerList();
            if (window.App.state.view === 'dm' && !rdState.activeDMUser) renderDMNoSelection();
        } catch (_) {} finally {
            rdState._convBusy = false;
            if (rdState._convQueued) { rdState._convQueued = false; scheduleRefreshConversations(); }
        }
    }

    function scheduleRefreshConversations() {
        if (rdState._convTimer) return;
        rdState._convTimer = setTimeout(() => { rdState._convTimer = 0; refreshConversations(); }, 450);
    }

    function scheduleMarkDMRead(peer) {
        if (!peer) return;
        clearTimeout(rdState._readTimer);
        rdState._readTimer = setTimeout(() => {
            window.App.api('/api/dm/read', { method: 'POST', body: JSON.stringify({ peer }) }).catch(() => {});
        }, 450);
    }

    function renderDMBadges() {
        const rail = document.getElementById('dmUnreadRail');
        const totalBadge = document.getElementById('navTotalUnread');
        const unreadPeers = rdState.conversations.filter((c) => c.unread_count > 0);
        const total = unreadPeers.reduce((acc, c) => acc + c.unread_count, 0);

        if (totalBadge) {
            if (total > 0) {
                totalBadge.textContent = total > 9 ? '+9' : String(total);
                totalBadge.classList.remove('hidden');
            } else {
                totalBadge.classList.add('hidden');
            }
        }
        document.querySelectorAll('[data-sync-badge="dm"]').forEach((sb) => {
            if (total > 0) { sb.textContent = total > 9 ? '+9' : String(total); sb.classList.remove('hidden'); }
            else sb.classList.add('hidden');
        });
        if (!rail) return;
        if (!unreadPeers.length || !window.App.state.me) {
            if (rdState.dmBadgesSig !== '') {
                rdState.dmBadgesSig = '';
                rail.innerHTML = '';
            }
            return;
        }
        const sig = unreadPeers.map((p) => `${p.username}:${p.unread_count}:${p.active_avatar_decor || ''}:${p.status || ''}`).join('|');
        if (sig === rdState.dmBadgesSig) return;
        rdState.dmBadgesSig = sig;
        rail.innerHTML = unreadPeers.map((p) => {
            const b = p.unread_count > 9 ? '+9' : String(p.unread_count);
            return `
                <button type="button" class="unread-dm-pill" data-tooltip="${esc(p.display_name)} (${b} yeni mesaj)" onclick="ZaynoraRoomsDM.openDMWith('${esc(p.username)}')">
                    <div class="unread-dm-av-wrap">
                        ${window.App.renderAvatarWithDot(p, 34)}
                        <span class="unread-badge">${b}</span>
                    </div>
                </button>`;
        }).join('');
        window.App.activateAvatarDecorations(rail, { hoverSelector: '.unread-dm-pill' });
    }

    function renderDMPeerList() {
        const list = document.getElementById('dmPeerList');
        if (!list) return;
        const usersByName = new Map((window.App.state.users || []).map((u) => [u.username, u]));
        const items = (rdState.conversations || []).map((c) => {
            const live = usersByName.get(c.username);
            return live ? {
                ...c,
                display_name: live.display_name || c.display_name,
                avatar_url: live.avatar_url !== undefined ? live.avatar_url : c.avatar_url,
                avatar_color: live.avatar_color || c.avatar_color,
                active_avatar_decor: live.active_avatar_decor || c.active_avatar_decor,
                active_nameplate: live.active_nameplate || c.active_nameplate || 'none',
                name_font: live.name_font || c.name_font || 'default',
                name_gradient: live.name_gradient || c.name_gradient || 'none',
                status: live.status || c.status
            } : c;
        });
        if (!items.length) {
            rdState.dmPeersSig = '';
            const emptyMsg = window.App.state.me
                ? 'DM listen boş. Yukarıdan kullanıcı adı yazarak yeni sohbet başlatabilirsin.'
                : 'Mesajlaşmak için hesabına giriş yap.';
            list.innerHTML = `<div class="empty-state" style="padding:28px 14px;"><span class="ms-icon">chat_bubble_outline</span><p style="font-size:12.5px;">${emptyMsg}</p></div>`;
            return;
        }
        const structSig = items.map((p) => `${p.username}|${p.avatar_url || ''}|${p.avatar_color || ''}|${p.active_avatar_decor || ''}|${p.active_nameplate || ''}|${p.name_font || ''}|${p.name_gradient || ''}`).join(';');
        const existingRows = list.querySelectorAll('.dm-peer-item[data-peer]');
        if (structSig === rdState.dmPeersSig && existingRows.length === items.length) {
            items.forEach((p, i) => {
                const row = existingRows[i];
                if (!row) return;
                row.classList.toggle('active', window.App.state.view === 'dm' && rdState.activeDMUser === p.username);
                const dot = row.querySelector('.presence-dot');
                if (dot) dot.className = `presence-dot ${p.status || 'offline'}`;
                const timeEl = row.querySelector('.dm-peer-time');
                if (timeEl && timeEl.textContent !== (p.last_time || '')) timeEl.textContent = p.last_time || '';
                const prevEl = row.querySelector('.dm-peer-preview');
                if (prevEl && prevEl.textContent !== (p.last_message || '')) prevEl.textContent = p.last_message || '';
                let badge = row.querySelector('.unread-badge');
                if (p.unread_count > 0) {
                    const txt = p.unread_count > 9 ? '+9' : String(p.unread_count);
                    if (!badge) {
                        badge = document.createElement('span');
                        badge.className = 'unread-badge';
                        row.insertBefore(badge, row.querySelector('.dm-peer-close-btn'));
                    }
                    if (badge.textContent !== txt) badge.textContent = txt;
                } else if (badge) {
                    badge.remove();
                }
            });
            return;
        }
        rdState.dmPeersSig = structSig;
        list.innerHTML = items.map((p) => {
            const npCls = window.ZaynoraUX?.getNameplateClass?.(p) || '';
            const npBg = window.ZaynoraUX?.renderNameplateLayer?.(p) || '';
            const styledName = window.ZaynoraUX ? window.ZaynoraUX.renderStyledName(p) : esc(p.display_name);
            return `
            <div class="dm-peer-item ${npCls} ${window.App.state.view === 'dm' && rdState.activeDMUser === p.username ? 'active' : ''}" data-peer="${esc(p.username)}" onclick="ZaynoraRoomsDM.selectDMPeer('${esc(p.username)}')" oncontextmenu="ZaynoraCommunityAdmin.openUserIdOnlyContextMenu(event, '${esc(p.username)}', '${esc(p.display_name || p.username)}', '${esc(p.public_id || '')}')">
                ${npBg}
                ${window.App.renderAvatarWithDot(p, 40)}
                <div class="dm-peer-info">
                    <div class="dm-peer-top">
                        <span class="dm-peer-name">${styledName}${p.is_bot ? ' <span class="bot-badge">BOT</span>' : ''}</span>
                        <span class="dm-peer-time">${esc(p.last_time || '')}</span>
                    </div>
                    <div class="dm-peer-preview">${esc(p.last_message || '')}</div>
                </div>
                ${p.unread_count > 0 ? `<span class="unread-badge">${p.unread_count > 9 ? '+9' : p.unread_count}</span>` : ''}
                <button type="button" class="dm-peer-close-btn" title="DM listesinden kaldır" onclick="event.stopPropagation();ZaynoraRoomsDM.closeDMThread('${esc(p.username)}')">
                    <span class="ms-icon">close</span>
                </button>
            </div>`;
        }).join('');
        window.App.activateAvatarDecorations(list, { hoverSelector: '.dm-peer-item' });
    }

    function renderDMNoSelection() {
        const scroll = document.getElementById('dmMessagesScroll');
        const head = document.getElementById('dmThreadHead');
        const comp = document.getElementById('dmComposer');
        if (!scroll) return;
        if (head) head.innerHTML = `<div class="dm-empty-head">Direkt Mesajlar</div>`;
        if (comp) comp.classList.add('hidden');
        const convs = rdState.conversations || [];
        const usersByName = new Map((window.App.state.users || []).map((u) => [u.username, u]));
        scroll.innerHTML = `
            <div class="dm-mobile-list">
                <div class="dm-mob-add-bar">
                    <input type="text" id="dmMobAddPeerInp" class="m3-input" placeholder="@kullanici veya ID ile sohbet başlat..." onkeydown="if(event.key==='Enter') ZaynoraRoomsDM.addDMPeerFromInput('dmMobAddPeerInp')">
                    <button type="button" class="m3-btn m3-btn-filled small" onclick="ZaynoraRoomsDM.addDMPeerFromInput('dmMobAddPeerInp')"><span class="ms-icon">person_add</span></button>
                </div>
                ${convs.length ? convs.map((c) => {
                    const live = usersByName.get(c.username) || c;
                    const uObj = { ...c, ...live };
                    return `<div class="dm-mob-row" onclick="ZaynoraRoomsDM.selectDMPeer('${esc(c.username)}')" oncontextmenu="ZaynoraCommunityAdmin.openUserIdOnlyContextMenu(event, '${esc(c.username)}', '${esc(uObj.display_name || c.username)}', '${esc(uObj.public_id || c.public_id || '')}')">
                        ${window.App.renderAvatarWithDot(uObj, 42)}
                        <div style="min-width:0;flex:1;">
                            <div class="dm-peer-top"><span class="dm-peer-name">${esc(uObj.display_name || c.username)}${(uObj.is_bot || c.is_bot) ? ' <span class="bot-badge">BOT</span>' : ''}</span><span class="dm-peer-time">${esc(c.last_time || '')}</span></div>
                            <div class="dm-peer-preview">${esc(c.last_message || ('@' + c.username))}</div>
                        </div>
                        ${c.unread_count > 0 ? `<span class="unread-badge">${c.unread_count > 9 ? '+9' : c.unread_count}</span>` : ''}
                    </div>`;
                }).join('') : `<div class="empty-state" style="padding:36px 16px;"><span class="ms-icon">forum</span><h3>Direkt Mesajlar</h3><p>Yukarıdan bir kullanıcı adı yazarak veya profil kartından mesaj başlatabilirsin.</p></div>`}
            </div>`;
        window.App.activateAvatarDecorations(scroll);
    }

    async function addDMPeerFromInput(inputId = 'dmAddPeerInput') {
        const inp = document.getElementById(inputId) || document.getElementById('dmAddPeerInput');
        const q = (inp?.value || '').trim();
        if (!q) return;
        if (!window.App.state.me) { window.App.openAuthModal('login'); return; }
        try {
            const res = await window.App.api('/api/dm/threads/open', { method: 'POST', body: JSON.stringify({ query: q }) });
            if (inp) { inp.value = ''; inp.style.height = ''; }
            rdState.conversations = res.conversations || [];
            renderDMBadges();
            renderDMPeerList();
            if (res.peer?.username) await selectDMPeer(res.peer.username, { force: true });
        } catch (err) {
            M3UI.showToast({ title: 'Eklenemedi', body: err.message, icon: 'person_off' });
        }
    }

    async function closeDMThread(username) {
        if (!window.App.state.me || !username) return;
        try {
            const res = await window.App.api('/api/dm/threads/close', { method: 'POST', body: JSON.stringify({ peer: username }) });
            rdState.conversations = res.conversations || [];
            if (rdState.activeDMUser === username) {
                rdState.activeDMUser = null;
                rdState.dmLoadedFor = '';
                rdState.dmMessages = [];
                rdState.dmHeaderSig = '';
                const head = document.getElementById('dmThreadHead');
                if (head) head.innerHTML = `<div class="dm-empty-head">Bir kişi seçerek sohbete başlayın</div>`;
                const scroll = document.getElementById('dmMessagesScroll');
                if (scroll) scroll.innerHTML = `<div class="empty-state"><span class="ms-icon">forum</span><h3>Direkt Mesajlar</h3><p>Soldaki listeden bir kişi seçin veya kullanıcı adı ekleyerek sohbet başlatın.</p></div>`;
                document.getElementById('dmWorkspace')?.classList.remove('mobile-in-thread');
                if (window.App.state.view === 'dm') window.App.syncUrl(true);
            }
            renderDMBadges();
            renderDMPeerList();
        } catch (err) {
            M3UI.showToast({ title: 'Kaldırılamadı', body: err.message, icon: 'error' });
        }
    }

    async function openDMWith(username) {
        M3UI.closeModal('profileModal');
        if (!window.App.state.me) { window.App.openAuthModal('login'); return; }
        try {
            const res = await window.App.api('/api/dm/threads/open', { method: 'POST', body: JSON.stringify({ peer: username }) });
            rdState.conversations = res.conversations || rdState.conversations;
            renderDMBadges();
            renderDMPeerList();
        } catch (_) {}
        await selectDMPeer(username);
        window.App.navigate('dm');
    }

    function exitDMThreadMobile() {
        rdState.activeDMUser = null;
        rdState.dmHeaderSig = '';
        document.getElementById('dmWorkspace')?.classList.remove('mobile-in-thread');
        renderDMNoSelection();
        if (window.App.state.view === 'dm') window.App.syncUrl(true);
    }

    function updateDMThreadHeaderAndRestriction() {
        const peer = window.App.state.users.find((x) => x.username === rdState.activeDMUser)
            || rdState.conversations.find((c) => c.username === rdState.activeDMUser);
        const head = document.getElementById('dmThreadHead');
        const notice = document.getElementById('dmPrivacyNotice');
        const comp = document.getElementById('dmComposer');

        if (!peer) {
            if (rdState.dmHeaderSig !== '') {
                rdState.dmHeaderSig = '';
                head.innerHTML = `<div class="dm-empty-head">Bir kişi seçerek sohbete başlayın</div>`;
            }
            return;
        }
        const headSig = `${peer.username}|${peer.display_name}|${peer.status}|${peer.avatar_url || ''}|${peer.avatar_color || ''}|${peer.active_avatar_decor || ''}|${peer.name_font || ''}|${peer.name_gradient || ''}`;
        if (rdState.dmHeaderSig !== headSig) {
            rdState.dmHeaderSig = headSig;
            const styledHeadName = window.ZaynoraUX ? window.ZaynoraUX.renderStyledName(peer) : esc(peer.display_name);
            head.innerHTML = `
                <div style="display:flex;align-items:center;gap:10px;cursor:pointer;" onclick="App.openProfileModal('${esc(peer.username)}')">
                    <button class="m3-icon-btn dm-mobile-back" onclick="event.stopPropagation();ZaynoraRoomsDM.exitDMThreadMobile()">
                        <span class="ms-icon">arrow_back</span>
                    </button>
                    ${window.App.renderAvatarWithDot(peer, 36)}
                    <div>
                        <div style="font-weight:700;font-size:15px;display:flex;align-items:center;gap:6px;">${styledHeadName}${peer.is_bot ? '<span class="bot-badge">BOT</span>' : ''}</div>
                        <div style="font-size:12px;color:var(--md-on-surface-variant);">@${esc(peer.username)} · ${esc(window.App.statusInfo(peer.status).label)}</div>
                    </div>
                </div>
                <div style="display:flex;align-items:center;gap:6px;">
                    ${peer.is_bot ? '' : `<button type="button" class="m3-icon-btn" title="Özel Sesli Arama Başlat" onclick="ZaynoraDMCall.startCall('${esc(peer.username)}')"><span class="ms-icon">call</span></button>`}
                    <button class="m3-btn m3-btn-tonal small" onclick="App.openProfileModal('${esc(peer.username)}')">Profil</button>
                </div>`;
            window.App.activateAvatarDecorations(head, { hoverSelector: '.dm-thread-head' });
            window.ZaynoraDMCall?.renderStage?.();
        }

        const rel = window.App.friendRelation(peer.username);
        let restrictMsg = '';
        if (rel === 'blocked_by_me') restrictMsg = 'Bu kullanıcıyı engellediniz. Mesaj göndermek için engeli kaldırmalısınız.';
        else if (rel === 'blocked_by_peer') restrictMsg = 'Bu kullanıcı sizi engellediği için mesaj gönderemezsiniz.';
        else if (!peer.is_bot && (peer.dm_privacy === 'friends_only' || peer.dm_privacy === 'friends') && rel !== 'friend') restrictMsg = `${peer.display_name} yalnızca arkadaşlarından mesaj kabul ediyor.`;

        if (restrictMsg) {
            notice.classList.remove('hidden');
            const actionBtn = rel === 'blocked_by_me'
                ? `<button class="m3-btn m3-btn-tonal small" onclick="ZaynoraRoomsDM.unblockUser('${esc(peer.username)}')"><span class="ms-icon">lock_open</span><span>Engeli Kaldır</span></button>`
                : (peer.dm_privacy === 'friends_only' && rel === 'none'
                    ? `<button class="m3-btn m3-btn-tonal small" onclick="ZaynoraRoomsDM.sendFriendRequest('${esc(peer.username)}')">Arkadaş Ekle</button>` : '');
            notice.innerHTML = `<span>${esc(restrictMsg)}</span>${actionBtn}`;
            comp.classList.add('hidden');
        } else {
            notice.classList.add('hidden');
            comp.classList.remove('hidden');
        }
    }

    async function selectDMPeer(username, opts = {}) {
        document.getElementById('dmWorkspace')?.classList.add('mobile-in-thread');
        const conv = rdState.conversations.find((c) => c.username === username);
        const hasUnread = Boolean(conv && conv.unread_count > 0);
        const alreadyInDMView = window.App.state.view === 'dm';
        if (alreadyInDMView && rdState.activeDMUser === username && rdState.dmLoadedFor === username && !opts.force && !hasUnread) {
            return;
        }
        rdState.activeDMUser = username;
        if (!alreadyInDMView) {
            window.App.navigate('dm', { skipUrl: opts.syncUrl === false });
        }
        document.querySelectorAll('#dmPeerList .dm-peer-item[data-peer]').forEach((row) => {
            const match = row.getAttribute('data-peer') === username;
            row.classList.toggle('active', match);
            if (match) row.querySelector('.unread-badge')?.remove();
        });
        if (!window.App.state.me) {
            renderDMPeerList();
            document.getElementById('dmMessagesScroll').innerHTML = `<div class="empty-state"><span class="ms-icon">lock</span><h3>Mesajlaşmak için giriş yapın</h3></div>`;
            return;
        }
        if (opts.syncUrl !== false) window.App.syncUrl(false);
        updateDMThreadHeaderAndRestriction();
        if (rdState.dmLoadedFor === username && !opts.force && !hasUnread && rdState.dmMessages.length) {
            renderDMThread();
            bindDMScrollLoader();
            return;
        }
        try {
            rdState.dmMessages = await window.App.api(`/api/dm/messages?peer=${encodeURIComponent(username)}&limit=35`);
            rdState.dmHasMore = rdState.dmMessages.length >= 35;
            rdState.dmLoadingOlder = false;
            rdState.dmLoadedFor = username;
            if (window.App.state.view !== 'dm') {
                window.App.navigate('dm', { skipUrl: false });
            }
            renderDMThread();
            bindDMScrollLoader();
            await window.App.api('/api/dm/read', { method: 'POST', body: JSON.stringify({ peer: username }) }).catch(() => {});
            refreshConversations();
        } catch (err) {
            M3UI.showToast({ title: 'Sohbet yüklenemedi', body: err.message, icon: 'error' });
        }
    }

    function bindDMScrollLoader() {
        const box = document.getElementById('dmMessagesScroll');
        if (!box || box.dataset.scrollBound === '1') return;
        box.dataset.scrollBound = '1';
        box.addEventListener('scroll', () => {
            if (box.scrollTop < 70 && rdState.dmHasMore && !rdState.dmLoadingOlder && rdState.activeDMUser && rdState.dmMessages.length) {
                loadOlderDMMessages();
            }
        });
    }

    async function loadOlderDMMessages() {
        const peer = rdState.activeDMUser;
        const firstId = rdState.dmMessages[0]?.id || 0;
        if (!peer || !firstId || rdState.dmLoadingOlder || !rdState.dmHasMore) return;
        rdState.dmLoadingOlder = true;
        const box = document.getElementById('dmMessagesScroll');
        const prevH = box ? box.scrollHeight : 0;
        try {
            const older = await window.App.api(`/api/dm/messages?peer=${encodeURIComponent(peer)}&limit=35&before=${firstId}`);
            if (!Array.isArray(older) || !older.length) {
                rdState.dmHasMore = false;
            } else {
                const seen = new Set(rdState.dmMessages.map((x) => x.id));
                const fresh = older.filter((x) => !seen.has(x.id));
                rdState.dmMessages = [...fresh, ...rdState.dmMessages];
                if (older.length < 35) rdState.dmHasMore = false;
                renderDMThread({ preserveScrollFromHeight: prevH });
            }
        } catch (_) {}
        rdState.dmLoadingOlder = false;
    }

    function renderDMThread(opts = {}) {
        const box = document.getElementById('dmMessagesScroll');
        if (!box) return;
        const me = window.App.state.me?.username;
        if (!rdState.dmMessages.length) {
            box.innerHTML = `<div class="empty-state" style="margin:auto;"><span class="ms-icon">waving_hand</span><h3>Henüz mesaj yok</h3><p>Merhaba diyerek ya da bir GIF veya parça paylaşarak sohbete başla.</p></div>`;
            return;
        }
        const rowsHtml = rdState.dmMessages.map((m, idx) => {
            const isMe = m.sender === me;
            const prev = idx > 0 ? rdState.dmMessages[idx - 1] : null;
            const dateChanged = Boolean(m.date_key && (!prev || prev.date_key !== m.date_key));
            const dateDivider = dateChanged && window.ZaynoraRichChat ? window.ZaynoraRichChat.renderDateDividerHtml(m.date_key) : '';
            const grouped = !dateChanged && !m.reply_to_id && prev && prev.sender === m.sender;
            const senderObj = window.App.enrichAvatarUser({ username: m.sender });
            const dispName = senderObj.display_name || m.sender;
            const styledName = window.ZaynoraUX ? window.ZaynoraUX.renderStyledName(senderObj, dispName) : esc(dispName);
            const rawHtml = m.content ? (window.ZaynoraCommExtras ? window.ZaynoraCommExtras.formatMessageTextWithEmojis(m.content, null, 0) : esc(m.content)) : '';
            const editedTag = window.ZaynoraReplyEditV27?.renderEditedTag?.(m) || '';
            const replyQuote = window.ZaynoraReplyEditV27?.renderReplyQuoteHtml?.(m, 'dm') || '';
            const bodyHtml = `
                ${rawHtml ? `<div class="dm-flat-text">${window.ZaynoraEmbeds ? window.ZaynoraEmbeds.highlightMentionsHtml(rawHtml) : rawHtml}${editedTag}</div>` : ''}
                ${m.content && window.ZaynoraEmbeds ? window.ZaynoraEmbeds.renderEmbedSlotHtml('d' + m.id, m.content) : ''}
                ${m.attachment_url ? (window.ZaynoraCommExtras?.renderAttachmentHtml
                    ? window.ZaynoraCommExtras.renderAttachmentHtml(m)
                    : `<a class="comm-att-file" href="${esc(m.attachment_url)}" data-safe-file="${esc(m.attachment_url)}" data-safe-name="${esc(m.attachment_name || 'Dosya')}"><span class="ms-icon">attach_file</span><span>${esc(m.attachment_name || 'Dosya')}</span></a>`) : ''}
                ${m.gif_url ? `<img src="${esc(m.gif_url)}" class="chat-gif-img" loading="lazy">` : ''}
                ${m.media_id ? (window.ZaynoraListenSync ? window.ZaynoraListenSync.renderSharedTrackCard({
                    sender: m.sender, mediaId: m.media_id, mediaTitle: m.media_title, mediaAuthor: m.media_author, mediaThumb: m.media_thumb
                }) : `<div class="dm-shared-track" onclick="window.ZaynoraPlayer.play({video_id:'${esc(m.media_id)}',title:'${esc(m.media_title)}',author:'${esc(m.media_author)}',thumb:'${esc(m.media_thumb)}'})"><img src="${esc(m.media_thumb || `https://i.ytimg.com/vi/${m.media_id}/hqdefault.jpg`)}" alt=""><div style="min-width:0;flex:1;"><div style="font-weight:600;font-size:13px;">${esc(m.media_title || 'Paylaşılan Parça')}</div></div><span class="ms-icon">play_circle</span></div>`) : ''}`;
            const delBtn = window.ZaynoraReplyEditV27
                ? window.ZaynoraReplyEditV27.renderActionsHtml('dm', m, { canEdit: isMe, canDel: isMe })
                : (isMe ? `<div class="dm-flat-actions"><button class="msg-del-btn" onclick="ZaynoraRoomsDM.deleteDM(${m.id})" title="Mesajı Sil"><span class="ms-icon" style="font-size:16px;">delete</span></button></div>` : '');
            if (grouped) {
                return `${dateDivider}
                    <div class="dm-flat-row is-continuation" id="dmmsg-${m.id}">
                        <span class="dm-flat-gutter">${esc(m.created_at)}</span>
                        <div class="dm-flat-body">${bodyHtml}</div>
                        ${delBtn}
                    </div>`;
            }
            return `${dateDivider}
                <div class="dm-flat-row" id="dmmsg-${m.id}">
                    <div class="dm-flat-av" onclick="ZaynoraProfilePopover.open('${esc(m.sender)}',event,this)">${window.App.renderAvatar(senderObj, 36)}</div>
                    <div class="dm-flat-body">
                        ${replyQuote}
                        <div class="dm-flat-head">
                            <strong onclick="ZaynoraProfilePopover.open('${esc(m.sender)}',event,this)">${styledName}</strong>
                            ${window.ZaynoraProfilePopover?.renderGuildTagHtml?.(senderObj?.guild_tag) || ''}
                            <span class="dm-flat-time">${esc(m.created_at)}${isMe ? `<span class="ms-icon" style="font-size:13px;">${m.is_read ? 'done_all' : 'check'}</span>` : ''}</span>
                        </div>
                        ${bodyHtml}
                    </div>
                    ${delBtn}
                </div>`;
        }).join('');
        const topHint = rdState.dmHasMore ? `<div class="chat-load-older-bar"><span class="ms-icon" style="font-size:15px;">history</span><span>Daha eski mesajlar için yukarı kaydır</span></div>` : '';
        box.innerHTML = topHint + rowsHtml;
        window.App.activateAvatarDecorations(box);
        if (opts.preserveScrollFromHeight) {
            box.scrollTop = box.scrollHeight - opts.preserveScrollFromHeight;
        } else {
            box.scrollTop = box.scrollHeight;
        }
    }

    async function sendDM(attachedMediaId = '', gifUrl = '', attachment = null, forceContent = '') {
        if (!window.App.state.me || !rdState.activeDMUser) return;
        const inp = document.getElementById('dmMessageInput');
        const content = forceContent || (inp ? inp.value.trim() : '');
        if (!forceContent && !attachedMediaId && !gifUrl && !attachment && window.ZaynoraEmbedsV23?.hasPendingImages?.('dm')) {
            if (inp) { inp.value = ''; inp.style.height = ''; }
            await window.ZaynoraEmbedsV23.flushUploadAndSend('dm', content);
            return;
        }
        if (!content && !attachedMediaId && !gifUrl && !attachment) return;
        const replyTo = window.ZaynoraReplyEditV27?.consumeReplyId?.('dm') || 0;
        if (inp && !forceContent) { inp.value = ''; inp.style.height = ''; }
        try {
            const payload = { receiver: rdState.activeDMUser, content, media_id: attachedMediaId, gif_url: gifUrl, reply_to_id: replyTo };
            if (attachment) {
                payload.attachment_url = attachment.url;
                payload.attachment_name = attachment.name;
                payload.attachment_size = attachment.size;
                payload.attachment_type = attachment.type;
            }
            const msg = await window.App.api('/api/dm/send', {
                method: 'POST',
                body: JSON.stringify(payload)
            });
            if (!rdState.dmMessages.some((x) => x.id === msg.id)) {
                rdState.dmMessages.push(msg);
            }
            renderDMThread();
            scheduleRefreshConversations();
        } catch (err) {
            M3UI.showToast({ title: 'Gönderilemedi', body: err.message, icon: 'error' });
        }
    }

    function toggleDMAttachMenu(btn) {
        const existing = document.getElementById('dmAttachMenuPop');
        if (existing) { existing.remove(); return; }
        const pop = document.createElement('div');
        pop.id = 'dmAttachMenuPop';
        pop.className = 'dm-attach-pop';
        pop.innerHTML = `
            <button type="button" class="dm-attach-item" onclick="document.getElementById('dmAttachMenuPop')?.remove();ZaynoraRoomsDM.triggerDMFileUpload()">
                <span class="ms-icon" style="color:var(--md-primary);">upload_file</span><span>Dosya / Görsel Gönder</span>
            </button>
            <button type="button" class="dm-attach-item" onclick="document.getElementById('dmAttachMenuPop')?.remove();ZaynoraRoomsDM.attachCurrentTrackToDM()">
                <span class="ms-icon" style="color:#c084fc;">music_note</span><span>Çaldığın Parçayı Paylaş</span>
            </button>
            <button type="button" class="dm-attach-item" onclick="document.getElementById('dmAttachMenuPop')?.remove();App.openGifPicker('dm')">
                <span class="ms-icon" style="color:#22c55e;">gif_box</span><span>GIF Gönder</span>
            </button>`;
        const comp = document.getElementById('dmComposer');
        if (comp) comp.appendChild(pop);
        const closeFn = (ev) => {
            if (!pop.contains(ev.target) && ev.target !== btn && !btn?.contains?.(ev.target)) {
                pop.remove();
                document.removeEventListener('pointerdown', closeFn);
            }
        };
        setTimeout(() => document.addEventListener('pointerdown', closeFn), 0);
    }

    function triggerDMFileUpload() {
        document.getElementById('dmFileInput')?.click();
    }

    async function handleDMFileSelected(input) {
        const file = input?.files?.[0];
        if (input) input.value = '';
        if (!file || !rdState.activeDMUser) return;
        const fd = new FormData();
        fd.append('file', file);
        try {
            M3UI.showToast({ title: 'Dosya yükleniyor...', body: file.name, icon: 'cloud_upload', duration: 2000 });
            const headers = {};
            if (window.App.state.token) headers.Authorization = `Bearer ${window.App.state.token}`;
            const res = await fetch('/api/dm/upload', { method: 'POST', credentials: 'same-origin', headers, body: fd });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Yükleme başarısız.');
            await sendDM('', '', data);
        } catch (err) {
            M3UI.showToast({ title: 'Dosya gönderilemedi', body: err.message, icon: 'error' });
        }
    }

    async function deleteDM(msgId) {
        try {
            await window.App.api(`/api/dm/messages/${msgId}`, { method: 'DELETE' });
            rdState.dmMessages = rdState.dmMessages.filter((m) => m.id !== msgId);
            renderDMThread();
            refreshConversations();
        } catch (err) {
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }

    function handleDMDeleted(data) {
        if (data?.id) {
            rdState.dmMessages = rdState.dmMessages.filter((m) => m.id !== data.id);
            if (window.App.state.view === 'dm') renderDMThread();
            refreshConversations();
        }
    }

    function handleDMUpdated(data) {
        if (!data?.id) return;
        const target = rdState.dmMessages.find((m) => m.id === data.id);
        if (target) {
            target.content = data.content || '';
            target.is_edited = data.is_edited !== false;
            if (window.App.state.view === 'dm') window.ZaynoraReplyEditV27?.renderTextIntoRow?.('dm', target);
        }
        refreshConversations();
    }

    function attachCurrentTrackToDM() {
        const cur = window.ZaynoraPlayer.getCurrentTrack();
        if (!cur) { M3UI.showToast({ title: 'Önce bir parça oynat', icon: 'music_note' }); return; }
        sendDM(cur.video_id);
    }

    function emitTyping() {
        if (!window.App.state.me || !rdState.activeDMUser) return;
        const now = Date.now();
        if (now - rdState.lastTypingSent < 2000) return;
        rdState.lastTypingSent = now;
        window.App.api('/api/dm/typing', { method: 'POST', body: JSON.stringify({ peer: rdState.activeDMUser }) }).catch(() => {});
    }

    function handleDMTyping(sender) {
        if (sender !== rdState.activeDMUser) return;
        const bar = document.getElementById('dmTypingBar');
        if (!bar) return;
        bar.textContent = `@${sender} yazıyor...`;
        bar.classList.remove('hidden');
        clearTimeout(rdState.typingTimer);
        rdState.typingTimer = setTimeout(() => bar.classList.add('hidden'), 2600);
    }

    async function handleIncomingDM(m) {
        const me = (window.App.state.me?.username || '').toLowerCase();
        const senderLow = (m.sender || '').toLowerCase();
        const receiverLow = (m.receiver || '').toLowerCase();
        const peerLow = senderLow === me ? receiverLow : senderLow;
        const activeLow = (rdState.activeDMUser || '').toLowerCase();
        const matchesActive = Boolean(activeLow && activeLow === peerLow);
        if (senderLow && senderLow !== me) {
            window.ZaynoraVoice?.playNotificationSound?.();
            const viewingThisDM = !document.hidden && window.App.state.view === 'dm' && matchesActive;
            if (!viewingThisDM && window.ZaynoraEmbeds?.state?.notifEnabled !== false) {
                const st = String(window.App.state.me?.status || window.App.state.me?.preferred_status || 'online').toLowerCase();
                if (st === 'online') {
                    const senderUser = (window.App.state.users || []).find((u) => (u.username || '').toLowerCase() === senderLow)
                        || rdState.conversations.find((c) => (c.username || '').toLowerCase() === senderLow);
                    const sName = senderUser?.display_name || m.sender;
                    const preview = m.content || (m.attachment_name ? `📎 ${m.attachment_name}` : (m.gif_url ? 'GIF' : 'Yeni mesaj'));
                    M3UI.showToast({ title: `${sName} (DM)`, body: preview.slice(0, 90), icon: 'chat_bubble' });
                }
            }
        }
        if (matchesActive) {
            if (!rdState.dmMessages.some((x) => x.id === m.id)) {
                rdState.dmMessages.push(m);
            }
            if (window.App.state.view === 'dm') {
                renderDMThread();
                if (senderLow !== me) scheduleMarkDMRead(m.sender);
            }
        }
        scheduleRefreshConversations();
    }

    /* FRIENDS & BLOCKS */
    function setFriendsTab(tab) {
        rdState.friendsTab = tab;
        document.querySelectorAll('#friendsTabChips .m3-chip').forEach((c) => c.classList.toggle('active', c.dataset.ftab === tab));
        renderFriends();
    }

    function renderFriends() {
        const grid = document.getElementById('friendsContentGrid');
        const idChip = document.getElementById('myPublicIdChip');
        if (!grid) return;
        if (!window.App.state.me) {
            idChip?.classList.add('hidden');
            grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><span class="ms-icon">group</span><h3>Arkadaşlıklar için giriş yapın</h3></div>`;
            return;
        }
        idChip?.classList.remove('hidden');
        document.getElementById('myPublicIdValue').textContent = `ID: ${window.App.state.me.public_id}`;

        const fState = window.App.state.friendsState;
        const tab = rdState.friendsTab;
        const list = tab === 'friends' ? (fState.friends || []) : tab === 'incoming' ? (fState.incoming || []) : tab === 'outgoing' ? (fState.outgoing || []) : (fState.blocked || []);

        if (!list.length) {
            const emptyText = { friends: 'Henüz arkadaşın yok.', incoming: 'Bekleyen istek yok.', outgoing: 'Giden istek yok.', blocked: 'Engellediğin kullanıcı yok.' }[tab];
            grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><span class="ms-icon">person_search</span><p>${emptyText}</p></div>`;
            return;
        }

        grid.innerHTML = list.map((u) => {
            let btns = '';
            if (tab === 'friends') {
                btns = `<button class="m3-btn m3-btn-filled small" onclick="ZaynoraRoomsDM.openDMWith('${esc(u.username)}')">Mesaj</button>
                        <button class="m3-btn m3-btn-outlined small" onclick="ZaynoraRoomsDM.removeFriend('${esc(u.username)}')">Çıkar</button>
                        <button class="m3-btn m3-btn-text small" onclick="ZaynoraRoomsDM.blockUser('${esc(u.username)}')" style="color:var(--md-dnd);">Engelle</button>`;
            } else if (tab === 'incoming') {
                btns = `<button class="m3-btn m3-btn-filled small" onclick="ZaynoraRoomsDM.respondFriend('${esc(u.username)}', 'accept')">Kabul Et</button>
                        <button class="m3-btn m3-btn-outlined small" onclick="ZaynoraRoomsDM.respondFriend('${esc(u.username)}', 'decline')">Reddet</button>`;
            } else if (tab === 'outgoing') {
                btns = `<button class="m3-btn m3-btn-outlined small" onclick="ZaynoraRoomsDM.respondFriend('${esc(u.username)}', 'cancel')">İsteği Geri Çek</button>`;
            } else {
                btns = `<button class="m3-btn m3-btn-tonal small" onclick="ZaynoraRoomsDM.unblockUser('${esc(u.username)}')">Engeli Kaldır</button>`;
            }
            return `
                <article class="friend-card">
                    <div class="fc-top" onclick="App.openProfileModal('${esc(u.username)}')">
                        ${window.App.renderAvatarWithDot(u, 46)}
                        <div style="min-width:0;">
                            <div style="font-weight:700;font-size:15px;">${esc(u.display_name)}</div>
                            <div style="font-size:12px;color:var(--md-on-surface-variant);">@${esc(u.username)} · ID: ${esc(u.public_id)}</div>
                        </div>
                    </div>
                    <div class="fc-actions">${btns}</div>
                </article>`;
        }).join('');
        window.App.activateAvatarDecorations(grid, { hoverSelector: '.friend-card' });
    }

    async function sendFriendRequestFromInput() {
        const inp = document.getElementById('friendAddInput');
        if (await sendFriendRequest(inp.value.trim())) inp.value = '';
    }

    async function sendFriendRequest(target) {
        if (!window.App.state.me) { window.App.openAuthModal('login'); return false; }
        if (!target) return false;
        try {
            const res = await window.App.api('/api/friends/request', { method: 'POST', body: JSON.stringify({ target }) });
            window.App.state.friendsState = res.friends_state || window.App.state.friendsState;
            window.App.renderFriendBadges();
            renderFriends();
            M3UI.showToast({ title: res.status === 'accepted' ? 'Arkadaş oldunuz!' : 'İstek gönderildi', icon: 'person_add' });
            return true;
        } catch (err) {
            M3UI.showToast({ title: 'İstek başarısız', body: err.message, icon: 'error' });
            return false;
        }
    }

    async function respondFriend(username, action) {
        try {
            const res = await window.App.api('/api/friends/respond', { method: 'POST', body: JSON.stringify({ username, action }) });
            window.App.state.friendsState = res.friends_state || window.App.state.friendsState;
            window.App.renderFriendBadges();
            renderFriends();
        } catch (err) {
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }

    async function removeFriend(username) {
        try {
            const res = await window.App.api('/api/friends/remove', { method: 'POST', body: JSON.stringify({ username }) });
            window.App.state.friendsState = res.friends_state || window.App.state.friendsState;
            window.App.renderFriendBadges();
            renderFriends();
        } catch (err) {
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }

    async function blockUser(username) {
        try {
            const res = await window.App.api('/api/users/block', { method: 'POST', body: JSON.stringify({ username }) });
            window.App.state.friendsState = res.friends_state || window.App.state.friendsState;
            window.App.renderFriendBadges();
            renderFriends();
            M3UI.closeModal('profileModal');
            M3UI.showToast({ title: 'Kullanıcı engellendi', icon: 'block' });
        } catch (err) {
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }

    async function unblockUser(username) {
        try {
            const res = await window.App.api('/api/users/unblock', { method: 'POST', body: JSON.stringify({ username }) });
            window.App.state.friendsState = res.friends_state || window.App.state.friendsState;
            renderFriends();
            M3UI.showToast({ title: 'Engel kaldırıldı', icon: 'check_circle' });
        } catch (err) {
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }

    function copyText(txt, msg = 'Kopyalandı') {
        if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(() => {});
        M3UI.showToast({ title: msg, body: txt, icon: 'content_copy' });
    }

    function copyMyId() {
        if (window.App.state.me?.public_id) copyText(window.App.state.me.public_id, 'Kullanıcı ID kopyalandı');
    }

    /* TABBED SETTINGS */
    function setSettingsTab(tab) {
        rdState.settingsTab = tab;
        document.querySelectorAll('#settingsTabChips .m3-chip').forEach((c) => c.classList.toggle('active', c.dataset.stab === tab));
        renderSettings();
    }

    function renderSettings() {
        const root = document.getElementById('settingsRoot');
        if (!root) return;
        const me = window.App.state.me;
        const tab = rdState.settingsTab;
        const sc = window.App.state.shortcuts;

        if (tab === 'boosts') {
            window.ZaynoraUserBoosts?.renderTab?.(root);
            return;
        }

        if (tab === 'account') {
            if (!me) {
                root.innerHTML = `<div class="settings-card"><p>Hesap ayarları için giriş yapın.</p><button class="m3-btn m3-btn-filled" onclick="App.openAuthModal('login')">Giriş Yap</button></div>`;
                return;
            }
            root.innerHTML = `
                <div class="settings-card">
                    <h2><span class="ms-icon">manage_accounts</span> Hesap Bilgileri</h2>
                    <div class="setting-row">
                        <div class="setting-row-copy"><strong>Kullanıcı ID</strong><span>Arkadaş eklemek için bu 12 haneli ID'yi paylaşabilirsin.</span></div>
                        <button class="m3-btn m3-btn-tonal small mono" onclick="ZaynoraRoomsDM.copyMyId()">${esc(me.public_id)} <span class="ms-icon">content_copy</span></button>
                    </div>
                    <div class="setting-row" style="align-items:flex-end;">
                        <div class="setting-row-copy" style="flex:1;min-width:220px;">
                            <strong>Kullanıcı Adını Değiştir</strong>
                            <span>Yalnızca İngilizce karakterler (a-z, 0-9, ., _).</span>
                            <input type="text" id="settingsNewUsername" class="m3-input" style="margin-top:8px;" value="${esc(me.username)}">
                        </div>
                        <button class="m3-btn m3-btn-filled small" onclick="ZaynoraRoomsDM.changeUsername()">Güncelle</button>
                    </div>
                </div>
                <div class="settings-card danger-settings-card">
                    <h2 style="color:var(--md-dnd);"><span class="ms-icon">warning</span> Hesabı Kalıcı Olarak Sil</h2>
                    <div class="setting-row" style="align-items:flex-end;">
                        <div class="setting-row-copy" style="flex:1;min-width:220px;">
                            <strong>Tüm Verileri Sil</strong>
                            <span>Hesabın, toplulukların, odaların, playlistlerin ve mesajların kalıcı olarak silinir ve geri alınamaz.</span>
                            <div id="deleteAccountConfirmWrap" class="hidden" style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                                <input type="password" id="deleteAccountPassword" class="m3-input" style="max-width:260px;" placeholder="Onaylamak için şifreni gir..." onkeydown="if(event.key==='Enter') ZaynoraRoomsDM.submitDeleteAccount()">
                                <button class="m3-btn m3-btn-filled small" style="background:var(--md-dnd);color:#fff;" onclick="ZaynoraRoomsDM.submitDeleteAccount()">Kalıcı Olarak Sil</button>
                                <button class="m3-btn m3-btn-text small" onclick="ZaynoraRoomsDM.toggleDeleteAccountBox(false)">Vazgeç</button>
                            </div>
                        </div>
                        <button id="deleteAccountOpenBtn" class="m3-btn m3-btn-outlined small" style="color:var(--md-dnd);border-color:color-mix(in srgb,var(--md-dnd) 48%,transparent);" onclick="ZaynoraRoomsDM.toggleDeleteAccountBox(true)">Hesabı Sil</button>
                    </div>
                </div>`;
            return;
        }

        if (tab === 'privacy') {
            if (!me) { root.innerHTML = `<div class="settings-card"><p>Gizlilik ayarları için giriş yapın.</p></div>`; return; }
            root.innerHTML = `
                <div class="settings-card">
                    <h2><span class="ms-icon">shield</span> Gizlilik ve Güvenlik</h2>
                    <div class="setting-row">
                        <div class="setting-row-copy"><strong>Profilde Dinlenenleri Otomatik Paylaş</strong><span>Dinlediğin parça ve saniyesi profil kartında canlı görünür.</span></div>
                        <label class="m3-switch"><input type="checkbox" ${me.share_activity ? 'checked' : ''} onchange="ZaynoraRoomsDM.updateSetting({ share_activity: this.checked })"><span class="m3-switch-track"></span></label>
                    </div>
                    <div class="setting-row">
                        <div class="setting-row-copy"><strong>Direkt Mesaj İzni</strong><span>Kimlerin sana yeni mesaj atabileceğini seç.</span></div>
                        <div class="m3-segmented">
                            <button class="seg-btn ${me.dm_privacy === 'everyone' ? 'active' : ''}" onclick="ZaynoraRoomsDM.updateSetting({ dm_privacy: 'everyone' })">Herkes</button>
                            <button class="seg-btn ${me.dm_privacy === 'friends_only' ? 'active' : ''}" onclick="ZaynoraRoomsDM.updateSetting({ dm_privacy: 'friends_only' })">Sadece Arkadaşlar</button>
                        </div>
                    </div>
                </div>`;
            return;
        }

        if (tab === 'appearance') {
            const autoOpen = me ? me.auto_open_video : false;
            root.innerHTML = `
                <div class="settings-card">
                    <h2><span class="ms-icon">tune</span> Oynatıcı &amp; Görünüm</h2>
                    ${me ? `
                    <div class="setting-row">
                        <div class="setting-row-copy"><strong>Parça Açınca Videoyu Otomatik Aç</strong><span>Kapalıysa video açılmaz, alt bardaki Video butonuna tıklayınca açılır.</span></div>
                        <label class="m3-switch"><input type="checkbox" ${autoOpen ? 'checked' : ''} onchange="ZaynoraRoomsDM.updateSetting({ auto_open_video: this.checked })"><span class="m3-switch-track"></span></label>
                    </div>` : ''}
                    <div class="setting-row">
                        <div class="setting-row-copy"><strong>Renk Teması</strong><span>Karanlık veya aydınlık arayüz modunu seç.</span></div>
                        <button class="m3-btn m3-btn-tonal small" onclick="App.toggleTheme()">${window.App.state.theme === 'dark' ? 'Karanlık Tema' : 'Aydınlık Tema'}</button>
                    </div>
                </div>`;
            return;
        }

        const actions = [
            { id: 'togglePlay', label: 'Oynat / Duraklat', desc: 'Çalan videoyu veya şarkıyı durdurur ya da devam ettirir.' },
            { id: 'seekBack', label: '5 Saniye Geri Sar', desc: 'Parçada 5 saniye geri gider.' },
            { id: 'seekFwd', label: '5 Saniye İleri Sar', desc: 'Parçada 5 saniye ileri atlar.' },
            { id: 'mute', label: 'Sesi Kapat / Aç', desc: 'Oynatıcı sesini anında susturur.' },
            { id: 'volUp', label: 'Sesi Yükselt', desc: 'Ses düzeyini %10 artırır.' },
            { id: 'volDown', label: 'Sesi Kıs', desc: 'Ses düzeyini %10 azaltır.' },
            { id: 'toggleVideo', label: 'Video Ekranını Aç/Gizle', desc: 'Yüzen YouTube ekranını gösterir veya gizler.' }
        ];
        root.innerHTML = `
            <div class="settings-card">
                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
                    <h2><span class="ms-icon">keyboard</span> Masaüstü Klavye Kısayolları</h2>
                    <button class="m3-btn m3-btn-outlined small" onclick="ZaynoraRoomsDM.resetShortcuts()">Varsayılana Sıfırla</button>
                </div>
                ${actions.map((a) => `
                    <div class="setting-row">
                        <div class="setting-row-copy"><strong>${a.label}</strong><span>${a.desc}</span></div>
                        <button class="shortcut-key-btn ${window.App.state.rebindingAction === a.id ? 'listening' : ''}" onclick="ZaynoraRoomsDM.startRebind('${a.id}')">
                            ${window.App.state.rebindingAction === a.id ? 'Tuşa bas...' : window.App.formatKeyCode(sc[a.id])}
                        </button>
                    </div>`).join('')}
            </div>`;
    }

    async function changeUsername() {
        const val = document.getElementById('settingsNewUsername')?.value.trim();
        if (!val) return;
        try {
            const res = await window.App.api('/api/account/username', { method: 'POST', body: JSON.stringify({ username: val }) });
            window.App.state.me = res.user;
            M3UI.showToast({ title: 'Kullanıcı adı güncellendi', body: `@${res.user.username}`, icon: 'check_circle' });
            window.App.connectSSE();
            await window.App.refreshUsers();
            await window.App.refreshRooms();
            window.App.renderUserControls();
            renderSettings();
        } catch (err) {
            M3UI.showToast({ title: 'Güncellenemedi', body: err.message, icon: 'error' });
        }
    }

    async function updateSetting(patch) {
        try {
            const res = await window.App.api('/api/settings', { method: 'POST', body: JSON.stringify(patch) });
            window.App.state.me = res.user;
            if (window.App.state.view === 'dm') updateDMThreadHeaderAndRestriction();
            window.App.refreshUsers();
            M3UI.showToast({ title: 'Ayar kaydedildi', icon: 'check' });
        } catch (err) {
            M3UI.showToast({ title: 'Kaydedilemedi', body: err.message, icon: 'error' });
        }
    }

    function toggleDeleteAccountBox(show) {
        const wrap = document.getElementById('deleteAccountConfirmWrap');
        const btn = document.getElementById('deleteAccountOpenBtn');
        if (wrap) wrap.classList.toggle('hidden', !show);
        if (btn) btn.classList.toggle('hidden', Boolean(show));
        if (show) document.getElementById('deleteAccountPassword')?.focus();
    }

    async function submitDeleteAccount() {
        const pw = document.getElementById('deleteAccountPassword')?.value || '';
        if (!pw) {
            M3UI.showToast({ title: 'Şifre gerekli', body: 'Devam etmek için mevcut şifreni girmelisin.', icon: 'lock' });
            return;
        }
        try {
            await window.App.api('/api/account/delete', { method: 'POST', body: JSON.stringify({ password: pw }) });
            await window.ZaynoraVoice?.leave?.(true);
            await window.ZaynoraListenSync?.disconnect?.(true);
            window.ZaynoraPlayer?.stop?.({ fromSync: true });
            window.App.state.token = '';
            window.App.state.me = null;
            localStorage.removeItem('zaynora_token');
            window.App.connectSSE();
            window.App.renderUserControls();
            window.App.renderFriendBadges();
            await Promise.all([
                window.App.refreshUsers(),
                window.App.refreshRooms(),
                refreshConversations(),
                window.ZaynoraPlaylists.refreshPlaylists(),
                window.ZaynoraCommunities.refreshCommunities()
            ]);
            window.App.navigate('discover');
            M3UI.showToast({ title: 'Hesabın kalıcı olarak silindi', icon: 'delete_forever' });
        } catch (err) {
            M3UI.showToast({ title: 'Silinemedi', body: err.message, icon: 'error' });
        }
    }

    function startRebind(actionId) { window.App.state.rebindingAction = actionId; renderSettings(); }

    function resetShortcuts() {
        window.App.resetDefaultShortcuts();
        renderSettings();
        M3UI.showToast({ title: 'Kısayollar sıfırlandı', icon: 'restart_alt' });
    }

    Object.assign(window.ZaynoraRoomsDM, {
        refreshConversations, renderDMBadges, renderDMPeerList, addDMPeerFromInput, closeDMThread,
        openDMWith, exitDMThreadMobile, updateDMThreadHeaderAndRestriction, selectDMPeer, renderDMNoSelection,
        renderDMThread, sendDM, sendDMSticker: (tok) => sendDM('', '', null, tok), toggleDMAttachMenu,
        triggerDMFileUpload, handleDMFileSelected, deleteDM, handleDMDeleted, handleDMUpdated,
        attachCurrentTrackToDM, emitTyping, handleDMTyping, handleIncomingDM, setFriendsTab, renderFriends,
        sendFriendRequestFromInput, sendFriendRequest, respondFriend, removeFriend, blockUser, unblockUser,
        copyText, copyMyId, setSettingsTab, renderSettings, changeUsername, toggleDeleteAccountBox,
        submitDeleteAccount, updateSetting, startRebind, resetShortcuts
    });
})();
