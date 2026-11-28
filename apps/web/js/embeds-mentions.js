/* ZAYNORA v17: Rich Link Embeds (Invite / YouTube / X / OG + Dismiss), @Mention Autocomplete, Server Unread Badges & Mute */
window.ZaynoraEmbeds = (() => {
    'use strict';
    const esc = (s) => M3UI.escapeHtml(s);
    const URL_RE = /(https?:\/\/[^\s<>"']+|\/davet\/[A-Za-z0-9_-]{3,24})/g;
    const DISMISS_KEY = 'zaynora_dismissed_embeds_v1';
    const UNREAD_KEY = 'zaynora_unread_channels_v1';

    function loadUnreadMap() {
        try { const o = JSON.parse(localStorage.getItem(UNREAD_KEY) || '{}'); return (o && typeof o === 'object') ? o : {}; } catch (_) { return {}; }
    }

    const state = {
        cache: new Map(),
        inflight: new Map(),
        dismissed: new Set(JSON.parse(localStorage.getItem(DISMISS_KEY) || '[]')),
        mentions: {},          // pubID -> count
        channelMentions: {},   // channelId -> count
        unreadChannels: loadUnreadMap(), // channelId -> pubID
        mutedComms: new Set(), // pubID
        notifEnabled: true,
        acTarget: null,
        acQuery: '',
        acIndex: 0
    };

    function saveUnreadMap() {
        try { localStorage.setItem(UNREAD_KEY, JSON.stringify(state.unreadChannels)); } catch (_) {}
    }

    function hasUnreadInCommunity(pubID) {
        if (!pubID || state.mutedComms.has(pubID)) return false;
        return Object.values(state.unreadChannels).some((p) => p === pubID);
    }

    function markChannelUnread(msg) {
        if (!msg || !msg.channel_id) return;
        const me = (window.App?.state?.me?.username || '').toLowerCase();
        if (me && String(msg.sender || '').toLowerCase() === me) return;
        let pub = msg.community_public_id || '';
        if (!pub && msg.community_id) {
            const mine = window.ZaynoraCommunities?.state?.mine || [];
            const hit = mine.find((c) => Number(c.id) === Number(msg.community_id));
            if (hit) pub = hit.public_id;
            else if (Number(window.ZaynoraCommunities?.state?.activeDetail?.community?.id) === Number(msg.community_id)) {
                pub = window.ZaynoraCommunities.state.activeDetail.community.public_id;
            }
        }
        if (!pub || state.mutedComms.has(pub)) return;
        const cs = window.ZaynoraCommunities?.state;
        const viewingNow = !document.hidden
            && window.App?.state?.view === 'community-detail'
            && cs?.activeMode === 'text'
            && Number(cs?.activeTextChannelId) === Number(msg.channel_id);
        if (viewingNow) return;
        state.unreadChannels[String(msg.channel_id)] = pub;
        saveUnreadMap();
        applyRailMentionBadges();
        applyChannelMentionBadges();
    }

    function saveDismissed() {
        try {
            const arr = Array.from(state.dismissed).slice(-250);
            localStorage.setItem(DISMISS_KEY, JSON.stringify(arr));
        } catch (_) {}
    }

    function extractUrls(text) {
        if (!text) return [];
        const matches = String(text).match(URL_RE) || [];
        return Array.from(new Set(matches.map((u) => u.replace(/[.,!?)]+$/, '')))).slice(0, 3);
    }

    function getActiveCommunityRoles() {
        return (window.ZaynoraCommunities?.state?.activeDetail?.roles || []).filter((r) => !r.is_everyone && r.name);
    }

    function getMyActiveRoleIds() {
        const me = (window.App?.state?.me?.username || '').toLowerCase();
        const detail = window.ZaynoraCommunities?.state?.activeDetail;
        if (!me || !detail) return new Set();
        const mem = (detail.members || []).find((m) => (m.username || '').toLowerCase() === me);
        return new Set(mem?.role_ids || []);
    }

    function escapeRegex(s) {
        return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    function hasMentionForMe(rawText) {
        const me = (window.App?.state?.me?.username || '').toLowerCase();
        if (!rawText || !me) return false;
        const txt = String(rawText);
        const lowTxt = txt.toLowerCase();
        const re = /(^|[\s>])@([a-zA-Z0-9._-]{2,32})\b/g;
        let m;
        while ((m = re.exec(txt)) !== null) {
            const u = m[2].toLowerCase();
            if (u === me || u === 'everyone' || u === 'here') return true;
        }
        const myRoles = getMyActiveRoleIds();
        if (myRoles.size > 0) {
            const roles = getActiveCommunityRoles();
            for (let i = 0; i < roles.length; i++) {
                const r = roles[i];
                if (!myRoles.has(r.id)) continue;
                const rLow = r.name.trim().toLowerCase();
                const rUnder = rLow.replace(/\s+/g, '_');
                if (lowTxt.includes('@' + rLow) || (rUnder !== rLow && lowTxt.includes('@' + rUnder))) {
                    return true;
                }
            }
        }
        return false;
    }

    function highlightMentionsHtml(html) {
        const me = (window.App?.state?.me?.username || '').toLowerCase();
        const myRoles = getMyActiveRoleIds();
        const roles = getActiveCommunityRoles().slice().sort((a, b) => (b.name || '').length - (a.name || '').length);
        // Process only text segments outside HTML tags so attributes (e.g. emoji <img src=...>) stay intact
        return String(html || '').split(/(<[^>]+>)/g).map((part) => {
            if (!part || part.startsWith('<')) return part;
            let out = part.replace(/(https?:\/\/[^\s<>"']+)/g, (raw) => {
                const trail = /[.,!?)]+$/.exec(raw)?.[0] || '';
                const clean = trail ? raw.slice(0, -trail.length) : raw;
                return `<a class="zaynora-ext-link" href="${clean}" data-safe-href="${clean}">${clean}</a>${trail}`;
            });
            // Highlight community role mentions first (longest name first)
            if (roles.length && out.includes('@')) {
                roles.forEach((r) => {
                    const rName = r.name.trim();
                    const rUnder = rName.replace(/\s+/g, '_');
                    const alts = rUnder !== rName ? `${escapeRegex(rName)}|${escapeRegex(rUnder)}` : escapeRegex(rName);
                    const rRe = new RegExp(`(^|[\\s])@(${alts})(?=$|[\\s.,!?;:)])`, 'gi');
                    const isMyRole = myRoles.has(r.id);
                    const col = esc(r.color || '#EF4444');
                    out = out.replace(rRe, (mm, pre, matched) => `${pre}<span class="zaynora-mention is-role ${isMyRole ? 'is-me is-role-alert' : ''}" style="--role-col:${col};">@${esc(matched)}</span>`);
                });
            }
            out = out.split(/(<[^>]+>)/g).map((seg) => {
                if (!seg || seg.startsWith('<')) return seg;
                return seg.replace(/(^|[\s])@([a-zA-Z0-9._-]{2,32})\b/g, (m, pre, uname) => {
                    const low = uname.toLowerCase();
                    const isGlobal = low === 'everyone' || low === 'here';
                    const isMe = isGlobal || (me && low === me);
                    const clickAttr = isGlobal ? '' : ` onclick="event.stopPropagation();(window.ZaynoraProfilePopover?ZaynoraProfilePopover.open('${esc(uname)}',event,this):App.openProfileModal('${esc(uname)}'))"`;
                    return `${pre}<span class="zaynora-mention ${isGlobal ? 'is-global ' : ''}${isMe ? 'is-me' : ''}"${clickAttr}>@${esc(uname)}</span>`;
                });
            }).join('');
            return out;
        }).join('');
    }

    function renderEmbedSlotHtml(msgKey, text) {
        const urls = extractUrls(text);
        if (!urls.length) return '';
        const visible = urls.filter((u) => !state.dismissed.has(`${msgKey}|${u}`));
        if (!visible.length) return '';
        return `<div class="msg-embeds-wrap">${visible.map((u) => {
            const k = `${msgKey}|${u}`;
            const cached = state.cache.get(u);
            if (cached) return renderEmbedCardHtml(k, cached);
            setTimeout(() => fetchPreviewForUrl(u), 0);
            return `<div class="msg-embed-slot" data-embed-key="${esc(k)}" data-embed-url="${esc(u)}"></div>`;
        }).join('')}</div>`;
    }

    async function fetchPreviewForUrl(rawUrl) {
        if (state.cache.has(rawUrl) || state.inflight.has(rawUrl)) return;
        const p = window.App.api(`/api/link-preview?url=${encodeURIComponent(rawUrl)}`)
            .then((data) => {
                state.cache.set(rawUrl, data);
                document.querySelectorAll(`.msg-embed-slot[data-embed-url="${CSS.escape(rawUrl)}"]`).forEach((el) => {
                    const k = el.getAttribute('data-embed-key') || rawUrl;
                    el.outerHTML = renderEmbedCardHtml(k, data);
                });
            })
            .catch(() => { state.cache.set(rawUrl, { type: 'none' }); })
            .finally(() => state.inflight.delete(rawUrl));
        state.inflight.set(rawUrl, p);
    }

    function renderEmbedCardHtml(key, d) {
        if (!d || d.type === 'none') return '';
        const closeBtn = `<button type="button" class="embed-dismiss-btn" title="Önizlemeyi kaldır" onclick="event.stopPropagation();ZaynoraEmbeds.dismissEmbed('${esc(key)}', this)"><span class="ms-icon">close</span></button>`;
        if (d.type === 'invite') {
            const isTr = d.icon_color === 'transparent';
            const icCol = isTr ? 'transparent' : esc(d.icon_color || '#5B76E8');
            const ban = d.banner_url ? `background-image:url('${esc(d.banner_url)}');` : `background:linear-gradient(135deg,${isTr ? '#313E5E' : icCol},#1a1f2e);`;
            const av = d.icon_url ? `<img src="${esc(d.icon_url)}" alt="">` : esc((d.name || 'S')[0].toUpperCase());
            return `
                <div class="embed-card embed-invite" data-embed-key="${esc(key)}">
                    ${closeBtn}
                    <div class="ei-banner" style="${ban}"></div>
                    <div class="ei-body">
                        <div class="ei-av" style="background:${d.icon_url ? icCol : (isTr ? '#313E5E' : icCol)};">${av}</div>
                        <div class="ei-meta">
                            <div class="ei-eyebrow">ZAYNORA TOPLULUK DAVETİ</div>
                            <div class="ei-name">${esc(d.name)}</div>
                            <div class="ei-counts">
                                <span><i class="ei-dot on"></i>${d.online_count || 0} Çevrimiçi</span>
                                <span><i class="ei-dot"></i>${d.members_count || 0} Üye</span>
                            </div>
                        </div>
                        ${d.is_member
                            ? `<button type="button" class="m3-btn m3-btn-tonal small" onclick="event.stopPropagation();ZaynoraCommunities.openCommunity('${esc(d.public_id)}')">Aç</button>`
                            : `<button type="button" class="m3-btn m3-btn-filled small" onclick="event.stopPropagation();ZaynoraCommunities.joinByInviteCode('${esc(d.code)}', true)">Katıl</button>`}
                    </div>
                </div>`;
        }
        if (d.type === 'youtube') {
            return `
                <div class="embed-card embed-yt" data-embed-key="${esc(key)}" onclick="window.ZaynoraPlayer.play({video_id:'${esc(d.video_id)}',title:'${esc(d.title)}',author:'${esc(d.author)}',thumb:'${esc(d.thumb)}'})">
                    ${closeBtn}
                    <div class="ey-thumb"><img src="${esc(d.thumb)}" alt="" loading="lazy"><span class="ey-play"><span class="ms-icon">play_arrow</span></span></div>
                    <div class="ey-meta">
                        <div class="ey-site">YouTube</div>
                        <div class="ey-title">${esc(d.title || 'YouTube Videosu')}</div>
                        <div class="ey-author">${esc(d.author || '')}</div>
                    </div>
                </div>`;
        }
        return `
            <a class="embed-card embed-og" data-embed-key="${esc(key)}" href="${esc(d.url)}" data-safe-href="${esc(d.url)}" data-safe-name="${esc(d.title || d.site || '')}">
                ${closeBtn}
                <div class="eo-body">
                    <div class="eo-site">${esc(d.site || '')}</div>
                    <div class="eo-title">${esc(d.title || d.url)}</div>
                    ${d.description ? `<div class="eo-desc">${esc(d.description)}</div>` : ''}
                </div>
                ${d.image ? `<img class="eo-img" src="${esc(d.image)}" alt="" loading="lazy">` : ''}
            </a>`;
    }

    function dismissEmbed(key, btn) {
        state.dismissed.add(key);
        saveDismissed();
        btn?.closest?.('.embed-card')?.remove();
    }

    /* ==================== MENTIONS, BADGES & SERVER MUTE ==================== */
    async function refreshMentions() {
        if (!window.App?.state?.me) { state.mentions = {}; state.channelMentions = {}; state.mutedComms = new Set(); return; }
        try {
            const res = await window.App.api('/api/me/mentions');
            state.mentions = res.counts || {};
            state.channelMentions = res.channel_counts || {};
            state.mutedComms = new Set(res.muted_communities || []);
            state.notifEnabled = res.notifications_enabled !== false;
            applyRailMentionBadges();
            applyChannelMentionBadges();
        } catch (_) {}
    }

    function setBadgeEl(el, cnt) {
        let badge = el.querySelector(':scope > .rail-mention-badge');
        if (cnt > 0) {
            if (!badge) {
                badge = document.createElement('span');
                badge.className = 'rail-mention-badge';
                el.appendChild(badge);
            }
            badge.textContent = cnt > 9 ? '9+' : String(cnt);
        } else if (badge) {
            badge.remove();
        }
    }

    function applyRailMentionBadges() {
        document.querySelectorAll('#sidebarCommunitiesRail [data-comm-id], #sidebarCommunitiesRail .rail-icon-btn').forEach((btn) => {
            const pub = btn.getAttribute('data-comm-id') || (btn.getAttribute('onclick') || '').match(/openCommunity\('([^']+)'\)/)?.[1];
            if (!pub) return;
            const muted = state.mutedComms.has(pub);
            const cnt = muted ? 0 : Number(state.mentions[pub] || 0);
            const hasUnread = !muted && (cnt > 0 || hasUnreadInCommunity(pub));
            setBadgeEl(btn, cnt);
            btn.classList.toggle('is-muted-server', muted);
            btn.classList.toggle('has-unread', hasUnread);
        });
        // Also badge collapsed server folders with total unread mentions & unread glow inside
        const layout = window.ZaynoraServerFolders?.getLayout?.() || [];
        document.querySelectorAll('#sidebarCommunitiesRail .rail-folder-wrap[data-folder-id]').forEach((wrap) => {
            const fid = wrap.getAttribute('data-folder-id');
            const btn = wrap.querySelector('.rail-folder-btn');
            if (!btn) return;
            const node = layout.find((n) => n.type === 'folder' && n.id === fid);
            let total = 0;
            let folderUnread = false;
            if (node && !node.open && Array.isArray(node.items)) {
                node.items.forEach((pub) => {
                    if (!state.mutedComms.has(pub)) {
                        total += Number(state.mentions[pub] || 0);
                        if (hasUnreadInCommunity(pub)) folderUnread = true;
                    }
                });
            }
            setBadgeEl(btn, total);
            btn.classList.toggle('has-unread', total > 0 || folderUnread);
        });
    }

    function applyChannelMentionBadges() {
        const activePub = window.ZaynoraCommunities?.state?.activeDetail?.community?.public_id || '';
        const isMuted = activePub && state.mutedComms.has(activePub);
        document.querySelectorAll('#contextCommunityPane .comm-ch-row[data-ch-id]').forEach((row) => {
            const cid = row.getAttribute('data-ch-id');
            const cnt = isMuted ? 0 : Number(state.channelMentions[cid] || 0);
            const isUnread = !isMuted && (cnt > 0 || Boolean(state.unreadChannels[String(cid)]));
            row.classList.toggle('has-unread', isUnread);
            let badge = row.querySelector('.comm-ch-mention-badge');
            if (cnt > 0) {
                if (!badge) {
                    badge = document.createElement('span');
                    badge.className = 'comm-ch-mention-badge';
                    const delBtn = row.querySelector('.comm-ch-del');
                    if (delBtn) row.insertBefore(badge, delBtn);
                    else row.appendChild(badge);
                }
                badge.textContent = cnt > 9 ? '9+' : String(cnt);
            } else if (badge) {
                badge.remove();
            }
        });
    }

    async function markCommunityRead(pubID) {
        document.querySelectorAll('.has-unread').forEach((el) => {
            const elPub = el.getAttribute('data-comm-id') || (el.getAttribute('onclick') || '').match(/openCommunity\('([^']+)'\)/)?.[1];
            if (!pubID || !elPub || elPub === pubID) el.classList.remove('has-unread');
        });
        if (!pubID || !window.App?.state?.me) return;
        let clearedAny = Boolean(state.mentions[pubID]);
        delete state.mentions[pubID];
        Object.keys(state.unreadChannels).forEach((cid) => {
            if (state.unreadChannels[cid] === pubID) {
                delete state.unreadChannels[cid];
                delete state.channelMentions[cid];
                clearedAny = true;
            }
        });
        const activeDetail = window.ZaynoraCommunities?.state?.activeDetail;
        if (activeDetail?.community?.public_id === pubID) {
            (activeDetail.channels || []).forEach((ch) => {
                const k = String(ch.id);
                if (state.unreadChannels[k] || state.channelMentions[ch.id] || state.channelMentions[k]) {
                    delete state.unreadChannels[k];
                    delete state.channelMentions[ch.id];
                    delete state.channelMentions[k];
                    clearedAny = true;
                }
            });
        }
        saveUnreadMap();
        applyRailMentionBadges();
        applyChannelMentionBadges();
        if (clearedAny) {
            window.App.api(`/api/communities/${encodeURIComponent(pubID)}/read`, { method: 'POST', body: '{}' }).catch(() => {});
        }
    }

    async function markChannelRead(pubID, channelId) {
        if (!pubID || !window.App?.state?.me) return;
        const cid = Number(channelId || 0);
        if (!cid) { markCommunityRead(pubID); return; }
        const hadUnread = Boolean(state.unreadChannels[String(cid)]);
        if (hadUnread) {
            delete state.unreadChannels[String(cid)];
            saveUnreadMap();
        }
        const hadCh = Number(state.channelMentions[cid] || 0);
        const hadComm = Number(state.mentions[pubID] || 0);
        if (!hadCh && !hadComm && !hadUnread) return;
        delete state.channelMentions[cid];
        if (hadCh > 0 && hadComm > 0) {
            const rem = Math.max(0, hadComm - hadCh);
            if (rem > 0) state.mentions[pubID] = rem;
            else delete state.mentions[pubID];
        }
        applyRailMentionBadges();
        applyChannelMentionBadges();
        if (!hadCh && !hadComm) return;
        try {
            const res = await window.App.api(`/api/communities/${encodeURIComponent(pubID)}/read`, {
                method: 'POST',
                body: JSON.stringify({ channel_id: cid })
            });
            if (typeof res?.remaining === 'number') {
                if (res.remaining > 0) state.mentions[pubID] = res.remaining;
                else delete state.mentions[pubID];
                applyRailMentionBadges();
            }
        } catch (_) {}
    }

    async function toggleCommunityMute(pubID) {
        if (!pubID || !window.App?.state?.me) return;
        try {
            const res = await window.App.api(`/api/communities/${encodeURIComponent(pubID)}/mute`, { method: 'POST' });
            if (res.muted) {
                state.mutedComms.add(pubID);
                delete state.mentions[pubID];
                M3UI.showToast({ title: 'Sunucu bildirimleri susturuldu', icon: 'notifications_off' });
            } else {
                state.mutedComms.delete(pubID);
                M3UI.showToast({ title: 'Sunucu bildirimleri açıldı', icon: 'notifications_active' });
            }
            applyRailMentionBadges();
            applyChannelMentionBadges();
        } catch (err) {
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }

    function handleMentionEvent(data) {
        if (!data || !data.community_public_id) return;
        const pub = data.community_public_id;
        const cid = Number(data.channel_id || 0);
        const cs = window.ZaynoraCommunities?.state;
        const activePub = cs?.activeDetail?.community?.public_id;
        const viewingExactChannel = !document.hidden
            && window.App?.state?.view === 'community-detail'
            && activePub === pub
            && cs?.activeMode === 'text'
            && (!cid || Number(cs?.activeTextChannelId) === cid);
        if (viewingExactChannel) {
            markChannelRead(pub, cid);
            return;
        }
        state.mentions[pub] = Number(data.count || ((state.mentions[pub] || 0) + 1));
        if (cid > 0) state.channelMentions[cid] = Number(data.channel_count || ((state.channelMentions[cid] || 0) + 1));
        applyRailMentionBadges();
        applyChannelMentionBadges();
        if (state.notifEnabled && !state.mutedComms.has(pub)) {
            window.ZaynoraVoice?.playNotificationSound?.();
            M3UI.showToast({
                title: `@${data.sender || 'Üye'} senden bahsetti · ${data.community_name || 'Topluluk'}`,
                body: data.content || '',
                icon: 'alternate_email'
            });
        }
    }

    /* ==================== @MENTION AUTOCOMPLETE ==================== */
    function getMentionCandidates(inpId) {
        if (inpId === 'commMsgInput') {
            const detail = window.ZaynoraCommunities?.state?.activeDetail;
            const chId = window.ZaynoraCommunities?.state?.activeTextChannelId || 0;
            const members = (detail?.members || []).map((u) => ({ kind: 'user', ...u }));
            const canMass = Boolean(detail && window.ZaynoraCommRoles?.canMentionEveryoneInChannel?.(detail, chId));
            const specials = [];
            if (canMass) {
                specials.push({ kind: 'global', username: 'everyone', display_name: 'everyone', desc: 'Sunucudaki herkesi etiketler', color: '#EF4444' });
                specials.push({ kind: 'global', username: 'here', display_name: 'here', desc: 'Bu kanaldaki çevrimiçi üyeleri etiketler', color: '#F59E0B' });
                (detail?.roles || []).filter((r) => !r.is_everyone && r.name).forEach((r) => {
                    specials.push({ kind: 'role', username: r.name, display_name: r.name, desc: 'Bu roldeki tüm üyeleri etiketler', color: r.color || '#EF4444' });
                });
            }
            return [...specials, ...members];
        }
        if (inpId === 'dmMessageInput') {
            const peerName = window.ZaynoraRoomsDM?.state?.activeDMUser;
            if (!peerName) return [];
            const users = window.App?.state?.users || [];
            const peer = users.find((u) => u.username === peerName)
                || (window.ZaynoraRoomsDM?.state?.conversations || []).find((c) => c.username === peerName);
            return peer ? [{ kind: 'user', ...peer }] : [];
        }
        return [];
    }

    function closeMentionMenu() {
        document.getElementById('mentionAutocompletePop')?.remove();
        state.acTarget = null;
    }

    function handleInputMention(inp) {
        if (!inp) return;
        const val = inp.value || '';
        const pos = inp.selectionStart ?? val.length;
        const before = val.slice(0, pos);
        const m = /(?:^|\s)@([^\s@]{0,24})$/.exec(before);
        if (!m) { closeMentionMenu(); return; }
        const q = m[1].toLowerCase();
        const cands = getMentionCandidates(inp.id)
            .filter((u) => !q
                || (u.username || '').toLowerCase().includes(q)
                || (u.display_name || '').toLowerCase().includes(q)
                || (u.username || '').toLowerCase().replace(/\s+/g, '_').includes(q))
            .slice(0, 9);
        if (!cands.length) { closeMentionMenu(); return; }
        state.acTarget = inp;
        state.acQuery = m[1];
        let pop = document.getElementById('mentionAutocompletePop');
        if (!pop) {
            pop = document.createElement('div');
            pop.id = 'mentionAutocompletePop';
            pop.className = 'mention-ac-pop';
            document.body.appendChild(pop);
        }
        const r = inp.getBoundingClientRect();
        pop.style.left = `${Math.max(12, r.left)}px`;
        pop.style.bottom = `${Math.max(12, window.innerHeight - r.top + 8)}px`;
        pop.style.width = `${Math.min(340, Math.max(240, r.width * 0.68))}px`;
        pop.innerHTML = `<div class="mac-head">KULLANICI &amp; ROL ETİKETLE</div>` + cands.map((u, idx) => {
            if (u.kind === 'role' || u.kind === 'global') {
                return `
                    <button type="button" class="mac-item ${idx === 0 ? 'is-selected' : ''}" data-mac-u="${esc(u.username)}" onmousedown="event.preventDefault();ZaynoraEmbeds.pickMention('${esc(u.username)}')">
                        <span class="mac-role-dot" style="background:${esc(u.color || '#EF4444')};">${u.kind === 'global' ? '@' : '#'}</span>
                        <strong style="color:${esc(u.color || '#EF4444')};">@${esc(u.display_name)}</strong>
                        <span class="mac-handle">${esc(u.desc || 'Rol')}</span>
                    </button>`;
            }
            return `
                <button type="button" class="mac-item ${idx === 0 ? 'is-selected' : ''}" data-mac-u="${esc(u.username)}" onmousedown="event.preventDefault();ZaynoraEmbeds.pickMention('${esc(u.username)}')">
                    ${window.App.renderAvatarWithDot(u, 28)}
                    <strong>${esc(u.display_name || u.username)}</strong>
                    <span class="mac-handle">@${esc(u.username)}</span>
                </button>`;
        }).join('');
    }

    function pickMention(username) {
        const inp = state.acTarget;
        if (!inp) return;
        const val = inp.value || '';
        const pos = inp.selectionStart ?? val.length;
        const before = val.slice(0, pos).replace(/@[^\s@]{0,24}$/, `@${username} `);
        const after = val.slice(pos);
        inp.value = before + after;
        inp.focus();
        closeMentionMenu();
    }

    document.addEventListener('input', (e) => {
        if (e.target && (e.target.id === 'commMsgInput' || e.target.id === 'dmMessageInput')) {
            handleInputMention(e.target);
        }
    });
    document.addEventListener('pointerdown', (e) => {
        const pop = document.getElementById('mentionAutocompletePop');
        if (pop && !pop.contains(e.target) && e.target !== state.acTarget) closeMentionMenu();
    });

    return {
        state,
        hasMentionForMe,
        highlightMentionsHtml,
        renderEmbedSlotHtml,
        dismissEmbed,
        refreshMentions,
        applyRailMentionBadges,
        applyChannelMentionBadges,
        markCommunityRead,
        markChannelRead,
        markChannelUnread,
        hasUnreadInCommunity,
        toggleCommunityMute,
        isCommunityMuted: (pubID) => state.mutedComms.has(pubID),
        handleMentionEvent,
        pickMention,
        closeMentionMenu
    };
})();
