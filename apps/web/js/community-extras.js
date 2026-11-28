/* ============================================================
   ZAYNORA v12 Community Extras
   - Full-Screen Voice Stage, Boost Modal & Level Tiers
   - Custom Emojis, Chat Emoji Picker, File Attachments & Logs
   - Discovery Application Form & Badge Renderer
   ============================================================ */
window.ZaynoraCommExtras = (() => {
    'use strict';

    const DISCOVER_CATS = ['Müzik & Sohbet', 'Oyun & Topluluk', 'Yazılım & Teknoloji', 'Tasarım & Sanat', 'Eğitim & Odak'];
    const ACTION_LABELS = {
        boost_add: ['bolt', 'Sunucu Takviyesi'],
        boost_revoke: ['undo', 'Takviye Geri Çekildi'],
        emoji_add: ['add_reaction', 'Emoji Eklendi'],
        emoji_delete: ['delete', 'Emoji Silindi'],
        channel_create: ['add_box', 'Kanal Oluşturuldu'],
        channel_delete: ['delete_sweep', 'Kanal Silindi'],
        community_update: ['tune', 'Ayarlar Güncellendi'],
        member_kick: ['person_remove', 'Üye Atıldı'],
        member_ban: ['block', 'Üye Yasaklandı'],
        member_unban: ['verified_user', 'Yasak Kaldırıldı'],
        role_create: ['shield', 'Rol Oluşturuldu'],
        role_delete: ['remove_moderator', 'Rol Silindi'],
        message_delete: ['backspace', 'Mesaj Silindi (Mod)'],
        discover_apply: ['explore', 'Keşfet Başvurusu'],
        discover_approved: ['check_circle', 'Keşfet Onaylandı'],
        discover_rejected: ['cancel', 'Keşfet Reddedildi'],
        nickname_change: ['badge', 'Takma Ad Değiştirildi'],
        voice_moderate: ['mic_off', 'Ses Moderasyonu'],
        voice_move: ['swap_horiz', 'Sesli Kanala Taşındı'],
        voice_kick: ['call_end', 'Sesli Kanaldan Atıldı']
    };

    const esc = (s) => M3UI.escapeHtml(s);
    const eState = {
        pendingAtt: null,
        uploadingAtt: false,
        emojiAdding: false,
        logs: [],
        logsLoadedFor: '',
        discCat: 'Müzik & Sohbet',
        discSaving: false,
        boosting: false,
        myEmojis: [],
        emojiTargetInput: 'commMsgInput'
    };

    async function refreshMyEmojis() {
        if (!window.App?.state?.me) { eState.myEmojis = []; return; }
        try {
            const res = await window.App.api('/api/me/emojis');
            eState.myEmojis = Array.isArray(res) ? res : [];
        } catch (_) {}
    }

    function ensureBadgeTooltip() {
        let tip = document.getElementById('zaynoraBadgeTooltip');
        if (!tip) {
            tip = document.createElement('div');
            tip.id = 'zaynoraBadgeTooltip';
            tip.className = 'zaynora-badge-tooltip';
            document.body.appendChild(tip);
        }
        return tip;
    }

    if (!window._zaynoraBadgeTipBound) {
        window._zaynoraBadgeTipBound = true;
        let ownerTipTimer = 0;
        document.addEventListener('pointerover', (e) => {
            const crown = e.target.closest?.('.comm-owner-crown[data-owner-tip]');
            if (crown) {
                clearTimeout(ownerTipTimer);
                ownerTipTimer = setTimeout(() => {
                    if (!crown.matches(':hover')) return;
                    const tip = ensureBadgeTooltip();
                    tip.innerHTML = `<strong>${esc(crown.getAttribute('data-owner-tip') || 'Topluluk sahibi')}</strong>`;
                    tip.classList.add('is-visible');
                    const r = crown.getBoundingClientRect();
                    const tr = tip.getBoundingClientRect();
                    const left = Math.max(8, Math.min(window.innerWidth - tr.width - 8, r.left + r.width / 2 - tr.width / 2));
                    const top = r.top > tr.height + 14 ? r.top - tr.height - 8 : Math.min(window.innerHeight - tr.height - 8, r.bottom + 8);
                    tip.style.left = `${Math.round(left)}px`;
                    tip.style.top = `${Math.round(top)}px`;
                }, 280);
                return;
            }
            const chip = e.target.closest?.('.zaynora-badge-chip[data-badge-name]');
            if (!chip) return;
            const tip = ensureBadgeTooltip();
            const name = chip.getAttribute('data-badge-name') || '';
            const desc = chip.getAttribute('data-badge-desc') || '';
            tip.innerHTML = `<strong>${esc(name)}</strong>${desc ? `<span>${esc(desc)}</span>` : ''}`;
            tip.classList.add('is-visible');
            const r = chip.getBoundingClientRect();
            const tr = tip.getBoundingClientRect();
            const left = Math.max(8, Math.min(window.innerWidth - tr.width - 8, r.left + r.width / 2 - tr.width / 2));
            const top = r.top > tr.height + 14 ? r.top - tr.height - 8 : Math.min(window.innerHeight - tr.height - 8, r.bottom + 8);
            tip.style.left = `${Math.round(left)}px`;
            tip.style.top = `${Math.round(top)}px`;
        });
        document.addEventListener('pointerout', (e) => {
            const crown = e.target.closest?.('.comm-owner-crown[data-owner-tip]');
            if (crown && !crown.contains(e.relatedTarget)) {
                clearTimeout(ownerTipTimer);
                document.getElementById('zaynoraBadgeTooltip')?.classList.remove('is-visible');
            }
            const chip = e.target.closest?.('.zaynora-badge-chip[data-badge-name]');
            if (chip && !chip.contains(e.relatedTarget)) {
                document.getElementById('zaynoraBadgeTooltip')?.classList.remove('is-visible');
            }
        });
        document.addEventListener('scroll', () => {
            document.getElementById('zaynoraBadgeTooltip')?.classList.remove('is-visible');
        }, true);
        document.addEventListener('pointerdown', (e) => {
            const pop = document.getElementById('commAttachMenuPop');
            if (pop && !pop.contains(e.target) && !e.target.closest?.('[onclick*="toggleAttachMenu"]')) pop.remove();
            const epop = document.getElementById('commEmojiPickerPop');
            if (epop && !epop.contains(e.target) && !e.target.closest?.('[onclick*="toggleEmojiPicker"]')) epop.remove();
            const ipop = document.getElementById('emojiInfoPopover');
            if (ipop && !ipop.contains(e.target) && !e.target.closest?.('.comm-inline-emoji')) ipop.remove();
            const ppop = document.getElementById('voicePingPopover');
            if (ppop && !ppop.contains(e.target) && !e.target.closest?.('.voice-ping-btn')) ppop.remove();
        });
    }

    function renderBadgesHtml(badges, mini = false) {
        if (!Array.isArray(badges) || !badges.length) return '';
        return `<div class="zaynora-badge-row">${badges.map((b) => {
            const noBg = Boolean(b.no_bg || (b.image_url && b.color === 'transparent'));
            return `
            <span class="zaynora-badge-chip ${mini ? 'mini' : ''} ${noBg ? 'is-frameless' : ''}"
                  data-badge-name="${esc(b.name)}"
                  data-badge-desc="${esc(b.description || '')}"
                  style="--badge-col:${esc(b.color || '#7C9BFF')};">
                ${b.image_url
                    ? `<img class="zaynora-badge-img" src="${esc(b.image_url)}" alt="${esc(b.name)}" loading="lazy">`
                    : `<span class="ms-icon">${esc(b.icon || 'verified')}</span>`}
            </span>`;
        }).join('')}</div>`;
    }

    function boostNextTarget(cnt) {
        if (cnt < 2) return 2;
        if (cnt < 7) return 7;
        return 14;
    }

    function buildVoiceStageParts(detail, activeCh, peers) {
        const comm = detail.community;
        const vState = window.ZaynoraVoice.state;
        const joinedHere = vState.activeChannelId === activeCh.id;

        const tilesHtml = peers.length ? peers.map((p) => {
            const uFull = window.App.enrichAvatarUser(p);
            const mem = (detail.members || []).find((m) => m.username === p.username);
            const vName = (mem?.nickname || '').trim() || p.display_name || p.username;
            const spk = window.ZaynoraVoice.isSpeaking(p.username);
            const isLocalMuted = window.ZaynoraVoice?.isPeerLocallyMuted?.(p.username, Boolean(p.is_bot));
            const modCls = (p.server_muted || p.server_deafened) ? 'is-server-mod' : 'is-muted';
            return `
                <div class="voice-user-tile ${spk ? 'is-speaking' : ''}"
                     data-voice-peer="${esc(p.username)}"
                     style="--tile-accent:${esc(uFull.avatar_color || '#5B76E8')};"
                     onclick="App.openProfileModal('${esc(p.username)}')"
                     oncontextmenu="ZaynoraCommunityAdmin.openMemberContextMenu(event, '${esc(p.username)}')">
                    ${window.App.renderAvatar(uFull, 78)}
                    <div class="voice-tile-name">${esc(vName)}${p.is_bot ? ` <span class="bot-badge" style="vertical-align:1px;">BOT</span>` : ''}</div>
                    <div class="voice-tile-badges">
                        ${p.screen_sharing ? `<span class="voice-live-tag">CANLI</span>` : ''}
                        ${isLocalMuted ? `<span class="voice-tile-ico is-local-muted" title="Sadece sende susturuldu"><span class="ms-icon" style="font-size:16px;">volume_off</span></span>` : ''}
                        ${p.deafened || p.server_deafened
                    ? `<span class="voice-tile-ico ${modCls}" title="${p.server_deafened ? 'Sunucuda sağırlaştırıldı' : 'Sağırlaştırıldı'}"><span class="ms-icon" style="font-size:16px;">headset_off</span></span>`
                    : p.muted || p.server_muted
                        ? `<span class="voice-tile-ico ${modCls}" title="${p.server_muted ? 'Sunucuda susturuldu' : 'Mikrofon kapalı'}"><span class="ms-icon" style="font-size:16px;">mic_off</span></span>`
                        : `<span class="voice-tile-ico is-on"><span class="ms-icon" style="font-size:16px;">mic</span></span>`}
                    </div>
                </div>`;
        }).join('') : `
            <div class="empty-state" style="grid-column:1/-1;margin:auto;padding:48px 16px;">
                <span class="ms-icon" style="font-size:44px;">record_voice_over</span>
                <h3>${esc(activeCh.name)} şu an sessiz</h3>
                <p>Alttaki yeşil butona basarak sesli odaya ve ekran paylaşımına hemen katıl.</p>
            </div>`;

        const canSpeak = window.ZaynoraCommRoles?.canSpeakInChannel ? window.ZaynoraCommRoles.canSpeakInChannel(detail, activeCh.id) : true;
        const canShare = window.ZaynoraCommRoles?.canScreenShareInChannel ? window.ZaynoraCommRoles.canScreenShareInChannel(detail, activeCh.id) : true;
        const canConnect = window.ZaynoraCommRoles?.canConnectInChannel ? window.ZaynoraCommRoles.canConnectInChannel(detail, activeCh.id) : true;
        const isHardMuted = Boolean(!canSpeak || vState.userMuted || vState.serverMuted);
        const shareDisabled = !canShare && !vState.screenSharing;
        const dockHtml = joinedHere ? `
            <button type="button" class="voice-dock-btn ${isHardMuted ? 'is-warn' : ''} ${!canSpeak ? 'is-perm-locked' : ''}" ${!canSpeak ? 'disabled aria-disabled="true" title="Bu kanalda konuşma iznin yok"' : 'onclick="ZaynoraVoice.toggleMute()"'}>
                <span class="ms-icon">${isHardMuted ? 'mic_off' : 'mic'}</span>
                <span>${!canSpeak ? 'Konuşma Kapalı' : (isHardMuted ? 'Mikrofonu Aç' : 'Sustur')}</span>
            </button>
            <button type="button" class="voice-dock-btn ${vState.deafened ? 'is-warn' : ''}" onclick="ZaynoraVoice.toggleDeafen()">
                <span class="ms-icon">${vState.deafened ? 'headset_off' : 'headset_mic'}</span>
                <span>${vState.deafened ? 'Sesi Aç' : 'Sağırlaştır'}</span>
            </button>
            <button type="button" class="voice-dock-btn ${vState.screenSharing ? 'is-active' : ''} ${shareDisabled ? 'is-perm-locked' : ''}" ${shareDisabled ? 'disabled aria-disabled="true" title="Bu kanalda ekran paylaşma iznin yok"' : 'onclick="ZaynoraVoice.toggleScreenShare()"'}>
                <span class="ms-icon">${vState.screenSharing ? 'stop_screen_share' : 'screen_share'}</span>
                <span>${vState.screenSharing ? 'Paylaşımı Durdur' : 'Ekran Paylaş'}</span>
            </button>
            <button type="button" class="voice-dock-btn is-leave" onclick="ZaynoraVoice.leave()">
                <span class="ms-icon">call_end</span>
                <span>Kanaldan Çık</span>
            </button>` : `
            <button type="button" class="voice-dock-btn is-join ${!canConnect ? 'is-perm-locked' : ''}" ${!canConnect ? 'disabled aria-disabled="true"' : `onclick="ZaynoraCommunities.joinVoiceLounge(${activeCh.id})"`}>
                <span class="ms-icon">${canConnect ? 'call' : 'lock'}</span>
                <span>${!canConnect ? 'Bağlanma İzni Yok' : (comm.is_member ? 'Sesli Salona Katıl' : 'Topluluğa Katıl ve Sese Gir')}</span>
            </button>`;

        return { joinedHere, tilesHtml, dockHtml };
    }

    function renderVoiceStageHtml(detail, activeCh, peers, headerHtml) {
        const { joinedHere, tilesHtml, dockHtml } = buildVoiceStageParts(detail, activeCh, peers);
        return `
            ${headerHtml}
            <div class="comm-voice-stage" data-voice-ch-id="${activeCh.id}">
                <div class="voice-stage-wrap">
                    <div class="voice-stage-body">
                        <div class="voice-stage-meta">
                            <span class="voice-stage-pill ${joinedHere ? 'is-live' : ''}">
                                <span class="ms-icon" style="font-size:16px;">graphic_eq</span>
                                <span>${esc(activeCh.name)} · ${peers.length} katılımcı</span>
                            </span>
                        </div>
                        <div class="comm-screen-stage hidden" id="commScreenStage"></div>
                        <div class="voice-stage-grid">${tilesHtml}</div>
                    </div>
                    <div class="voice-control-dock">${dockHtml}</div>
                </div>
            </div>`;
    }

    function patchVoiceStageInPlace(detail, activeCh, peers) {
        const stageEl = document.querySelector(`#commStagePanel .comm-voice-stage[data-voice-ch-id="${activeCh?.id || 0}"]`);
        if (!stageEl || !detail || !activeCh) return false;
        const { joinedHere, tilesHtml, dockHtml } = buildVoiceStageParts(detail, activeCh, peers || []);
        const pill = stageEl.querySelector('.voice-stage-pill');
        if (pill) {
            pill.classList.toggle('is-live', joinedHere);
            const sp = pill.querySelector('span:last-child');
            if (sp) sp.textContent = `${activeCh.name} · ${(peers || []).length} katılımcı`;
        }
        const grid = stageEl.querySelector('.voice-stage-grid');
        if (grid) {
            grid.innerHTML = tilesHtml;
            window.App?.activateAvatarDecorations?.(grid);
        }
        const dock = stageEl.querySelector('.voice-control-dock');
        if (dock) dock.innerHTML = dockHtml;
        return true;
    }

    function openVoicePingPopover(anchorEl) {
        if (window.ZaynoraVoiceVolumes?.openLiveVoicePingPopover) {
            window.ZaynoraVoiceVolumes.openLiveVoicePingPopover(anchorEl);
        }
    }

    function formatMessageTextWithEmojis(rawText, localEmojis, currentCommID = 0) {
        const html = window.ZaynoraRichChat?.formatRichText
            ? window.ZaynoraRichChat.formatRichText(rawText, localEmojis, currentCommID)
            : esc(String(rawText || ''));
        return window.ZaynoraStickersV37 ? window.ZaynoraStickersV37.formatStickersHtml(html) : html;
    }

    function showEmojiInfoPopover(imgEl, name, src, commID) {
        showEmojiInfo(null, imgEl, name, src, commID);
    }

    function showEmojiInfo(ev, imgEl, explicitName = '', explicitSrc = '', explicitCommID = 0) {
        document.getElementById('emojiInfoPopover')?.remove();
        if (!imgEl) return;
        const altRaw = (imgEl.getAttribute('alt') || imgEl.getAttribute('title') || '').replace(/^:+|:+$/g, '');
        const name = (explicitName || imgEl.getAttribute('data-emoji-name') || altRaw || '').trim();
        let comm = imgEl.getAttribute('data-emoji-comm') || '';
        let isSame = imgEl.getAttribute('data-emoji-same') === '1';
        if (!comm && name) {
            const match = (eState.myEmojis || []).find((x) => (x.name || '').toLowerCase() === name.toLowerCase());
            if (match) {
                comm = match.community_name || '';
                if (explicitCommID && Number(match.community_id) === Number(explicitCommID)) isSame = true;
            }
        }
        const src = explicitSrc || imgEl.getAttribute('src') || '';
        const pop = document.createElement('div');
        pop.id = 'emojiInfoPopover';
        pop.className = 'emoji-info-popover';
        pop.innerHTML = `
            <img src="${esc(src)}" alt=":${esc(name)}:">
            <div class="eip-copy">
                <strong class="mono">:${esc(name || 'emoji')}:</strong>
                ${!isSame && comm ? `<span>Sunucu: <strong>${esc(comm)}</strong></span>` : (comm ? `<span>${esc(comm)} sunucu emojisi</span>` : '<span>Özel Sunucu Emojisi</span>')}
            </div>`;
        document.body.appendChild(pop);
        const r = imgEl.getBoundingClientRect();
        const pr = pop.getBoundingClientRect();
        const left = Math.max(10, Math.min(window.innerWidth - pr.width - 10, r.left + r.width / 2 - pr.width / 2));
        const top = r.top > pr.height + 12 ? r.top - pr.height - 8 : Math.min(window.innerHeight - pr.height - 10, r.bottom + 8);
        pop.style.left = `${Math.round(left)}px`;
        pop.style.top = `${Math.round(top)}px`;
    }

    function fmtSize(bytes) {
        const b = Number(bytes || 0);
        if (b < 1024) return `${b} B`;
        if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
        return `${(b / (1024 * 1024)).toFixed(2)} MB`;
    }

    function attachmentMeta(name, url) {
        const src = String(name || url || '').split('?')[0];
        const m = /\.([a-z0-9]{1,6})$/i.exec(src);
        const ext = (m ? m[1] : 'DOSYA').toUpperCase();
        if (ext === 'PDF') return { ext, icon: 'picture_as_pdf', col: '#ef4444' };
        if (/^(ZIP|RAR|7Z|TAR|GZ)$/.test(ext)) return { ext, icon: 'folder_zip', col: '#f59e0b' };
        if (/^(MP3|WAV|OGG|FLAC|M4A|AAC)$/.test(ext)) return { ext, icon: 'audio_file', col: '#a855f7' };
        if (/^(MP4|WEBM|MOV|MKV|AVI)$/.test(ext)) return { ext, icon: 'movie', col: '#ec4899' };
        if (/^(JS|TS|GO|PY|JSON|HTML|CSS|SQL|SH|CPP|JAVA|PHP|YML|YAML)$/.test(ext)) return { ext, icon: 'code', col: '#06b6d4' };
        if (/^(DOC|DOCX|XLS|XLSX|PPT|PPTX|TXT|MD|CSV)$/.test(ext)) return { ext, icon: 'description', col: '#3b82f6' };
        return { ext, icon: 'insert_drive_file', col: '#7c9bff' };
    }

    function renderAttachmentHtml(m) {
        if (!m.attachment_url) return '';
        const name = m.attachment_name || 'Dosya Eki';
        const isImg = /\.(png|jpe?g|webp|gif)$/i.test(m.attachment_url) || (m.attachment_type || '').startsWith('image/');
        if (isImg) {
            return `
                <div class="comm-attachment-img-wrap" data-safe-file="${esc(m.attachment_url)}" data-safe-name="${esc(name)}" data-safe-kind="image" title="Tam boyutta açmak için tıkla">
                    <img src="${esc(m.attachment_url)}" alt="${esc(name)}" class="comm-attachment-img" loading="lazy">
                </div>`;
        }
        const meta = attachmentMeta(name, m.attachment_url);
        const sizeLabel = m.attachment_size ? fmtSize(m.attachment_size) : 'Dosya';
        return `
            <a href="${esc(m.attachment_url)}" class="comm-attachment-card" data-safe-file="${esc(m.attachment_url)}" data-safe-name="${esc(name)}" data-safe-kind="file" style="--att-col:${meta.col};">
                <div class="att-icon-box">
                    <span class="ms-icon">${meta.icon}</span>
                    <span class="att-ext-pill">${esc(meta.ext)}</span>
                </div>
                <div class="att-meta">
                    <div class="att-name" title="${esc(name)}">${esc(name)}</div>
                    <div class="att-sub">${esc(meta.ext)} · ${esc(sizeLabel)}</div>
                </div>
                <span class="att-dl-btn" title="İndir"><span class="ms-icon">download</span></span>
            </a>`;
    }

    function renderSystemMessageHtml(m, canDel = false) {
        return `
            <div class="comm-system-msg" id="cmsg-${m.id}" oncontextmenu="ZaynoraCommunityAdmin.openMessageContextMenu(event, ${m.id})">
                <span class="ms-icon" style="color:var(--md-primary);font-size:18px;">campaign</span>
                <span style="flex:1;">${esc(m.content)}</span>
                <span style="font-size:11px;color:var(--md-on-surface-variant);">${esc(m.created_at)}</span>
                ${canDel ? `<button type="button" class="m3-icon-btn xs sys-del-btn" title="Sistem Mesajını Sil" onclick="ZaynoraCommunities.deleteMessage(${m.id})"><span class="ms-icon" style="font-size:15px;">delete</span></button>` : ''}
            </div>`;
    }

    function closeEmojiPicker() { document.getElementById('commEmojiPickerPop')?.remove(); }

    function buildEmojiGridHtml(all, groups, stdGroups) {
        const q = (eState.emojiSearch || '').trim().toLowerCase();
        const cat = eState.emojiCat || 'all';
        const isStdOnly = eState.emojiSelectedSrv === 'std';
        const isAll = eState.emojiSelectedSrv === 'all';
        const rawCustom = isAll ? all : (isStdOnly ? [] : (groups.get(Number(eState.emojiSelectedSrv))?.items || []));
        const customList = rawCustom.filter((em) => !q || (em.name || '').toLowerCase().includes(q) || (em.community_name || '').toLowerCase().includes(q));
        const showCustom = (cat === 'all' || cat === 'custom') && !isStdOnly;
        const showStd = (isAll || isStdOnly) && cat !== 'custom';

        const customHtml = (showCustom && customList.length) ? `
            ${(isAll || q) ? `<div class="ep2-cat-title">Sunucu Emojileri (${customList.length})</div>` : ''}
            ${customList.map((em) => `
                <button type="button" class="emoji-tile" title=":${esc(em.name)}:"
                        onmouseenter="ZaynoraCommExtras.previewEmojiHover(':${esc(em.name)}:', '', '${esc(em.image_url)}')"
                        onclick="ZaynoraCommExtras.insertEmoji('${esc(em.name)}')">
                    <img src="${esc(em.image_url)}" alt=":${esc(em.name)}:">
                </button>`).join('')}` : '';

        const stdHtml = showStd ? stdGroups
            .filter((sg) => cat === 'all' || sg.id === cat)
            .map((sg) => {
                const items = sg.items.filter(([code, ch]) => !q || code.includes(q) || ch.includes(q) || sg.label.toLowerCase().includes(q));
                if (!items.length) return '';
                return `<div class="ep2-cat-title">${esc(sg.label)} (${items.length})</div>` + items.map(([code, ch]) => `
                    <button type="button" class="ep2-std-btn" title=":${esc(code)}:"
                            onmouseenter="ZaynoraCommExtras.previewEmojiHover(':${esc(code)}:', '${ch}')"
                            onclick="ZaynoraCommExtras.insertEmoji('${esc(code)}')">${ch}</button>`).join('');
            }).join('') : '';

        if (!customHtml && !stdHtml) {
            return `<p style="grid-column:1/-1;margin:18px 6px;font-size:12.5px;text-align:center;color:var(--md-on-surface-variant);">${q ? `"${esc(q)}" ile eşleşen emoji bulunamadı.` : 'Bu kategoride henüz emoji yok.'}</p>`;
        }
        return customHtml + stdHtml;
    }

    function getEmojiPickerData() {
        const all = [];
        const seen = new Set();
        const local = window.ZaynoraCommunities?.state?.activeDetail?.emojis || [];
        const localComm = window.ZaynoraCommunities?.state?.activeDetail?.community;
        local.forEach((em) => {
            if (!seen.has(em.name)) { seen.add(em.name); all.push({ ...em, community_id: localComm?.id || 0, community_name: localComm?.name || 'Sunucu', community_public_id: localComm?.public_id || '' }); }
        });
        (eState.myEmojis || []).forEach((em) => {
            if (!seen.has(em.name)) { seen.add(em.name); all.push(em); }
        });
        const groups = new Map();
        const mineMap = new Map((window.ZaynoraCommunities?.state?.mine || []).map((c) => [c.id, c]));
        all.forEach((em) => {
            const cid = em.community_id || 0;
            if (!groups.has(cid)) {
                const mc = mineMap.get(cid);
                groups.set(cid, { id: cid, name: em.community_name || mc?.name || 'Sunucu', icon_url: mc?.icon_url || '', icon_color: mc?.icon_color || '#5B76E8', items: [] });
            }
            groups.get(cid).items.push(em);
        });
        const stdGroups = window.ZaynoraRichChat?.STANDARD_GROUPS || [];
        const stdCount = window.ZaynoraRichChat?.ALL_STANDARD_EMOJIS?.length || 0;
        return { all, groups, gArr: Array.from(groups.values()), stdGroups, stdCount };
    }

    function renderEmojiPickerContent(pop) {
        const { all, groups, gArr, stdGroups, stdCount } = getEmojiPickerData();
        if (eState.emojiSelectedSrv === undefined) eState.emojiSelectedSrv = 'all';
        if (!eState.emojiCat) eState.emojiCat = 'all';
        const isStdOnly = eState.emojiSelectedSrv === 'std';
        const isAll = eState.emojiSelectedSrv === 'all';
        const customList = isAll ? all : (isStdOnly ? [] : (groups.get(Number(eState.emojiSelectedSrv))?.items || []));
        const totalDisplay = isAll ? (all.length + stdCount) : (isStdOnly ? stdCount : customList.length);
        const activeTitle = isAll
            ? `Tüm Emojiler (${totalDisplay})`
            : isStdOnly
                ? `Standart Emojiler (${stdCount})`
                : `${groups.get(Number(eState.emojiSelectedSrv))?.name || 'Sunucu'} (${customList.length})`;

        const showCatBar = isAll || isStdOnly;
        const catTabsHtml = showCatBar ? `
            <div class="ep-cat-tabs">
                <button type="button" class="ep-cat-tab ${eState.emojiCat === 'all' ? 'active' : ''}" onclick="ZaynoraCommExtras.selectEmojiCat('all')"><span class="ms-icon">apps</span><span>Tümü</span></button>
                ${isAll && all.length ? `<button type="button" class="ep-cat-tab ${eState.emojiCat === 'custom' ? 'active' : ''}" onclick="ZaynoraCommExtras.selectEmojiCat('custom')"><span class="ms-icon">auto_awesome</span><span>Sunucu</span></button>` : ''}
                ${stdGroups.map((sg) => `<button type="button" class="ep-cat-tab ${eState.emojiCat === sg.id ? 'active' : ''}" onclick="ZaynoraCommExtras.selectEmojiCat('${esc(sg.id)}')"><span class="ms-icon">${esc(sg.icon || 'mood')}</span><span>${esc(sg.label)}</span></button>`).join('')}
            </div>` : '';

        pop.innerHTML = `
            <div class="ep-server-rail">
                <button type="button" class="ep-srv-btn ${isAll ? 'active' : ''}" title="Tüm Emojiler" onclick="ZaynoraCommExtras.selectEmojiServer('all')"><span class="ms-icon" style="font-size:18px;">apps</span></button>
                <button type="button" class="ep-srv-btn ${isStdOnly ? 'active' : ''}" title="Standart Emojiler" onclick="ZaynoraCommExtras.selectEmojiServer('std')"><span class="ms-icon" style="font-size:18px;">mood</span></button>
                ${gArr.map((g) => `
                    <button type="button" class="ep-srv-btn ${String(eState.emojiSelectedSrv) === String(g.id) ? 'active' : ''}" title="${esc(g.name)}" style="background:${esc(g.icon_color)};" onclick="ZaynoraCommExtras.selectEmojiServer('${g.id}')">
                        ${g.icon_url ? `<img src="${esc(g.icon_url)}" alt="">` : esc((g.name || 'S')[0].toUpperCase())}
                    </button>`).join('')}
            </div>
            <div class="ep-right-pane">
                <div class="ep-right-head">
                    <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(activeTitle)}</span>
                    <button type="button" class="m3-icon-btn xs" onclick="ZaynoraCommExtras.closeEmojiPicker()"><span class="ms-icon">close</span></button>
                </div>
                <div class="ep-search-wrap">
                    <span class="ms-icon">search</span>
                    <input type="text" id="epSearchInput" class="ep-search-input" placeholder="Emoji ara (ör: fire, kalp, bayrak)..." value="${esc(eState.emojiSearch || '')}" oninput="ZaynoraCommExtras.setEmojiSearch(this.value)">
                </div>
                ${catTabsHtml}
                <div class="ep-right-scroll">
                    <div class="emoji-picker-grid" id="epGridHost">${buildEmojiGridHtml(all, groups, stdGroups)}</div>
                </div>
                <div class="ep2-preview-foot" id="ep2PreviewFoot">
                    <span class="ms-icon" style="font-size:18px;color:var(--md-on-surface-variant);">mood</span>
                    <span class="mono" style="color:var(--md-on-surface-variant);">:emoji_adi:</span>
                </div>
            </div>`;
    }

    function setEmojiSearch(q) {
        eState.emojiSearch = q || '';
        const host = document.getElementById('epGridHost');
        if (!host) return;
        const { all, groups, stdGroups } = getEmojiPickerData();
        host.innerHTML = buildEmojiGridHtml(all, groups, stdGroups);
    }

    function selectEmojiCat(catId) {
        eState.emojiCat = catId || 'all';
        const pop = document.getElementById('commEmojiPickerPop');
        if (pop) renderEmojiPickerContent(pop);
    }

    function previewEmojiHover(code, ch, imgUrl = '') {
        const foot = document.getElementById('ep2PreviewFoot');
        if (!foot) return;
        foot.innerHTML = `${imgUrl ? `<img src="${esc(imgUrl)}" style="width:22px;height:22px;object-fit:contain;">` : `<span style="font-size:20px;line-height:1;">${ch}</span>`}<span class="mono">${esc(code)}</span>`;
    }

    function selectEmojiServer(srvId) {
        eState.emojiSelectedSrv = srvId;
        eState.emojiCat = 'all';
        const pop = document.getElementById('commEmojiPickerPop');
        if (pop) renderEmojiPickerContent(pop);
    }

    function toggleEmojiPicker(anchorBtn, targetInputId = 'commMsgInput') {
        const existing = document.getElementById('commEmojiPickerPop');
        if (existing) { existing.remove(); return; }
        eState.emojiTargetInput = targetInputId || 'commMsgInput';
        eState.emojiSelectedSrv = 'all';
        eState.emojiCat = 'all';
        eState.emojiSearch = '';
        const pop = document.createElement('div');
        pop.id = 'commEmojiPickerPop';
        pop.className = 'emoji-picker-popover is-two-pane';
        const rect = anchorBtn.getBoundingClientRect();
        pop.style.left = `${Math.max(12, Math.min(rect.left, window.innerWidth - 442))}px`;
        pop.style.bottom = `${Math.max(12, window.innerHeight - rect.top + 8)}px`;
        renderEmojiPickerContent(pop);
        document.body.appendChild(pop);
        setTimeout(() => document.getElementById('epSearchInput')?.focus(), 20);
    }

    function insertEmoji(name) {
        const inp = document.getElementById(eState.emojiTargetInput || 'commMsgInput') || document.getElementById('commMsgInput');
        if (inp) {
            if (window.ZaynoraEmojiAC?.insertShortcodeAtCaret?.(inp, name)) {
                closeEmojiPicker();
                return;
            }
            inp.value = (inp.value ? inp.value.trimEnd() + ' ' : '') + `:${name}: `;
            autoGrowInput(inp);
            inp.focus();
        }
        closeEmojiPicker();
    }

    function closeAttachMenu() { document.getElementById('commAttachMenuPop')?.remove(); }

    function toggleAttachMenu(anchorBtn, canUpload, maxMB) {
        const existing = document.getElementById('commAttachMenuPop');
        if (existing) { existing.remove(); return; }
        closeEmojiPicker();
        const pop = document.createElement('div');
        pop.id = 'commAttachMenuPop';
        pop.className = 'comm-attach-popover';
        const r = anchorBtn.getBoundingClientRect();
        pop.style.left = `${Math.max(12, Math.min(r.left, window.innerWidth - 230))}px`;
        pop.style.bottom = `${Math.max(12, window.innerHeight - r.top + 8)}px`;
        pop.innerHTML = `${canUpload ? `<button type="button" class="comm-attach-item" onclick="ZaynoraCommExtras.triggerFileAttach()"><span class="ms-icon" style="color:var(--md-primary);">upload_file</span><span>Dosya Yükle (Maks ${Number(maxMB) || 5} MB)</span></button>` : ''}<button type="button" class="comm-attach-item" onclick="ZaynoraCommExtras.closeAttachMenu();ZaynoraCommunities.attachCurrentTrack()"><span class="ms-icon" style="color:#c084fc;">music_note</span><span>Çaldığım Parçayı Paylaş</span></button><button type="button" class="comm-attach-item" onclick="ZaynoraCommExtras.openGifFromMenu()"><span class="ms-icon" style="color:#22c55e;">gif_box</span><span>GIF Gönder</span></button>`;
        document.body.appendChild(pop);
    }
    function triggerFileAttach() { closeAttachMenu(); document.getElementById('commAttachFileInp')?.click(); }
    function openGifFromMenu() { closeAttachMenu(); const btn = document.getElementById('commPlusBtn') || document.getElementById('commMsgInput'); if (btn) window.App.toggleGifPicker('community', btn); }
    function autoGrowInput(el) { if (!el) return; el.style.height = 'auto'; el.style.height = `${Math.min(136, Math.max(24, el.scrollHeight))}px`; }
    function handleComposerKeydown(ev, sendFn) {
        if (ev.key === 'Enter' && !ev.shiftKey) {
            const mPop = document.getElementById('mentionAutocompletePop'), sPop = document.getElementById('slashAutocompletePop');
            if ((mPop && !mPop.classList.contains('hidden')) || (sPop && !sPop.classList.contains('hidden'))) return;
            ev.preventDefault(); sendFn?.();
        }
    }
    function renderChatComposerHtml(comm, activeCh, canUpload, upBusy) {
        const maxMB = comm?.upload_limit_mb || 5;
        return `<div class="comm-composer-wrap"><div class="comm-composer-pill"><button type="button" id="commPlusBtn" class="m3-icon-btn sm" onclick="ZaynoraCommExtras.toggleAttachMenu(this, ${Boolean(canUpload)}, ${maxMB})" title="Dosya, Parça veya GIF Ekle"><span class="ms-icon">${upBusy ? 'hourglass_top' : 'add_circle'}</span></button>${canUpload ? `<input type="file" id="commAttachFileInp" multiple hidden onchange="ZaynoraCommExtras.pickAndUploadFile(this)">` : ''}<textarea rows="1" id="commMsgInput" class="comm-composer-input" placeholder="# ${esc(activeCh?.name || 'kanal')} kanalına mesaj yaz..." oninput="ZaynoraCommExtras.autoGrowInput(this)" onkeydown="ZaynoraCommExtras.handleComposerKeydown(event, () => ZaynoraCommunities.sendMessage())"></textarea><button type="button" class="m3-icon-btn sm" title="Çıkartmalar (Premium)" onclick="ZaynoraStickersV37.toggleStickerPicker(this, 'comm')"><span class="ms-icon">sticky_note_2</span></button><button type="button" class="m3-icon-btn sm" title="Sunucu Emojileri" onclick="ZaynoraCommExtras.toggleEmojiPicker(this)"><span class="ms-icon">mood</span></button><button type="button" class="comm-send-ico-btn" title="Gönder" onclick="ZaynoraCommunities.sendMessage()"><span class="ms-icon">send</span></button></div></div>`;
    }

    async function pickAndUploadFile(input) {
        const files = Array.from(input?.files || []);
        if (files.length > 1 && window.ZaynoraEmbedsV23?.addFiles) {
            window.ZaynoraEmbedsV23.addFiles('comm', files);
            input.value = '';
            return;
        }
        const file = files[0];
        const detail = window.ZaynoraCommunities?.state?.activeDetail;
        const chId = window.ZaynoraCommunities?.state?.activeTextChannelId || 0;
        if (!file || !detail) return;
        eState.uploadingAtt = true;
        window.ZaynoraCommunities?.renderStageOnly?.();
        try {
            const fd = new FormData();
            fd.append('file', file);
            const tok = localStorage.getItem('zaynora_token') || '';
            const res = await fetch(`/api/communities/${encodeURIComponent(detail.community.public_id)}/upload?channel_id=${chId}`, {
                method: 'POST',
                headers: tok ? { Authorization: `Bearer ${tok}` } : {},
                body: fd
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || 'Dosya yüklenemedi.');
            eState.pendingAtt = data;
        } catch (err) {
            M3UI.showToast({ title: 'Yükleme Hatası', body: err.message, icon: 'error' });
        } finally {
            eState.uploadingAtt = false;
            window.ZaynoraCommunities?.renderStageOnly?.();
        }
    }

    function consumePendingAttachment() {
        const att = eState.pendingAtt;
        eState.pendingAtt = null;
        return att;
    }

    function clearPendingAttachment() {
        eState.pendingAtt = null;
        window.ZaynoraCommunities?.renderStageOnly?.();
    }

    function adjustBoostQty(delta) {
        const cur = Math.max(1, Math.min(14, (Number(eState.boostQty) || 1) + Number(delta || 0)));
        setBoostQty(cur);
    }

    function setBoostQty(val) {
        const q = Math.max(1, Math.min(14, parseInt(val, 10) || 1));
        eState.boostQty = q;
        const inp = document.getElementById('boostQtyInput');
        if (inp && Number(inp.value) !== q) inp.value = String(q);
        const isDemo = Boolean(window.App?.state?.isAdminDemo || window.ZaynoraUserBoosts?.state?.data?.is_admin_demo);
        const unit = Number(window.ZaynoraUserBoosts?.state?.data?.price_tl || 29.99);
        const btnLbl = document.getElementById('boostBuyCtaLabel');
        if (btnLbl) btnLbl.textContent = isDemo
            ? `Bu sunucuya ${q} takviye yap (Admin Demo · 0 TL)`
            : `Bu sunucuya ${q} takviye yap (${(q * unit).toFixed(2).replace('.', ',')} TL)`;
    }

    async function openBoostModal() {
        const detail = window.ZaynoraCommunities?.state?.activeDetail;
        const dlg = document.getElementById('commBoostDialog');
        if (!detail || !dlg) return;
        await window.ZaynoraUserBoosts?.loadData?.(true);
        const bData = window.ZaynoraUserBoosts?.state?.data || {};
        const idleCnt = bData.idle_count || 0;
        const unitTL = Number(bData.price_tl || 29.99);
        const isDemo = Boolean(bData.is_admin_demo || window.App?.state?.isAdminDemo);
        const c = detail.community;
        const cnt = c.boost_count || 0;
        const qty = Math.max(1, Math.min(14, Number(eState.boostQty) || 1));
        eState.boostQty = qty;

        const iconHtml = c.icon_url
            ? `<img src="${esc(c.icon_url)}" style="width:100%;height:100%;object-fit:cover;">`
            : esc((c.name || 'S')[0].toUpperCase());
        const t1Pct = Math.min(100, Math.round((cnt / 2) * 100));
        const t2Pct = cnt <= 2 ? 0 : Math.min(100, Math.round(((cnt - 2) / 5) * 100));
        const t3Pct = cnt <= 7 ? 0 : Math.min(100, Math.round(((cnt - 7) / 7) * 100));
        const boltSvg = `<svg width="92" height="124" viewBox="0 0 92 124" fill="none"><defs><linearGradient id="bgBolt" x1="0" y1="0" x2="92" y2="124"><stop offset="0%" stop-color="#f472b6"/><stop offset="50%" stop-color="#a855f7"/><stop offset="100%" stop-color="#4f46e5"/></linearGradient></defs><path d="M54 4L8 68H44L34 120L84 54H48L54 4Z" fill="url(#bgBolt)" stroke="rgba(255,255,255,.45)" stroke-width="2.5" stroke-linejoin="round"/></svg>`;
        const priceLabel = isDemo ? 'Admin Demo · 0 TL' : `${(qty * unitTL).toFixed(2).replace('.', ',')} TL`;

        dlg.innerHTML = `
            <div class="boost-hero-shell">
                <div class="boost-hero-glow-bolt left" aria-hidden="true">${boltSvg}</div>
                <div class="boost-hero-glow-bolt right" aria-hidden="true">${boltSvg}</div>
                <button class="m3-icon-btn boost-hero-close" onclick="M3UI.closeModal('commBoostModal')"><span class="ms-icon">close</span></button>
                <div class="boost-hero-top">
                    <div class="boost-hero-server-pill">
                        <div class="comm-emblem" style="width:42px;height:42px;border-radius:13px;background:${esc(c.icon_color || '#7C9BFF')};overflow:hidden;">${iconHtml}</div>
                        <strong style="font-size:15px;">${esc(c.name)}</strong>
                    </div>
                    <div class="boost-hero-stats">
                        <span class="boost-stat-chip"><span class="ms-icon">bolt</span>Seviye ${c.boost_level || 0} · ${cnt} takviye</span>
                    </div>
                    <h2 class="boost-hero-title">BU SUNUCUYA TAKVİYE VER, HERKES İÇİN AVANTAJLARI AÇ</h2>
                    <div class="boost-hero-cta">
                        <div class="boost-qty-bar" title="Takviye Adedi (1 - 14)">
                            <button type="button" class="boost-qty-btn" onclick="ZaynoraCommExtras.adjustBoostQty(-1)"><span class="ms-icon" style="font-size:18px;">remove</span></button>
                            <input type="number" id="boostQtyInput" class="boost-qty-input" min="1" max="14" value="${qty}" oninput="ZaynoraCommExtras.setBoostQty(this.value)">
                            <button type="button" class="boost-qty-btn" onclick="ZaynoraCommExtras.adjustBoostQty(1)"><span class="ms-icon" style="font-size:18px;">add</span></button>
                        </div>
                        <button type="button" class="boost-cta-white" ${eState.boosting ? 'disabled' : ''} onclick="ZaynoraCommExtras.submitBoost('buy')">
                            <span class="ms-icon" style="font-size:19px;color:#a855f7;">bolt</span>
                            <span id="boostBuyCtaLabel">${eState.boosting ? 'Takviye Ediliyor...' : `Bu sunucuya ${qty} takviye yap (${priceLabel})`}</span>
                        </button>
                        ${idleCnt > 0 ? `<button type="button" class="m3-btn m3-btn-tonal small" ${eState.boosting ? 'disabled' : ''} onclick="ZaynoraCommExtras.submitBoost('idle')"><span class="ms-icon">inventory_2</span><span>Envanterden Aktar (${idleCnt} boşta)</span></button>` : ''}
                    </div>
                </div>

                <div class="boost-tiers-grid">
                    <div class="boost-tier-card ${c.boost_level >= 1 ? 'is-unlocked' : ''}">
                        <div class="btc-bar-track"><div class="btc-bar-fill" style="width:${t1Pct}%"></div></div>
                        <div class="btc-head"><strong>Seviye 1</strong><span class="btc-pill"><span class="ms-icon">bolt</span>2 takviye</span></div>
                        <ul class="btc-perks">
                            <li><span class="ms-icon">wallpaper</span>Sunucu Bannerı &amp; Arka Planı</li>
                            <li><span class="ms-icon">mood</span>30 Özel Sunucu Emojisi</li>
                            <li><span class="ms-icon">sticky_note_2</span>25 Özel Sunucu Çıkartması</li>
                            <li><span class="ms-icon">upload_file</span>15 MB Dosya Yükleme Limiti</li>
                            <li><span class="ms-icon">graphic_eq</span>128 kbps Yüksek Ses Kalitesi</li>
                        </ul>
                    </div>
                    <div class="boost-tier-card ${c.boost_level >= 2 ? 'is-unlocked' : ''}">
                        <div class="btc-bar-track"><div class="btc-bar-fill" style="width:${t2Pct}%"></div></div>
                        <div class="btc-head"><strong>Seviye 2</strong><span class="btc-pill"><span class="ms-icon">bolt</span>7 takviye</span></div>
                        <ul class="btc-perks">
                            <li><span class="ms-icon">gif_box</span>Hareketli GIF Sunucu Logosu</li>
                            <li><span class="ms-icon">mood</span>60 Özel Sunucu Emojisi</li>
                            <li><span class="ms-icon">sticky_note_2</span>50 Özel Sunucu Çıkartması</li>
                            <li><span class="ms-icon">upload_file</span>25 MB Dosya Yükleme Limiti</li>
                            <li><span class="ms-icon">screen_share</span>1080p / 60 FPS Ekran Yayını</li>
                        </ul>
                    </div>
                    <div class="boost-tier-card ${c.boost_level >= 3 ? 'is-unlocked' : ''}">
                        <div class="btc-bar-track"><div class="btc-bar-fill" style="width:${t3Pct}%"></div></div>
                        <div class="btc-head"><strong>Seviye 3</strong><span class="btc-pill"><span class="ms-icon">bolt</span>14 takviye</span></div>
                        <ul class="btc-perks">
                            <li><span class="ms-icon">loyalty</span>Özel Sunucu Etiketi (GUILD TAG!)</li>
                            <li><span class="ms-icon">link</span>Özel Davet Bağlantısı (Vanity URL)</li>
                            <li><span class="ms-icon">mood</span>100 Özel Sunucu Emojisi</li>
                            <li><span class="ms-icon">sticky_note_2</span>100 Özel Sunucu Çıkartması</li>
                            <li><span class="ms-icon">upload_file</span>50 MB Dosya Yükleme Limiti</li>
                        </ul>
                    </div>
                </div>
            </div>`;
        M3UI.openModal('commBoostModal');
    }

    async function submitBoost(mode = 'buy') {
        const detail = window.ZaynoraCommunities?.state?.activeDetail;
        if (!detail || eState.boosting) return;
        const qty = Math.max(1, Math.min(14, parseInt(document.getElementById('boostQtyInput')?.value || eState.boostQty, 10) || 1));
        if (mode === 'buy' && window.ZaynoraPremiumStoreV36?.openCheckout) {
            M3UI.closeModal('commBoostModal');
            window.ZaynoraPremiumStoreV36.openCheckout({
                item_type: 'boost',
                item_id: 'server_boost',
                quantity: qty,
                community_public_id: detail.community.public_id
            });
            return;
        }
        eState.boosting = true;
        try {
            const updated = await window.App.api(`/api/communities/${encodeURIComponent(detail.community.public_id)}/boost`, {
                method: 'POST',
                body: JSON.stringify({ mode: 'idle', quantity: qty })
            });
            eState.boosting = false;
            window.ZaynoraCommunities.state.activeDetail = updated;
            await Promise.all([window.App.refreshUsers(), window.ZaynoraCommunities.refreshCommunities(), window.ZaynoraUserBoosts?.loadData?.(true)]);
            window.ZaynoraCommunities.renderSpaceDetail();
            openBoostModal();
            M3UI.showToast({ title: 'Takviye Başarılı!', body: `${updated.community.name} artık ${updated.community.boost_count} takviyeye sahip!`, icon: 'bolt' });
        } catch (err) {
            eState.boosting = false;
            openBoostModal();
            M3UI.showToast({ title: 'Takviye Yapılamadı', body: err.message, icon: 'error' });
        }
    }

    function renderEmojisTabHtml(detail) {
        const c = detail.community;
        const emojis = detail.emojis || [];
        return `
            <div class="modal-header" style="margin-bottom:12px;">
                <div><h2>Özel Emojiler (${emojis.length}/${c.emoji_limit || 10})</h2><p>PNG, JPG, WEBP veya GIF (en fazla 256 KB) yükle ve sohbetlerde <code>:isim:</code> ile kullan.</p></div>
                <button class="m3-icon-btn" onclick="M3UI.closeModal('communitySettingsModal')"><span class="ms-icon">close</span></button>
            </div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:12px;border-radius:14px;background:var(--md-surface-container);border:1px solid var(--md-outline-variant);">
                <input type="text" id="newEmojiNameInput" class="m3-input" style="max-width:190px;" maxlength="24" placeholder="emoji_adi (a-z, 0-9, _)">
                <label class="m3-btn m3-btn-filled small" style="cursor:pointer;">
                    <span class="ms-icon">add_reaction</span><span>${eState.emojiAdding ? 'Yükleniyor...' : 'Görsel Seç ve Ekle'}</span>
                    <input type="file" accept="image/*" hidden onchange="ZaynoraCommExtras.uploadNewEmoji(this)">
                </label>
            </div>
            <div class="cs-emoji-grid">
                ${emojis.length ? emojis.map((em) => `
                    <div class="cs-emoji-card">
                        <img src="${esc(em.image_url)}" alt="">
                        <span class="mono" style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;font-size:12px;">:${esc(em.name)}:</span>
                        <button type="button" class="m3-icon-btn xs" onclick="ZaynoraCommExtras.deleteEmoji(${em.id})" title="Sil"><span class="ms-icon">delete</span></button>
                    </div>`).join('') : `<p style="grid-column:1/-1;color:var(--md-on-surface-variant);font-size:13px;">Henüz emoji eklenmedi.</p>`}
            </div>`;
    }

    async function compressEmojiImageIfNeeded(file) {
        if (!file || file.type === 'image/gif' || file.size <= 240 * 1024) return file;
        try {
            const bmp = await createImageBitmap(file);
            const maxDim = 128;
            const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
            const w = Math.max(16, Math.round(bmp.width * scale));
            const h = Math.max(16, Math.round(bmp.height * scale));
            const cv = document.createElement('canvas');
            cv.width = w; cv.height = h;
            cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
            const blob = await new Promise((res) => cv.toBlob(res, 'image/webp', 0.9) || cv.toBlob(res, 'image/png'));
            if (blob && blob.size > 0 && blob.size < file.size) {
                return new File([blob], 'emoji.webp', { type: blob.type });
            }
        } catch (_) {}
        return file;
    }

    async function uploadNewEmoji(inp) {
        const rawFile = inp?.files?.[0];
        const detail = window.ZaynoraCommunityAdmin?.getSettingsDetail?.();
        if (!rawFile || !detail) return;
        const nameInp = document.getElementById('newEmojiNameInput');
        const name = (nameInp?.value || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
        if (!name || name.length < 2) {
            M3UI.showToast({ title: 'İsim gerekli', body: 'Önce en az 2 karakterli emoji adı yazın (a-z, 0-9, _).', icon: 'info' });
            return;
        }
        try {
            const file = await compressEmojiImageIfNeeded(rawFile);
            if (file.size > 512 * 1024) {
                throw new Error('Emoji görseli en fazla 512 KB olabilir.');
            }
            const fd = new FormData();
            fd.append('name', name);
            fd.append('file', file);
            eState.emojiAdding = true;
            window.ZaynoraCommunityAdmin?.rerenderSettingsModal?.();
            const tok = localStorage.getItem('zaynora_token') || '';
            const res = await fetch(`/api/communities/${encodeURIComponent(detail.community.public_id)}/emojis`, {
                method: 'POST', credentials: 'same-origin',
                headers: tok ? { Authorization: `Bearer ${tok}` } : {}, body: fd
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || `Emoji eklenemedi (HTTP ${res.status}).`);
            window.ZaynoraCommunityAdmin.syncUpdatedDetail(data);
            await refreshMyEmojis();
            window.ZaynoraCommunityAdmin.rerenderSettingsModal();
            M3UI.showToast({ title: 'Emoji eklendi!', body: `:${name}:`, icon: 'add_reaction' });
        } catch (err) {
            M3UI.showToast({ title: 'Emoji Eklenemedi', body: err.message || 'Bağlantı hatası', icon: 'error' });
        } finally {
            eState.emojiAdding = false;
            window.ZaynoraCommunityAdmin?.rerenderSettingsModal?.();
        }
    }

    async function deleteEmoji(eid) {
        const detail = window.ZaynoraCommunityAdmin?.getSettingsDetail?.();
        if (!detail) return;
        try {
            const updated = await window.App.api(`/api/communities/${encodeURIComponent(detail.community.public_id)}/emojis/${eid}`, { method: 'DELETE' });
            window.ZaynoraCommunityAdmin.syncUpdatedDetail(updated);
            window.ZaynoraCommunityAdmin.rerenderSettingsModal();
        } catch (err) { M3UI.showToast({ title: 'Silinemedi', body: err.message, icon: 'error' }); }
    }

    async function loadAuditLogs(pubID) {
        eState.logsLoadedFor = pubID;
        try {
            eState.logs = await window.App.api(`/api/communities/${encodeURIComponent(pubID)}/audit-logs`);
        } catch (_) { eState.logs = []; }
        window.ZaynoraCommunityAdmin?.rerenderSettingsModal?.();
    }

    function renderAuditLogsTabHtml(detail) {
        const pubID = detail.community.public_id;
        if (eState.logsLoadedFor !== pubID) setTimeout(() => loadAuditLogs(pubID), 0);
        return `
            <div class="modal-header" style="margin-bottom:12px;">
                <div><h2>Topluluk Logları</h2><p>Yasaklama, sunucudan atma, takviye, emoji ve kanal hareketleri.</p></div>
                <div style="display:flex;gap:6px;">
                    <button type="button" class="m3-icon-btn" onclick="ZaynoraCommExtras.loadAuditLogs('${esc(pubID)}')" title="Yenile"><span class="ms-icon">refresh</span></button>
                    <button class="m3-icon-btn" onclick="M3UI.closeModal('communitySettingsModal')"><span class="ms-icon">close</span></button>
                </div>
            </div>
            <div style="display:flex;flex-direction:column;gap:7px;">
                ${eState.logs.length ? eState.logs.map((l) => {
            const [ico, label] = ACTION_LABELS[l.action] || ['history', l.action];
            return `
                        <div class="cs-log-row">
                            <span class="ms-icon" style="color:var(--md-primary);">${ico}</span>
                            <div style="flex:1;min-width:0;">
                                <div><strong>${esc(label)}</strong> · <span class="mono">${esc(l.target || '-')}</span></div>
                                <div style="font-size:11.5px;color:var(--md-on-surface-variant);">İşlemi Yapan: <strong>${esc(l.actor_display || l.actor_username)}</strong>${l.reason ? ` · Sebep: ${esc(l.reason)}` : ''}</div>
                            </div>
                            <span class="mono" style="font-size:11px;color:var(--md-on-surface-variant);flex-shrink:0;">${esc(l.created_at)}</span>
                        </div>`;
        }).join('') : `<div class="empty-state" style="padding:28px;"><span class="ms-icon">receipt_long</span><p>Henüz kayıtlı moderasyon veya sunucu hareketi yok.</p></div>`}
            </div>`;
    }

    function renderDiscoverAppTabHtml(detail) {
        const c = detail.community;
        const app = detail.discover_app;
        if (app?.category && !eState._catPicked) eState.discCat = app.category;
        const stMap = {
            approved: ['check_circle', 'Keşfette Listeleniyor', '#22c55e'],
            pending: ['hourglass_top', 'İncelemede', '#f59e0b'],
            rejected: ['cancel', 'Başvuru Reddedildi', '#ef4444'],
            none: ['explore', 'Henüz Başvurulmadı', '#94a3b8']
        };
        const [ico, lbl, col] = stMap[c.discover_status || 'none'] || stMap.none;

        return `
            <div class="modal-header" style="margin-bottom:12px;">
                <div><h2>Keşfet Dizini Başvurusu</h2><p>Onaylandığında topluluğun Keşfet dizininde görünür ve özel partner rozeti kazanır.</p></div>
                <button class="m3-icon-btn" onclick="M3UI.closeModal('communitySettingsModal')"><span class="ms-icon">close</span></button>
            </div>
            <div class="cs-log-row" style="margin-bottom:14px;border-color:${col};">
                <span class="ms-icon" style="color:${col};">${ico}</span>
                <div style="flex:1;">
                    <strong>Durum: ${lbl}</strong>
                    ${app?.admin_note ? `<div style="font-size:12px;color:var(--md-on-surface-variant);margin-top:2px;">Admin Notu: ${esc(app.admin_note)}</div>` : ''}
                </div>
            </div>
            <div class="m3-field">
                <span>Kategori Seç</span>
                <div class="filter-chips">
                    ${DISCOVER_CATS.map((cat) => `<button type="button" class="m3-chip small ${eState.discCat === cat ? 'active' : ''}" onclick="ZaynoraCommExtras.setDiscoverCat('${esc(cat)}')">${esc(cat)}</button>`).join('')}
                </div>
            </div>
            <label class="m3-field">
                <span>Kısa Tanıtım Özeti (En az 10 karakter)</span>
                <input type="text" id="daSummaryInput" class="m3-input" maxlength="220" value="${esc(app?.summary || c.description || '')}" placeholder="Sunucunuzda neler paylaşılıyor?">
            </label>
            <label class="m3-field">
                <span>Neden Keşfete Alınmalı?</span>
                <textarea id="daReasonInput" class="m3-textarea" rows="3" maxlength="1000" placeholder="Kurallar, aktiflik ve topluluk kültüründen bahsedin...">${esc(app?.reason || '')}</textarea>
            </label>
            <div class="modal-footer">
                <button type="button" class="m3-btn m3-btn-filled" ${eState.discSaving ? 'disabled' : ''} onclick="ZaynoraCommExtras.submitDiscoverApp()">
                    <span class="ms-icon">send</span><span>${eState.discSaving ? 'Gönderiliyor...' : 'Başvuruyu Gönder'}</span>
                </button>
            </div>`;
    }

    async function submitDiscoverApp() {
        const detail = window.ZaynoraCommunityAdmin?.getSettingsDetail?.();
        if (!detail || eState.discSaving) return;
        const summary = document.getElementById('daSummaryInput')?.value.trim() || '';
        const reason = document.getElementById('daReasonInput')?.value.trim() || '';
        eState.discSaving = true;
        window.ZaynoraCommunityAdmin?.rerenderSettingsModal?.();
        try {
            const updated = await window.App.api(`/api/communities/${encodeURIComponent(detail.community.public_id)}/discover-apply`, {
                method: 'POST',
                body: JSON.stringify({ category: eState.discCat, summary, reason })
            });
            eState.discSaving = false;
            window.ZaynoraCommunityAdmin.syncUpdatedDetail(updated);
            window.ZaynoraCommunityAdmin.rerenderSettingsModal();
            M3UI.showToast({ title: 'Başvuru iletildi!', body: 'Yönetici incelemesi bekleniyor.', icon: 'explore' });
        } catch (err) {
            eState.discSaving = false;
            window.ZaynoraCommunityAdmin?.rerenderSettingsModal?.();
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }

    return {
        state: eState,
        renderBadgesHtml,
        boostNextTarget,
        renderVoiceStageHtml,
        patchVoiceStageInPlace,
        openVoicePingPopover,
        formatMessageTextWithEmojis,
        refreshMyEmojis,
        showEmojiInfo,
        showEmojiInfoPopover,
        previewEmojiHover,
        renderAttachmentHtml,
        renderSystemMessageHtml,
        toggleEmojiPicker,
        selectEmojiServer,
        selectEmojiCat,
        setEmojiSearch,
        getCachedGlobalEmojis: () => eState.myEmojis || [],
        closeEmojiPicker,
        toggleAttachMenu,
        closeAttachMenu,
        triggerFileAttach,
        openGifFromMenu,
        renderChatComposerHtml,
        autoGrowInput,
        handleComposerKeydown,
        insertEmoji,
        pickAndUploadFile,
        consumePendingAttachment,
        clearPendingAttachment,
        openBoostModal,
        adjustBoostQty,
        setBoostQty,
        submitBoost,
        renderEmojisTabHtml,
        uploadNewEmoji,
        deleteEmoji,
        loadAuditLogs,
        renderAuditLogsTabHtml,
        renderDiscoverAppTabHtml,
        setDiscoverCat: (c) => { eState._catPicked = true; eState.discCat = c; window.ZaynoraCommunityAdmin?.rerenderSettingsModal?.(); },
        submitDiscoverApp
    };
})();
