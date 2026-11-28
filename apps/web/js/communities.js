/* ============================================================
   ZAYNORA Communities (Clean 3-Column Discord-Style Workspace)
   - Left Rail: Community Header, Text Channels & Voice Lounges
   - Center Stage: Live Channel Chat (GIF + Track) or Voice Stage
   - Right Rail: Online & Offline Members List + Owner Controls
   ============================================================ */

(function () {
    const cState = {
        mine: [],
        discover: [],
        activeDetail: null,
        activeMode: 'text', // 'text' | 'voice'
        activeTextChannelId: 0,
        activeVoiceChannelId: 0,
        messages: [],
        newIsPublic: true,
        newColor: '#5B76E8',
        newChKind: 'text',
        voiceRosters: {}, voiceStarted: {},
        showMembersRail: true,
        mobileDrawer: 'none' // 'none' | 'channels' | 'members'
    };

    const COMM_COLORS = ['#5B76E8', '#3B82F6', '#10B981', '#EC4899', '#F59E0B', '#8B5CF6'];
    const esc = (s) => M3UI.escapeHtml(s);

    async function refreshCommunities() {
        try {
            const res = await window.App.api('/api/communities');
            cState.mine = res.mine || [];
            cState.discover = res.discover || [];
            window.ZaynoraCommunityAdmin?.renderSidebarCommunities?.();
            if (window.App.state.view === 'communities') renderDirectory();
        } catch (_) {}
    }

    function renderCommEmblemHtml(c, cls = '') {
        const isTr = c?.icon_color === 'transparent';
        const bg = isTr ? 'transparent' : esc(c?.icon_color || '#5B76E8');
        const initial = esc((c?.name || '?')[0].toUpperCase());
        if (c?.icon_url) {
            return `<div class="comm-emblem ${cls} has-img ${isTr ? 'is-transparent' : ''}" style="background:${bg};"><img src="${esc(c.icon_url)}" alt="${esc(c.name || '')}"></div>`;
        }
        return `<div class="comm-emblem ${cls}" style="background:${isTr ? '#313E5E' : bg};">${initial}</div>`;
    }

    function renderCommCard(c) {
        const bg = c.icon_color === 'transparent' ? 'transparent' : esc(c.icon_color || '#5B76E8');
        const bannerStyle = c.banner_url
            ? `background-image:linear-gradient(180deg, rgba(11,13,18,.18) 0%, rgba(11,13,18,.75) 100%), url('${esc(c.banner_url)}');`
            : `background:linear-gradient(135deg, #161B2A 0%, ${bg === 'transparent' ? '#313E5E' : bg} 100%);`;
        return `
            <article class="comm-card" onclick="ZaynoraCommunities.openCommunity('${esc(c.public_id)}')">
                <div class="comm-card-banner" style="${bannerStyle}">
                    ${renderCommEmblemHtml(c)}
                    <span class="pl-pill">${c.is_public ? 'Açık Topluluk' : 'Davetli'}</span>
                </div>
                <div class="comm-card-body">
                    <div class="pl-card-title"><span>${esc(c.name)}</span>${window.ZaynoraCommExtras?.renderBadgesHtml?.(c.badges, true) || ''}</div>
                    <div class="pl-card-desc">${esc(c.description || 'ZAYNORA Topluluğu')}</div>
                    <div class="rc-footer" style="margin-top:auto;">
                        <span class="rc-host">${c.members_count || 0} üye</span>
                    </div>
                </div>
            </article>`;
    }

    function renderDirectory() {
        const root = document.getElementById('communitiesRoot');
        if (!root) return;
        root.innerHTML = `
            <div class="section-header">
                <div>
                    <div class="eyebrow">KANALLAR, SOHBET &amp; SESLİ SALONLAR</div>
                    <h1>Toplulukları Keşfet</h1>
                    <p>Katıldığın tüm sunucular en soldaki ikon çubuğunda listelenir; buradan yeni topluluklar keşfedebilir veya davet koduyla katılabilirsin.</p>
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button class="m3-btn m3-btn-tonal" onclick="ZaynoraCommunities.openJoinModal()">
                        <span class="ms-icon">link</span>
                        <span>Davet Koduyla Katıl</span>
                    </button>
                    <button class="m3-btn m3-btn-filled" onclick="ZaynoraCommunities.openCreateModal()">
                        <span class="ms-icon">add</span>
                        <span>Topluluk Kur</span>
                    </button>
                </div>
            </div>

            <h2 style="font-size:16px;margin-bottom:12px;">Tüm Açık Topluluklar</h2>
            ${cState.discover.length ? `<div class="communities-grid">${cState.discover.map(renderCommCard).join('')}</div>` : `
                <div class="empty-state">
                    <span class="ms-icon">hub</span>
                    <h3>Topluluk bulunamadı</h3>
                    <p>İlk topluluğu kurarak arkadaşlarını davet linkiyle çağırabilirsin.</p>
                </div>`}`;
    }

    const detailCache = new Map(), msgCache = new Map(), lastChannelByComm = {};
    function syncServerUrl(pubID, chID, push = true) {
        if (!pubID) return;
        const target = chID ? `/server/${encodeURIComponent(pubID)}/${chID}` : `/server/${encodeURIComponent(pubID)}`;
        if (window.location.pathname !== target) history[push ? 'pushState' : 'replaceState'](null, '', target);
    }
    function applyCommunityDetail(detail, opts = {}) {
        cState.activeDetail = detail; cState.voiceRosters = detail.voice || {}; cState.voiceStarted = detail.voice_started || {};
        const vs = window.ZaynoraVoice?.state;
        if (vs && vs.activeChannelId && vs.activeCommunityId === detail.community.id && !(detail.channels || []).some((ch) => ch.id === vs.activeChannelId)) window.ZaynoraVoice.leave(true);
        const textChannels = (detail.channels || []).filter((ch) => ch.kind === 'text');
        const voiceChannels = (detail.channels || []).filter((ch) => ch.kind === 'voice');
        const pub = detail.community.public_id, reqChId = Number(opts.channelId || 0);
        const reqCh = reqChId ? (detail.channels || []).find((ch) => ch.id === reqChId) : null;
        if (reqCh) {
            if (reqCh.kind === 'voice') { cState.activeVoiceChannelId = reqCh.id; cState.activeMode = 'voice'; }
            else { cState.activeTextChannelId = reqCh.id; cState.activeMode = 'text'; }
            lastChannelByComm[pub] = reqCh.id;
        } else {
            const saved = lastChannelByComm[pub];
            if (saved && textChannels.some((ch) => ch.id === saved)) cState.activeTextChannelId = saved;
            else if (!textChannels.some((ch) => ch.id === cState.activeTextChannelId)) cState.activeTextChannelId = textChannels[0]?.id || 0;
            if (!voiceChannels.some((ch) => ch.id === cState.activeVoiceChannelId)) cState.activeVoiceChannelId = voiceChannels[0]?.id || 0;
            cState.activeMode = opts.mode || (!cState.activeTextChannelId && cState.activeVoiceChannelId ? 'voice' : 'text');
        }
        cState.mobileDrawer = 'none'; window.App?.closeMobileContextDrawer?.(); window.App.state.view = 'community-detail';
        document.querySelectorAll('.view-section').forEach((s) => s.classList.add('hidden'));
        document.getElementById('view-community-detail')?.classList.remove('hidden');
        document.getElementById('stageViewport')?.classList.add('fullbleed-view');
        document.querySelectorAll('.m3-nav-item').forEach((b) => b.classList.toggle('active', b.getAttribute('data-view') === 'communities'));
        const curChId = cState.activeMode === 'voice' ? cState.activeVoiceChannelId : cState.activeTextChannelId;
        if (curChId) lastChannelByComm[pub] = curChId;
        syncServerUrl(pub, curChId, opts.pushUrl !== false);
    }
    async function openCommunity(pubID, opts = {}) {
        try {
            const cached = detailCache.get(pubID);
            if (cached && !opts.skipCache) {
                applyCommunityDetail(cached, opts);
                cState.messages = cState.activeTextChannelId && msgCache.has(cState.activeTextChannelId) ? [...msgCache.get(cState.activeTextChannelId)] : [];
                renderSpaceDetail();
                window.App.api(`/api/communities/${encodeURIComponent(pubID)}`).then((fresh) => {
                    detailCache.set(pubID, fresh);
                    if (cState.activeDetail?.community?.public_id === pubID) { cState.activeDetail = fresh; cState.voiceRosters = fresh.voice || {}; cState.voiceStarted = fresh.voice_started || {}; refreshLeftRailOnly(); refreshMemberStatuses(); }
                }).catch(() => {});
                if (cached.community.is_member && cState.activeTextChannelId) loadChannelMessages(cState.activeTextChannelId).then(() => { if (cState.activeDetail?.community?.public_id === pubID && cState.activeMode === 'text') renderStageOnly(); });
                window.ZaynoraEmbeds?.markChannelRead?.(pubID, cState.activeTextChannelId || 0);
                window.ZaynoraSlash?.loadCommunityCommands?.(pubID);
                return;
            }
            const detail = await window.App.api(`/api/communities/${encodeURIComponent(pubID)}`);
            detailCache.set(pubID, detail); applyCommunityDetail(detail, opts);
            if (detail.community.is_member && cState.activeTextChannelId) await loadChannelMessages(cState.activeTextChannelId); else cState.messages = [];
            window.ZaynoraEmbeds?.markChannelRead?.(detail.community.public_id, cState.activeTextChannelId || 0);
            window.ZaynoraSlash?.loadCommunityCommands?.(detail.community.public_id);
            renderSpaceDetail();
        } catch (err) { M3UI.showToast({ title: 'Topluluk Açılamadı', body: err.message, icon: 'error' }); window.App.navigate('communities'); }
    }

    async function loadChannelMessages(chID) {
        const comm = cState.activeDetail?.community;
        if (!comm || !chID) { cState.messages = []; cState.hasMoreMsgs = false; return; }
        try {
            cState.messages = await window.App.api(`/api/communities/${encodeURIComponent(comm.public_id)}/channels/${chID}/messages?limit=35`);
            msgCache.set(chID, [...cState.messages]);
            cState.hasMoreMsgs = Array.isArray(cState.messages) && cState.messages.length >= 35;
            cState.loadingOlderMsgs = false;
        } catch (_) {
            cState.messages = [];
            cState.hasMoreMsgs = false;
        }
    }

    function bindCommScrollLoader() {
        window.ZaynoraRichChat?.bindCommScrollLoader?.(cState, renderMessageRowHtml);
    }

    function mergeMemberLiveStatus(m) {
        const liveUser = (window.App.state.users || []).find((u) => u.username === m.username);
        if (!liveUser) return m;
        return {
            ...m,
            display_name: m.nickname ? m.nickname : (liveUser.display_name || m.display_name),
            custom_status: liveUser.custom_status !== undefined ? liveUser.custom_status : (m.custom_status || ''),
            avatar_url: liveUser.avatar_url !== undefined ? liveUser.avatar_url : m.avatar_url,
            avatar_color: liveUser.avatar_color || m.avatar_color,
            active_avatar_decor: liveUser.active_avatar_decor || m.active_avatar_decor,
            status: liveUser.status || m.status,
            media_title: liveUser.status !== 'offline' ? (liveUser.media_title || '') : '',
            current_room_id: liveUser.status !== 'offline' ? (liveUser.current_room_id || 0) : 0
        };
    }

    function renderLeftChannelsHtml(detail, isOwner) {
        return window.ZaynoraCommRoles.renderLeftChannelsHtml(detail, isOwner, cState, renderCommEmblemHtml);
    }

    function renderCenterStageHtml(detail, isOwner) {
        const comm = detail.community;
        const channels = detail.channels || [];
        const isVoiceMode = cState.activeMode === 'voice';
        const activeCh = isVoiceMode
            ? channels.find((c) => c.id === cState.activeVoiceChannelId && c.kind === 'voice')
            : channels.find((c) => c.id === cState.activeTextChannelId && c.kind === 'text');

        const header = `
            <div class="comm-stage-head">
                <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                    <button class="m3-icon-btn comm-mob-btn" onclick="ZaynoraCommunities.toggleMobileDrawer('channels')" title="Kanallar"><span class="ms-icon">menu</span></button>
                    <span class="ms-icon" style="color:var(--md-primary);">${isVoiceMode ? 'volume_up' : 'tag'}</span>
                    <strong style="font-size:15.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(activeCh?.name || comm.name)}</strong>
                </div>
                <div style="display:flex;align-items:center;gap:6px;">
                    <button class="m3-icon-btn comm-desk-members-btn" onclick="ZaynoraCommunities.toggleMembersRail()" title="Üye Listesini Göster/Gizle"><span class="ms-icon">group</span></button>
                    <button class="m3-icon-btn comm-mob-btn" onclick="ZaynoraCommunities.toggleMobileDrawer('members')" title="Üyeler"><span class="ms-icon">group</span></button>
                </div>
            </div>`;

        if (isVoiceMode && activeCh) {
            const peers = cState.voiceRosters[activeCh.id] || [];
            if (window.ZaynoraCommExtras?.renderVoiceStageHtml) {
                return window.ZaynoraCommExtras.renderVoiceStageHtml(detail, activeCh, peers, header);
            }
        }

        const canSend = activeCh && (isOwner || window.ZaynoraCommRoles?.canSendInChannel?.(detail, activeCh.id) !== false);
        const canUpload = activeCh && (isOwner || window.ZaynoraCommRoles?.canAttachFiles?.(detail, activeCh.id));
        const att = window.ZaynoraCommExtras?.state?.pendingAtt;
        const upBusy = Boolean(window.ZaynoraCommExtras?.state?.uploadingAtt);
        return `
            ${header}
            <div class="comm-messages-scroll" id="commMessagesScroll">
                ${cState.hasMoreMsgs ? `<div class="chat-load-older-bar"><span class="ms-icon" style="font-size:15px;">history</span><span>Daha eski mesajlar için yukarı kaydır</span></div>` : ''}
                ${cState.messages.length ? cState.messages.map((m, i) => renderMessageRowHtml(m, i > 0 ? cState.messages[i - 1] : null, isOwner)).join('') : `
                    <div class="empty-state" style="margin:auto;"><span class="ms-icon">forum</span><p>Bu kanalda ilk mesajı sen gönder.</p></div>`}
            </div>
            ${att ? `
                <div class="comm-att-pending">
                    <span><span class="ms-icon" style="font-size:16px;vertical-align:-3px;">attach_file</span> Ekli dosya: <strong>${esc(att.name)}</strong></span>
                    <button type="button" class="m3-icon-btn xs" onclick="ZaynoraCommExtras.clearPendingAttachment()"><span class="ms-icon">close</span></button>
                </div>` : ''}
            ${canSend ? (window.ZaynoraCommExtras ? window.ZaynoraCommExtras.renderChatComposerHtml(comm, activeCh, canUpload, upBusy) : '') : `<div class="comm-readonly-bar">Bu kanalda mesaj gönderme yetkin yok.</div>`}`;
    }

    function parseHHMM(str) {
        const match = /^(\d{1,2}):(\d{2})$/.exec((str || '').trim());
        return match ? Number(match[1]) * 60 + Number(match[2]) : -1;
    }

    function isGroupedWithPrev(prev, cur) {
        if (!prev || !cur || prev.sender !== cur.sender) return false;
        const t1 = parseHHMM(prev.created_at);
        const t2 = parseHHMM(cur.created_at);
        if (t1 < 0 || t2 < 0) return true;
        const diff = t2 >= t1 ? t2 - t1 : (t2 + 1440) - t1;
        return diff <= 5;
    }

    function renderMessageBodyHtml(m) {
        const rawHtml = m.content
            ? (window.ZaynoraCommExtras ? window.ZaynoraCommExtras.formatMessageTextWithEmojis(m.content, cState.activeDetail?.emojis, cState.activeDetail?.community?.id || 0) : esc(m.content))
            : '';
        const editedTag = window.ZaynoraReplyEditV27?.renderEditedTag?.(m) || '';
        const textHtml = rawHtml ? `<div class="comm-msg-text">${window.ZaynoraEmbeds ? window.ZaynoraEmbeds.highlightMentionsHtml(rawHtml) : rawHtml}${editedTag}</div>` : '';
        return `${textHtml}
            ${m.content && window.ZaynoraEmbeds ? window.ZaynoraEmbeds.renderEmbedSlotHtml('c' + m.id, m.content) : ''}
            ${m.gif_url ? `<img src="${esc(m.gif_url)}" class="chat-gif-img" loading="lazy">` : ''}
            ${m.media_id ? (window.ZaynoraListenSync ? window.ZaynoraListenSync.renderSharedTrackCard({
                sender: m.sender, senderDisplay: m.display_name, senderAvatar: m.avatar_url, senderColor: m.avatar_color,
                mediaId: m.media_id, mediaTitle: m.media_title, mediaThumb: m.media_thumb
            }) : `<div class="dm-shared-track" onclick="window.ZaynoraPlayer.play({video_id:'${esc(m.media_id)}',title:'${esc(m.media_title)}',thumb:'${esc(m.media_thumb)}'})"><img src="${esc(m.media_thumb || `https://i.ytimg.com/vi/${m.media_id}/hqdefault.jpg`)}" alt=""><div style="min-width:0;flex:1;"><div style="font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(m.media_title || 'Paylaşılan Parça')}</div><div style="font-size:11px;opacity:.75;">Dinlemek için tıkla</div></div><span class="ms-icon">play_circle</span></div>`) : ''}
            ${window.ZaynoraCommExtras ? window.ZaynoraCommExtras.renderAttachmentHtml(m) : ''}${window.ZaynoraEmbedsV23?.renderEmbedsHtml?.(m.embeds_json, m) || ''}
            ${window.ZaynoraSlash ? window.ZaynoraSlash.renderComponentsHtml(m) : ''}${window.ZaynoraReactionsV25?.renderReactionsHtml?.(m, cState.activeDetail) || ''}`;
    }

    function renderMessageRowHtml(m, prev, isOwner) {
        const dateChanged = Boolean(m.date_key && (!prev || prev.date_key !== m.date_key));
        const dateDiv = dateChanged && window.ZaynoraRichChat ? window.ZaynoraRichChat.renderDateDividerHtml(m.date_key) : '';
        const me = window.App.state.me?.username;
        const canDel = me && (m.sender === me || isOwner || window.ZaynoraCommRoles?.canManageMessages?.(cState.activeDetail));
        if (m.is_system && window.ZaynoraCommExtras) return dateDiv + window.ZaynoraCommExtras.renderSystemMessageHtml(m, Boolean(canDel));
        const replyQuote = window.ZaynoraReplyEditV27?.renderReplyQuoteHtml?.(m, 'comm') || '';
        const grouped = !dateChanged && !m.reply_to_id && isGroupedWithPrev(prev, m);
        const avUser = window.App.enrichAvatarUser({ username: m.sender, display_name: m.display_name, avatar_url: m.avatar_url, avatar_color: m.avatar_color, active_avatar_decor: m.active_avatar_decor, is_bot: m.is_bot });
        const memObj = (cState.activeDetail?.members || []).find((x) => x.username === m.sender);
        const nameStyle = memObj?.top_role_color ? `color:${esc(memObj.top_role_color)};` : '';
        const isVerifiedBot = Boolean(memObj?.is_verified);
        const botTag = (m.is_bot || avUser.is_bot) ? `<span class="bot-badge ${isVerifiedBot ? 'is-verified' : ''}" ${isVerifiedBot ? 'data-bot-tip="Onaylı ZAYNORA Botu"' : ''} title="${esc(isVerifiedBot ? 'Onaylı ZAYNORA Botu' : (m.bot_tag || 'ZAYNORA Botu'))}">${isVerifiedBot ? '<span class="ms-icon">check</span>' : ''}BOT</span>` : '';
        const ownerTag = m.sender === cState.activeDetail?.community?.owner_username ? `<span class="comm-owner-badge">Kurucu</span>` : '';
        const reactBtn = window.ZaynoraReactionsV25?.renderActionBtnHtml?.(m, cState.activeDetail) || '';
        const delBtn = window.ZaynoraReplyEditV27
            ? window.ZaynoraReplyEditV27.renderActionsHtml('comm', m, { canEdit: m.sender === me, canDel: Boolean(canDel), reactBtn })
            : ((canDel || reactBtn) ? `<div class="comm-msg-actions">${reactBtn}${canDel ? `<button class="msg-del-btn" onclick="ZaynoraCommunities.deleteMessage(${m.id})" title="Sil"><span class="ms-icon" style="font-size:16px;">delete</span></button>` : ''}</div>` : '');
        const mentCls = window.ZaynoraEmbeds?.hasMentionForMe?.(m.content) ? ' is-mentioned-me' : '';
        if (grouped) {
            return `${dateDiv}<div class="comm-msg-row is-continuation${mentCls}" id="cmsg-${m.id}" oncontextmenu="ZaynoraCommunityAdmin.openMessageContextMenu(event, ${m.id})">
                <span class="comm-msg-gutter"><span class="comm-msg-gutter-time">${esc(m.created_at)}</span></span>
                <div class="comm-msg-content">${renderMessageBodyHtml(m)}</div>${delBtn}</div>`;
        }
        const gtHtml = window.ZaynoraProfilePopover?.renderGuildTagHtml?.(memObj?.guild_tag) || '';
        return `${dateDiv}<div class="comm-msg-row is-group-start${mentCls}" id="cmsg-${m.id}" oncontextmenu="ZaynoraCommunityAdmin.openMessageContextMenu(event, ${m.id})">
            <div class="comm-msg-av-slot" onclick="ZaynoraProfilePopover.open('${esc(m.sender)}',event,this)" style="cursor:pointer;">${window.App.renderAvatar(avUser, 36)}</div>
            <div class="comm-msg-content">${replyQuote}<div class="comm-msg-head">
                <strong onclick="ZaynoraProfilePopover.open('${esc(m.sender)}',event,this)" style="cursor:pointer;${nameStyle}">${window.ZaynoraUX ? window.ZaynoraUX.renderStyledName({ display_name: m.display_name, name_font: m.name_font || memObj?.name_font, name_gradient: m.name_gradient || memObj?.name_gradient }, m.display_name, memObj?.top_role_color || '') : esc(m.display_name)}</strong>
                ${gtHtml}${botTag}${ownerTag}<span class="comm-msg-time">${esc(m.created_at)}</span>
            </div>${renderMessageBodyHtml(m)}</div>${delBtn}</div>`;
    }

    function getMemberActivity(m, detail) {
        const voiceChannels = (detail?.channels || []).filter((c) => c.kind === 'voice');
        for (let i = 0; i < voiceChannels.length; i++) {
            const vc = voiceChannels[i];
            const vp = (cState.voiceRosters[vc.id] || []).find((p) => p.username === m.username);
            if (vp) {
                if (vp.screen_sharing) return { cls: 'is-live', ico: 'screen_share', text: `Ekran paylaşıyor · ${vc.name}` };
                return { cls: 'is-voice', ico: 'volume_up', text: `Seste · ${vc.name}` };
            }
        }
        if (m.status !== 'offline' && m.media_title) {
            return { cls: 'is-music', ico: 'graphic_eq', text: `Dinliyor: ${m.media_title}` };
        }
        if (m.status !== 'offline' && m.current_room_id) {
            const rm = (window.App.state.rooms || []).find((r) => r.id === m.current_room_id);
            return { cls: 'is-room', ico: 'podcasts', text: `Odada: ${rm ? rm.title : 'Canlı Oda'}` };
        }
        return null;
    }

    function renderMembersRailHtml(detail) {
        const activeChId = cState.activeMode === 'voice' ? cState.activeVoiceChannelId : cState.activeTextChannelId;
        const visibleMembers = (detail.members || []).filter((m) => !activeChId || window.ZaynoraCommRoles?.canMemberViewChannel?.(detail, m, activeChId) !== false);
        const merged = visibleMembers.map(mergeMemberLiveStatus);
        const online = merged.filter((m) => m.status === 'online' || m.status === 'dnd');
        const offline = merged.filter((m) => m.status === 'offline');
        const hoistedRoles = (detail.roles || []).filter((r) => r.hoist && !r.is_everyone).sort((a, b) => (b.position - a.position) || (b.id - a.id));

        const renderRow = (m, isOff) => {
            const act = getMemberActivity(m, detail);
            const cs = !isOff && m.custom_status ? m.custom_status.trim() : '';
            const npCls = window.ZaynoraUX?.getNameplateClass?.(m) || '';
            const npBg = window.ZaynoraUX?.renderNameplateLayer?.(m) || '';
            const styledName = window.ZaynoraUX ? window.ZaynoraUX.renderStyledName(m, m.display_name, m.top_role_color || '') : esc(m.display_name);
            const csHtml = cs ? (window.ZaynoraRichChat?.formatInlineEmojisOnly ? window.ZaynoraRichChat.formatInlineEmojisOnly(cs) : esc(cs)) : '';
            let subHtml = '';
            if (act && cs) {
                subHtml = `<div class="comm-member-sub is-combined ${act.cls}" title="${esc(act.text + ' · ' + cs)}">
                    ${act.ico ? `<span class="ms-icon">${act.ico}</span>` : ''}
                    <span class="sub-act">${esc(act.text)}</span><span class="sub-sep">·</span><span class="sub-cs">${csHtml}</span>
                </div>`;
            } else if (act) {
                subHtml = `<div class="comm-member-sub ${act.cls}">${act.ico ? `<span class="ms-icon">${act.ico}</span>` : ''}<span>${esc(act.text)}</span></div>`;
            } else if (cs) {
                subHtml = `<div class="comm-member-sub" title="${esc(cs)}"><span class="sub-cs">${csHtml}</span></div>`;
            }
            return `
                <div class="comm-member-row ${npCls} ${isOff ? 'is-offline' : ''}" onclick="ZaynoraProfilePopover.open('${esc(m.username)}',event,this)" oncontextmenu="ZaynoraCommunityAdmin.openMemberContextMenu(event, '${esc(m.username)}')">
                    ${npBg}
                    ${window.App.renderAvatarWithDot(m, 34)}
                    <div class="comm-member-copy">
                        <div class="comm-member-name">
                            <span>${styledName}</span>${window.ZaynoraProfilePopover?.renderGuildTagHtml?.(m.guild_tag) || ''}
                            ${m.is_bot ? `<span class="bot-badge ${m.is_verified ? 'is-verified' : ''}" ${m.is_verified ? 'data-bot-tip="Onaylı ZAYNORA Botu"' : ''} title="${esc(m.is_verified ? 'Onaylı ZAYNORA Botu' : (m.bot_tag || 'ZAYNORA Botu'))}">${m.is_verified ? '<span class="ms-icon">check</span>' : ''}BOT</span>` : ''}
                            ${m.role === 'owner' ? `<span class="comm-owner-crown" data-owner-tip="Topluluk sahibi"><span class="ms-icon">crown</span></span>` : ''}
                        </div>
                        ${subHtml}
                    </div>
                </div>`;
        };

        const usedUsernames = new Set();
        const hoistedHtml = hoistedRoles.map((role) => {
            const groupMembers = online.filter((m) => m.hoist_role_id === role.id);
            if (!groupMembers.length) return '';
            groupMembers.forEach((m) => usedUsernames.add(m.username));
            return `
                <div class="comm-cat-label" style="color:${esc(role.color || 'var(--md-on-surface-variant)')};margin-top:8px;">${esc(role.name)} — ${groupMembers.length}</div>
                ${groupMembers.map((m) => renderRow(m, false)).join('')}`;
        }).join('');
        const restOnline = online.filter((m) => !usedUsernames.has(m.username));

        return `
            <div class="comm-members-head">
                <strong>Üyeler · ${merged.length}</strong>
                <button class="m3-icon-btn comm-mob-btn" onclick="ZaynoraCommunities.toggleMobileDrawer('none')"><span class="ms-icon">close</span></button>
            </div>
            <div class="comm-members-scroll" id="commMembersScroll">
                ${hoistedHtml}
                <div class="comm-cat-label" style="${hoistedHtml ? 'margin-top:12px;' : ''}">ÇEVRİMİÇİ — ${restOnline.length}</div>
                ${restOnline.length ? restOnline.map((m) => renderRow(m, false)).join('') : `<div class="comm-ch-empty">Çevrimiçi üye yok</div>`}

                <div class="comm-cat-label" style="margin-top:14px;">OFFLINE — ${offline.length}</div>
                ${offline.length ? offline.map((m) => renderRow(m, true)).join('') : `<div class="comm-ch-empty">Offline üye yok</div>`}
            </div>`;
    }

    function renderJoinGateHtml(comm) {
        const bg = esc(comm.icon_color || '#5B76E8');
        const bannerStyle = comm.banner_url
            ? `background-image:linear-gradient(180deg, rgba(11,13,18,.22), rgba(11,13,18,.86)), url('${esc(comm.banner_url)}');background-size:cover;background-position:center;`
            : `background:linear-gradient(135deg, #161B2A 0%, ${bg} 100%);`;
        return `
            <div class="comm-join-gate">
                <div class="comm-join-gate-card">
                    <div class="comm-join-gate-banner" style="${bannerStyle}">
                        ${renderCommEmblemHtml(comm)}
                    </div>
                    <div class="comm-join-gate-body">
                        <span class="pl-pill" style="align-self:flex-start;margin-bottom:4px;">${comm.is_public ? 'Açık Topluluk' : 'Davetli Topluluk'}</span>
                        <h2>${esc(comm.name)}</h2>
                        <p>${esc(comm.description || 'Kanalları, canlı sohbeti ve sesli salonları görmek için topluluğa katılmalısın.')}</p>
                        <div class="comm-join-gate-meta">
                            <span><span class="ms-icon">group</span> ${comm.members_count || 0} üye</span>
                            <span><span class="ms-icon">verified</span> Kurucu: ${esc(comm.owner_username)}</span>
                        </div>
                        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:6px;">
                            <button class="m3-btn m3-btn-filled" onclick="ZaynoraCommunities.joinCurrent()">
                                <span class="ms-icon">login</span>
                                <span>${window.App.state.me ? 'Topluluğa Katıl' : 'Giriş Yap ve Katıl'}</span>
                            </button>
                            <button class="m3-btn m3-btn-tonal" onclick="App.navigate('communities')">
                                <span class="ms-icon">arrow_back</span>
                                <span>Topluluklara Dön</span>
                            </button>
                        </div>
                    </div>
                </div>
            </div>`;
    }

    function renderSpaceDetail() {
        const root = document.getElementById('communityDetailRoot');
        const ctxPane = document.getElementById('contextCommunityPane');
        const detail = cState.activeDetail;
        if (!root || !detail) return;
        const comm = detail.community;
        if (!comm.is_member) {
            window.App?.setContextMode?.('home');
            if (ctxPane) ctxPane.innerHTML = '';
            root.innerHTML = renderJoinGateHtml(comm);
            window.ZaynoraCommunityAdmin?.renderSidebarCommunities?.();
            return;
        }
        const me = window.App.state.me;
        const isOwner = Boolean(me && me.username === comm.owner_username);
        if (ctxPane) {
            ctxPane.innerHTML = renderLeftChannelsHtml(detail, isOwner);
            window.App?.activateAvatarDecorations?.(ctxPane);
            window.ZaynoraCommRoles?.bindChannelDnd?.(ctxPane);
            window.ZaynoraEmbeds?.applyChannelMentionBadges?.();
        }
        window.App?.setContextMode?.('community');
        const drawerCls = cState.mobileDrawer === 'members' ? 'mob-members' : '';
        const hideMemCls = !cState.showMembersRail ? 'hide-members' : '';

        root.innerHTML = `
            <div class="comm-workspace ${drawerCls} ${hideMemCls}">
                <div class="comm-stage-panel" id="commStagePanel">
                    ${renderCenterStageHtml(detail, isOwner)}
                </div>
                <aside class="comm-members-rail" id="commMembersRail">
                    ${renderMembersRailHtml(detail)}
                </aside>
            </div>`;

        window.App.activateAvatarDecorations(document.getElementById('commMembersRail'), { hoverSelector: '.comm-member-row' });
        if (cState.activeMode === 'text') {
            const sc = document.getElementById('commMessagesScroll');
            if (sc) {
                window.App.activateAvatarDecorations(sc);
                sc.scrollTop = sc.scrollHeight;
                bindCommScrollLoader();
            }
        } else if (cState.activeMode === 'voice') {
            window.App.activateAvatarDecorations(document.getElementById('commStagePanel'));
            window.ZaynoraVoice?.mountScreenStreams?.(document.getElementById('commScreenStage'));
        }
        window.ZaynoraCommunityAdmin?.renderSidebarCommunities?.();
    }

    function renderStageOnly() {
        const detail = cState.activeDetail;
        const stage = document.getElementById('commStagePanel');
        if (!detail || !stage) { renderSpaceDetail(); return; }
        const me = window.App.state.me;
        const isOwner = Boolean(me && me.username === detail.community.owner_username);
        stage.innerHTML = renderCenterStageHtml(detail, isOwner);
        const activeId = cState.activeMode === 'voice' ? cState.activeVoiceChannelId : cState.activeTextChannelId;
        document.querySelectorAll('#contextCommunityPane .comm-ch-row[data-ch-id]').forEach((row) => {
            row.classList.toggle('active', Number(row.dataset.chId) === activeId);
        });
        if (cState.activeMode === 'text') {
            const sc = document.getElementById('commMessagesScroll');
            if (sc) {
                window.App.activateAvatarDecorations(sc);
                sc.scrollTop = sc.scrollHeight;
                bindCommScrollLoader();
            }
        } else {
            window.App.activateAvatarDecorations(stage);
            window.ZaynoraVoice?.mountScreenStreams?.(document.getElementById('commScreenStage'));
        }
    }

    function refreshMemberStatuses() {
        if (window.App.state.view !== 'community-detail' || !cState.activeDetail?.community?.is_member) return;
        const rail = document.getElementById('commMembersRail');
        if (!rail) return;
        rail.innerHTML = renderMembersRailHtml(cState.activeDetail);
        window.App.activateAvatarDecorations(rail, { hoverSelector: '.comm-member-row' });
    }

    function refreshLeftRailOnly() {
        if (window.App.state.view !== 'community-detail' || !cState.activeDetail?.community?.is_member) return;
        const pane = document.getElementById('contextCommunityPane');
        if (!pane) return;
        const me = window.App.state.me;
        const isOwner = Boolean(me && me.username === cState.activeDetail.community.owner_username);
        pane.innerHTML = renderLeftChannelsHtml(cState.activeDetail, isOwner);
        window.App?.activateAvatarDecorations?.(pane);
        window.ZaynoraCommRoles?.bindChannelDnd?.(pane);
        window.ZaynoraEmbeds?.applyChannelMentionBadges?.();
    }

    function toggleMobileDrawer(mode) {
        if (mode === 'channels') {
            window.App?.toggleMobileContextDrawer?.();
            return;
        }
        cState.mobileDrawer = cState.mobileDrawer === mode ? 'none' : mode;
        document.querySelector('.comm-workspace')?.classList.toggle('mob-members', cState.mobileDrawer === 'members');
    }

    function toggleMembersRail() {
        cState.showMembersRail = !cState.showMembersRail;
        document.querySelector('.comm-workspace')?.classList.toggle('hide-members', !cState.showMembersRail);
    }

    async function selectTextChannel(chID) {
        const pub = cState.activeDetail?.community?.public_id || '';
        if (cState.activeMode === 'text' && cState.activeTextChannelId === chID && document.getElementById('commStagePanel')) {
            cState.mobileDrawer = 'none'; window.App?.closeMobileContextDrawer?.(); syncServerUrl(pub, chID, false); return;
        }
        cState.activeMode = 'text'; cState.activeTextChannelId = chID; cState.mobileDrawer = 'none';
        if (pub) { lastChannelByComm[pub] = chID; syncServerUrl(pub, chID, true); }
        window.App?.closeMobileContextDrawer?.();
        const cached = msgCache.get(chID);
        if (cached) {
            cState.messages = [...cached];
            renderStageOnly(); refreshLeftRailOnly(); refreshMemberStatuses();
            loadChannelMessages(chID).then(() => { if (cState.activeMode === 'text' && cState.activeTextChannelId === chID) renderStageOnly(); });
        } else {
            await loadChannelMessages(chID);
            renderStageOnly(); refreshLeftRailOnly(); refreshMemberStatuses();
        }
        window.ZaynoraEmbeds?.markChannelRead?.(pub, chID);
    }

    async function selectVoiceChannel(chID) {
        const detail = cState.activeDetail;
        if (detail && window.App?.state?.me && window.ZaynoraCommRoles?.canConnectVoice && !window.ZaynoraCommRoles.canConnectVoice(detail, chID)) {
            M3UI.showToast({ title: 'Bağlanma İzni Yok', body: 'Bu sesli kanala katılma yetkin bulunmuyor.', icon: 'lock' });
            return;
        }
        const pub = detail?.community?.public_id || '';
        cState.activeMode = 'voice'; cState.activeVoiceChannelId = chID; cState.mobileDrawer = 'none';
        if (pub) { lastChannelByComm[pub] = chID; syncServerUrl(pub, chID, true); }
        window.App?.closeMobileContextDrawer?.();
        if (window.App.state.me && window.ZaynoraVoice.state.activeChannelId !== chID) await joinVoiceLounge(chID);
        else { renderStageOnly(); refreshMemberStatuses(); }
    }

    async function sendMessage(gifUrl = '', mediaId = '', forceContent = '') {
        const comm = cState.activeDetail?.community;
        if (!comm || !cState.activeTextChannelId) return;
        const inp = document.getElementById('commMsgInput');
        const content = forceContent || (inp ? inp.value.trim() : '');
        if (!forceContent && !gifUrl && !mediaId && window.ZaynoraEmbedsV23?.hasPendingImages?.('comm')) { if (inp) { inp.value = ''; inp.style.height = ''; } await window.ZaynoraEmbedsV23.flushUploadAndSend('comm', content); return; }
        const att = forceContent ? null : window.ZaynoraCommExtras?.consumePendingAttachment?.();
        if (!content && !gifUrl && !mediaId && !att) return;
        const replyTo = window.ZaynoraReplyEditV27?.consumeReplyId?.('comm') || 0;
        if (inp && !forceContent) { inp.value = ''; inp.style.height = ''; }
        try {
            const sentMsg = await window.App.api(`/api/communities/${encodeURIComponent(comm.public_id)}/channels/${cState.activeTextChannelId}/messages`, {
                method: 'POST',
                body: JSON.stringify({ content, gif_url: gifUrl, media_id: mediaId, reply_to_id: replyTo, attachment_url: att?.url || '', attachment_name: att?.name || '', attachment_size: att?.size || 0, attachment_type: att?.type || '' })
            });
            if (sentMsg && sentMsg.id) onSSEMessage(sentMsg);
            if (att) renderStageOnly();
        } catch (err) {
            M3UI.showToast({ title: 'Mesaj gönderilemedi', body: err.message, icon: 'error' });
        }
    }

    function attachCurrentTrack() {
        const cur = window.ZaynoraPlayer.getCurrentTrack();
        if (!cur) { M3UI.showToast({ title: 'Önce bir parça oynat', icon: 'music_note' }); return; }
        sendMessage('', cur.video_id);
    }

    async function deleteMessage(msgId) {
        const comm = cState.activeDetail?.community;
        if (!comm) return;
        try {
            await window.App.api(`/api/communities/${encodeURIComponent(comm.public_id)}/messages/${msgId}`, { method: 'DELETE' });
        } catch (err) {
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }

    async function joinVoiceLounge(channelId) {
        const comm = cState.activeDetail?.community;
        const ch = (cState.activeDetail?.channels || []).find((c) => c.id === channelId);
        if (!comm || !ch) return;
        if (!comm.is_member) {
            M3UI.showToast({ title: 'Önce topluluğa katıl', body: 'Sesli kanala girmek için topluluk üyesi olmalısın.', icon: 'lock' });
            return;
        }
        if (window.ZaynoraCommRoles?.canConnectVoice && !window.ZaynoraCommRoles.canConnectVoice(cState.activeDetail, channelId)) {
            M3UI.showToast({ title: 'Bağlanma İzni Yok', body: 'Bu sesli kanala katılma yetkin bulunmuyor.', icon: 'lock' });
            return;
        }
        await window.ZaynoraVoice.joinChannel(comm, ch);
        cState.activeMode = 'voice';
        cState.activeVoiceChannelId = channelId;
        renderSpaceDetail();
    }

    async function joinCurrent() {
        const comm = cState.activeDetail?.community;
        if (!comm) return;
        if (!window.App.state.me) { window.App.openAuthModal('login'); return; }
        try {
            const detail = await window.App.api(`/api/communities/${encodeURIComponent(comm.public_id)}/join`, { method: 'POST' });
            cState.activeDetail = detail;
            cState.voiceRosters = detail.voice || {};
            const vs = window.ZaynoraVoice?.state;
            if (vs && vs.activeChannelId && vs.activeCommunityId === detail.community.id) {
                if (!(detail.channels || []).some((ch) => ch.id === vs.activeChannelId)) {
                    window.ZaynoraVoice.leave(true);
                }
            }
            const textChannels = (detail.channels || []).filter((ch) => ch.kind === 'text');
            const voiceChannels = (detail.channels || []).filter((ch) => ch.kind === 'voice');
            cState.activeTextChannelId = textChannels[0]?.id || 0;
            cState.activeVoiceChannelId = voiceChannels[0]?.id || 0;
            cState.activeMode = cState.activeTextChannelId ? 'text' : 'voice';
            if (cState.activeTextChannelId) await loadChannelMessages(cState.activeTextChannelId);
            else cState.messages = [];
            renderSpaceDetail();
            refreshCommunities();
            M3UI.showToast({ title: 'Topluluğa katıldın', body: detail.community.name, icon: 'hub' });
        } catch (err) {
            M3UI.showToast({ title: 'Katılım başarısız', body: err.message, icon: 'error' });
        }
    }

    async function leaveCurrent() {
        const comm = cState.activeDetail?.community;
        if (!comm) return;
        const pub = comm.public_id;
        await window.ZaynoraVoice.leave(true);
        await window.App.api(`/api/communities/${encodeURIComponent(pub)}/leave`, { method: 'POST' });
        cState.activeDetail = null;
        cState.mine = (cState.mine || []).filter((c) => c.public_id !== pub);
        window.ZaynoraCommunityAdmin?.renderSidebarCommunities?.();
        await refreshCommunities();
        window.App.navigate('communities');
    }

    async function rotateInvite() {
        const comm = cState.activeDetail?.community;
        if (!comm) return;
        const res = await window.App.api(`/api/communities/${encodeURIComponent(comm.public_id)}/invite-rotate`, { method: 'POST' });
        cState.activeDetail.community.invite_code = res.invite_code;
        renderSpaceDetail();
        M3UI.showToast({ title: 'Yeni davet kodu üretildi', body: res.invite_code, icon: 'refresh' });
    }

    async function kickMember(username) {
        const comm = cState.activeDetail?.community;
        if (!comm) return;
        await window.App.api(`/api/communities/${encodeURIComponent(comm.public_id)}/kick`, { method: 'POST', body: JSON.stringify({ username }) });
        await openCommunity(comm.public_id, { pushUrl: false, mode: cState.activeMode });
        M3UI.showToast({ title: 'Üye topluluktan atıldı', icon: 'person_remove' });
    }

    async function banMember(username, reason = '') {
        const comm = cState.activeDetail?.community;
        if (!comm) return;
        const finalReason = reason || 'Topluluk yöneticisi tarafından yasaklandı';
        await window.App.api(`/api/communities/${encodeURIComponent(comm.public_id)}/ban`, { method: 'POST', body: JSON.stringify({ username, reason: finalReason }) });
        await openCommunity(comm.public_id, { pushUrl: false, mode: cState.activeMode });
        M3UI.showToast({ title: 'Üye topluluktan yasaklandı', icon: 'block' });
    }

    async function unbanMember(username) {
        const comm = cState.activeDetail?.community;
        if (!comm) return;
        await window.App.api(`/api/communities/${encodeURIComponent(comm.public_id)}/unban`, { method: 'POST', body: JSON.stringify({ username }) });
        await openCommunity(comm.public_id, { pushUrl: false, mode: cState.activeMode });
        M3UI.showToast({ title: 'Yasak kaldırıldı', icon: 'verified_user' });
    }

    async function deleteCommunity() {
        const comm = cState.activeDetail?.community;
        if (!comm) return;
        await window.App.api(`/api/communities/${encodeURIComponent(comm.public_id)}`, { method: 'DELETE' });
        cState.activeDetail = null;
        window.App.navigate('communities');
        M3UI.showToast({ title: 'Topluluk kapatıldı', icon: 'delete_forever' });
    }

    function updateCreatePreview() {
        const name = (document.getElementById('newCommName')?.value || '').trim() || 'Gece Dinleyicileri';
        const desc = (document.getElementById('newCommDesc')?.value || '').trim() || 'Metin kanalları ve sesli salonların burada buluşur.';
        const emblem = document.getElementById('newCommPreviewEmblem');
        const nameEl = document.getElementById('newCommPreviewName');
        const descEl = document.getElementById('newCommPreviewDesc');
        const visEl = document.getElementById('newCommPreviewVis');
        const cardEl = document.getElementById('newCommPreviewCard');
        if (emblem) {
            emblem.textContent = name[0].toUpperCase();
            emblem.style.background = cState.newColor;
        }
        if (nameEl) nameEl.textContent = name;
        if (descEl) descEl.textContent = desc;
        if (visEl) visEl.textContent = cState.newIsPublic ? 'Açık' : 'Davetli';
        if (cardEl) cardEl.style.background = `linear-gradient(135deg, rgba(22,27,42,0.92) 0%, ${cState.newColor}33 100%)`;
    }

    function setCreateModalMode(mode) {
        const isJoin = mode === 'join';
        document.querySelectorAll('#commModalModeTabs .seg-btn').forEach((b) => {
            b.classList.toggle('active', b.getAttribute('data-cmode') === (isJoin ? 'join' : 'create'));
        });
        document.getElementById('createCommPane')?.classList.toggle('hidden', isJoin);
        document.getElementById('joinCommPane')?.classList.toggle('hidden', !isJoin);
    }

    function openCreateModal() {
        if (!window.App.state.me) { window.App.openAuthModal('login'); return; }
        document.getElementById('newCommName').value = '';
        document.getElementById('newCommDesc').value = '';
        document.getElementById('createCommError').textContent = '';
        document.getElementById('joinCommCodeInput').value = '';
        document.getElementById('joinCommError').textContent = '';
        cState.newColor = COMM_COLORS[0];
        setNewCommPublic(true);
        setCreateModalMode('create');
        document.getElementById('newCommColorDots').innerHTML = COMM_COLORS.map((col) => `
            <button type="button" class="color-dot-btn ${col === cState.newColor ? 'active' : ''}" style="background:${col};" onclick="ZaynoraCommunities.setNewCommColor('${col}')"></button>`).join('');
        updateCreatePreview();
        M3UI.openModal('createCommunityModal');
    }

    function setNewCommPublic(flag) {
        cState.newIsPublic = Boolean(flag);
        document.querySelectorAll('#newCommVisTabs .seg-btn').forEach((b) => b.classList.toggle('active', (b.getAttribute('data-vis') === '1') === cState.newIsPublic));
        updateCreatePreview();
    }

    function setNewCommColor(col) {
        cState.newColor = col;
        document.querySelectorAll('#newCommColorDots .color-dot-btn').forEach((b) => b.classList.toggle('active', b.getAttribute('style').includes(col)));
        updateCreatePreview();
    }

    async function submitCreateCommunity() {
        const name = document.getElementById('newCommName').value.trim();
        const description = document.getElementById('newCommDesc').value.trim();
        const errEl = document.getElementById('createCommError');
        errEl.textContent = '';
        try {
            const detail = await window.App.api('/api/communities', {
                method: 'POST',
                body: JSON.stringify({ name, description, icon_color: cState.newColor, is_public: cState.newIsPublic })
            });
            M3UI.closeModal('createCommunityModal');
            refreshCommunities();
            cState.activeDetail = detail;
            openCommunity(detail.community.public_id);
        } catch (err) {
            errEl.textContent = err.message;
        }
    }

    function openJoinModal() {
        openCreateModal();
        if (window.App.state.me) setCreateModalMode('join');
    }

    async function joinByInviteCode(code, silent = false) {
        if (!window.App.state.me) {
            if (!silent) window.App.openAuthModal('login');
            return false;
        }
        try {
            const detail = await window.App.api('/api/communities/join', { method: 'POST', body: JSON.stringify({ code }) });
            M3UI.closeModal('createCommunityModal');
            refreshCommunities();
            await openCommunity(detail.community.public_id);
            M3UI.showToast({ title: 'Topluluğa katıldın', body: detail.community.name, icon: 'hub' });
            return true;
        } catch (err) {
            if (!silent) document.getElementById('joinCommError').textContent = err.message;
            else M3UI.showToast({ title: 'Davet Geçersiz', body: err.message, icon: 'error' });
            return false;
        }
    }

    function submitJoinByCode() { joinByInviteCode(document.getElementById('joinCommCodeInput').value.trim(), false); }

    function openCreateChannelModal(presetKind, catId = 0) {
        cState.newChCatId = Number(catId) || 0;
        document.getElementById('newChannelName').value = '';
        document.getElementById('createChannelError').textContent = '';
        setNewChannelKind(presetKind || 'text');
        M3UI.openModal('createChannelModal');
    }

    function setNewChannelKind(kind) {
        cState.newChKind = kind;
        document.querySelectorAll('#newChannelKindTabs .seg-btn').forEach((b) => b.classList.toggle('active', b.getAttribute('data-kind') === kind));
    }

    async function submitCreateChannel() {
        const comm = cState.activeDetail?.community;
        const rawName = document.getElementById('newChannelName').value.trim();
        const name = window.ZaynoraStickersV37 ? window.ZaynoraStickersV37.normalizeChannelName(rawName) : rawName;
        const errEl = document.getElementById('createChannelError');
        errEl.textContent = '';
        if (!comm) return;
        try {
            const detail = await window.App.api(`/api/communities/${encodeURIComponent(comm.public_id)}/channels`, {
                method: 'POST',
                body: JSON.stringify({ name, kind: cState.newChKind, category_id: cState.newChCatId || 0 })
            });
            M3UI.closeModal('createChannelModal');
            cState.activeDetail = detail;
            cState.activeMode = cState.newChKind === 'voice' ? 'voice' : 'text';
            renderSpaceDetail();
        } catch (err) {
            errEl.textContent = err.message;
        }
    }

    async function deleteChannel(chID) {
        const comm = cState.activeDetail?.community;
        if (!comm) return;
        try {
            await window.App.api(`/api/communities/${encodeURIComponent(comm.public_id)}/channels/${chID}`, { method: 'DELETE' });
            await openCommunity(comm.public_id, { pushUrl: false, mode: cState.activeMode });
        } catch (err) {
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }

    let _sseChTimer = 0;
    function onSSEChanged(data) {
        const pub = data?.public_id; if (pub) detailCache.delete(pub);
        clearTimeout(_sseChTimer);
        _sseChTimer = setTimeout(() => { refreshCommunities(); if (window.App.state.view === 'community-detail' && cState.activeDetail?.community?.public_id === pub) openCommunity(pub, { pushUrl: false, mode: cState.activeMode, skipCache: true }); }, 320);
    }
    function onSSEDeleted(data) {
        refreshCommunities();
        if (cState.activeDetail?.community?.public_id === data?.public_id) { cState.activeDetail = null; window.ZaynoraVoice.leave(true); if (window.App.state.view === 'community-detail') window.App.navigate('communities'); M3UI.showToast({ title: 'Topluluk kapatıldı', icon: 'info' }); }
    }
    function onSSERemoved(data) {
        refreshCommunities();
        if (cState.activeDetail?.community?.public_id === data?.public_id) { cState.activeDetail = null; window.ZaynoraVoice.leave(true); if (window.App.state.view === 'community-detail') window.App.navigate('communities'); M3UI.showToast({ title: data?.kind === 'ban' ? 'Topluluktan yasaklandın' : 'Topluluktan çıkarıldın', icon: 'gavel' }); }
    }

    function onSSEMessage(m) {
        if (m && m.channel_id && msgCache.has(m.channel_id)) {
            const arr = msgCache.get(m.channel_id);
            if (!arr.some((x) => x.id === m.id)) { arr.push(m); if (arr.length > 60) arr.shift(); }
        }
        if (window.App.state.view === 'community-detail' && m.channel_id === cState.activeTextChannelId) {
            if (!cState.messages.some((x) => x.id === m.id)) {
                const prev = cState.messages[cState.messages.length - 1] || null;
                cState.messages.push(m);
                const isOwner = Boolean(window.App.state.me && window.App.state.me.username === cState.activeDetail?.community?.owner_username);
                const sc = document.getElementById('commMessagesScroll');
                if (sc) {
                    sc.querySelector('.empty-state')?.remove();
                    sc.insertAdjacentHTML('beforeend', renderMessageRowHtml(m, prev, isOwner));
                    const ins = document.getElementById(`cmsg-${m.id}`); if (ins) window.App.activateAvatarDecorations(ins);
                    sc.scrollTop = sc.scrollHeight;
                }
            }
        } else if (m && m.channel_id) { window.ZaynoraEmbeds?.markChannelUnread?.(m); }
    }

    function onSSEMsgUpdated(data) {
        if (!data?.id) return;
        const target = cState.messages.find((m) => m.id === data.id);
        if (!target) return;
        if (typeof data.content === 'string') target.content = data.content;
        if (typeof data.embeds_json === 'string') target.embeds_json = data.embeds_json;
        if (typeof data.components_json === 'string') target.components_json = data.components_json;
        target.is_edited = data.is_edited !== false;
        if (typeof data.embeds_json === 'string' || typeof data.components_json === 'string') {
            const sc = document.getElementById('commMessagesScroll'), prev = sc ? sc.scrollTop : 0;
            renderStageOnly();
            const sc2 = document.getElementById('commMessagesScroll'); if (sc2) sc2.scrollTop = prev; return;
        }
        if (window.ZaynoraReplyEditV27?.renderTextIntoRow) return window.ZaynoraReplyEditV27.renderTextIntoRow('comm', target);
        const row = document.querySelector(`#cmsg-${data.id} .comm-msg-text`);
        if (row) row.innerHTML = (window.ZaynoraCommExtras ? window.ZaynoraCommExtras.formatMessageTextWithEmojis(target.content, cState.activeDetail?.emojis) : esc(target.content)) + (window.ZaynoraReplyEditV27?.renderEditedTag?.(target) || '');
    }

    function onSSEMsgDeleted(data) {
        if (data?.id) {
            cState.messages = cState.messages.filter((m) => m.id !== data.id);
            const sc = document.getElementById('commMessagesScroll');
            if (sc) {
                const prevScroll = sc.scrollTop;
                const isOwner = Boolean(window.App.state.me && window.App.state.me.username === cState.activeDetail?.community?.owner_username);
                sc.innerHTML = cState.messages.length
                    ? cState.messages.map((m, i) => renderMessageRowHtml(m, i > 0 ? cState.messages[i - 1] : null, isOwner)).join('')
                    : `<div class="empty-state" style="margin:auto;"><span class="ms-icon">forum</span><p>Bu kanalda ilk mesajı sen gönder.</p></div>`;
                window.App.activateAvatarDecorations(sc);
                sc.scrollTop = prevScroll;
            }
        }
    }

    function onScreenStreamsChanged() {
        const el = document.getElementById('commScreenStage');
        if (el) window.ZaynoraVoice.mountScreenStreams(el);
    }

    let _voiceUiTimer = 0;
    function scheduleVoiceSidebarsRefresh() { if (_voiceUiTimer) return; _voiceUiTimer = setTimeout(() => { _voiceUiTimer = 0; refreshLeftRailOnly(); refreshMemberStatuses(); }, 140); }
    function onVoiceStateChanged() {
        if (window.App.state.view !== 'community-detail' || !cState.activeDetail) return;
        scheduleVoiceSidebarsRefresh();
        if (cState.activeMode === 'voice') {
            const activeCh = (cState.activeDetail.channels || []).find((c) => c.id === cState.activeVoiceChannelId);
            if (!window.ZaynoraCommExtras?.patchVoiceStageInPlace?.(cState.activeDetail, activeCh, cState.voiceRosters[cState.activeVoiceChannelId] || [])) renderStageOnly();
        }
    }
    function onVoiceRoster(data) {
        if (!data || !data.channel_id) return;
        cState.voiceRosters[data.channel_id] = data.participants || [];
        if (!(data.participants || []).length) {
            cState.voiceStarted[data.channel_id] = 0;
            window.ZaynoraVoiceVolumes?.clearVoiceStart?.(data.channel_id);
        } else if (typeof data.started_at_ms === 'number' && data.started_at_ms > 0) {
            cState.voiceStarted[data.channel_id] = data.started_at_ms;
            window.ZaynoraVoiceVolumes?.rememberVoiceStart?.(data.channel_id, data.started_at_ms);
        } else {
            cState.voiceStarted[data.channel_id] = window.ZaynoraVoiceVolumes?.rememberVoiceStart?.(data.channel_id, cState.voiceStarted[data.channel_id]) || cState.voiceStarted[data.channel_id] || Date.now();
        }
        window.ZaynoraVoiceBot?.syncWithVoiceRoster?.(data.channel_id, data.participants || []);
        if (window.App.state.view === 'community-detail' && cState.activeDetail?.community?.id === data.community_id) {
            scheduleVoiceSidebarsRefresh();
            if (cState.activeMode === 'voice' && cState.activeVoiceChannelId === data.channel_id) {
                const activeCh = (cState.activeDetail.channels || []).find((c) => c.id === data.channel_id);
                if (!window.ZaynoraCommExtras?.patchVoiceStageInPlace?.(cState.activeDetail, activeCh, data.participants || [])) renderStageOnly();
            }
        }
    }

    async function voiceKickMember(username) {
        const pub = cState.activeDetail?.community?.public_id;
        if (!pub || !username) return;
        try {
            await window.App.api(`/api/communities/${encodeURIComponent(pub)}/voice-kick`, { method: 'POST', body: JSON.stringify({ username }) });
            M3UI.showToast({ title: `@${username} sesli kanaldan atıldı`, icon: 'call_end' });
        } catch (err) { M3UI.showToast({ title: 'İşlem başarısız', body: err.message, icon: 'error' }); }
    }
    let _botPresTimer = 0;
    function handleBotPresence(data) {
        if (!data || !data.username || !cState.activeDetail?.members) return;
        const m = cState.activeDetail.members.find((x) => x.username === data.username);
        if (m) {
            m.status = data.status || 'offline';
            if (data.custom_status !== undefined || data.activity !== undefined) { m.custom_status = data.custom_status ?? data.activity ?? ''; m.media_title = ''; }
            clearTimeout(_botPresTimer);
            _botPresTimer = setTimeout(refreshMemberStatuses, 220);
        }
    }
    async function moderateVoiceMember(username, patch) {
        const pub = cState.activeDetail?.community?.public_id;
        if (!pub || !username) return;
        try {
            await window.App.api(`/api/communities/${encodeURIComponent(pub)}/voice-moderate`, { method: 'POST', body: JSON.stringify({ username, ...(patch || {}) }) });
            M3UI.showToast({ title: 'Ses durumu güncellendi', icon: 'mic_off' });
        } catch (err) { M3UI.showToast({ title: 'İşlem başarısız', body: err.message, icon: 'error' }); }
    }

    window.ZaynoraCommunities = {
        state: cState, refreshCommunities, renderDirectory, openCommunity, renderSpaceDetail, renderStageOnly, refreshLeftRailOnly,
        refreshMemberStatuses, voiceKickMember, moderateVoiceMember, handleBotPresence, toggleMobileDrawer, toggleMembersRail,
        selectTextChannel, selectVoiceChannel, sendMessage, sendSticker: (tok) => sendMessage('', '', tok), attachCurrentTrack, deleteMessage, joinVoiceLounge,
        joinCurrent, leaveCurrent, rotateInvite, kickMember, banMember, unbanMember, deleteCommunity,
        updateCreatePreview, setCreateModalMode, openCreateModal, setNewCommPublic, setNewCommColor,
        submitCreateCommunity, openJoinModal, joinByInviteCode, submitJoinByCode, openCreateChannelModal,
        setNewChannelKind, submitCreateChannel, deleteChannel, onSSEChanged, onSSEDeleted, onSSERemoved,
        onSSEMessage, onSSEMsgDeleted, onSSEMsgUpdated, onScreenStreamsChanged, onVoiceStateChanged, onVoiceRoster
    };
})();
