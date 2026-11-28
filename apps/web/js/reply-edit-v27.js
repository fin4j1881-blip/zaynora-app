/* ============================================================
   ZAYNORA v27: Discord-Style Message Reply & Inline Message Edit
   - Works seamlessly in BOTH Community Chat & Direct Messages (DM)
   - Curved reply quote preview with smooth jump-to-message flash
   - Inline message editor with Enter=Save / Esc=Cancel & (düzenlendi) pill
   ============================================================ */
window.ZaynoraReplyEditV27 = (() => {
    'use strict';

    const esc = (s) => M3UI.escapeHtml(s);
    const state = {
        draft: { comm: null, dm: null }, // { id, sender, display, preview }
        editing: { comm: null, dm: null } // msgId currently being edited
    };

    function findMessage(target, msgId) {
        const id = Number(msgId || 0);
        if (!id) return null;
        if (target === 'comm') {
            return (window.ZaynoraCommunities?.state?.messages || []).find((m) => m.id === id) || null;
        }
        return (window.ZaynoraRoomsDM?.state?.dmMessages || []).find((m) => m.id === id) || null;
    }

    function previewOf(m) {
        if (!m) return '';
        const raw = String(m.content || '').replace(/\s+/g, ' ').trim();
        if (raw) return raw.length > 92 ? raw.slice(0, 92) + '…' : raw;
        if (m.attachment_url) return `[Dosya] ${m.attachment_name || 'Ek'}`;
        if (m.gif_url) return '[GIF]';
        if (m.media_id) return `[Parça] ${m.media_title || 'Medya'}`;
        if (m.embeds_json) return '[Embed]';
        return 'Mesaj';
    }

    function renderDraftBar(target) {
        const barId = target === 'comm' ? 'commReplyDraftBar' : 'dmReplyDraftBar';
        document.getElementById(barId)?.remove();
        const d = state.draft[target];
        if (!d) return;
        const bar = document.createElement('div');
        bar.id = barId;
        bar.className = 'chat-reply-bar';
        bar.innerHTML = `
            <span class="ms-icon chat-reply-bar-ico">reply</span>
            <div class="chat-reply-bar-copy">
                <span class="chat-reply-bar-to"><strong>${esc(d.display)}</strong> yanıtlanıyor</span>
                <span class="chat-reply-bar-snip">${esc(d.preview)}</span>
            </div>
            <button type="button" class="m3-icon-btn xs" onclick="ZaynoraReplyEditV27.clearReply('${target}')" title="Yanıtı İptal Et">
                <span class="ms-icon" style="font-size:16px;">close</span>
            </button>`;
        if (target === 'comm') {
            const wrap = document.querySelector('#commStagePanel .comm-composer-wrap');
            if (wrap) wrap.insertBefore(bar, wrap.firstChild);
        } else {
            const comp = document.getElementById('dmComposer');
            if (comp && comp.parentNode) comp.parentNode.insertBefore(bar, comp);
        }
    }

    function setReply(target, msgId) {
        const m = findMessage(target, msgId);
        if (!m) return;
        const senderObj = target === 'dm' ? window.App.enrichAvatarUser({ username: m.sender }) : null;
        const display = m.display_name || senderObj?.display_name || m.sender || 'Üye';
        state.draft[target] = { id: m.id, sender: m.sender, display, preview: previewOf(m) };
        renderDraftBar(target);
        const inp = document.getElementById(target === 'comm' ? 'commMsgInput' : 'dmMessageInput');
        if (inp) inp.focus();
    }

    function clearReply(target) {
        state.draft[target] = null;
        document.getElementById(target === 'comm' ? 'commReplyDraftBar' : 'dmReplyDraftBar')?.remove();
    }

    function consumeReplyId(target) {
        const id = state.draft[target]?.id || 0;
        clearReply(target);
        return id;
    }

    function renderReplyQuoteHtml(m, target) {
        if (!m || !m.reply_to_id) return '';
        const who = m.reply_display || m.reply_sender || 'Orijinal mesaj';
        const snip = m.reply_content || 'Mesaj silinmiş veya yüklenemedi';
        return `
            <button type="button" class="chat-reply-quote" onclick="ZaynoraReplyEditV27.jumpToMessage('${target}', ${Number(m.reply_to_id)})" title="Yanıtlanan mesaja git">
                <span class="chat-reply-spine" aria-hidden="true"></span>
                <span class="ms-icon chat-reply-q-ico">reply</span>
                <strong class="chat-reply-q-who">${esc(who)}</strong>
                <span class="chat-reply-q-text">${esc(snip)}</span>
            </button>`;
    }

    function jumpToMessage(target, msgId) {
        const el = document.getElementById(`${target === 'comm' ? 'cmsg' : 'dmmsg'}-${msgId}`);
        if (!el) {
            M3UI.showToast({ title: 'Mesaj görünümde değil', body: 'Eski mesajlara erişmek için yukarı kaydırın.', icon: 'history', duration: 2000 });
            return;
        }
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.remove('is-reply-flash');
        void el.offsetWidth;
        el.classList.add('is-reply-flash');
        setTimeout(() => el.classList.remove('is-reply-flash'), 1600);
    }

    function renderEditedTag(m) {
        if (!m || !m.is_edited) return '';
        return ` <span class="chat-edited-tag" title="Bu mesaj düzenlendi">(düzenlendi)</span>`;
    }

    function renderActionsHtml(target, m, opts = {}) {
        const me = window.App?.state?.me?.username;
        if (!me || !m) return '';
        const canReply = opts.canReply !== false;
        const canEdit = Boolean(opts.canEdit && m.sender === me && !m.is_system);
        const canDel = Boolean(opts.canDel);
        const reactBtn = opts.reactBtn || '';
        const delClick = target === 'comm' ? `ZaynoraCommunities.deleteMessage(${m.id})` : `ZaynoraRoomsDM.deleteDM(${m.id})`;
        const cls = target === 'comm' ? 'comm-msg-actions' : 'dm-flat-actions';
        return `<div class="${cls}">
            ${reactBtn}
            ${canReply ? `<button type="button" class="msg-act-btn" onclick="ZaynoraReplyEditV27.setReply('${target}', ${m.id})" title="Yanıtla"><span class="ms-icon" style="font-size:16px;">reply</span></button>` : ''}
            ${canEdit ? `<button type="button" class="msg-act-btn" onclick="ZaynoraReplyEditV27.startEdit('${target}', ${m.id})" title="Düzenle"><span class="ms-icon" style="font-size:16px;">edit</span></button>` : ''}
            ${canDel ? `<button type="button" class="msg-del-btn" onclick="${delClick}" title="Sil"><span class="ms-icon" style="font-size:16px;">delete</span></button>` : ''}
        </div>`;
    }

    function startEdit(target, msgId) {
        const m = findMessage(target, msgId);
        if (!m) return;
        if (state.editing[target] && state.editing[target] !== msgId) cancelEdit(target, state.editing[target]);
        state.editing[target] = msgId;
        const row = document.getElementById(`${target === 'comm' ? 'cmsg' : 'dmmsg'}-${msgId}`);
        if (!row) return;
        const textSel = target === 'comm' ? '.comm-msg-text' : '.dm-flat-text';
        let textEl = row.querySelector(textSel);
        if (!textEl) {
            const host = row.querySelector(target === 'comm' ? '.comm-msg-content' : '.dm-flat-body');
            if (!host) return;
            textEl = document.createElement('div');
            textEl.className = target === 'comm' ? 'comm-msg-text' : 'dm-flat-text';
            host.appendChild(textEl);
        }
        textEl.innerHTML = `
            <div class="chat-inline-edit">
                <textarea class="chat-edit-input" id="editInp_${target}_${msgId}" rows="2" maxlength="2000">${esc(m.content || '')}</textarea>
                <div class="chat-edit-hint">
                    <span>İptal için <kbd>Esc</kbd> · Kaydetmek için <kbd>Enter</kbd></span>
                    <div class="chat-edit-btns">
                        <button type="button" class="m3-btn m3-btn-text small" onclick="ZaynoraReplyEditV27.cancelEdit('${target}', ${msgId})">İptal</button>
                        <button type="button" class="m3-btn m3-btn-filled small" onclick="ZaynoraReplyEditV27.saveEdit('${target}', ${msgId})">Kaydet</button>
                    </div>
                </div>
            </div>`;
        const ta = document.getElementById(`editInp_${target}_${msgId}`);
        if (ta) {
            ta.focus();
            ta.setSelectionRange(ta.value.length, ta.value.length);
            ta.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') { e.preventDefault(); cancelEdit(target, msgId); }
                else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveEdit(target, msgId); }
            });
        }
    }

    function renderTextIntoRow(target, m) {
        const row = document.getElementById(`${target === 'comm' ? 'cmsg' : 'dmmsg'}-${m.id}`);
        if (!row) return;
        const textSel = target === 'comm' ? '.comm-msg-text' : '.dm-flat-text';
        const textEl = row.querySelector(textSel);
        if (!textEl) return;
        const emojis = target === 'comm' ? window.ZaynoraCommunities?.state?.activeDetail?.emojis : null;
        const commId = target === 'comm' ? (window.ZaynoraCommunities?.state?.activeDetail?.community?.id || 0) : 0;
        const rawHtml = m.content
            ? (window.ZaynoraCommExtras ? window.ZaynoraCommExtras.formatMessageTextWithEmojis(m.content, emojis, commId) : esc(m.content))
            : '';
        const highlighted = rawHtml && window.ZaynoraEmbeds ? window.ZaynoraEmbeds.highlightMentionsHtml(rawHtml) : rawHtml;
        textEl.innerHTML = highlighted + renderEditedTag(m);
    }

    function cancelEdit(target, msgId) {
        if (state.editing[target] === msgId) state.editing[target] = null;
        const m = findMessage(target, msgId);
        if (m) renderTextIntoRow(target, m);
    }

    async function saveEdit(target, msgId) {
        const ta = document.getElementById(`editInp_${target}_${msgId}`);
        if (!ta) return;
        const content = ta.value.trim();
        if (!content) { M3UI.showToast({ title: 'Mesaj boş olamaz', icon: 'error' }); return; }
        const m = findMessage(target, msgId);
        if (m && content === (m.content || '').trim()) { cancelEdit(target, msgId); return; }
        try {
            if (target === 'comm') {
                const pub = window.ZaynoraCommunities?.state?.activeDetail?.community?.public_id;
                if (!pub) return;
                await window.App.api(`/api/communities/${encodeURIComponent(pub)}/messages/${msgId}`, {
                    method: 'PATCH', body: JSON.stringify({ content })
                });
            } else {
                await window.App.api(`/api/dm/messages/${msgId}`, {
                    method: 'PATCH', body: JSON.stringify({ content })
                });
            }
            state.editing[target] = null;
            if (m) {
                m.content = content;
                m.is_edited = true;
                renderTextIntoRow(target, m);
            }
        } catch (err) {
            M3UI.showToast({ title: 'Düzenlenemedi', body: err.message, icon: 'error' });
        }
    }

    return {
        state,
        setReply,
        clearReply,
        consumeReplyId,
        renderDraftBar,
        renderReplyQuoteHtml,
        jumpToMessage,
        renderEditedTag,
        renderActionsHtml,
        startEdit,
        cancelEdit,
        saveEdit,
        renderTextIntoRow
    };
})();
