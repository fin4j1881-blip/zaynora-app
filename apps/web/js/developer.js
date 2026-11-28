/* ZAYNORA Bot Geliştirici Portalı (/api & /api/docs) */
window.DevPortal = (() => {
    'use strict';

    const TAG_PRESETS = ['Müzik', 'Moderasyon', 'Eğlence', 'Yardımcı', 'Ekonomi', 'Ses', 'Oyun', 'Bildirim'];
    const BOT_COLORS = ['#5865F2', '#7C9BFF', '#22C55E', '#D97757', '#A855F7', '#0EA5E9'];
    const PERMS = [
        { bit: 1, name: 'Kanalları Görüntüle', desc: 'Kanalları okuyup Gateway olaylarını alır.' },
        { bit: 2, name: 'Mesaj Gönder', desc: 'Metin kanallarına bot mesajı gönderebilir.' },
        { bit: 4, name: 'Kanalları Yönet', desc: 'Kanal, kategori ve rolleri yönetebilir.' },
        { bit: 8, name: 'Mesajları Yönet', desc: 'Diğer üyelerin mesajlarını silebilir.' },
        { bit: 16, name: 'Üyeleri Yasakla (Ban)', desc: 'Üyeleri sunucudan yasaklayabilir ve yasağı kaldırabilir.' },
        { bit: 32, name: 'Üyeleri At (Kick)', desc: 'Kurucu dışındaki üyeleri sunucudan çıkarabilir.' },
        { bit: 64, name: 'Dosya Yükle', desc: 'Metin kanallarına dosya ve görsel ekleyebilir.' },
        { bit: 128, name: 'Sesli Kanaldan At', desc: 'Üyelerin sesli kanal bağlantısını kesebilir.' },
        { bit: 256, name: 'Takma Adları Yönet', desc: 'Sunucu içi üye takma adlarını değiştirebilir.' },
        { bit: 512, name: 'Üyeleri Sustur (Ses)', desc: 'Sesli kanaldaki üyelerin mikrofonunu susturabilir.' },
        { bit: 1024, name: 'Üyeleri Sağırlaştır (Ses)', desc: 'Sesli kanaldaki üyelerin hoparlörünü kapatabilir.' },
        { bit: 2048, name: 'Tepki Ekle', desc: 'Mesajlara emoji tepkisi ekleyip kaldırabilir.' },
        { bit: 4096, name: 'Üyeleri Taşı (Ses)', desc: 'Sesli kanaldaki üyeleri başka sesli kanala taşıyabilir.' },
    { bit: 8192, name: 'Bağlan (Ses)', desc: 'Ses kanallarına katılıp dinleyebilir.' },
    { bit: 16384, name: 'Konuş (Ses)', desc: 'Ses kanallarında konuşup mikrofon açabilir.' },
    { bit: 32768, name: 'Ekran Paylaşma (Ses)', desc: 'Ses kanallarında ekran paylaşımı yapabilir.' },
    { bit: 65536, name: '@everyone ve Rollerden Bahset', desc: '@everyone, @here ve rolleri etiketleyebilir.' },
        { bit: 8192, name: 'Bağlan (Ses)', desc: 'Ses kanallarına katılabilir ve başkalarını dinleyebilir.' },
        { bit: 16384, name: 'Konuş (Ses)', desc: 'Ses kanallarında konuşabilir ve mikrofon açabilir.' },
        { bit: 32768, name: 'Ekran Paylaşma (Ses)', desc: 'Ses kanallarında ekran paylaşımı yapabilir.' },
        { bit: 65536, name: '@everyone, @here ve Tüm Roller', desc: '@everyone, @here ve sunucudaki tüm rollerden bahsedebilir.' }
    ];

    const state = {
        section: window.location.pathname.startsWith('/api/docs') ? 'docs' : 'bots',
        theme: localStorage.getItem('zaynora_theme') || 'dark',
        me: null,
        bots: [],
        ownedCommunities: [],
        selectedBotId: '',
        subTab: 'profile',
        revealedToken: '',
        inviteTarget: null,
        installCommId: '',
        installPerms: 3,
        draft: null
    };

    const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    function applyTheme(t) {
        state.theme = t;
        localStorage.setItem('zaynora_theme', t);
        document.documentElement.setAttribute('data-theme', t);
        const ico = document.getElementById('devThemeIcon');
        if (ico) ico.textContent = t === 'dark' ? 'light_mode' : 'dark_mode';
    }

    function toggleTheme() { applyTheme(state.theme === 'dark' ? 'light' : 'dark'); }

    function toast(msg) {
        const el = document.getElementById('devToast');
        if (!el) return;
        el.textContent = msg;
        el.classList.remove('hidden');
        clearTimeout(toast._t);
        toast._t = setTimeout(() => el.classList.add('hidden'), 2600);
    }

    function openModal(id) { document.getElementById(id)?.classList.remove('hidden'); }
    function closeModal(id) { document.getElementById(id)?.classList.add('hidden'); }

    async function api(url, opts = {}) {
        const token = localStorage.getItem('zaynora_token') || '';
        const headers = { ...(opts.headers || {}) };
        if (token) headers['Authorization'] = `Bearer ${token}`;
        if (opts.body && !(opts.body instanceof FormData) && !headers['Content-Type']) {
            headers['Content-Type'] = 'application/json';
        }
        const res = await fetch(url, { ...opts, headers });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        return data;
    }

    function setSection(sec, push = true) {
        state.section = sec === 'docs' ? 'docs' : 'bots';
        document.querySelectorAll('.dev-nav-tab[data-sec]').forEach((b) => {
            b.classList.toggle('active', b.getAttribute('data-sec') === state.section);
        });
        if (push) {
            const target = state.section === 'docs' ? '/api/docs' : '/api';
            if (window.location.pathname !== target) history.pushState({ sec: state.section }, '', target);
        }
        render();
    }

    function renderUserBadge() {
        const wrap = document.getElementById('devUserBadgeWrap');
        if (!wrap) return;
        const me = state.me;
        if (!me) {
            wrap.innerHTML = `<a class="dev-btn dev-btn-primary small" href="/kesfet"><span class="ms-icon">login</span><span>Giriş Yap</span></a>`;
            return;
        }
        const avInner = me.avatar_url
            ? `<img src="${esc(me.avatar_url)}" alt="${esc(me.display_name)}">`
            : esc((me.display_name || me.username || 'U')[0].toUpperCase());
        const dotCls = me.status === 'dnd' ? 'dnd' : (me.status === 'offline' ? 'offline' : '');
        wrap.innerHTML = `
            <div class="dev-user-chip" title="${esc(me.display_name)} (@${esc(me.username)})">
                <div class="dev-user-av-wrap">
                    <div class="dev-user-av" style="background:${esc(me.avatar_color || '#5B76E8')};">${avInner}</div>
                    <span class="dev-user-dot ${dotCls}"></span>
                </div>
                <div class="dev-user-names">
                    <strong>${esc(me.display_name || me.username)}</strong>
                    <span>@${esc(me.username)}</span>
                </div>
            </div>`;
    }

    function syncDraftFromSelected() {
        const bot = state.bots.find((b) => b.public_id === state.selectedBotId);
        if (!bot) { state.draft = null; return; }
        state.draft = {
            public_id: bot.public_id,
            display_name: bot.display_name || '',
            bot_slug: bot.bot_slug || '',
            discriminator: bot.discriminator || '0000',
            short_description: bot.short_description || bot.bio || '',
            long_description: bot.long_description || bot.bio || '',
            tags: Array.isArray(bot.tags) ? [...bot.tags] : [],
            avatar_url: bot.avatar_url || '',
            banner_url: bot.banner_url || '',
            avatar_color: bot.avatar_color || '#5865F2',
            is_public: Boolean(bot.is_public),
            default_permissions: Number(bot.default_permissions || 3),
            redirect_uris: Array.isArray(bot.redirect_uris) ? [...bot.redirect_uris] : [],
            oauth_scopes: ['identify']
        };
    }

    async function loadPortalData() {
        try {
            const boot = await api('/api/bootstrap');
            state.me = boot.me || null;
        } catch (_) {
            state.me = null;
        }
        renderUserBadge();

        const inviteParam = new URLSearchParams(window.location.search).get('invite');
        if (inviteParam) {
            try {
                state.inviteTarget = await api(`/api/dev/bots/${encodeURIComponent(inviteParam)}/public`);
                state.installPerms = Number(state.inviteTarget.default_permissions || 3);
            } catch (err) {
                toast(err.message);
            }
        }

        if (state.me) {
            try {
                const res = await api('/api/dev/bots');
                state.bots = res.bots || [];
                state.ownedCommunities = res.owned_communities || [];
                if (!state.selectedBotId && state.bots.length) state.selectedBotId = state.bots[0].public_id;
                if (state.ownedCommunities.length && !state.installCommId) state.installCommId = state.ownedCommunities[0].public_id;
                syncDraftFromSelected();
            } catch (_) {}
        }
        render();
    }

    function renderInviteScreen(root) {
        const b = state.inviteTarget;
        const comms = state.ownedCommunities;
        const av = b.avatar_url ? `<img src="${esc(b.avatar_url)}" alt="">` : esc((b.display_name || 'B')[0].toUpperCase());
        root.innerHTML = `
            <div class="dev-card" style="max-width:560px;margin:20px auto;">
                <div style="display:flex;align-items:center;gap:14px;margin-bottom:14px;">
                    <div class="dev-bot-av lg" style="background:${esc(b.avatar_color || '#5865F2')};">${av}</div>
                    <div>
                        <h2 style="margin:0;">${esc(b.display_name)}</h2>
                        <div style="font-family:var(--dev-mono);font-size:12.5px;color:var(--dev-primary);">${esc(b.bot_tag || b.public_id)} · @${esc(b.owner_username)}</div>
                        <p style="margin:4px 0 0;font-size:13px;color:var(--dev-muted);">${esc(b.short_description || b.bio)}</p>
                    </div>
                </div>
                ${!state.me ? `<p>Bu botu topluluğuna eklemek için önce ZAYNORA hesabına giriş yapmalısın.</p><a class="dev-btn dev-btn-primary" href="/kesfet">Platforma Git ve Giriş Yap</a>` : !comms.length ? `<p>Kurucusu olduğun bir topluluk bulunamadı. Önce ana platformdan topluluk oluştur.</p>` : `
                    <div style="font-size:12px;font-weight:700;color:var(--dev-muted);margin:10px 0 6px;">HEDEF TOPLULUK SEÇ</div>
                    <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:12px;">
                        ${comms.map((c) => `
                            <button type="button" class="dev-bot-item ${state.installCommId === c.public_id ? 'active' : ''}" onclick="DevPortal.setInstallComm('${esc(c.public_id)}')">
                                <strong style="flex:1;">${esc(c.name)}</strong>
                                <span style="font-family:var(--dev-mono);font-size:11px;">${c.members_count || 0} üye</span>
                            </button>`).join('')}
                    </div>
                    <div style="font-size:12px;font-weight:700;color:var(--dev-muted);margin:10px 0 6px;">BOT İZİNLERİ</div>
                    ${PERMS.map((p) => {
                        const on = (state.installPerms & p.bit) !== 0;
                        return `
                            <div class="dev-switch-row" onclick="DevPortal.toggleInstallPerm(${p.bit})">
                                <div><strong>${p.name}</strong><small>${p.desc}</small></div>
                                <div class="dev-switch ${on ? 'is-on' : ''}"><span class="dev-switch-thumb"></span></div>
                            </div>`;
                    }).join('')}
                    <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:14px;">
                        <a class="dev-btn dev-btn-ghost" href="/api">İptal</a>
                        <button type="button" class="dev-btn dev-btn-primary" onclick="DevPortal.confirmInviteInstall()">Yetkilendir ve Sunucuya Ekle</button>
                    </div>`}
            </div>`;
    }

    function captureProfileInputs() {
        if (!state.draft) return;
        const n = document.getElementById('botDispInput');
        const sl = document.getElementById('botSlugInput');
        const sd = document.getElementById('botShortInput');
        const ld = document.getElementById('botLongInput');
        const ruInputs = document.querySelectorAll('.dev-redir-input');
        if (n) state.draft.display_name = n.value;
        if (sl) state.draft.bot_slug = sl.value;
        if (sd) state.draft.short_description = sd.value;
        if (ld) state.draft.long_description = ld.value;
        if (ruInputs.length) {
            state.draft.redirect_uris = Array.from(ruInputs).map((el) => el.value.trim()).filter(Boolean);
        }
    }

    function renderWorkspace(bot) {
        const d = state.draft;
        const av = d.avatar_url ? `<img src="${esc(d.avatar_url)}" alt="">` : esc((d.display_name || 'B')[0].toUpperCase());
        const inviteUrl = `${location.origin}/api?invite=${encodeURIComponent(bot.public_id)}`;

        let pane = '';
        if (state.subTab === 'profile') {
            pane = `
                <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:16px;padding:14px;border-radius:14px;background:var(--dev-surface-2);border:1px solid var(--dev-border);">
                    <div class="dev-bot-av lg" style="background:${esc(d.avatar_color)};">${av}</div>
                    <div style="flex:1;min-width:180px;">
                        <strong style="font-size:17px;">${esc(d.display_name || bot.display_name)}</strong>
                        <div style="font-family:var(--dev-mono);font-size:12.5px;color:var(--dev-primary);margin-top:2px;">${esc((d.bot_slug || 'bot') + '#' + (d.discriminator || '0000'))}</div>
                        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
                            <label class="dev-btn dev-btn-tonal small" style="cursor:pointer;">
                                <span class="ms-icon">upload</span><span>Logo Yükle</span>
                                <input type="file" accept="image/*" style="display:none;" onchange="DevPortal.uploadAsset(this,'avatar')">
                            </label>
                            <label class="dev-btn dev-btn-tonal small" style="cursor:pointer;">
                                <span class="ms-icon">panorama</span><span>Banner Yükle</span>
                                <input type="file" accept="image/*" style="display:none;" onchange="DevPortal.uploadAsset(this,'banner')">
                            </label>
                        </div>
                    </div>
                </div>

                <div class="dev-form-grid">
                    <label class="dev-field">
                        <span>Bot Adı (Maks 28 karakter)</span>
                        <input type="text" id="botDispInput" maxlength="28" value="${esc(d.display_name)}">
                    </label>
                    <label class="dev-field">
                        <span>Bot Kullanıcı Adı (Etiket: #${esc(d.discriminator)})</span>
                        <div class="dev-slug-box">
                            <input type="text" id="botSlugInput" maxlength="32" value="${esc(d.bot_slug)}" placeholder="muzik_botu">
                            <span class="dev-slug-disc">#${esc(d.discriminator)}</span>
                        </div>
                    </label>
                </div>

                <label class="dev-field">
                    <span>Kısa Açıklama (Keşfet kartlarında görünür · maks 160 karakter)</span>
                    <input type="text" id="botShortInput" maxlength="160" value="${esc(d.short_description)}" placeholder="Müzik çalar, sohbet eder ve sunucunu renklendirir.">
                </label>

                <label class="dev-field">
                    <span>Detaylı Açıklama (Bot profil modalında görünür)</span>
                    <textarea id="botLongInput" rows="4" maxlength="2500" placeholder="Komutlar (!yardım, !cal), özellikler ve kurulum bilgileri...">${esc(d.long_description)}</textarea>
                </label>

                <div class="dev-field">
                    <span>Bot Etiketleri (En fazla 5 etiket seçin)</span>
                    <div class="dev-tags-picker">
                        ${TAG_PRESETS.map((t) => {
                            const on = d.tags.some((x) => x.toLowerCase() === t.toLowerCase());
                            return `<button type="button" class="dev-tag-btn ${on ? 'active' : ''}" onclick="DevPortal.toggleDraftTag('${esc(t)}')">${esc(t)}</button>`;
                        }).join('')}
                    </div>
                </div>

                <div class="dev-field">
                    <span>Vurgu Rengi</span>
                    <div style="display:flex;gap:8px;flex-wrap:wrap;">
                        ${BOT_COLORS.map((col) => `<button type="button" onclick="DevPortal.setDraftColor('${col}')" style="width:26px;height:26px;border-radius:50%;background:${col};border:2px solid ${d.avatar_color === col ? '#fff' : 'transparent'};cursor:pointer;"></button>`).join('')}
                    </div>
                </div>

                <div class="dev-switch-row" onclick="DevPortal.toggleDraftPublic()">
                    <div>
                        <strong>Herkese Açık Bot (Botları Keşfet Dizininde Listele)</strong>
                        <small>Açık olduğunda tüm kullanıcılar /botlar sayfasında görüp kendi sunucularına ekleyebilir.</small>
                    </div>
                    <div class="dev-switch ${d.is_public ? 'is-on' : ''}"><span class="dev-switch-thumb"></span></div>
                </div>

                <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:16px;flex-wrap:wrap;">
                    <button type="button" class="dev-btn dev-btn-danger small" onclick="DevPortal.deleteBot('${esc(bot.public_id)}')"><span class="ms-icon">delete</span><span>Botu Sil</span></button>
                    <button type="button" class="dev-btn dev-btn-primary" onclick="DevPortal.saveBotProfile()"><span class="ms-icon">save</span><span>Profili Kaydet</span></button>
                </div>`;
        } else if (state.subTab === 'token') {
            pane = `
                <h3 style="margin:0 0 8px;">Bot Token &amp; Varsayılan İzinler</h3>
                <p style="margin:0 0 12px;color:var(--dev-muted);font-size:13px;">Tokenini yalnızca sunucu tarafında (Node.js / Python / Go) kullan; tarayıcıya veya GitHub'a koyma.</p>
                <div class="dev-code-box" style="margin-bottom:12px;">Önek: ${esc(bot.token_prefix)}\nGateway WSS: ${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/api/bot/v1/gateway\nREST Base: ${location.origin}/api/bot/v1</div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:18px;">
                    <button type="button" class="dev-btn dev-btn-danger small" onclick="DevPortal.resetToken('${esc(bot.public_id)}')"><span class="ms-icon">refresh</span><span>Tokeni Sıfırla &amp; Yenisini Al</span></button>
                    <button type="button" class="dev-btn dev-btn-tonal small" onclick="DevPortal.setSection('docs')"><span class="ms-icon">menu_book</span><span>API Dokümanlarını Aç</span></button>
                </div>
                <div style="font-size:12px;font-weight:700;color:var(--dev-muted);margin-bottom:8px;">VARSAYILAN BOT İZİNLERİ</div>
                ${PERMS.map((p) => {
                    const on = (d.default_permissions & p.bit) !== 0;
                    return `
                        <div class="dev-switch-row" onclick="DevPortal.toggleDraftPerm(${p.bit})">
                            <div><strong>${p.name}</strong><small>${p.desc}</small></div>
                            <div class="dev-switch ${on ? 'is-on' : ''}"><span class="dev-switch-thumb"></span></div>
                        </div>`;
                }).join('')}
                <div style="display:flex;justify-content:flex-end;margin-top:12px;">
                    <button type="button" class="dev-btn dev-btn-primary" onclick="DevPortal.saveBotProfile()">İzinleri Kaydet</button>
                </div>`;
        } else if (state.subTab === 'oauth2') {
            const firstRedir = (d.redirect_uris && d.redirect_uris[0]) || 'https://ornek-siten.com/callback';
            const scopeStr = (d.oauth_scopes && d.oauth_scopes.length ? d.oauth_scopes : ['identify']).join(' ');
            const oauthUrl = `${location.origin}/oauth2/authorize?client_id=${encodeURIComponent(bot.public_id)}&redirect_uri=${encodeURIComponent(firstRedir)}&scope=${encodeURIComponent(scopeStr)}`;
            pane = `
                <h3 style="margin:0 0 8px;">OAuth2 &amp; Yönlendirme (Redirect URI)</h3>
                <p style="margin:0 0 14px;color:var(--dev-muted);font-size:13px;">Kullanıcıların kendi sitene <strong>ZAYNORA ile Giriş Yap</strong> akışıyla bağlanmasını sağla. Her satıra bir geri dönüş (callback) URL'si ekle.</p>
                <div class="dev-code-box" style="margin-bottom:14px;">Client ID: ${esc(bot.public_id)}\nAuthorize: ${location.origin}/oauth2/authorize\nToken API: POST ${location.origin}/api/oauth2/token\nUser API:  GET  ${location.origin}/api/oauth2/me</div>
                <div class="dev-field">
                    <span>İzinli Yönlendirme Adresleri (Redirect URIs)</span>
                    <div style="display:flex;flex-direction:column;gap:8px;">
                        ${((d.redirect_uris && d.redirect_uris.length) ? d.redirect_uris : ['']).map((uri, idx) => `
                            <div style="display:flex;gap:8px;align-items:center;">
                                <input type="url" class="dev-redir-input" style="flex:1;" value="${esc(uri)}" placeholder="https://siten.com/auth/zaynora/callback" oninput="DevPortal.updateRedirectUri(${idx}, this.value)">
                                <button type="button" class="dev-icon-btn" title="Kaldır" onclick="DevPortal.removeRedirectUri(${idx})"><span class="ms-icon">delete</span></button>
                            </div>`).join('')}
                        <div>
                            <button type="button" class="dev-btn dev-btn-tonal small" onclick="DevPortal.addRedirectUri()">
                                <span class="ms-icon">add</span><span>Yönlendirme Ekle</span>
                            </button>
                        </div>
                    </div>
                </div>
                <div class="dev-field">
                    <span>OAuth2 Kapsamları (Scopes)</span>
                    <div class="dev-tags-picker">
                        ${['identify', 'email'].map((sc) => {
                            const on = (d.oauth_scopes || ['identify']).includes(sc);
                            return `<button type="button" class="dev-tag-btn ${on ? 'active' : ''}" onclick="DevPortal.toggleOAuthScope('${sc}')">${sc}</button>`;
                        }).join('')}
                    </div>
                </div>
                <div class="dev-field">
                    <span>Oluşturulan Yetkilendirme Linki</span>
                    <div class="dev-code-box">${esc(oauthUrl)}</div>
                </div>
                <div style="display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap;margin-top:12px;">
                    <div style="display:flex;gap:8px;flex-wrap:wrap;">
                        <button type="button" class="dev-btn dev-btn-tonal small" onclick="navigator.clipboard?.writeText('${esc(oauthUrl)}');DevPortal.toast('OAuth2 linki kopyalandı')"><span class="ms-icon">content_copy</span><span>Linki Kopyala</span></button>
                        <a class="dev-btn dev-btn-tonal small" href="${esc(oauthUrl)}" target="_blank" rel="noopener"><span class="ms-icon">open_in_new</span><span>Önizle</span></a>
                    </div>
                    <button type="button" class="dev-btn dev-btn-primary" onclick="DevPortal.saveBotProfile()"><span class="ms-icon">save</span><span>Redirect URI Kaydet</span></button>
                </div>`;
        } else if (state.subTab === 'verify') {
            const vr = state.verifyMap?.[bot.public_id];
            const isVer = Boolean(bot.is_verified || vr?.is_verified);
            const req = vr?.request || null;
            const stMap = {
                approved: ['verified', 'Doğrulanmış Resmi Bot', '#22c55e'],
                pending: ['hourglass_top', 'Başvurun İncelemede', '#f59e0b'],
                rejected: ['cancel', 'Son Başvuru Reddedildi', '#ef4444']
            };
            const st = isVer ? stMap.approved : (req && stMap[req.status]) || ['shield', 'Henüz Doğrulanmadı', '#94a3b8'];
            pane = `
                <h3 style="margin:0 0 8px;">Bot Doğrulama Başvurusu</h3>
                <p style="margin:0 0 14px;color:var(--dev-muted);font-size:13px;">Doğrulanan botlar tüm sunucularda <strong>Onaylı Bot</strong> rozeti ve özel tikli <code>BOT</code> etiketiyle öne çıkar.</p>
                <div class="dev-switch-row" style="cursor:default;border-color:${st[2]};margin-bottom:14px;">
                    <div style="display:flex;align-items:center;gap:10px;">
                        <span class="ms-icon" style="color:${st[2]};font-size:24px;">${st[0]}</span>
                        <div>
                            <strong>${st[1]}</strong>
                            <small>${req?.admin_note ? `Yönetici Notu: ${esc(req.admin_note)}` : (isVer ? 'Botunuz güvenlik incelemesinden geçti ve Onaylı Bot rozeti tanımlandı.' : 'Aşağıdaki başvuru formunu doldurup göndererek doğrulama isteği açabilirsiniz.')}</small>
                        </div>
                    </div>
                </div>
                ${!isVer && req?.status !== 'pending' ? `
                    <label class="dev-field">
                        <span>Botun Komutları ve Özellikleri (Örn: /cal, /kayit, moderasyon)</span>
                        <textarea id="verCmdsInput" rows="3" maxlength="1000" placeholder="Botunun sunduğu temel komutları ve işlevleri açıkla..."></textarea>
                    </label>
                    <label class="dev-field">
                        <span>Kimlere Hitap Ediyor? (Hedef Kitle)</span>
                        <input type="text" id="verAudInput" maxlength="400" placeholder="Örn: Müzik toplulukları, oyun sunucuları, yazılım ekipleri...">
                    </label>
                    <label class="dev-field">
                        <span>Kullanım Amacı ve Güvenlik Taahhüdü</span>
                        <textarea id="verPurposeInput" rows="3" maxlength="1200" placeholder="Botun sunucularda hangi ihtiyacı çözdüğünü ve veri kullanımını anlat..."></textarea>
                    </label>
                    <div style="padding:14px 16px;border-radius:14px;background:rgba(239,68,68,.08);border:1px solid rgba(239,68,68,.35);margin:12px 0;">
                        <div style="display:flex;align-items:center;gap:8px;color:#fca5a5;font-weight:800;font-size:13px;margin-bottom:6px;">
                            <span class="ms-icon" style="font-size:18px;">gavel</span><span>Zorunlu Geliştirici Güvenlik &amp; Yasal Uyum Sözleşmesi</span>
                        </div>
                        <ul style="margin:0 0 10px;padding-left:18px;font-size:12.5px;color:var(--dev-text);line-height:1.6;">
                            <li>Botum kullanıcı şifrelerini, oturum tokenlarını veya özel kişisel verileri kesinlikle izinsiz toplamaz ve çalmaz.</li>
                            <li>Botumda spam, dolandırıcılık, zararlı yazılım, yasa dışı içerik veya platform hız sınırlarını aşan kötüye kullanım bulunmaz.</li>
                            <li>İhlal tespit edilmesi halinde botumun ve geliştirici hesabımın kalıcı olarak kapatılacağını kabul ediyorum.</li>
                        </ul>
                        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px;font-weight:700;">
                            <input type="checkbox" id="verAgreeChk" style="width:17px;height:17px;accent-color:var(--dev-primary);">
                            <span>Yukarıdaki güvenlik kurallarını okudum ve kabul ediyorum.</span>
                        </label>
                    </div>
                    <div class="dev-err" id="verBotErr"></div>
                    <div style="display:flex;justify-content:flex-end;margin-top:10px;">
                        <button type="button" class="dev-btn dev-btn-primary" onclick="DevPortal.submitVerifyRequest('${esc(bot.public_id)}')"><span class="ms-icon">verified</span><span>Doğrulama Başvurusu Gönder</span></button>
                    </div>` : ''}`;
        } else {
            pane = `
                <h3 style="margin:0 0 8px;">Sunucular &amp; Davet Bağlantısı</h3>
                <div class="dev-code-box" style="margin-bottom:10px;">${esc(inviteUrl)}</div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:18px;">
                    <button type="button" class="dev-btn dev-btn-primary small" onclick="navigator.clipboard?.writeText('${esc(inviteUrl)}');DevPortal.toast('Davet linki kopyalandı')"><span class="ms-icon">content_copy</span><span>Davet Linkini Kopyala</span></button>
                    <a class="dev-btn dev-btn-tonal small" href="/botlar">Botları Keşfet'te Gör</a>
                </div>
                ${state.ownedCommunities.length ? `
                    <div style="font-size:12px;font-weight:700;color:var(--dev-muted);margin-bottom:8px;">KENDİ SUNUCULARINA TEK TIKLA EKLE</div>
                    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:18px;">
                        ${state.ownedCommunities.map((c) => `<button type="button" class="dev-btn dev-btn-tonal small" onclick="DevPortal.quickInstall('${esc(bot.public_id)}','${esc(c.public_id)}')">+ ${esc(c.name)}</button>`).join('')}
                    </div>` : ''}
                <div style="font-size:12px;font-weight:700;color:var(--dev-muted);margin-bottom:8px;">BULUNDUĞU SUNUCULAR (${(bot.guilds || []).length})</div>
                ${(bot.guilds || []).length ? bot.guilds.map((g) => `
                    <div class="dev-switch-row" style="cursor:default;">
                        <div><strong>${esc(g.name)}</strong><small>${esc(g.public_id)} · ${g.members_count} üye</small></div>
                        <button type="button" class="dev-btn dev-btn-danger small" onclick="DevPortal.uninstallBot('${esc(bot.public_id)}','${esc(g.public_id)}')">Çıkar</button>
                    </div>`).join('') : `<p style="color:var(--dev-muted);font-size:13px;">Henüz hiçbir topluluğa eklenmemiş.</p>`}`;
        }

        return `
            <div class="dev-card dev-workspace">
                <nav class="dev-subnav">
                    <button type="button" class="dev-subnav-btn ${state.subTab === 'profile' ? 'active' : ''}" onclick="DevPortal.setSubTab('profile')"><span class="ms-icon">badge</span><span>Profil &amp; Etiket</span></button>
                    <button type="button" class="dev-subnav-btn ${state.subTab === 'token' ? 'active' : ''}" onclick="DevPortal.setSubTab('token')"><span class="ms-icon">key</span><span>Token &amp; İzinler</span></button>
                    <button type="button" class="dev-subnav-btn ${state.subTab === 'oauth2' ? 'active' : ''}" onclick="DevPortal.setSubTab('oauth2')"><span class="ms-icon">verified_user</span><span>OAuth2 &amp; Redirect</span></button>
                    <button type="button" class="dev-subnav-btn ${state.subTab === 'verify' ? 'active' : ''}" onclick="DevPortal.setSubTab('verify')"><span class="ms-icon">verified</span><span>Botu Doğrula</span></button>
                    <button type="button" class="dev-subnav-btn ${state.subTab === 'guilds' ? 'active' : ''}" onclick="DevPortal.setSubTab('guilds')"><span class="ms-icon">hub</span><span>Sunucular &amp; Davet</span></button>
                </nav>
                <div class="dev-pane-anim" style="min-width:0;">${pane}</div>
            </div>`;
    }

    function render() {
        const root = document.getElementById('devRoot');
        if (!root) return;
        if (state.section === 'docs') { window.DevDocs?.render(root); return; }
        if (state.inviteTarget) { renderInviteScreen(root); return; }
        if (!state.me) {
            root.innerHTML = `
                <div class="dev-card" style="max-width:560px;margin:30px auto;text-align:center;">
                    <span class="ms-icon" style="font-size:44px;color:var(--dev-primary);">smart_toy</span>
                    <h2 style="margin:10px 0 6px;">ZAYNORA Bot Geliştirici Portalı</h2>
                    <p style="color:var(--dev-muted);font-size:14px;">Kendi botunu oluşturup token almak için önce ZAYNORA hesabınla giriş yap. Dilersen sağ üstten API dokümantasyonunu giriş yapmadan da inceleyebilirsin.</p>
                    <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:14px;">
                        <a class="dev-btn dev-btn-primary" href="/kesfet">Platforma Git ve Giriş Yap</a>
                        <button type="button" class="dev-btn dev-btn-tonal" onclick="DevPortal.setSection('docs')">API Dokümantasyonunu Oku</button>
                    </div>
                </div>`;
            return;
        }
        const selected = state.bots.find((b) => b.public_id === state.selectedBotId) || state.bots[0];
        if (selected && (!state.draft || state.draft.public_id !== selected.public_id)) {
            state.selectedBotId = selected.public_id;
            syncDraftFromSelected();
        }
        root.innerHTML = `
            <div class="dev-shell">
                <aside class="dev-card">
                    <div class="dev-list-head">
                        <h2>Botlarım (${state.bots.length})</h2>
                        <button type="button" class="dev-btn dev-btn-primary small" onclick="DevPortal.openCreateModal()"><span class="ms-icon">add</span><span>Yeni Bot</span></button>
                    </div>
                    <div class="dev-bot-items">
                        ${state.bots.length ? state.bots.map((b) => {
                            const av = b.avatar_url ? `<img src="${esc(b.avatar_url)}" alt="">` : esc((b.display_name || 'B')[0].toUpperCase());
                            return `
                                <button type="button" class="dev-bot-item ${selected && selected.public_id === b.public_id ? 'active' : ''}" onclick="DevPortal.selectBot('${esc(b.public_id)}')">
                                    <div class="dev-bot-av" style="background:${esc(b.avatar_color || '#5865F2')};">${av}</div>
                                    <div class="dev-bot-meta">
                                        <strong>${esc(b.display_name)}</strong>
                                        <span>${esc(b.bot_tag || b.public_id)}</span>
                                    </div>
                                    <span class="dev-dot ${b.is_online_ws ? 'online' : ''}" title="${b.is_online_ws ? 'Gateway Bağlı' : 'Çevrimdışı'}"></span>
                                </button>`;
                        }).join('') : `<p style="font-size:13px;color:var(--dev-muted);margin:6px 0 0;">Henüz botun yok. "Yeni Bot" ile hemen oluştur!</p>`}
                    </div>
                </aside>
                <div>${selected ? renderWorkspace(selected) : `<div class="dev-card">Soldan yeni bir bot oluştur veya API Dokümantasyonu sekmesine göz at.</div>`}</div>
            </div>`;
    }

    function openCreateModal() {
        document.getElementById('newBotName').value = '';
        document.getElementById('newBotSlug').value = '';
        document.getElementById('newBotShortDesc').value = '';
        document.getElementById('newBotLongDesc').value = '';
        document.getElementById('createBotErr').textContent = '';
        openModal('createBotModal');
    }

    async function submitCreateBot() {
        const display_name = document.getElementById('newBotName').value.trim();
        const bot_slug = document.getElementById('newBotSlug').value.trim();
        const short_description = document.getElementById('newBotShortDesc').value.trim();
        const long_description = document.getElementById('newBotLongDesc').value.trim();
        const errEl = document.getElementById('createBotErr');
        errEl.textContent = '';
        try {
            const res = await api('/api/dev/bots', {
                method: 'POST',
                body: JSON.stringify({ display_name, bot_slug, short_description, long_description })
            });
            closeModal('createBotModal');
            state.selectedBotId = res.bot.public_id;
            state.revealedToken = res.token;
            document.getElementById('tokenRevealValue').textContent = res.token;
            openModal('tokenRevealModal');
            await loadPortalData();
        } catch (err) {
            errEl.textContent = err.message;
        }
    }

    async function uploadAsset(inp, kind) {
        let file = inp.files?.[0];
        if (!file || !state.draft) return;
        inp.value = '';
        if (kind === 'avatar' && window.ZaynoraImageCropper?.cropFile) {
            file = await window.ZaynoraImageCropper.cropFile(file, { title: 'Bot Profil Fotoğrafını Kırp', shape: 'circle' });
            if (!file) return;
        }
        captureProfileInputs();
        const fd = new FormData();
        fd.append('file', file);
        try {
            const res = await api('/api/upload', { method: 'POST', body: fd });
            if (kind === 'avatar') state.draft.avatar_url = res.url;
            else state.draft.banner_url = res.url;
            render();
            toast('Görsel yüklendi, Profili Kaydet ile kalıcı yap.');
        } catch (err) {
            toast(err.message);
        }
    }

    async function saveBotProfile() {
        captureProfileInputs();
        if (!state.draft) return;
        try {
            const res = await api(`/api/dev/bots/${encodeURIComponent(state.draft.public_id)}`, {
                method: 'PUT',
                body: JSON.stringify({
                    display_name: state.draft.display_name,
                    bot_slug: state.draft.bot_slug,
                    short_description: state.draft.short_description,
                    long_description: state.draft.long_description,
                    tags: state.draft.tags,
                    avatar_url: state.draft.avatar_url,
                    banner_url: state.draft.banner_url,
                    avatar_color: state.draft.avatar_color,
                    is_public: state.draft.is_public,
                    default_permissions: state.draft.default_permissions,
                    redirect_uris: state.draft.redirect_uris
                })
            });
            toast(`Kaydedildi (${res.bot.bot_tag || res.bot.public_id})`);
            await loadPortalData();
        } catch (err) {
            toast(err.message);
        }
    }

    return {
        init: () => {
            applyTheme(state.theme);
            document.querySelectorAll('.dev-nav-tab[data-sec]').forEach((b) => {
                b.classList.toggle('active', b.getAttribute('data-sec') === state.section);
            });
            window.addEventListener('popstate', () => {
                setSection(window.location.pathname.startsWith('/api/docs') ? 'docs' : 'bots', false);
            });
            loadPortalData();
        },
        setSection,
        toggleTheme,
        toast,
        openModal,
        closeModal,
        openCreateModal,
        submitCreateBot,
        selectBot: (id) => { state.selectedBotId = id; syncDraftFromSelected(); render(); },
        setSubTab: (t) => {
            captureProfileInputs();
            state.subTab = t;
            render();
            if (t === 'verify' && state.selectedBotId) {
                api(`/api/dev/bots/${encodeURIComponent(state.selectedBotId)}/verify-request`)
                    .then((res) => { state.verifyMap = state.verifyMap || {}; state.verifyMap[state.selectedBotId] = res; render(); })
                    .catch(() => {});
            }
        },
        submitVerifyRequest: async (id) => {
            const errEl = document.getElementById('verBotErr');
            if (errEl) errEl.textContent = '';
            const agreed = Boolean(document.getElementById('verAgreeChk')?.checked);
            if (!agreed) { if (errEl) errEl.textContent = 'Devam etmek için geliştirici güvenlik sözleşmesini onaylamalısınız.'; return; }
            try {
                await api(`/api/dev/bots/${encodeURIComponent(id)}/verify-request`, {
                    method: 'POST',
                    body: JSON.stringify({
                        commands_summary: document.getElementById('verCmdsInput')?.value || '',
                        target_audience: document.getElementById('verAudInput')?.value || '',
                        purpose: document.getElementById('verPurposeInput')?.value || '',
                        agreed_terms: agreed
                    })
                });
                toast('Doğrulama başvurusu gönderildi!');
                const res = await api(`/api/dev/bots/${encodeURIComponent(id)}/verify-request`);
                state.verifyMap = state.verifyMap || {};
                state.verifyMap[id] = res;
                render();
            } catch (err) {
                if (errEl) errEl.textContent = err.message;
            }
        },
        runConfirmAction: async () => {
            const fn = state._confirmAction;
            state._confirmAction = null;
            closeModal('devConfirmModal');
            if (typeof fn === 'function') await fn();
        },
        toggleDraftTag: (t) => {
            captureProfileInputs();
            if (!state.draft) return;
            const idx = state.draft.tags.findIndex((x) => x.toLowerCase() === t.toLowerCase());
            if (idx >= 0) state.draft.tags.splice(idx, 1);
            else if (state.draft.tags.length < 5) state.draft.tags.push(t);
            else toast('En fazla 5 etiket seçilebilir.');
            render();
        },
        setDraftColor: (c) => { captureProfileInputs(); if (state.draft) { state.draft.avatar_color = c; render(); } },
        toggleDraftPublic: () => { captureProfileInputs(); if (state.draft) { state.draft.is_public = !state.draft.is_public; render(); } },
        toggleOAuthScope: (sc) => {
            captureProfileInputs();
            if (!state.draft) return;
            const list = new Set(state.draft.oauth_scopes || ['identify']);
            if (list.has(sc) && list.size > 1) list.delete(sc); else list.add(sc);
            state.draft.oauth_scopes = Array.from(list);
            render();
        },
        addRedirectUri: () => {
            captureProfileInputs();
            if (!state.draft) return;
            if (!Array.isArray(state.draft.redirect_uris)) state.draft.redirect_uris = [];
            state.draft.redirect_uris.push('');
            render();
        },
        updateRedirectUri: (idx, val) => {
            if (!state.draft) return;
            if (!Array.isArray(state.draft.redirect_uris)) state.draft.redirect_uris = [];
            state.draft.redirect_uris[idx] = val;
        },
        removeRedirectUri: (idx) => {
            captureProfileInputs();
            if (!state.draft || !Array.isArray(state.draft.redirect_uris)) return;
            state.draft.redirect_uris.splice(idx, 1);
            render();
        },
        toggleDraftPerm: (bit) => { if (state.draft) { state.draft.default_permissions ^= bit; render(); } },
        uploadAsset,
        saveBotProfile,
        copyRevealedToken: () => { navigator.clipboard?.writeText(state.revealedToken || ''); toast('Token kopyalandı!'); },
        resetToken: (id) => {
            document.getElementById('devConfirmTitle').textContent = 'Bot Tokenini Sıfırla';
            document.getElementById('devConfirmBody').textContent = 'Mevcut token hemen iptal edilir ve aktif Gateway bağlantısı düşer. Onaylıyor musunuz?';
            document.getElementById('devConfirmOkBtn').textContent = 'Tokeni Sıfırla';
            state._confirmAction = async () => {
                const res = await api(`/api/dev/bots/${encodeURIComponent(id)}/reset-token`, { method: 'POST' });
                state.revealedToken = res.token;
                document.getElementById('tokenRevealValue').textContent = res.token;
                openModal('tokenRevealModal');
                await loadPortalData();
            };
            openModal('devConfirmModal');
        },
        deleteBot: (id) => {
            document.getElementById('devConfirmTitle').textContent = 'Botu Kalıcı Olarak Sil';
            document.getElementById('devConfirmBody').textContent = 'Bot kalıcı olarak silinecek ve ekli olduğu tüm sunuculardan çıkarılacaktır. Emin misiniz?';
            document.getElementById('devConfirmOkBtn').textContent = 'Kalıcı Olarak Sil';
            state._confirmAction = async () => {
                await api(`/api/dev/bots/${encodeURIComponent(id)}`, { method: 'DELETE' });
                state.selectedBotId = '';
                state.draft = null;
                toast('Bot silindi');
                await loadPortalData();
            };
            openModal('devConfirmModal');
        },
        quickInstall: async (botId, commId) => {
            try {
                await api(`/api/dev/bots/${encodeURIComponent(botId)}/install`, {
                    method: 'POST',
                    body: JSON.stringify({ community_public_id: commId, permissions: state.draft?.default_permissions || 3 })
                });
                toast('Bot sunucuya eklendi!');
                await loadPortalData();
            } catch (err) { toast(err.message); }
        },
        uninstallBot: async (botId, commId) => {
            try {
                await api(`/api/dev/bots/${encodeURIComponent(botId)}/uninstall`, {
                    method: 'POST',
                    body: JSON.stringify({ community_public_id: commId })
                });
                toast('Bot sunucudan çıkarıldı');
                await loadPortalData();
            } catch (err) { toast(err.message); }
        },
        setInstallComm: (id) => { state.installCommId = id; render(); },
        toggleInstallPerm: (bit) => { state.installPerms ^= bit; render(); },
        confirmInviteInstall: async () => {
            try {
                await api(`/api/dev/bots/${encodeURIComponent(state.inviteTarget.public_id)}/install`, {
                    method: 'POST',
                    body: JSON.stringify({ community_public_id: state.installCommId, permissions: state.installPerms })
                });
                toast('Bot sunucuya eklendi!');
                location.href = '/api';
            } catch (err) { toast(err.message); }
        }
    };
})();

document.addEventListener('DOMContentLoaded', () => window.DevPortal.init());
