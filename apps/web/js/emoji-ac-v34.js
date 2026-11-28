/* ZAYNORA v35: True Inline Visual Emoji Composer (Discord-Style) + :emoji Autocomplete (min 2 chars)
   - Typing :umay: or selecting from picker/autocomplete renders the actual emoji image INLINE inside the input!
   - Transparently proxies .value, .focus(), .selectionStart/End, .setSelectionRange(), .getBoundingClientRect()
     so Mentions (@), Slash (/), Reply, Paste-Image, and Message Send keep working with 100% compatibility. */
window.ZaynoraEmojiAC = (() => {
    'use strict';
    const esc = (s) => M3UI.escapeHtml(s);

    const STD_EMOJIS = [
        ['clap', '👏'], ['alkis', '👏'], ['clapper', '🎬'], ['fire', '🔥'], ['ates', '🔥'],
        ['heart', '❤️'], ['kalp', '❤️'], ['purple_heart', '💜'], ['blue_heart', '💙'], ['green_heart', '💚'],
        ['yellow_heart', '💛'], ['black_heart', '🖤'], ['broken_heart', '💔'], ['sparkling_heart', '💖'],
        ['joy', '😂'], ['rofl', '🤣'], ['sob', '😭'], ['cry', '😢'], ['skull', '💀'], ['kafatasi', '💀'],
        ['100', '💯'], ['thumbsup', '👍'], ['+1', '👍'], ['thumbsdown', '👎'], ['-1', '👎'],
        ['ok_hand', '👌'], ['wave', '👋'], ['selam', '👋'], ['pray', '🙏'], ['muscle', '💪'],
        ['v', '✌️'], ['crossed_fingers', '🤞'], ['raised_hands', '🙌'], ['handshake', '🤝'],
        ['smile', '😄'], ['grin', '😁'], ['smiley', '😃'], ['blush', '😊'], ['wink', '😉'],
        ['heart_eyes', '😍'], ['kissing_heart', '😘'], ['sunglasses', '😎'], ['cool', '😎'],
        ['smirk', '😏'], ['thinking', '🤔'], ['raised_eyebrow', '🤨'], ['neutral_face', '😐'],
        ['rolling_eyes', '🙄'], ['sweat_smile', '😅'], ['relieved', '😌'], ['pensive', '😔'],
        ['angry', '😠'], ['rage', '😡'], ['kizgin', '😡'], ['scream', '😱'], ['flushed', '😳'],
        ['exploding_head', '🤯'], ['partying_face', '🥳'], ['parti', '🥳'], ['salute', '🫡'],
        ['melting_face', '🫠'], ['clown', '🤡'], ['nerd', '🤓'], ['sleeping', '😴'], ['zzz', '💤'],
        ['eyes', '👀'], ['goz', '👀'], ['brain', '🧠'], ['tada', '🎉'], ['confetti', '🎊'],
        ['sparkles', '✨'], ['star', '⭐'], ['yildiz', '⭐'], ['star2', '🌟'], ['dizzy', '💫'],
        ['zap', '⚡'], ['simsek', '⚡'], ['boom', '💥'], ['comet', '☄️'], ['rainbow', '🌈'],
        ['sun', '☀️'], ['gunes', '☀️'], ['moon', '🌙'], ['ay', '🌙'], ['full_moon', '🌕'],
        ['crown', '👑'], ['tac', '👑'], ['trophy', '🏆'], ['kupa', '🏆'], ['medal', '🏅'],
        ['gem', '💎'], ['elmas', '💎'], ['rocket', '🚀'], ['roket', '🚀'], ['airplane', '✈️'],
        ['music', '🎵'], ['muzik', '🎵'], ['notes', '🎶'], ['headphones', '🎧'], ['mic', '🎤'],
        ['guitar', '🎸'], ['drum', '🥁'], ['video_game', '🎮'], ['oyun', '🎮'], ['joystick', '🕹️'],
        ['dice', '🎲'], ['chess', '♟️'], ['soccer', '⚽'], ['basketball', '🏀'], ['football', '🏈'],
        ['check', '✅'], ['tik', '✅'], ['white_check_mark', '✅'], ['x', '❌'], ['carpi', '❌'],
        ['warning', '⚠️'], ['uyari', '⚠️'], ['no_entry', '⛔'], ['question', '❓'], ['exclamation', '❗'],
        ['bell', '🔔'], ['mute', '🔇'], ['loudspeaker', '📢'], ['megaphone', '📣'],
        ['lock', '🔒'], ['unlock', '🔓'], ['key', '🔑'], ['shield', '🛡️'], ['sword', '⚔️'],
        ['hammer', '🔨'], ['wrench', '🔧'], ['gear', '⚙️'], ['mag', '🔍'], ['pin', '📌'],
        ['moneybag', '💰'], ['para', '💸'], ['dollar', '💵'], ['credit_card', '💳'], ['gift', '🎁'],
        ['coffee', '☕'], ['kahve', '☕'], ['tea', '🍵'], ['cay', '🍵'], ['pizza', '🍕'],
        ['burger', '🍔'], ['fries', '🍟'], ['cake', '🎂'], ['pasta', '🎂'], ['cookie', '🍪'],
        ['cat', '🐱'], ['kedi', '🐱'], ['dog', '🐶'], ['kopek', '🐶'], ['wolf', '🐺'], ['kurt', '🐺'],
        ['fox', '🦊'], ['tilki', '🦊'], ['lion', '🦁'], ['aslan', '🦁'], ['eagle', '🦅'], ['kartal', '🦅'],
        ['dragon', '🐉'], ['ejderha', '🐉'], ['butterfly', '🦋'], ['penguin', '🐧'], ['owl', '🦉'],
        ['ghost', '👻'], ['hayalet', '👻'], ['robot', '🤖'], ['bot', '🤖'], ['alien', '👽'],
        ['tr', '🇹🇷'], ['turkiye', '🇹🇷'], ['flag_tr', '🇹🇷'], ['earth', '🌍'], ['clock', '🕒']
    ];
    const STD_MAP = new Map(STD_EMOJIS);

    const TARGET_IDS = new Set(['commMsgInput', 'dmMessageInput', 'roomChatInput']);
    const st = { activeInput: null, items: [], idx: 0, tokenStart: -1, tokenEnd: -1, query: '' };
    const editors = new WeakMap(); // nativeInput -> { ce, nativeValDesc, syncing }

    function getCustomEmojis() {
        const list = [];
        const seen = new Set();
        const add = (arr) => {
            if (!Array.isArray(arr)) return;
            for (const e of arr) {
                const nm = String(e?.name || '').trim();
                if (!nm || !e?.image_url || seen.has(nm.toLowerCase())) continue;
                seen.add(nm.toLowerCase());
                list.push({ name: nm, img: e.image_url, custom: true, commName: e.community_name || '' });
            }
        };
        add(window.ZaynoraCommunities?.state?.activeDetail?.emojis);
        add(window.ZaynoraCommExtras?.getCachedGlobalEmojis?.());
        add(window.ZaynoraCommExtras?.state?.myEmojis);
        return list;
    }

    function getCustomMap() {
        const map = new Map();
        for (const e of getCustomEmojis()) map.set(e.name.toLowerCase(), e);
        return map;
    }

    function getStdChar(code) {
        const low = String(code || '').toLowerCase();
        return STD_MAP.get(low) || window.ZaynoraRichChat?.EMOJI_MAP?.get?.(low) || '';
    }

    function getAllMatches(q) {
        const low = q.toLowerCase();
        const customs = getCustomEmojis()
            .filter((e) => e.name.toLowerCase().includes(low))
            .sort((a, b) => (a.name.toLowerCase().startsWith(low) ? 0 : 1) - (b.name.toLowerCase().startsWith(low) ? 0 : 1));
        const stds = [];
        const seenChar = new Set();
        const addStd = (name, ch) => {
            if (!name.includes(low)) return;
            if (seenChar.has(ch) && !name.startsWith(low)) return;
            seenChar.add(ch);
            stds.push({ name, char: ch, custom: false });
        };
        for (const [name, ch] of STD_EMOJIS) addStd(name, ch);
        if (Array.isArray(window.ZaynoraRichChat?.ALL_STANDARD_EMOJIS)) {
            for (const e of window.ZaynoraRichChat.ALL_STANDARD_EMOJIS) addStd(e.code, e.ch);
        }
        stds.sort((a, b) => (a.name.startsWith(low) ? 0 : 1) - (b.name.startsWith(low) ? 0 : 1));
        return [...customs, ...stds].slice(0, 14);
    }

    /* ==================== CONTENTEDITABLE SERIALIZER & RICH RENDERER ==================== */

    function serializeCE(ce) {
        let out = '';
        const walk = (node, isRoot) => {
            if (!node) return;
            if (node.nodeType === Node.TEXT_NODE) {
                out += (node.nodeValue || '').replace(/\u200B/g, '');
                return;
            }
            if (node.nodeType !== Node.ELEMENT_NODE) return;
            const tag = node.tagName;
            if (tag === 'IMG') {
                const sc = node.getAttribute('data-shortcode') || node.getAttribute('alt') || '';
                out += sc;
                return;
            }
            if (tag === 'BR') {
                out += '\n';
                return;
            }
            const isBlock = !isRoot && (tag === 'DIV' || tag === 'P');
            if (isBlock && out.length > 0 && !out.endsWith('\n')) out += '\n';
            for (let ch = node.firstChild; ch; ch = ch.nextSibling) walk(ch, false);
        };
        walk(ce, true);
        // Strip single trailing browser sentinel BR newline if it's the only thing
        if (out === '\n') return '';
        return out;
    }

    function nodeSerializedLen(node) {
        if (!node) return 0;
        if (node.nodeType === Node.TEXT_NODE) return (node.nodeValue || '').replace(/\u200B/g, '').length;
        if (node.nodeType === Node.ELEMENT_NODE) {
            if (node.tagName === 'IMG') return (node.getAttribute('data-shortcode') || node.getAttribute('alt') || '').length;
            if (node.tagName === 'BR') return 1;
            let len = 0;
            for (let ch = node.firstChild; ch; ch = ch.nextSibling) len += nodeSerializedLen(ch);
            return len;
        }
        return 0;
    }

    function getCaretOffset(ce) {
        const sel = window.getSelection();
        if (!sel || !sel.rangeCount) return serializeCE(ce).length;
        const range = sel.getRangeAt(0);
        if (!ce.contains(range.endContainer)) return serializeCE(ce).length;
        let offset = 0;
        let found = false;
        const walk = (node) => {
            if (found || !node) return;
            if (node === range.endContainer) {
                if (node.nodeType === Node.TEXT_NODE) {
                    offset += (node.nodeValue || '').slice(0, range.endOffset).replace(/\u200B/g, '').length;
                } else {
                    for (let i = 0; i < range.endOffset && i < node.childNodes.length; i++) {
                        offset += nodeSerializedLen(node.childNodes[i]);
                    }
                }
                found = true;
                return;
            }
            if (node.nodeType === Node.TEXT_NODE) {
                offset += (node.nodeValue || '').replace(/\u200B/g, '').length;
                return;
            }
            if (node.nodeType === Node.ELEMENT_NODE) {
                if (node.tagName === 'IMG') { offset += nodeSerializedLen(node); return; }
                if (node.tagName === 'BR') { offset += 1; return; }
                const isBlock = node !== ce && (node.tagName === 'DIV' || node.tagName === 'P');
                if (isBlock && offset > 0) offset += 1;
                for (let ch = node.firstChild; ch; ch = ch.nextSibling) {
                    walk(ch);
                    if (found) return;
                }
            }
        };
        walk(ce);
        return offset;
    }

    function setCaretOffset(ce, targetOffset) {
        const sel = window.getSelection();
        if (!sel) return;
        const range = document.createRange();
        let rem = Math.max(0, Number(targetOffset) || 0);
        let placed = false;

        const walk = (node) => {
            if (placed || !node) return;
            if (node.nodeType === Node.TEXT_NODE) {
                const raw = node.nodeValue || '';
                let cleanSeen = 0;
                for (let i = 0; i < raw.length; i++) {
                    if (cleanSeen >= rem) {
                        range.setStart(node, i);
                        range.collapse(true);
                        placed = true;
                        return;
                    }
                    if (raw[i] !== '\u200B') cleanSeen++;
                }
                if (cleanSeen >= rem) {
                    range.setStart(node, raw.length);
                    range.collapse(true);
                    placed = true;
                    return;
                }
                rem -= cleanSeen;
                return;
            }
            if (node.nodeType === Node.ELEMENT_NODE) {
                if (node.tagName === 'IMG' || node.tagName === 'BR') {
                    const len = nodeSerializedLen(node);
                    const idx = Array.prototype.indexOf.call(node.parentNode.childNodes, node);
                    if (rem === 0) {
                        range.setStart(node.parentNode, idx);
                        range.collapse(true);
                        placed = true;
                        return;
                    }
                    if (rem <= len) {
                        range.setStart(node.parentNode, idx + 1);
                        range.collapse(true);
                        placed = true;
                        return;
                    }
                    rem -= len;
                    return;
                }
                for (let ch = node.firstChild; ch; ch = ch.nextSibling) {
                    walk(ch);
                    if (placed) return;
                }
            }
        };
        walk(ce);
        if (!placed) {
            range.selectNodeContents(ce);
            range.collapse(false);
        }
        sel.removeAllRanges();
        sel.addRange(range);
    }

    function createEmojiImgNode(custom) {
        const img = document.createElement('img');
        img.className = 'composer-ce-emoji';
        img.src = custom.img;
        img.alt = `:${custom.name}:`;
        img.title = `:${custom.name}:`;
        img.setAttribute('data-shortcode', `:${custom.name}:`);
        img.setAttribute('draggable', 'false');
        return img;
    }

    function renderValueIntoCE(ce, rawVal, keepCaretAt = null) {
        const text = String(rawVal || '');
        if (!text) {
            ce.innerHTML = '';
            return;
        }
        const customMap = getCustomMap();
        const frag = document.createDocumentFragment();
        const lines = text.split('\n');
        lines.forEach((line, li) => {
            if (li > 0) frag.appendChild(document.createElement('br'));
            const re = /:([a-zA-Z0-9_+-]{2,32}):/g;
            let last = 0;
            let m;
            while ((m = re.exec(line)) !== null) {
                if (m.index > last) frag.appendChild(document.createTextNode(line.slice(last, m.index)));
                const low = m[1].toLowerCase();
                const c = customMap.get(low);
                if (c) {
                    frag.appendChild(createEmojiImgNode(c));
                } else {
                    const uni = getStdChar(low);
                    frag.appendChild(document.createTextNode(uni || m[0]));
                }
                last = m.index + m[0].length;
            }
            if (last < line.length) frag.appendChild(document.createTextNode(line.slice(last)));
        });
        ce.innerHTML = '';
        ce.appendChild(frag);
        if (keepCaretAt !== null && document.activeElement === ce) {
            setCaretOffset(ce, keepCaretAt);
        }
    }

    // Converts any closed :shortcode: right before the caret into an inline <img> (custom) or Unicode (standard)!
    function convertClosedShortcodesInCE(ce) {
        const sel = window.getSelection();
        if (!sel || !sel.rangeCount || !ce.contains(sel.anchorNode)) return false;
        const node = sel.anchorNode;
        if (node.nodeType !== Node.TEXT_NODE) return false;
        const off = sel.anchorOffset;
        const txt = node.nodeValue || '';
        const before = txt.slice(0, off);
        const m = /(^|[\s(]):([a-zA-Z0-9_+-]{2,32}):$/.exec(before);
        if (!m) return false;
        const code = m[2].toLowerCase();
        const custom = getCustomMap().get(code);
        const uni = custom ? '' : getStdChar(code);
        if (!custom && !uni) return false;

        const tokenLen = m[2].length + 2;
        const start = off - tokenLen;
        const head = txt.slice(0, start);
        const tail = txt.slice(off);
        const parent = node.parentNode;

        if (custom) {
            const img = createEmojiImgNode(custom);
            const afterText = document.createTextNode(tail.startsWith(' ') ? tail : (' ' + tail));
            if (head) {
                node.nodeValue = head;
                parent.insertBefore(img, node.nextSibling);
                parent.insertBefore(afterText, img.nextSibling);
            } else {
                parent.insertBefore(img, node);
                parent.insertBefore(afterText, node);
                parent.removeChild(node);
            }
            const r = document.createRange();
            r.setStart(afterText, 1);
            r.collapse(true);
            sel.removeAllRanges();
            sel.addRange(r);
        } else {
            node.nodeValue = head + uni + tail;
            const r = document.createRange();
            r.setStart(node, head.length + uni.length);
            r.collapse(true);
            sel.removeAllRanges();
            sel.addRange(r);
        }
        return true;
    }

    function upgradeInput(inp) {
        if (!inp || !TARGET_IDS.has(inp.id) || editors.has(inp)) return;
        const proto = inp.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const nativeValDesc = Object.getOwnPropertyDescriptor(proto, 'value');
        if (!nativeValDesc) return;

        const ce = document.createElement('div');
        ce.className = `rich-emoji-composer ${inp.id === 'roomChatInput' ? 'is-single-line' : ''}`;
        ce.contentEditable = 'true';
        ce.setAttribute('role', 'textbox');
        ce.setAttribute('aria-multiline', inp.tagName === 'TEXTAREA' ? 'true' : 'false');
        ce.setAttribute('data-for', inp.id);
        ce.setAttribute('data-placeholder', inp.placeholder || '');
        ce.setAttribute('spellcheck', 'true');

        inp.classList.add('rich-composer-native-hidden');
        inp.parentNode.insertBefore(ce, inp.nextSibling);

        const rec = { ce, nativeValDesc, syncing: false, lastCaret: 0 };
        editors.set(inp, rec);

        // Render any initial value
        const initVal = nativeValDesc.get.call(inp);
        if (initVal) renderValueIntoCE(ce, initVal);

        // Proxy .value transparently
        Object.defineProperty(inp, 'value', {
            configurable: true,
            get() {
                if (ce.isConnected) return serializeCE(ce);
                return nativeValDesc.get.call(inp);
            },
            set(v) {
                const s = String(v ?? '');
                nativeValDesc.set.call(inp, s);
                if (ce.isConnected && !rec.syncing) {
                    const wasFocused = document.activeElement === ce;
                    renderValueIntoCE(ce, s, wasFocused ? s.length : null);
                }
            }
        });

        // Proxy selectionStart / selectionEnd / setSelectionRange / focus / getBoundingClientRect
        Object.defineProperty(inp, 'selectionStart', {
            configurable: true,
            get() { return ce.isConnected ? getCaretOffset(ce) : 0; }
        });
        Object.defineProperty(inp, 'selectionEnd', {
            configurable: true,
            get() { return ce.isConnected ? getCaretOffset(ce) : 0; }
        });
        inp.setSelectionRange = (start) => {
            if (ce.isConnected) setCaretOffset(ce, start);
        };
        inp.focus = () => {
            if (ce.isConnected) ce.focus();
        };
        inp.getBoundingClientRect = () => ce.isConnected ? ce.getBoundingClientRect() : HTMLElement.prototype.getBoundingClientRect.call(inp);

        // Sync placeholder dynamically if changed
        const phObs = new MutationObserver(() => {
            if (inp.placeholder !== ce.getAttribute('data-placeholder')) {
                ce.setAttribute('data-placeholder', inp.placeholder || '');
            }
        });
        phObs.observe(inp, { attributes: true, attributeFilter: ['placeholder'] });

        const syncToNative = (emitNativeInput = true) => {
            rec.syncing = true;
            const serialized = serializeCE(ce);
            nativeValDesc.set.call(inp, serialized);
            rec.syncing = false;
            if (emitNativeInput) {
                inp.dispatchEvent(new Event('input', { bubbles: true }));
            }
        };

        ce.addEventListener('input', () => {
            convertClosedShortcodesInCE(ce);
            // Keep placeholder clean when browser leaves lone <br>
            if (!serializeCE(ce) && ce.innerHTML) ce.innerHTML = '';
            syncToNative(true);
            handleEmojiACCheck(inp);
        });

        ce.addEventListener('paste', (e) => {
            // Let image/file paste pass through to embeds-composer-v23 if files present
            const items = Array.from(e.clipboardData?.items || []);
            const files = items.filter((it) => it.kind === 'file').map((it) => it.getAsFile()).filter(Boolean);
            if (files.length && window.ZaynoraEmbedsV23?.addFiles && (inp.id === 'commMsgInput' || inp.id === 'dmMessageInput')) {
                e.preventDefault();
                window.ZaynoraEmbedsV23.addFiles(inp.id === 'commMsgInput' ? 'comm' : 'dm', files);
                return;
            }
            e.preventDefault();
            const text = e.clipboardData?.getData('text/plain') || '';
            if (!text) return;
            const cur = serializeCE(ce);
            const pos = getCaretOffset(ce);
            const next = cur.slice(0, pos) + text + cur.slice(pos);
            renderValueIntoCE(ce, next, pos + text.length);
            syncToNative(true);
            handleEmojiACCheck(inp);
        });

        ce.addEventListener('keydown', (e) => {
            // 1. Emoji autocomplete popup owns Arrows / Enter / Tab / Escape
            if (st.items.length && document.getElementById('emojiAcPop')) {
                if (e.key === 'ArrowDown') { e.preventDefault(); e.stopImmediatePropagation(); st.idx = (st.idx + 1) % st.items.length; openPop(inp); return; }
                if (e.key === 'ArrowUp') { e.preventDefault(); e.stopImmediatePropagation(); st.idx = (st.idx - 1 + st.items.length) % st.items.length; openPop(inp); return; }
                if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); e.stopImmediatePropagation(); pick(st.idx); return; }
                if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closePop(); return; }
            }
            // 2. Slash autocomplete popup owns Arrows / Enter / Tab / Escape
            const sPop = document.getElementById('slashAutocompletePop');
            if (sPop && window.ZaynoraSlash?.handleKeydown?.(e, inp)) return;

            // 3. Mention autocomplete popup
            const mPop = document.getElementById('mentionAutocompletePop');
            if (mPop && !mPop.classList.contains('hidden') && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === 'Tab' || e.key === 'Escape')) {
                // Let mention popup handle via synthetic keydown on native input
                const fwd = new KeyboardEvent('keydown', { key: e.key, code: e.code, shiftKey: e.shiftKey, bubbles: true, cancelable: true });
                inp.dispatchEvent(fwd);
                if (fwd.defaultPrevented || e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); return; }
            }

            // 4. Enter (no Shift) submits message!
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                syncToNative(false);
                const fwd = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true });
                inp.dispatchEvent(fwd);
            }
        });
    }

    function scanAndUpgrade() {
        TARGET_IDS.forEach((id) => {
            const el = document.getElementById(id);
            if (el) upgradeInput(el);
        });
    }

    /* ==================== :EMOJI AUTOCOMPLETE POPUP ==================== */

    function closePop() {
        document.getElementById('emojiAcPop')?.remove();
        st.items = []; st.idx = 0; st.tokenStart = -1; st.tokenEnd = -1; st.query = '';
    }

    function openPop(inp) {
        let pop = document.getElementById('emojiAcPop');
        if (!pop) {
            pop = document.createElement('div');
            pop.id = 'emojiAcPop';
            pop.className = 'mention-ac-pop emoji-ac-pop';
            document.body.appendChild(pop);
        }
        const r = inp.getBoundingClientRect();
        const w = Math.min(Math.max(320, Math.round(r.width)), Math.min(540, window.innerWidth - 24));
        const left = Math.max(12, Math.min(r.left, window.innerWidth - w - 12));
        pop.style.left = `${left}px`;
        pop.style.bottom = `${Math.max(12, window.innerHeight - r.top + 8)}px`;
        pop.style.width = `${w}px`;
        pop.innerHTML = `<div class="mac-head">:${esc(st.query)} ile eşleşen emoji</div>` + st.items.map((it, idx) => `
            <button type="button" class="mac-item emoji-ac-item ${idx === st.idx ? 'active' : ''}" data-eidx="${idx}" onmousedown="event.preventDefault();ZaynoraEmojiAC.pick(${idx})">
                ${it.custom
                    ? `<img class="eac-img" src="${esc(it.img)}" alt=":${esc(it.name)}:">`
                    : `<span class="eac-uni">${it.char}</span>`}
                <span class="mono eac-code">:${esc(it.name)}:</span>
                ${it.commName ? `<span class="eac-src">${esc(it.commName)}</span>` : ''}
            </button>`).join('');
    }

    function pick(idx) {
        const inp = st.activeInput;
        const item = st.items[idx];
        if (!inp || !item || st.tokenStart < 0) { closePop(); return; }
        const val = inp.value || '';
        const insert = item.custom ? `:${item.name}: ` : `${item.char} `;
        const nextVal = val.slice(0, st.tokenStart) + insert + val.slice(st.tokenEnd);
        const nextPos = st.tokenStart + insert.length;
        closePop();
        const rec = editors.get(inp);
        if (rec && rec.ce.isConnected) {
            rec.ce.focus();
            renderValueIntoCE(rec.ce, nextVal, nextPos);
            rec.syncing = true;
            rec.nativeValDesc.set.call(inp, nextVal);
            rec.syncing = false;
            inp.dispatchEvent(new Event('input', { bubbles: true }));
        } else {
            inp.value = nextVal;
            inp.focus();
            try { inp.setSelectionRange(nextPos, nextPos); } catch (_) {}
        }
    }

    function insertShortcodeAtCaret(inp, rawName) {
        if (!inp || !rawName) return false;
        const code = String(rawName).replace(/^:+|:+$/g, '').trim();
        if (!code) return false;
        const rec = editors.get(inp);
        const custom = getCustomMap().get(code.toLowerCase());
        const uni = custom ? '' : getStdChar(code);
        const insert = custom ? `:${custom.name}: ` : (uni ? `${uni} ` : `:${code}: `);
        if (rec && rec.ce.isConnected) {
            const cur = serializeCE(rec.ce);
            const pos = document.activeElement === rec.ce ? getCaretOffset(rec.ce) : cur.length;
            const sep = (pos > 0 && cur[pos - 1] !== ' ' && cur[pos - 1] !== '\n') ? ' ' : '';
            const nextVal = cur.slice(0, pos) + sep + insert + cur.slice(pos);
            const nextPos = pos + sep.length + insert.length;
            rec.ce.focus();
            renderValueIntoCE(rec.ce, nextVal, nextPos);
            rec.syncing = true;
            rec.nativeValDesc.set.call(inp, nextVal);
            rec.syncing = false;
            inp.dispatchEvent(new Event('input', { bubbles: true }));
            return true;
        }
        return false;
    }

    function handleEmojiACCheck(inp) {
        if (!inp || !TARGET_IDS.has(inp.id)) return;
        st.activeInput = inp;
        const val = inp.value || '';
        const caret = inp.selectionStart ?? val.length;
        const before = val.slice(0, caret);
        const m = /(^|[\s(]):([a-zA-Z0-9_+-]{2,28})$/.exec(before);
        if (!m) { closePop(); return; }
        const q = m[2];
        const matches = getAllMatches(q);
        if (!matches.length) { closePop(); return; }
        st.query = q;
        st.items = matches;
        st.idx = 0;
        st.tokenStart = caret - (q.length + 1);
        st.tokenEnd = caret;
        openPop(inp);
    }

    document.addEventListener('pointerdown', (e) => {
        const pop = document.getElementById('emojiAcPop');
        if (pop && !pop.contains(e.target) && !e.target?.closest?.('.rich-emoji-composer')) closePop();
    });

    // Auto-upgrade dynamically rendered chat inputs (#commMsgInput, #dmMessageInput, #roomChatInput)
    const domObs = new MutationObserver(() => scanAndUpgrade());
    if (document.body) {
        scanAndUpgrade();
        domObs.observe(document.body, { childList: true, subtree: true });
    } else {
        document.addEventListener('DOMContentLoaded', () => {
            scanAndUpgrade();
            domObs.observe(document.body, { childList: true, subtree: true });
        });
    }

    return { pick, closePop, insertShortcodeAtCaret, scanAndUpgrade, STD_MAP };
})();
