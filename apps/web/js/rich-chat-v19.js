/* ============================================================
   ZAYNORA v19: Rich Markdown, Standard Emoji Catalog (:flag_tr:),
   Date Dividers (Bugün/Dün), Custom Status Modal & Nickname Modal
   ============================================================ */
window.ZaynoraRichChat = (() => {
    'use strict';
    const esc = (s) => M3UI.escapeHtml(s);

    const STANDARD_GROUPS = [
        {
            id: 'faces', label: 'İfadeler', icon: 'mood',
            items: [
                ['smile', '😄'], ['grin', '😁'], ['joy', '😂'], ['rofl', '🤣'], ['wink', '😉'], ['blush', '😊'],
                ['heart_eyes', '😍'], ['kissing_heart', '😘'], ['sunglasses', '😎'], ['thinking', '🤔'], ['neutral_face', '😐'], ['expressionless', '😑'],
                ['smirk', '😏'], ['unamused', '😒'], ['sweat_smile', '😅'], ['relieved', '😌'], ['pensive', '😔'], ['cry', '😢'],
                ['sob', '😭'], ['angry', '😠'], ['rage', '😡'], ['exploding_head', '🤯'], ['flushed', '😳'], ['scream', '😱'],
                ['sleeping', '😴'], ['zany', '🤪'], ['partying', '🥳'], ['pleading', '🥺'], ['melting', '🫠'], ['salute', '🫡'],
                ['skull', '💀'], ['clown', '🤡'], ['ghost', '👻'], ['alien', '👽'], ['robot', '🤖'], ['poop', '💩']
            ]
        },
        {
            id: 'gestures', label: 'Jestler', icon: 'front_hand',
            items: [
                ['thumbsup', '👍'], ['thumbsdown', '👎'], ['clap', '👏'], ['wave', '👋'], ['ok_hand', '👌'], ['v', '✌️'],
                ['crossed_fingers', '🤞'], ['love_you', '🤟'], ['metal', '🤘'], ['call_me', '🤙'], ['muscle', '💪'], ['pray', '🙏'],
                ['handshake', '🤝'], ['raised_hands', '🙌'], ['eyes', '👀'], ['brain', '🧠'], ['point_up', '☝️'], ['point_right', '👉'],
                ['point_left', '👈'], ['punch', '👊'], ['fist', '✊'], ['writing_hand', '✍️'], ['nail_care', '💅'], ['selfie', '🤳']
            ]
        },
        {
            id: 'hearts', label: 'Kalpler', icon: 'favorite',
            items: [
                ['heart', '❤️'], ['orange_heart', '🧡'], ['yellow_heart', '💛'], ['green_heart', '💚'], ['blue_heart', '💙'], ['purple_heart', '💜'],
                ['black_heart', '🖤'], ['white_heart', '🤍'], ['pink_heart', '🩷'], ['broken_heart', '💔'], ['sparkling_heart', '💖'], ['heartpulse', '💗'],
                ['two_hearts', '💕'], ['revolving_hearts', '💞'], ['fire_heart', '❤️‍🔥'], ['kiss', '💋'], ['100', '💯'], ['sparkles', '✨']
            ]
        },
        {
            id: 'flags', label: 'Bayraklar', icon: 'flag',
            items: [
                ['flag_tr', '🇹🇷'], ['flag_az', '🇦🇿'], ['flag_cy', '🇨🇾'], ['flag_us', '🇺🇸'], ['flag_gb', '🇬🇧'], ['flag_de', '🇩🇪'],
                ['flag_fr', '🇫🇷'], ['flag_it', '🇮🇹'], ['flag_es', '🇪🇸'], ['flag_nl', '🇳🇱'], ['flag_jp', '🇯🇵'], ['flag_kr', '🇰🇷'],
                ['flag_br', '🇧🇷'], ['flag_ca', '🇨🇦'], ['flag_ru', '🇷🇺'], ['flag_ua', '🇺🇦'], ['flag_gr', '🇬🇷'], ['flag_se', '🇸🇪'],
                ['flag_ch', '🇨🇭'], ['flag_pl', '🇵🇱'], ['flag_ps', '🇵🇸'], ['flag_sa', '🇸🇦'], ['flag_eu', '🇪🇺'], ['checkered_flag', '🏁']
            ]
        },
        {
            id: 'music', label: 'Müzik & Oyun', icon: 'music_note',
            items: [
                ['fire', '🔥'], ['music', '🎵'], ['notes', '🎶'], ['headphones', '🎧'], ['microphone', '🎤'], ['guitar', '🎸'],
                ['drum', '🥁'], ['saxophone', '🎷'], ['piano', '🎹'], ['cd', '💿'], ['radio', '📻'], ['loudspeaker', '📢'],
                ['video_game', '🎮'], ['joystick', '🕹️'], ['trophy', '🏆'], ['medal', '🏅'], ['crown', '👑'], ['gem', '💎'],
                ['rocket', '🚀'], ['tada', '🎉'], ['confetti', '🎊'], ['balloon', '🎈'], ['gift', '🎁'], ['ticket', '🎫']
            ]
        },
        {
            id: 'symbols', label: 'Semboller', icon: 'star',
            items: [
                ['star', '⭐'], ['star2', '🌟'], ['dizzy', '💫'], ['zap', '⚡'], ['boom', '💥'], ['rainbow', '🌈'],
                ['sun', '☀️'], ['moon', '🌙'], ['cloud', '☁️'], ['snowflake', '❄️'], ['rose', '🌹'], ['cherry_blossom', '🌸'],
                ['coffee', '☕'], ['pizza', '🍕'], ['burger', '🍔'], ['cake', '🎂'], ['beer', '🍺'], ['champagne', '🍾'],
                ['white_check_mark', '✅'], ['x', '❌'], ['warning', '⚠️'], ['question', '❓'], ['exclamation', '❗'], ['pin', '📌'],
                ['lock', '🔒'], ['unlock', '🔓'], ['key', '🔑'], ['bell', '🔔'], ['shield', '🛡️'], ['wrench', '🔧']
            ]
        }
    ];

    const EMOJI_MAP = new Map();
    const ALL_STANDARD_EMOJIS = [];
    STANDARD_GROUPS.forEach((g) => {
        g.items.forEach(([code, ch]) => {
            EMOJI_MAP.set(code, ch);
            ALL_STANDARD_EMOJIS.push({ code, ch, group: g.id });
        });
    });

    function replaceInlineTokens(escapedStr, commMap, commID) {
        let s = escapedStr;
        // 1. Inline code spans protected first
        const codes = [];
        s = s.replace(/`([^`\n]+)`/g, (_, inner) => {
            const idx = codes.length;
            codes.push(`<code class="chat-md-code">${inner}</code>`);
            return `\u0000C${idx}\u0000`;
        });
        // 2. Bold + Italic (***text***), Bold (**text**), Italic (*text*), Strike (~~text~~)
        s = s.replace(/\*\*\*([^\s*](?:.*?[^\s*])?)\*\*\*/g, '<strong><em>$1</em></strong>');
        s = s.replace(/\*\*([^\s*](?:.*?[^\s*])?)\*\*/g, '<strong>$1</strong>');
        s = s.replace(/(^|[^*])\*([^\s*](?:[^*\n]*?[^\s*])?)\*(?!\*)/g, '$1<em>$2</em>');
        s = s.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
        // 3. Custom & Standard :emoji: shortcodes
        s = s.replace(/:([a-zA-Z0-9_]{1,28}):/g, (full, rawName) => {
            const low = rawName.toLowerCase();
            if (commMap && commMap.has(low)) {
                const em = commMap.get(low);
                const cName = em.community_name || '';
                const sameFlag = (commID && Number(em.community_id || 0) === Number(commID)) ? '1' : '0';
                return `<img class="comm-inline-emoji" src="${esc(em.image_url)}" alt=":${esc(em.name)}:" title=":${esc(em.name)}:" data-emoji-name="${esc(em.name)}" data-emoji-comm="${esc(cName)}" data-emoji-same="${sameFlag}" onclick="event.stopPropagation();ZaynoraCommExtras.showEmojiInfoPopover(this,'${esc(em.name)}','${esc(em.image_url)}',${commID || 0})">`;
            }
            if (EMOJI_MAP.has(low)) {
                const ch = EMOJI_MAP.get(low);
                return `<span class="std-inline-emoji" title=":${esc(low)}:">${ch}</span>`;
            }
            return full;
        });
        // 4. Restore code spans
        s = s.replace(/\u0000C(\d+)\u0000/g, (_, i) => codes[Number(i)] || '');
        return s;
    }

    function formatInlineEmojisOnly(raw) {
        const str = esc(String(raw || ''));
        if (!str) return '';
        const commMap = new Map();
        (window.ZaynoraCommExtras?.state?.myEmojis || []).forEach((em) => commMap.set((em.name || '').toLowerCase(), em));
        (window.ZaynoraCommunities?.state?.activeDetail?.emojis || []).forEach((em) => commMap.set((em.name || '').toLowerCase(), em));
        return str.replace(/:([a-zA-Z0-9_]{1,28}):/g, (full, rawName) => {
            const low = rawName.toLowerCase();
            if (commMap.has(low)) {
                const em = commMap.get(low);
                return `<img class="cs-inline-emoji" src="${esc(em.image_url)}" alt=":${esc(em.name)}:" title=":${esc(em.name)}:">`;
            }
            if (EMOJI_MAP.has(low)) return `<span class="std-inline-emoji" title=":${esc(low)}:">${EMOJI_MAP.get(low)}</span>`;
            return full;
        });
    }

    function formatRichText(raw, commEmojis, commID = 0) {
        const str = String(raw || '');
        if (!str) return '';
        const commMap = new Map();
        (window.ZaynoraCommExtras?.state?.myEmojis || []).forEach((em) => commMap.set((em.name || '').toLowerCase(), em));
        (commEmojis || []).forEach((em) => commMap.set((em.name || '').toLowerCase(), em));

        const lines = str.split('\n');
        return lines.map((line) => {
            const h3 = /^###\s+(.+)$/.exec(line);
            if (h3) return `<div class="chat-md-h3">${replaceInlineTokens(esc(h3[1]), commMap, commID)}</div>`;
            const h2 = /^##\s+(.+)$/.exec(line);
            if (h2) return `<div class="chat-md-h2">${replaceInlineTokens(esc(h2[1]), commMap, commID)}</div>`;
            const h1 = /^#\s+(.+)$/.exec(line);
            if (h1) return `<div class="chat-md-h1">${replaceInlineTokens(esc(h1[1]), commMap, commID)}</div>`;
            return replaceInlineTokens(esc(line), commMap, commID);
        }).join('<br>').replace(/(<\/div>)<br>/g, '$1');
    }

    const MONTHS_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
    function localDateKey(d) {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    }

    function getDateDividerLabel(dateKey) {
        if (!dateKey) return '';
        const now = new Date();
        const today = localDateKey(now);
        const yest = new Date(now.getTime() - 86400000);
        const yesterday = localDateKey(yest);
        if (dateKey === today) return 'Bugün';
        if (dateKey === yesterday) return 'Dün';
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
        if (!m) return dateKey;
        return `${Number(m[3])} ${MONTHS_TR[Number(m[2]) - 1] || m[2]} ${m[1]}`;
    }

    function renderDateDividerHtml(dateKey) {
        const lbl = getDateDividerLabel(dateKey);
        if (!lbl) return '';
        return `<div class="chat-date-divider"><span>${esc(lbl)}</span></div>`;
    }

    /* CUSTOM STATUS MODAL */
    let statusDur = '24h';
    function openCustomStatusModal() {
        const me = window.App?.state?.me;
        if (!me) { window.App?.openAuthModal?.('login'); return; }
        let dlg = document.getElementById('customStatusDialog');
        if (!dlg) return;
        statusDur = '24h';
        renderCustomStatusDialog();
        M3UI.openModal('customStatusModal');
        setTimeout(() => document.getElementById('customStatusInput')?.focus(), 40);
    }

    function setCustomStatusDuration(d) {
        statusDur = d;
        document.querySelectorAll('#customStatusDurRow .m3-chip').forEach((b) => {
            b.classList.toggle('active', b.getAttribute('data-dur') === d);
        });
    }

    function renderCustomStatusDialog() {
        const dlg = document.getElementById('customStatusDialog');
        const me = window.App?.state?.me;
        if (!dlg || !me) return;
        dlg.innerHTML = `
            <div class="modal-header">
                <div>
                    <h2>Özel Durum Belirle</h2>
                    <p>Üye listesinde ve profilinde görünecek canlı durum mesajın.</p>
                </div>
                <button type="button" class="m3-icon-btn" onclick="M3UI.closeModal('customStatusModal')"><span class="ms-icon">close</span></button>
            </div>
            <label class="m3-field">
                <span>Ne yapıyorsun? (Emoji ekleyebilirsin · En fazla 90 karakter)</span>
                <div style="display:flex;align-items:center;gap:6px;">
                    <input type="text" id="customStatusInput" class="m3-input" style="flex:1;" maxlength="90" value="${esc(me.custom_status || '')}" placeholder="Örn: :flag_tr: Kod yazıyorum..." onkeydown="if(event.key==='Enter') ZaynoraRichChat.saveCustomStatus()">
                    <button type="button" class="m3-icon-btn sm" title="Emoji Ekle" onclick="ZaynoraCommExtras.toggleEmojiPicker(this, 'customStatusInput')"><span class="ms-icon">mood</span></button>
                </div>
            </label>
            <div class="m3-field" style="margin-top:10px;">
                <span>Ne Zaman Temizlensin?</span>
                <div class="filter-chips" id="customStatusDurRow">
                    <button type="button" class="m3-chip small ${statusDur === '24h' ? 'active' : ''}" data-dur="24h" onclick="ZaynoraRichChat.setCustomStatusDuration('24h')">24 Saat Sonra</button>
                    <button type="button" class="m3-chip small ${statusDur === '4h' ? 'active' : ''}" data-dur="4h" onclick="ZaynoraRichChat.setCustomStatusDuration('4h')">4 Saat Sonra</button>
                    <button type="button" class="m3-chip small ${statusDur === '1h' ? 'active' : ''}" data-dur="1h" onclick="ZaynoraRichChat.setCustomStatusDuration('1h')">1 Saat Sonra</button>
                    <button type="button" class="m3-chip small ${statusDur === 'never' ? 'active' : ''}" data-dur="never" onclick="ZaynoraRichChat.setCustomStatusDuration('never')">Hiç Temizleme</button>
                </div>
            </div>
            <div class="modal-footer" style="justify-content:space-between;margin-top:16px;">
                <button type="button" class="m3-btn m3-btn-outlined small" onclick="ZaynoraRichChat.clearCustomStatus()"><span class="ms-icon">backspace</span><span>Durumu Temizle</span></button>
                <div style="display:flex;gap:8px;">
                    <button type="button" class="m3-btn m3-btn-text" onclick="M3UI.closeModal('customStatusModal')">İptal</button>
                    <button type="button" class="m3-btn m3-btn-filled" onclick="ZaynoraRichChat.saveCustomStatus()">Kaydet</button>
                </div>
            </div>`;
    }

    async function saveCustomStatus() {
        const text = (document.getElementById('customStatusInput')?.value || '').trim();
        try {
            const res = await window.App.api('/api/profile/custom-status', { method: 'POST', body: JSON.stringify({ text, duration: statusDur }) });
            if (res.user) window.App.state.me = res.user;
            M3UI.closeModal('customStatusModal');
            window.App.renderUserControls();
            window.App.refreshUsers();
            M3UI.showToast({ title: text ? 'Özel durum güncellendi' : 'Özel durum temizlendi', icon: 'mood' });
        } catch (err) { M3UI.showToast({ title: 'Kaydedilemedi', body: err.message, icon: 'error' }); }
    }

    async function clearCustomStatus() {
        const inp = document.getElementById('customStatusInput');
        if (inp) inp.value = '';
        await saveCustomStatus();
    }

    /* SERVER NICKNAME MODAL */
    let nickTarget = '';
    function openNicknameModal(username, currentNick = '') {
        const detail = window.ZaynoraCommunities?.state?.activeDetail;
        const dlg = document.getElementById('commNicknameDialog');
        if (!detail || !dlg) return;
        nickTarget = username;
        const m = (detail.members || []).find((x) => x.username === username);
        dlg.innerHTML = `
            <div class="modal-header">
                <div>
                    <h2>Takma Adı Değiştir</h2>
                    <p><strong>${esc(m?.display_name || username)}</strong> (@${esc(username)}) için bu sunucuya özel takma ad.</p>
                </div>
                <button type="button" class="m3-icon-btn" onclick="M3UI.closeModal('commNicknameModal')"><span class="ms-icon">close</span></button>
            </div>
            <label class="m3-field">
                <span>Sunucu Takma Adı (En fazla 32 karakter · Boş bırakırsan sıfırlanır)</span>
                <input type="text" id="commNickInput" class="m3-input" maxlength="32" value="${esc(currentNick || m?.nickname || '')}" placeholder="Yeni takma ad..." onkeydown="if(event.key==='Enter') ZaynoraRichChat.saveNickname()">
            </label>
            <div class="form-error" id="commNickErr"></div>
            <div class="modal-footer" style="justify-content:space-between;">
                <button type="button" class="m3-btn m3-btn-outlined small" onclick="document.getElementById('commNickInput').value='';ZaynoraRichChat.saveNickname()">Sıfırla</button>
                <div style="display:flex;gap:8px;">
                    <button type="button" class="m3-btn m3-btn-text" onclick="M3UI.closeModal('commNicknameModal')">İptal</button>
                    <button type="button" class="m3-btn m3-btn-filled" onclick="ZaynoraRichChat.saveNickname()">Kaydet</button>
                </div>
            </div>`;
        M3UI.openModal('commNicknameModal');
        setTimeout(() => document.getElementById('commNickInput')?.focus(), 40);
    }

    async function saveNickname() {
        const detail = window.ZaynoraCommunities?.state?.activeDetail;
        if (!detail || !nickTarget) return;
        const nick = (document.getElementById('commNickInput')?.value || '').trim();
        const errEl = document.getElementById('commNickErr');
        if (errEl) errEl.textContent = '';
        try {
            const updated = await window.App.api(`/api/communities/${encodeURIComponent(detail.community.public_id)}/members/${encodeURIComponent(nickTarget)}/nickname`, {
                method: 'PUT', body: JSON.stringify({ nickname: nick })
            });
            M3UI.closeModal('commNicknameModal');
            window.ZaynoraCommunities.state.activeDetail = updated;
            if (updated?.voice) window.ZaynoraCommunities.state.voiceRosters = updated.voice;
            window.ZaynoraCommunities.renderSpaceDetail();
            if (window.currentOpenProfileUser === nickTarget) window.App.openProfileModal(nickTarget);
            M3UI.showToast({ title: nick ? 'Takma ad güncellendi' : 'Takma ad sıfırlandı', icon: 'badge' });
        } catch (err) {
            if (errEl) errEl.textContent = err.message;
        }
    }

    function bindCommScrollLoader(cState, renderRowFn) {
        const sc = document.getElementById('commMessagesScroll');
        if (!sc || sc.dataset.scrollBound === '1') return;
        sc.dataset.scrollBound = '1';
        sc.addEventListener('scroll', async () => {
            if (sc.scrollTop >= 70 || !cState.hasMoreMsgs || cState.loadingOlderMsgs || !cState.messages.length) return;
            const comm = cState.activeDetail?.community;
            const chID = cState.activeTextChannelId;
            const firstId = cState.messages[0]?.id || 0;
            if (!comm || !chID || !firstId) return;
            cState.loadingOlderMsgs = true;
            const prevH = sc.scrollHeight;
            try {
                const older = await window.App.api(`/api/communities/${encodeURIComponent(comm.public_id)}/channels/${chID}/messages?limit=35&before=${firstId}`);
                if (!Array.isArray(older) || !older.length) {
                    cState.hasMoreMsgs = false;
                } else {
                    const seen = new Set(cState.messages.map((x) => x.id));
                    cState.messages = [...older.filter((x) => !seen.has(x.id)), ...cState.messages];
                    if (older.length < 35) cState.hasMoreMsgs = false;
                    const isOwner = Boolean(window.App.state.me && comm.owner_username === window.App.state.me.username);
                    const topHint = cState.hasMoreMsgs ? `<div class="chat-load-older-bar"><span class="ms-icon" style="font-size:15px;">history</span><span>Daha eski mesajlar için yukarı kaydır</span></div>` : '';
                    sc.innerHTML = topHint + cState.messages.map((m, i) => renderRowFn(m, i > 0 ? cState.messages[i - 1] : null, isOwner)).join('');
                    window.App.activateAvatarDecorations(sc);
                    sc.scrollTop = sc.scrollHeight - prevH;
                }
            } catch (_) {}
            cState.loadingOlderMsgs = false;
        });
    }

    return {
        STANDARD_GROUPS,
        ALL_STANDARD_EMOJIS,
        EMOJI_MAP,
        formatInlineEmojisOnly,
        formatRichText,
        getDateDividerLabel,
        renderDateDividerHtml,
        openCustomStatusModal,
        setCustomStatusDuration,
        saveCustomStatus,
        clearCustomStatus,
        openNicknameModal,
        saveNickname,
        bindCommScrollLoader
    };
})();
