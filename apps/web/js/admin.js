/* ZAYNORA v34 /admin Panel Controller — Canlı Trafik, Kalıcı Loglar, Status Olayları & Rozet Yönetimi */
window.ZaynoraAdmin = (() => {
    'use strict';

    const ICON_CHOICES = ['verified', 'crown', 'code', 'bolt', 'favorite', 'explore', 'shield', 'stars', 'music_note', 'diamond', 'gavel', 'workspace_premium'];
    const COLOR_CHOICES = ['#7C9BFF', '#22C55E', '#F59E0B', '#EC4899', '#A855F7', '#EF4444', '#0EA5E9'];
    const LOG_CATS = [
        ['all', 'Tümü'], ['user', 'Kullanıcı'], ['community', 'Topluluk'],
        ['bot', 'Bot'], ['emoji', 'Emoji'], ['store', 'Mağaza & Premium'], ['credit', 'Rozet'], ['system', 'Sistem']
    ];
    const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    const state = {
        token: sessionStorage.getItem('zaynora_admin_token') || '',
        tab: 'overview',
        search: '',
        appFilter: 'all',
        logCat: 'all',
        logSearch: '',
        overview: null,
        traffic: null,
        logs: [],
        logsTotal: 0,
        users: [],
        communities: [],
        bots: [],
        apps: [],
        botVerifications: [],
        badges: [],
        storeItems: [],
        guildTagIcons: [],
        modalMode: '',
        modalData: null,
        badgeDraft: { slug: '', name: '', description: '', icon: 'verified', image_url: '', color: '#7C9BFF', no_bg: false, target_type: 'user' },
        tagIconDraft: { name: '', slug: '', icon: 'bolt', image_url: '' },
        incDraft: { title: '', status: 'investigating', impact: 'minor', component: 'all', message: '' },
        clientPingMs: 0
    };

    let adminES = null;
    let livePollTimer = 0;

    function toast(msg) {
        const el = document.getElementById('admToast');
        if (!el) return;
        el.textContent = msg;
        el.classList.remove('hidden');
        clearTimeout(toast._t);
        toast._t = setTimeout(() => el.classList.add('hidden'), 2600);
    }

    function fmtUptime(sec) {
        const s = Math.max(0, Number(sec || 0));
        const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
        return d > 0 ? `${d}g ${h}s ${m}dk` : (h > 0 ? `${h}s ${m}dk` : `${m}dk ${s % 60}sn`);
    }

    async function api(url, opts = {}) {
        const headers = { ...(opts.headers || {}) };
        if (state.token) headers['X-Admin-Token'] = state.token;
        if (opts.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
        const t0 = performance.now();
        const res = await fetch(url, { ...opts, headers });
        state.clientPingMs = Math.max(1, Math.round(performance.now() - t0));
        const data = await res.json().catch(() => ({}));
        if (res.status === 401 && url !== '/api/admin/login') {
            stopLive();
            state.token = '';
            sessionStorage.removeItem('zaynora_admin_token');
            render();
        }
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        return data;
    }

    function stopLive() {
        if (adminES) { try { adminES.close(); } catch (_) {} adminES = null; }
        clearInterval(livePollTimer); livePollTimer = 0;
        document.getElementById('admLiveIndicator')?.classList.add('hidden');
    }

    function renderLogRowHtml(l) {
        return `
            <div class="adm-row">
                <span class="adm-log-cat is-${esc(l.category)}">${esc(l.category)}</span>
                <div class="adm-row-main">
                    <strong>${esc(l.action)} ${l.target ? `<span style="color:var(--dev-primary);">→ ${esc(l.target)}</span>` : ''}</strong>
                    <div class="adm-row-sub">Yapan: <strong>${esc(l.actor || 'sistem')}</strong> ${l.details ? `· ${esc(l.details)}` : ''}</div>
                </div>
                <span class="mono" style="font-size:11.5px;color:var(--dev-muted);">${esc(l.created_at)}</span>
            </div>`;
    }

    function renderTrafficKpisHtml() {
        const sys = state.traffic?.system || {};
        return `
            <div class="adm-kpi-card"><span class="ms-icon">speed</span><strong>${state.clientPingMs} ms</strong><span>Canlı API Ping (Sen → VDS)</span></div>
            <div class="adm-kpi-card"><span class="ms-icon">database</span><strong>${sys.db_ping_ms || 1} ms</strong><span>Veritabanı (MariaDB) Ping</span></div>
            <div class="adm-kpi-card"><span class="ms-icon">sensors</span><strong>${sys.online_users || 0} / ${sys.sse_clients || 0}</strong><span>Çevrimiçi Kullanıcı / SSE</span></div>
            <div class="adm-kpi-card"><span class="ms-icon">record_voice_over</span><strong>${sys.active_voice_users || 0}</strong><span>Sesdeki Aktif Kişi (${sys.active_voice_channels || 0} Kanal)</span></div>
            <div class="adm-kpi-card"><span class="ms-icon">smart_toy</span><strong>${sys.online_bots || 0}</strong><span>Bağlı Çevrimiçi Bot</span></div>
            <div class="adm-kpi-card"><span class="ms-icon">memory</span><strong>${sys.ram_alloc_mb || 0} MB</strong><span>RAM (Sys: ${sys.ram_sys_mb || 0} MB · ${sys.goroutines || 0} gr)</span></div>
            <div class="adm-kpi-card"><span class="ms-icon">schedule</span><strong>${fmtUptime(sys.uptime_sec)}</strong><span>Kesintisiz Çalışma Süresi</span></div>`;
    }

    function renderTrafficDiskAndHealthHtml() {
        const tr = state.traffic || {};
        const dk = tr.disk || {};
        const comps = tr.components || [];
        return `
            <div class="dev-card">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                    <h3 style="margin:0;display:flex;align-items:center;gap:8px;"><span class="ms-icon" style="color:var(--dev-primary);">hard_drive</span>Sunucu Disk Durumu (${esc(dk.drive || 'C:')})</h3>
                    <strong class="mono" style="color:${(dk.used_pct || 0) > 85 ? '#f87171' : '#4ade80'};">%${dk.used_pct || 0}</strong>
                </div>
                <div class="adm-disk-bar"><div class="adm-disk-fill ${(dk.used_pct || 0) > 85 ? 'is-warn' : ''}" style="width:${Math.min(100, dk.used_pct || 0)}%;"></div></div>
                <div style="display:flex;justify-content:space-between;font-size:12.5px;color:var(--dev-muted);margin-bottom:12px;">
                    <span>Kullanılan: <strong style="color:var(--dev-text);">${dk.used_gb || 0} GB</strong></span>
                    <span>Boş: <strong style="color:#4ade80;">${dk.free_gb || 0} GB</strong></span>
                    <span>Toplam: <strong style="color:var(--dev-text);">${dk.total_gb || 0} GB</strong></span>
                </div>
                <div class="adm-row" style="background:var(--dev-bg);padding:10px 12px;">
                    <span class="ms-icon" style="color:#a78bfa;">folder_zip</span>
                    <div class="adm-row-main">
                        <strong>uploads/ Medya Klasörü</strong>
                        <div class="adm-row-sub">${dk.uploads_mb || 0} MB · ${dk.uploads_files || 0} dosya (avatar, rozet, emoji, ekler)</div>
                    </div>
                </div>
            </div>
            <div class="dev-card">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                    <h3 style="margin:0;display:flex;align-items:center;gap:8px;"><span class="ms-icon" style="color:#22c55e;">monitor_heart</span>Servis Sağlığı &amp; Pingler</h3>
                    <a href="/status" target="_blank" class="dev-btn dev-btn-tonal small">Canlı /status</a>
                </div>
                <div class="adm-comp-grid">
                    ${comps.map((c) => `
                        <div class="adm-comp-tile">
                            <div style="min-width:0;">
                                <strong style="font-size:13px;display:block;">${esc(c.name)}</strong>
                                <span style="font-size:11.5px;color:var(--dev-muted);">${c.latency_ms} ms</span>
                            </div>
                            <span class="adm-status-pill ${esc(c.status)}">${c.status === 'operational' ? 'Aktif' : (c.status === 'degraded' ? 'Yavaş' : 'Kesinti')}</span>
                        </div>`).join('')}
                </div>
            </div>`;
    }

    function renderTrafficVoiceHtml() {
        const voice = state.traffic?.voice_active || [];
        return voice.length ? voice.map((v) => `
            <div class="adm-row" style="background:var(--dev-bg);">
                <div class="dev-bot-av" style="background:${esc(v.avatar_color || '#5B76E8')};">${v.avatar_url ? `<img src="${esc(v.avatar_url)}">` : esc((v.display_name || v.username)[0].toUpperCase())}</div>
                <div class="adm-row-main">
                    <strong>${esc(v.display_name)} <span class="mono" style="font-size:11.5px;color:var(--dev-muted);">@${esc(v.username)}</span> ${v.is_bot ? '<span class="adm-log-cat is-bot">BOT</span>' : ''} ${v.screen_sharing ? '<span class="adm-log-cat is-system">YAYIN</span>' : ''}</strong>
                    <div class="adm-row-sub">Sunucu: <strong>${esc(v.community_name)}</strong> (${esc(v.community_public_id)}) · Kanal: <strong>🔊 ${esc(v.channel_name)}</strong> · ${v.deafened ? 'Sağırlaştırılmış' : (v.muted ? 'Susturulmuş' : 'Konuşabilir')}</div>
                </div>
                <button type="button" class="dev-btn dev-btn-danger small" onclick="ZaynoraAdmin.kickVoice('${esc(v.username)}', ${v.community_id})">Sesten Çıkar</button>
            </div>`).join('') : '<div style="font-size:13px;color:var(--dev-muted);padding:10px 4px;">Şu anda sesli kanallarda aktif kimse yok.</div>';
    }

    function patchLiveInPlace() {
        if (state.tab === 'traffic') {
            const k = document.getElementById('admTrafficKpis');
            const g = document.getElementById('admTrafficGrid');
            const v = document.getElementById('admTrafficVoiceList');
            const vc = document.getElementById('admTrafficVoiceCnt');
            if (k) k.innerHTML = renderTrafficKpisHtml();
            if (g) g.innerHTML = renderTrafficDiskAndHealthHtml();
            if (v) v.innerHTML = renderTrafficVoiceHtml();
            if (vc) vc.textContent = String((state.traffic?.voice_active || []).length);
        } else if (state.tab === 'overview') {
            const sys = state.traffic?.system || {};
            const ovOnline = document.getElementById('admOvOnlineVal');
            const ovBots = document.getElementById('admOvBotsSub');
            if (ovOnline) ovOnline.textContent = `${sys.online_users || 0} / ${sys.active_voice_users || 0}`;
            if (ovBots) ovBots.textContent = `Kayıtlı Bot (${sys.online_bots || 0} Online)`;
        }
    }

    function connectLive() {
        stopLive();
        if (!state.token) return;
        try {
            adminES = new EventSource(`/api/admin/stream?token=${encodeURIComponent(state.token)}`);
            adminES.onopen = () => document.getElementById('admLiveIndicator')?.classList.remove('hidden');
            adminES.onmessage = (ev) => {
                let pkt;
                try { pkt = JSON.parse(ev.data); } catch (_) { return; }
                if (pkt.type === 'admin_log' && pkt.data) {
                    if (state.logCat === 'all' || state.logCat === pkt.data.category) {
                        state.logs.unshift(pkt.data);
                        state.logsTotal++;
                        const tabCnt = document.getElementById('admLogsTabCount');
                        if (tabCnt) tabCnt.textContent = String(state.logsTotal);
                        const totalLbl = document.getElementById('admLogsTotalLbl');
                        if (totalLbl) totalLbl.textContent = `Toplam ${state.logsTotal} kalıcı kayıt`;
                        const ovLogs = document.getElementById('admOvLogsVal');
                        if (ovLogs) ovLogs.textContent = String(state.logsTotal);
                        const listEl = document.getElementById('admLogsList');
                        if (state.tab === 'logs' && listEl) {
                            const emptyCard = listEl.querySelector('.adm-logs-empty');
                            if (emptyCard) emptyCard.remove();
                            listEl.insertAdjacentHTML('afterbegin', renderLogRowHtml(pkt.data));
                        }
                    }
                }
            };
        } catch (_) {}
        livePollTimer = setInterval(async () => {
            if (!state.token || document.hidden) return;
            if (state.tab === 'traffic' || state.tab === 'overview') {
                try {
                    state.traffic = await api('/api/admin/traffic');
                    patchLiveInPlace();
                } catch (_) {}
            }
        }, 5000);
    }

    async function loadLogs(append = false) {
        const before = append && state.logs.length ? state.logs[state.logs.length - 1].id : 0;
        const qs = new URLSearchParams({ category: state.logCat, limit: '80' });
        if (state.logSearch.trim()) qs.set('q', state.logSearch.trim());
        if (before) qs.set('before', String(before));
        const res = await api(`/api/admin/logs?${qs.toString()}`);
        state.logsTotal = res.total || 0;
        if (append) state.logs = [...state.logs, ...(res.logs || [])];
        else state.logs = res.logs || [];
    }

    async function loadAll() {
        if (!state.token) { render(); return; }
        document.getElementById('admLogoutBtn')?.classList.remove('hidden');
        try {
            const [ov, tr, users, comms, bots, apps, botVers, badges, storeItems, tagIcons, paySettings] = await Promise.all([
                api('/api/admin/overview'),
                api('/api/admin/traffic'),
                api('/api/admin/users'),
                api('/api/admin/communities'),
                api('/api/admin/bots'),
                api('/api/admin/discover-apps'),
                api('/api/admin/bot-verifications'),
                api('/api/admin/badges'),
                api('/api/admin/store-items').catch(() => []),
                api('/api/admin/guild-tag-icons').catch(() => []),
                api('/api/admin/payment-settings').catch(() => null)
            ]);
            state.paymentSettings = paySettings;
            state.overview = ov;
            state.traffic = tr;
            state.users = users || [];
            state.communities = comms || [];
            state.bots = bots || [];
            state.apps = apps || [];
            state.botVerifications = botVers || [];
            state.badges = badges || [];
            state.storeItems = storeItems || [];
            state.guildTagIcons = tagIcons || [];
            await loadLogs(false);
            if (!adminES) connectLive();
        } catch (err) {
            toast(err.message);
        }
        render();
    }

    function renderLogin(root) {
        document.getElementById('admLogoutBtn')?.classList.add('hidden');
        document.getElementById('admLiveIndicator')?.classList.add('hidden');
        root.innerHTML = `
            <div class="dev-card adm-login-card">
                <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;">
                    <span class="ms-icon" style="font-size:32px;color:#ef4444;">lock</span>
                    <div><h2 style="margin:0;">Yönetici Girişi</h2><p style="margin:2px 0 0;font-size:12.5px;color:var(--dev-muted);">Devam etmek için yönetici şifresini girin.</p></div>
                </div>
                <label class="dev-field" style="margin-top:14px;">
                    <span>Admin Şifresi</span>
                    <input type="password" id="admPwInput" placeholder="••••••••" onkeydown="if(event.key==='Enter') ZaynoraAdmin.login()">
                </label>
                <div class="dev-err" id="admLoginErr"></div>
                <button type="button" class="dev-btn dev-btn-primary" style="width:100%;margin-top:8px;" onclick="ZaynoraAdmin.login()">Panele Gir</button>
            </div>`;
    }

    async function login() {
        const pw = document.getElementById('admPwInput')?.value || '';
        const errEl = document.getElementById('admLoginErr');
        if (errEl) errEl.textContent = '';
        try {
            const res = await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ password: pw }) });
            state.token = res.token;
            sessionStorage.setItem('zaynora_admin_token', res.token);
            await loadAll();
        } catch (err) {
            if (errEl) errEl.textContent = err.message;
        }
    }

    function logout() {
        stopLive();
        state.token = '';
        sessionStorage.removeItem('zaynora_admin_token');
        render();
    }

    function renderTrafficTab() {
        const tr = state.traffic || {};
        const voice = tr.voice_active || [];
        const incs = tr.incidents || [];
        const id = state.incDraft;

        return `
            <div class="adm-kpi-grid" id="admTrafficKpis">${renderTrafficKpisHtml()}</div>

            <div class="adm-traffic-grid" id="admTrafficGrid">${renderTrafficDiskAndHealthHtml()}</div>

            <div class="dev-card" style="margin-bottom:18px;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
                    <h3 style="margin:0;display:flex;align-items:center;gap:8px;"><span class="ms-icon" style="color:#22c55e;">volume_up</span>Sesdeki Tüm Aktif Kullanıcılar &amp; Botlar (<span id="admTrafficVoiceCnt">${voice.length}</span>)</h3>
                    <button type="button" class="dev-btn dev-btn-tonal small" onclick="ZaynoraAdmin.refreshTraffic()"><span class="ms-icon">refresh</span><span>Yenile</span></button>
                </div>
                <div class="adm-list" id="admTrafficVoiceList">${renderTrafficVoiceHtml()}</div>
            </div>

            <div class="dev-card">
                <h3 style="margin:0 0 12px;display:flex;align-items:center;gap:8px;"><span class="ms-icon" style="color:#fbbf24;">campaign</span>/status Sayfasına Olay / Bakım Bildirimi Ekle</h3>
                <div class="dev-form-grid">
                    <label class="dev-field"><span>Olay Başlığı</span><input id="incTitle" value="${esc(id.title)}" placeholder="Örn: Sesli Kanal Bakım Çalışması"></label>
                    <label class="dev-field"><span>Açıklama</span><input id="incMsg" value="${esc(id.message)}" placeholder="Kullanıcılara görünecek durum mesajı..."></label>
                </div>
                <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:12px;">
                    <div><span style="font-size:11.5px;color:var(--dev-muted);display:block;margin-bottom:4px;">Durum</span>
                        ${[['investigating', 'İnceleniyor'], ['identified', 'Tespit Edildi'], ['monitoring', 'İzleniyor'], ['maintenance', 'Bakım'], ['resolved', 'Çözüldü']].map(([k, l]) =>
                            `<button type="button" class="adm-badge-pill ${id.status === k ? 'is-on' : ''}" onclick="ZaynoraAdmin.setIncField('status','${k}')">${l}</button>`).join(' ')}
                    </div>
                    <div><span style="font-size:11.5px;color:var(--dev-muted);display:block;margin-bottom:4px;">Etki</span>
                        ${[['minor', 'Düşük'], ['major', 'Orta'], ['critical', 'Kritik'], ['maintenance', 'Bakım']].map(([k, l]) =>
                            `<button type="button" class="adm-badge-pill ${id.impact === k ? 'is-on' : ''}" onclick="ZaynoraAdmin.setIncField('impact','${k}')">${l}</button>`).join(' ')}
                    </div>
                </div>
                <button type="button" class="dev-btn dev-btn-primary small" onclick="ZaynoraAdmin.createIncident()">Durum Bildirimi Yayınla</button>
                ${incs.length ? `<div class="adm-list" style="margin-top:14px;">${incs.map((x) => `
                    <div class="adm-row" style="background:var(--dev-bg);">
                        <div class="adm-row-main">
                            <strong>${esc(x.title)} <span class="adm-status-pill ${x.status === 'resolved' ? 'operational' : 'degraded'}">${esc(x.status)}</span></strong>
                            <div class="adm-row-sub">${esc(x.message)} · ${esc(x.created_at)}</div>
                        </div>
                        ${x.status !== 'resolved' ? `<button type="button" class="dev-btn dev-btn-tonal small" onclick="ZaynoraAdmin.resolveIncident(${x.id})">Çözüldü İşaretle</button>` : ''}
                        <button type="button" class="dev-btn dev-btn-danger small" onclick="ZaynoraAdmin.deleteIncident(${x.id})">Sil</button>
                    </div>`).join('')}</div>` : ''}
            </div>`;
    }

    function renderLogsTab() {
        return `
            <div class="adm-toolbar">
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    ${LOG_CATS.map(([k, l]) => `<button type="button" class="adm-badge-pill ${state.logCat === k ? 'is-on' : ''}" onclick="ZaynoraAdmin.setLogCat('${k}')">${l}</button>`).join('')}
                </div>
                <input type="search" id="admLogSearchInp" class="adm-search" style="max-width:290px;" placeholder="Loglarda ara (işlem, kişi, hedef)..." value="${esc(state.logSearch)}" oninput="ZaynoraAdmin.setLogSearch(this.value)">
                <span class="mono" id="admLogsTotalLbl" style="font-size:12px;color:var(--dev-muted);">Toplam ${state.logsTotal} kalıcı kayıt</span>
            </div>
            <div class="adm-list" id="admLogsList">
                ${state.logs.length ? state.logs.map(renderLogRowHtml).join('') : '<div class="dev-card adm-logs-empty">Bu filtreye uygun log kaydı henüz yok.</div>'}
            </div>
            ${state.logs.length >= 80 ? `<div style="text-align:center;margin-top:14px;"><button type="button" class="dev-btn dev-btn-tonal small" onclick="ZaynoraAdmin.loadMoreLogs()">Daha Fazla Yükle</button></div>` : ''}`;
    }

    function render(animateTab = false) {
        const root = document.getElementById('adminRoot');
        if (!root) return;
        if (!state.token) { renderLogin(root); return; }

        const q = state.search.trim().toLowerCase();
        const ov = state.overview || {};
        const sys = state.traffic?.system || {};

        let body = '';
        if (state.tab === 'overview') {
            body = `
                <div class="adm-kpi-grid">
                    <div class="adm-kpi-card" onclick="ZaynoraAdmin.setTab('traffic')"><span class="ms-icon">monitoring</span><strong id="admOvOnlineVal">${sys.online_users || 0} / ${sys.active_voice_users || 0}</strong><span>Çevrimiçi / Sesdeki Aktif</span></div>
                    <div class="adm-kpi-card" onclick="ZaynoraAdmin.setTab('users')"><span class="ms-icon">group</span><strong>${ov.users || 0}</strong><span>Toplam Kullanıcı</span></div>
                    <div class="adm-kpi-card" onclick="ZaynoraAdmin.setTab('communities')"><span class="ms-icon">hub</span><strong>${ov.communities || 0}</strong><span>Topluluk Sayısı</span></div>
                    <div class="adm-kpi-card" onclick="ZaynoraAdmin.setTab('bots')"><span class="ms-icon">smart_toy</span><strong>${ov.bots || 0}</strong><span id="admOvBotsSub">Kayıtlı Bot (${sys.online_bots || 0} Online)</span></div>
                    <div class="adm-kpi-card" onclick="ZaynoraAdmin.setTab('apps')"><span class="ms-icon">explore</span><strong>${ov.pending_apps || 0}</strong><span>Bekleyen Keşfet Başvurusu</span></div>
                    <div class="adm-kpi-card" onclick="ZaynoraAdmin.setTab('bot_vers')"><span class="ms-icon">verified</span><strong>${ov.pending_bot_verifications || 0}</strong><span>Bekleyen Bot Doğrulama</span></div>
                    <div class="adm-kpi-card" onclick="ZaynoraAdmin.setTab('badges')"><span class="ms-icon">workspace_premium</span><strong>${ov.badges || 0}</strong><span>Rozet Şablonu</span></div>
                    <div class="adm-kpi-card" onclick="ZaynoraAdmin.setTab('logs')"><span class="ms-icon">receipt_long</span><strong id="admOvLogsVal">${state.logsTotal || 0}</strong><span>Kalıcı Sistem Logu</span></div>
                </div>`;
        } else if (state.tab === 'traffic') {
            body = renderTrafficTab();
        } else if (state.tab === 'logs') {
            body = renderLogsTab();
        } else if (state.tab === 'users') {
            const list = state.users.filter((u) => !q || `${u.username} ${u.display_name} ${u.public_id}`.toLowerCase().includes(q));
            body = `
                <div class="adm-toolbar">
                    <input type="search" class="adm-search" placeholder="Kullanıcı adı, görünen ad veya ID ara..." value="${esc(state.search)}" oninput="ZaynoraAdmin.setSearch(this.value)">
                    <span class="mono" style="font-size:12px;color:var(--dev-muted);">${list.length} kullanıcı</span>
                </div>
                <div class="adm-list">
                    ${list.map((u) => `
                        <div class="adm-row">
                            <div class="dev-bot-av" style="background:${u.avatar_color === 'transparent' ? 'transparent' : esc(u.avatar_color || '#5B76E8')};">${u.avatar_url ? `<img src="${esc(u.avatar_url)}">` : esc((u.display_name || u.username)[0].toUpperCase())}</div>
                            <div class="adm-row-main">
                                <strong>${esc(u.display_name)} <span class="mono" style="font-size:11.5px;color:var(--dev-muted);">@${esc(u.username)}</span></strong>
                                <div class="adm-row-sub">ID: ${esc(u.public_id)} · ${u.premium?.active ? `⭐ ${esc(u.premium.plan_name)} (${u.premium.days_remaining}g)` : 'Standart'} · ${(u.badges || []).map((b) => b.name).join(', ') || 'Rozet yok'}</div>
                            </div>
                            <button type="button" class="dev-btn dev-btn-tonal small" onclick="ZaynoraAdmin.openUserEdit('${esc(u.username)}')">Düzenle &amp; Rozet</button>
                            <button type="button" class="dev-btn dev-btn-danger small" onclick="ZaynoraAdmin.deleteUser('${esc(u.username)}')">Sil</button>
                        </div>`).join('')}
                </div>`;
        } else if (state.tab === 'communities') {
            const list = state.communities.filter((c) => !q || `${c.name} ${c.public_id} ${c.owner_username}`.toLowerCase().includes(q));
            body = `
                <div class="adm-toolbar">
                    <input type="search" class="adm-search" placeholder="Topluluk adı, ID veya kurucu ara..." value="${esc(state.search)}" oninput="ZaynoraAdmin.setSearch(this.value)">
                    <span class="mono" style="font-size:12px;color:var(--dev-muted);">${list.length} topluluk</span>
                </div>
                <div class="adm-list">
                    ${list.map((c) => `
                        <div class="adm-row">
                            <div class="dev-bot-av" style="background:${c.icon_color === 'transparent' ? 'transparent' : esc(c.icon_color || '#5B76E8')};">${c.icon_url ? `<img src="${esc(c.icon_url)}">` : esc((c.name || '?')[0].toUpperCase())}</div>
                            <div class="adm-row-main">
                                <strong>${esc(c.name)} <span class="mono" style="font-size:11.5px;color:var(--dev-muted);">${esc(c.public_id)}</span></strong>
                                <div class="adm-row-sub">Kurucu: @${esc(c.owner_username)} · ${c.members_count} üye · Sv.${c.boost_level} (${c.boost_count} Takviye) · Keşfet: ${esc(c.discover_status)}</div>
                            </div>
                            <button type="button" class="dev-btn dev-btn-tonal small" onclick="ZaynoraAdmin.openCommEdit('${esc(c.public_id)}')">Düzenle &amp; Rozet</button>
                            <button type="button" class="dev-btn dev-btn-danger small" onclick="ZaynoraAdmin.deleteComm('${esc(c.public_id)}')">Sil</button>
                        </div>`).join('')}
                </div>`;
        } else if (state.tab === 'bots') {
            const list = state.bots.filter((b) => !q || `${b.display_name} ${b.bot_tag} ${b.owner_username}`.toLowerCase().includes(q));
            body = `
                <div class="adm-toolbar">
                    <input type="search" class="adm-search" placeholder="Bot adı, slug#0000 veya sahip ara..." value="${esc(state.search)}" oninput="ZaynoraAdmin.setSearch(this.value)">
                    <span class="mono" style="font-size:12px;color:var(--dev-muted);">${list.length} bot</span>
                </div>
                <div class="adm-list">
                    ${list.map((b) => `
                        <div class="adm-row">
                            <div class="dev-bot-av" style="background:${esc(b.avatar_color || '#5865F2')};">${b.avatar_url ? `<img src="${esc(b.avatar_url)}">` : esc((b.display_name || 'B')[0].toUpperCase())}</div>
                            <div class="adm-row-main">
                                <strong>${esc(b.display_name)} <span class="mono" style="font-size:11.5px;color:var(--dev-primary);">${esc(b.bot_tag)}</span></strong>
                                <div class="adm-row-sub">Sahip: @${esc(b.owner_username)} · ${b.guilds_count || 0} sunucu · ${b.is_online_ws ? '🟢 Çevrimiçi' : '⚫ Çevrimdışı'} · ${(b.badges || []).map((x) => x.name).join(', ') || 'Rozet yok'}</div>
                            </div>
                            <button type="button" class="dev-btn dev-btn-tonal small" onclick="ZaynoraAdmin.openBotEdit('${esc(b.public_id)}')">Düzenle &amp; Rozet</button>
                            <button type="button" class="dev-btn dev-btn-danger small" onclick="ZaynoraAdmin.deleteBot('${esc(b.public_id)}')">Sil</button>
                        </div>`).join('')}
                </div>`;
        } else if (state.tab === 'apps') {
            const filtered = state.appFilter === 'pending' ? state.apps.filter((a) => a.status === 'pending') : state.apps;
            body = `
                <div class="adm-toolbar">
                    <div style="display:flex;gap:6px;">
                        <button type="button" class="dev-btn small ${state.appFilter === 'all' ? 'dev-btn-primary' : 'dev-btn-tonal'}" onclick="ZaynoraAdmin.setAppFilter('all')">Tümü (${state.apps.length})</button>
                        <button type="button" class="dev-btn small ${state.appFilter === 'pending' ? 'dev-btn-primary' : 'dev-btn-tonal'}" onclick="ZaynoraAdmin.setAppFilter('pending')">Bekleyenler (${state.apps.filter((a) => a.status === 'pending').length})</button>
                    </div>
                </div>
                <div class="adm-list">
                    ${filtered.length ? filtered.map((a) => `
                        <div class="adm-row">
                            <div class="adm-row-main">
                                <strong>${esc(a.community_name)} <span class="mono" style="font-size:11.5px;color:var(--dev-muted);">${esc(a.community_public_id)} · ${esc(a.category)}</span></strong>
                                <div class="adm-row-sub">Kurucu: @${esc(a.owner_username)} · Durum: <strong>${esc(a.status)}</strong></div>
                                <div style="font-size:13px;margin-top:6px;"><strong>Özet:</strong> ${esc(a.summary)}</div>
                                ${a.reason ? `<div style="font-size:12.5px;color:var(--dev-muted);margin-top:2px;"><strong>Detay:</strong> ${esc(a.reason)}</div>` : ''}
                            </div>
                            <div style="display:flex;gap:8px;">
                                <button type="button" class="dev-btn dev-btn-primary small" onclick="ZaynoraAdmin.reviewApp(${a.id}, 'approved')">Onayla</button>
                                <button type="button" class="dev-btn dev-btn-danger small" onclick="ZaynoraAdmin.reviewApp(${a.id}, 'rejected')">Reddet</button>
                            </div>
                        </div>`).join('') : `<div class="dev-card">Başvuru bulunamadı.</div>`}
                </div>`;
        } else if (state.tab === 'bot_vers') {
            const list = state.botVerifications || [];
            body = `
                <div class="adm-list">
                    ${list.length ? list.map((v) => `
                        <div class="adm-row" style="align-items:flex-start;">
                            <div class="dev-bot-av" style="background:#5865F2;">${v.bot_avatar_url ? `<img src="${esc(v.bot_avatar_url)}">` : esc((v.bot_display_name || 'B')[0].toUpperCase())}</div>
                            <div class="adm-row-main">
                                <strong>${esc(v.bot_display_name)} <span class="mono" style="font-size:11.5px;color:var(--dev-primary);">${esc(v.bot_tag || v.bot_public_id)}</span></strong>
                                <div class="adm-row-sub">Geliştirici: @${esc(v.owner_username)} · Durum: <strong>${esc(v.status)}</strong> · ${esc(v.created_at)}</div>
                                <div style="font-size:12.5px;margin-top:6px;"><strong>Komutlar:</strong> ${esc(v.commands_summary)}</div>
                                <div style="font-size:12.5px;color:var(--dev-muted);margin-top:2px;"><strong>Amaç:</strong> ${esc(v.purpose)}</div>
                            </div>
                            ${v.status === 'pending' ? `
                                <div style="display:flex;gap:8px;flex-shrink:0;">
                                    <button type="button" class="dev-btn dev-btn-primary small" onclick="ZaynoraAdmin.reviewBotVerify(${v.id}, 'approve')">Onayla &amp; Rozet Ver</button>
                                    <button type="button" class="dev-btn dev-btn-danger small" onclick="ZaynoraAdmin.reviewBotVerify(${v.id}, 'reject')">Reddet</button>
                                </div>` : `<span class="mono" style="font-size:11.5px;color:var(--dev-muted);">${esc(v.status)}</span>`}
                        </div>`).join('') : `<div class="dev-card">Henüz bot doğrulama başvurusu yok.</div>`}
                </div>`;
        } else if (state.tab === 'store') {
            const catNames = { premium: 'ZAYNORA Premium', boost: 'Takviye', avatar: 'Avatar Süsü', card: 'Kart Efekti', nameplate: 'İsim Plakası' };
            const list = (state.storeItems || []).filter((it) => !q || `${it.name} ${it.id} ${it.category}`.toLowerCase().includes(q));
            body = `
                <div class="adm-toolbar">
                    <input type="search" class="adm-search" placeholder="Ürün adı, kategori veya ID ara..." value="${esc(state.search)}" oninput="ZaynoraAdmin.setSearch(this.value)">
                    <span class="mono" style="font-size:12px;color:var(--dev-muted);">${list.length} ürün · Admin oturumunda mağaza 0 TL Demo çalışır</span>
                </div>
                <div class="adm-list">
                    ${list.map((it) => `
                        <div class="adm-row">
                            <span class="adm-log-cat is-${it.category === 'premium' ? 'bot' : 'system'}">${esc(catNames[it.category] || it.category)}</span>
                            <div class="adm-row-main">
                                <strong>${esc(it.name)} <span class="mono" style="font-size:11px;color:var(--dev-muted);">${esc(it.id)}</span></strong>
                                <div class="adm-row-sub">${esc(it.description || it.subtitle || '')}</div>
                            </div>
                            <strong class="mono" style="font-size:14px;color:#4ade80;margin-right:8px;">${Number(it.price_tl || 0).toFixed(2).replace('.', ',')} TL</strong>
                            <button type="button" class="dev-btn dev-btn-tonal small" onclick="ZaynoraAdmin.openStoreItemEdit('${esc(it.id)}')">Fiyat / İsim Düzenle</button>
                        </div>`).join('')}
                </div>`;
        } else if (state.tab === 'payments') {
            const ps = state.paymentSettings || { credits_enabled: true, shopier_enabled: false, credits_per_tl: 10 };
            body = `
                <div class="adm-list" style="gap:14px;">
                    <div class="adm-row" style="flex-wrap:wrap;gap:12px;">
                        <div class="adm-row-main">
                            <strong>Ödeme Yöntemleri</strong>
                            <div class="adm-row-sub">Mağazada kullanıcılara hangi ödeme yollarının sunulacağını seç. İkisi de açıksa kullanıcı ödeme ekranında seçer.</div>
                        </div>
                        <label style="display:flex;align-items:center;gap:8px;font-size:13px;">
                            <input type="checkbox" id="admPayCredits" ${ps.credits_enabled ? 'checked' : ''}> Zaynora Kredi
                        </label>
                        <label style="display:flex;align-items:center;gap:8px;font-size:13px;">
                            <input type="checkbox" id="admPayShopier" ${ps.shopier_enabled ? 'checked' : ''}> Shopier (TL)
                        </label>
                        <label style="display:flex;align-items:center;gap:8px;font-size:13px;">
                            1 TL = <input type="number" id="admPayRate" class="adm-search" style="width:90px;flex:0 0 90px;min-width:0;" min="1" max="100000" value="${Number(ps.credits_per_tl || 10)}"> kredi
                        </label>
                        <button type="button" class="dev-btn dev-btn-primary small" onclick="ZaynoraAdmin.savePaymentSettings()">Kaydet</button>
                    </div>
                    <div class="adm-row" style="flex-wrap:wrap;gap:12px;">
                        <div class="adm-row-main">
                            <strong>Kredi Yükle / Düş</strong>
                            <div class="adm-row-sub">Bir kullanıcının bakiyesine kredi ekle. Düşmek için eksi değer gir (bakiye 0'ın altına inmez).</div>
                        </div>
                        <input type="text" id="admCreditUser" class="adm-search" style="width:170px;" placeholder="kullanıcı adı" autocomplete="off">
                        <input type="number" id="admCreditAmount" class="adm-search" style="width:130px;" placeholder="miktar" step="1">
                        <input type="text" id="admCreditReason" class="adm-search" style="width:200px;" placeholder="açıklama (isteğe bağlı)" maxlength="120">
                        <button type="button" class="dev-btn dev-btn-primary small" onclick="ZaynoraAdmin.grantCredits()">Uygula</button>
                    </div>
                    <div class="adm-row-sub" style="padding:0 4px;">Sunucu varsayılanları <span class="mono">.env</span> içindeki <span class="mono">ZAYNORA_PAYMENT_CREDITS</span>, <span class="mono">ZAYNORA_PAYMENT_SHOPIER</span> ve <span class="mono">ZAYNORA_CREDITS_PER_TL</span> ile belirlenir; buradaki ayar onların üzerine yazar.</div>
                </div>`;
        } else if (state.tab === 'badges') {
            const d = state.badgeDraft;
            body = `
                <div class="dev-shell">
                    <div class="dev-card">
                        <h3 style="margin:0 0 12px;">Yeni Rozet Oluştur</h3>
                        <div class="dev-field">
                            <span>Hedef Türü</span>
                            <div style="display:flex;gap:8px;flex-wrap:wrap;">
                                <button type="button" class="dev-btn small ${d.target_type === 'user' ? 'dev-btn-primary' : 'dev-btn-tonal'}" onclick="ZaynoraAdmin.setBadgeField('target_type','user')">Kullanıcı</button>
                                <button type="button" class="dev-btn small ${d.target_type === 'community' ? 'dev-btn-primary' : 'dev-btn-tonal'}" onclick="ZaynoraAdmin.setBadgeField('target_type','community')">Topluluk</button>
                                <button type="button" class="dev-btn small ${d.target_type === 'bot' ? 'dev-btn-primary' : 'dev-btn-tonal'}" onclick="ZaynoraAdmin.setBadgeField('target_type','bot')">Bot</button>
                            </div>
                        </div>
                        <label class="dev-field"><span>Rozet Adı</span><input type="text" id="bdgName" value="${esc(d.name)}" placeholder="Örn: VIP Üye"></label>
                        <label class="dev-field"><span>Slug (Benzersiz kod)</span><input type="text" id="bdgSlug" value="${esc(d.slug)}" placeholder="vip_uye"></label>
                        <label class="dev-field"><span>Tooltip Açıklaması</span><input type="text" id="bdgDesc" value="${esc(d.description)}" placeholder="Üzerine gelince görünecek yazı"></label>
                        <div class="dev-field">
                            <span>Özel Rozet Görseli / PNG / GIF</span>
                            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                                <label class="dev-btn dev-btn-tonal small" style="cursor:pointer;">
                                    <span class="ms-icon">upload</span><span>PNG / GIF Yükle</span>
                                    <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" style="display:none;" onchange="ZaynoraAdmin.uploadBadgeImage(this)">
                                </label>
                                ${d.image_url ? `<img src="${esc(d.image_url)}" style="width:28px;height:28px;object-fit:contain;" alt=""><button type="button" class="dev-btn dev-btn-ghost small" onclick="ZaynoraAdmin.setBadgeField('image_url','')">Kaldır</button>` : `<span class="adm-row-sub">Görsel yüklersen tam boy görünür.</span>`}
                            </div>
                        </div>
                        <div class="dev-switch-row" onclick="ZaynoraAdmin.setBadgeField('no_bg', ${!d.no_bg})">
                            <div><strong>Arkaplanı Kaldır (Şeffaf)</strong><small>Özel PNG rozet kutusuz ve tam boy net görünür.</small></div>
                            <div class="dev-switch ${d.no_bg ? 'is-on' : ''}"><span class="dev-switch-thumb"></span></div>
                        </div>
                        <div class="dev-field">
                            <span>Simge</span>
                            <div class="adm-icon-grid">${ICON_CHOICES.map((ic) => `<button type="button" class="adm-ico-btn ${d.icon === ic ? 'active' : ''}" onclick="ZaynoraAdmin.setBadgeField('icon','${ic}')"><span class="ms-icon">${ic}</span></button>`).join('')}</div>
                        </div>
                        <div class="dev-field">
                            <span>Renk</span>
                            <div style="display:flex;gap:8px;flex-wrap:wrap;">${COLOR_CHOICES.map((col) => `<button type="button" onclick="ZaynoraAdmin.setBadgeField('color','${col}')" style="width:26px;height:26px;border-radius:50%;background:${col};border:2px solid ${d.color === col ? '#fff' : 'transparent'};cursor:pointer;"></button>`).join('')}</div>
                        </div>
                        <button type="button" class="dev-btn dev-btn-primary" style="width:100%;" onclick="ZaynoraAdmin.createBadge()">Rozeti Kaydet</button>
                    </div>
                    <div class="adm-list">
                        ${state.badges.map((b) => `
                            <div class="adm-row">
                                ${b.image_url ? `<img src="${esc(b.image_url)}" style="width:26px;height:26px;object-fit:contain;" alt="">` : `<span class="ms-icon" style="font-size:24px;color:${esc(b.color)};">${esc(b.icon)}</span>`}
                                <div class="adm-row-main">
                                    <strong>${esc(b.name)} <span class="mono" style="font-size:11px;color:var(--dev-muted);">(${b.target_type} · ${esc(b.slug)})</span></strong>
                                    <div class="adm-row-sub">${esc(b.description)} · ${b.no_bg ? 'Arkaplan Yok (Şeffaf)' : 'Kutulu Arkaplan'}</div>
                                </div>
                                <button type="button" class="dev-btn dev-btn-tonal small" onclick="ZaynoraAdmin.toggleBadgeBg(${b.id})">${b.no_bg ? 'Arkaplan Ekle' : 'Arkaplanı Kaldır'}</button>
                                <button type="button" class="dev-btn dev-btn-danger small" onclick="ZaynoraAdmin.deleteBadge(${b.id})">Sil</button>
                            </div>`).join('')}
                    </div>
                </div>`;
        } else if (state.tab === 'tag_icons') {
            const td = state.tagIconDraft;
            const list = state.guildTagIcons || [];
            const pillPreview = (ico, imgUrl) => `
                <span style="display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border-radius:7px;background:rgba(124,155,255,0.18);border:1px solid rgba(124,155,255,0.45);color:#93c5fd;font-size:11.5px;font-weight:800;">
                    ${imgUrl ? `<img src="${esc(imgUrl)}" style="width:15px;height:15px;object-fit:contain;border-radius:3px;">` : `<span class="ms-icon" style="font-size:14px;">${esc(ico || 'bolt')}</span>`}
                    <span>SNR</span>
                </span>`;
            body = `
                <div class="dev-shell">
                    <div class="dev-card">
                        <h3 style="margin:0 0 10px;">Yeni GUILD TAG İkonu Ekle</h3>
                        <p style="margin:0 0 12px;font-size:12.5px;color:var(--dev-muted);">3. Seviye sunucuların <b>Etiket İkonu</b> listesinde görünecek PNG, GIF veya WebP ikonlar ekle.</p>
                        <div style="margin-bottom:12px;display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:10px;background:var(--dev-bg);">
                            <span style="font-size:12px;color:var(--dev-muted);">Canlı Önizleme:</span>
                            ${pillPreview(td.icon, td.image_url)}
                        </div>
                        <label class="dev-field"><span>İkon Adı</span><input type="text" id="gtiName" value="${esc(td.name)}" placeholder="Örn: Alevli Taç, Siber Yıldız"></label>
                        <div class="dev-field">
                            <span>Özel PNG / GIF / WebP İkon Yükle</span>
                            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                                <label class="dev-btn dev-btn-tonal small" style="cursor:pointer;">
                                    <span class="ms-icon">upload</span><span>PNG / GIF Yükle</span>
                                    <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" style="display:none;" onchange="ZaynoraAdmin.uploadTagIconImage(this, false)">
                                </label>
                                ${td.image_url ? `<img src="${esc(td.image_url)}" style="width:28px;height:28px;object-fit:contain;border-radius:5px;" alt=""><button type="button" class="dev-btn dev-btn-ghost small" onclick="ZaynoraAdmin.setTagIconField('image_url','')">Görseli Kaldır</button>` : `<span class="adm-row-sub">Görsel yüklenmezse alttaki simge kullanılır.</span>`}
                            </div>
                        </div>
                        <div class="dev-field">
                            <span>Alternatif Simge (Görsel yoksa)</span>
                            <div class="adm-icon-grid">${ICON_CHOICES.map((ic) => `<button type="button" class="adm-ico-btn ${!td.image_url && td.icon === ic ? 'active' : ''}" onclick="ZaynoraAdmin.setTagIconField('icon','${ic}')"><span class="ms-icon">${ic}</span></button>`).join('')}</div>
                        </div>
                        <button type="button" class="dev-btn dev-btn-primary" style="width:100%;" onclick="ZaynoraAdmin.createTagIcon()">GUILD TAG İkonunu Ekle</button>
                    </div>
                    <div class="adm-list">
                        ${list.length ? list.map((ic) => `
                            <div class="adm-row">
                                ${ic.image_url
                                    ? `<img src="${esc(ic.image_url)}" style="width:30px;height:30px;object-fit:contain;border-radius:6px;background:rgba(255,255,255,0.04);padding:2px;" alt="">`
                                    : `<span class="ms-icon" style="font-size:24px;color:var(--dev-primary);">${esc(ic.icon || 'bolt')}</span>`}
                                <div class="adm-row-main">
                                    <strong>${esc(ic.name)} ${pillPreview(ic.icon, ic.image_url)}</strong>
                                    <div class="adm-row-sub">${ic.image_url ? `Özel Görsel (${esc(ic.image_url)})` : `Material Simge (${esc(ic.icon)})`}</div>
                                </div>
                                <button type="button" class="dev-btn dev-btn-tonal small" onclick="ZaynoraAdmin.openTagIconEdit(${ic.id})">Düzenle</button>
                                <button type="button" class="dev-btn dev-btn-danger small" onclick="ZaynoraAdmin.deleteTagIcon(${ic.id})">Sil</button>
                            </div>`).join('') : '<div class="dev-card">Henüz GUILD TAG ikonu eklenmedi.</div>'}
                    </div>
                </div>`;
        }

        root.innerHTML = `
            <div class="adm-tabs">
                <button type="button" class="dev-btn small ${state.tab === 'overview' ? 'dev-btn-primary' : 'dev-btn-tonal'}" onclick="ZaynoraAdmin.setTab('overview')">Genel Bakış</button>
                <button type="button" class="dev-btn small ${state.tab === 'traffic' ? 'dev-btn-primary' : 'dev-btn-tonal'}" onclick="ZaynoraAdmin.setTab('traffic')"><span class="ms-icon" style="font-size:16px;">monitoring</span><span>Genel Trafik</span></button>
                <button type="button" class="dev-btn small ${state.tab === 'logs' ? 'dev-btn-primary' : 'dev-btn-tonal'}" onclick="ZaynoraAdmin.setTab('logs')"><span class="ms-icon" style="font-size:16px;">receipt_long</span><span>Loglar (<span id="admLogsTabCount">${state.logsTotal}</span>)</span></button>
                <button type="button" class="dev-btn small ${state.tab === 'users' ? 'dev-btn-primary' : 'dev-btn-tonal'}" onclick="ZaynoraAdmin.setTab('users')">Kullanıcılar (${state.users.length})</button>
                <button type="button" class="dev-btn small ${state.tab === 'communities' ? 'dev-btn-primary' : 'dev-btn-tonal'}" onclick="ZaynoraAdmin.setTab('communities')">Topluluklar (${state.communities.length})</button>
                <button type="button" class="dev-btn small ${state.tab === 'apps' ? 'dev-btn-primary' : 'dev-btn-tonal'}" onclick="ZaynoraAdmin.setTab('apps')">Keşfet (${ov.pending_apps || 0})</button>
                <button type="button" class="dev-btn small ${state.tab === 'bot_vers' ? 'dev-btn-primary' : 'dev-btn-tonal'}" onclick="ZaynoraAdmin.setTab('bot_vers')">Bot Onay (${ov.pending_bot_verifications || 0})</button>
                <button type="button" class="dev-btn small ${state.tab === 'bots' ? 'dev-btn-primary' : 'dev-btn-tonal'}" onclick="ZaynoraAdmin.setTab('bots')">Botlar (${state.bots.length})</button>
                <button type="button" class="dev-btn small ${state.tab === 'store' ? 'dev-btn-primary' : 'dev-btn-tonal'}" onclick="ZaynoraAdmin.setTab('store')"><span class="ms-icon" style="font-size:16px;">storefront</span><span>Mağaza &amp; Fiyatlar (${(state.storeItems || []).length})</span></button>
                <button type="button" class="dev-btn small ${state.tab === 'payments' ? 'dev-btn-primary' : 'dev-btn-tonal'}" onclick="ZaynoraAdmin.setTab('payments')"><span class="ms-icon" style="font-size:16px;">toll</span><span>Ödeme &amp; Kredi</span></button>
                <button type="button" class="dev-btn small ${state.tab === 'tag_icons' ? 'dev-btn-primary' : 'dev-btn-tonal'}" onclick="ZaynoraAdmin.setTab('tag_icons')"><span class="ms-icon" style="font-size:16px;">loyalty</span><span>Etiket İkonları (${(state.guildTagIcons || []).length})</span></button>
                <button type="button" class="dev-btn small ${state.tab === 'badges' ? 'dev-btn-primary' : 'dev-btn-tonal'}" onclick="ZaynoraAdmin.setTab('badges')">Rozetler (${state.badges.length})</button>
            </div>
            <div class="adm-pane ${animateTab ? 'is-tab-enter' : ''}">${body}</div>`;
    }

    function renderEditModal() {
        const dlg = document.getElementById('admEditDialog');
        const m = state.modalData;
        if (!dlg || !m) return;
        const badgeChip = (b) => {
            const on = (m.badge_ids || []).includes(b.id);
            const ico = b.image_url ? `<img src="${esc(b.image_url)}" style="width:15px;height:15px;object-fit:contain;">` : `<span class="ms-icon" style="font-size:15px;">${esc(b.icon)}</span>`;
            return `<button type="button" class="adm-badge-pill ${on ? 'is-on' : ''}" onclick="ZaynoraAdmin.toggleModalBadge(${b.id})">${ico}<span>${esc(b.name)}</span></button>`;
        };
        if (state.modalMode === 'user') {
            dlg.innerHTML = `
                <div class="dev-modal-head"><div><h2>Kullanıcı Düzenle · @${esc(m.username)}</h2></div><button class="dev-icon-btn" onclick="ZaynoraAdmin.closeEditModal()"><span class="ms-icon">close</span></button></div>
                <label class="dev-field"><span>Görünen Ad</span><input id="edDisp" value="${esc(m.display_name)}"></label>
                <label class="dev-field"><span>Biyografi</span><input id="edBio" value="${esc(m.bio)}"></label>
                <div class="dev-field"><span>Kullanıcı Rozetleri</span><div style="display:flex;gap:6px;flex-wrap:wrap;">${state.badges.filter((b) => b.target_type === 'user').map(badgeChip).join('')}</div></div>
                <div class="dev-modal-foot"><button class="dev-btn dev-btn-ghost" onclick="ZaynoraAdmin.closeEditModal()">İptal</button><button class="dev-btn dev-btn-primary" onclick="ZaynoraAdmin.saveModal()">Kaydet</button></div>`;
        } else if (state.modalMode === 'store_item') {
            dlg.innerHTML = `
                <div class="dev-modal-head"><div><h2>Mağaza Ürünü Düzenle · ${esc(m.id)}</h2></div><button class="dev-icon-btn" onclick="ZaynoraAdmin.closeEditModal()"><span class="ms-icon">close</span></button></div>
                <label class="dev-field"><span>Ürün Adı</span><input id="edSName" value="${esc(m.name)}"></label>
                <label class="dev-field"><span>Alt Başlık</span><input id="edSSub" value="${esc(m.subtitle || '')}"></label>
                <label class="dev-field"><span>Açıklama</span><textarea id="edSDesc" rows="3">${esc(m.description || '')}</textarea></label>
                <label class="dev-field"><span>Fiyat (TL — örn: 49.99)</span><input id="edSPrice" type="number" step="0.01" min="0" value="${Number(m.price_tl || 0).toFixed(2)}"></label>
                <div class="dev-switch-row" onclick="ZaynoraAdmin.setModalProp('is_active', ${!m.is_active})"><div><strong>Mağazada Aktif</strong></div><div class="dev-switch ${m.is_active ? 'is-on' : ''}"><span class="dev-switch-thumb"></span></div></div>
                <div class="dev-modal-foot"><button class="dev-btn dev-btn-ghost" onclick="ZaynoraAdmin.closeEditModal()">İptal</button><button class="dev-btn dev-btn-primary" onclick="ZaynoraAdmin.saveModal()">Kaydet</button></div>`;
        } else if (state.modalMode === 'comm') {
            dlg.innerHTML = `
                <div class="dev-modal-head"><div><h2>Topluluk Düzenle · ${esc(m.public_id)}</h2></div><button class="dev-icon-btn" onclick="ZaynoraAdmin.closeEditModal()"><span class="ms-icon">close</span></button></div>
                <label class="dev-field"><span>Topluluk Adı</span><input id="edCName" value="${esc(m.name)}"></label>
                <label class="dev-field"><span>Açıklama</span><input id="edCDesc" value="${esc(m.description)}"></label>
                <label class="dev-field"><span>Takviye Sayısı</span><input id="edCBoost" type="number" value="${m.boost_count || 0}"></label>
                <div class="dev-field"><span>Keşfet Durumu</span><div style="display:flex;gap:6px;flex-wrap:wrap;">${['none', 'pending', 'approved', 'rejected'].map((st) => `<button type="button" class="adm-badge-pill ${m.discover_status === st ? 'is-on' : ''}" onclick="ZaynoraAdmin.setModalProp('discover_status','${st}')">${st}</button>`).join('')}</div></div>
                <div class="dev-field"><span>Topluluk Rozetleri</span><div style="display:flex;gap:6px;flex-wrap:wrap;">${state.badges.filter((b) => b.target_type === 'community').map(badgeChip).join('')}</div></div>
                <div class="dev-modal-foot"><button class="dev-btn dev-btn-ghost" onclick="ZaynoraAdmin.closeEditModal()">İptal</button><button class="dev-btn dev-btn-primary" onclick="ZaynoraAdmin.saveModal()">Kaydet</button></div>`;
        } else if (state.modalMode === 'bot') {
            dlg.innerHTML = `
                <div class="dev-modal-head"><div><h2>Bot Düzenle · ${esc(m.bot_tag || m.public_id)}</h2></div><button class="dev-icon-btn" onclick="ZaynoraAdmin.closeEditModal()"><span class="ms-icon">close</span></button></div>
                <label class="dev-field"><span>Bot Adı</span><input id="edBName" value="${esc(m.display_name)}"></label>
                <label class="dev-field"><span>Kısa Açıklama</span><input id="edBShort" value="${esc(m.short_description)}"></label>
                <label class="dev-field"><span>Detaylı Açıklama</span><textarea id="edBLong" rows="3">${esc(m.long_description)}</textarea></label>
                <div class="dev-field"><span>Bot Rozetleri</span><div style="display:flex;gap:6px;flex-wrap:wrap;">${state.badges.filter((b) => b.target_type === 'bot').map(badgeChip).join('') || '<span style="font-size:12px;color:var(--dev-muted);">Henüz bot rozeti yok.</span>'}</div></div>
                <div class="dev-switch-row" onclick="ZaynoraAdmin.setModalProp('is_public', ${!m.is_public})"><div><strong>Herkese Açık Bot</strong></div><div class="dev-switch ${m.is_public ? 'is-on' : ''}"><span class="dev-switch-thumb"></span></div></div>
                <div class="dev-modal-foot"><button class="dev-btn dev-btn-ghost" onclick="ZaynoraAdmin.closeEditModal()">İptal</button><button class="dev-btn dev-btn-primary" onclick="ZaynoraAdmin.saveModal()">Kaydet</button></div>`;
        } else if (state.modalMode === 'tag_icon') {
            dlg.innerHTML = `
                <div class="dev-modal-head"><div><h2>GUILD TAG İkonunu Düzenle</h2></div><button class="dev-icon-btn" onclick="ZaynoraAdmin.closeEditModal()"><span class="ms-icon">close</span></button></div>
                <label class="dev-field"><span>İkon Adı</span><input id="edGtiName" value="${esc(m.name)}"></label>
                <div class="dev-field">
                    <span>Özel PNG / GIF / WebP Görsel</span>
                    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                        <label class="dev-btn dev-btn-tonal small" style="cursor:pointer;">
                            <span class="ms-icon">upload</span><span>Yeni PNG / GIF Yükle</span>
                            <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" style="display:none;" onchange="ZaynoraAdmin.uploadTagIconImage(this, true)">
                        </label>
                        ${m.image_url ? `<img src="${esc(m.image_url)}" style="width:28px;height:28px;object-fit:contain;border-radius:5px;" alt=""><button type="button" class="dev-btn dev-btn-ghost small" onclick="ZaynoraAdmin.setModalProp('image_url','')">Görseli Kaldır</button>` : '<span class="adm-row-sub">Görsel yok (simge kullanılıyor).</span>'}
                    </div>
                </div>
                <div class="dev-field">
                    <span>Alternatif Simge</span>
                    <div class="adm-icon-grid">${ICON_CHOICES.map((ic) => `<button type="button" class="adm-ico-btn ${!m.image_url && m.icon === ic ? 'active' : ''}" onclick="ZaynoraAdmin.setModalProp('icon','${ic}')"><span class="ms-icon">${ic}</span></button>`).join('')}</div>
                </div>
                <div class="dev-modal-foot"><button class="dev-btn dev-btn-ghost" onclick="ZaynoraAdmin.closeEditModal()">İptal</button><button class="dev-btn dev-btn-primary" onclick="ZaynoraAdmin.saveModal()">Kaydet</button></div>`;
        }
        document.getElementById('admEditModal')?.classList.remove('hidden');
    }

    return {
        init: () => loadAll(),
        login, logout,
        setTab: async (t) => {
            state.tab = t; state.search = '';
            if (t === 'traffic') { try { state.traffic = await api('/api/admin/traffic'); } catch (_) {} }
            if (t === 'logs') { try { await loadLogs(false); } catch (_) {} }
            render(true);
        },
        setSearch: (q) => {
            state.search = q;
            render(false);
            const inp = document.querySelector('#adminRoot .adm-search');
            if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
        },
        setAppFilter: (f) => { state.appFilter = f; render(false); },
        refreshTraffic: async () => { try { state.traffic = await api('/api/admin/traffic'); patchLiveInPlace(); toast('Trafik güncellendi'); } catch (e) { toast(e.message); } },
        kickVoice: async (username, commId) => {
            await api('/api/admin/traffic/voice-kick', { method: 'POST', body: JSON.stringify({ username, community_id: commId }) });
            toast(`@${username} sesli kanaldan çıkarıldı`);
            state.traffic = await api('/api/admin/traffic'); patchLiveInPlace();
        },
        setIncField: (k, v) => {
            const t = document.getElementById('incTitle'); if (t) state.incDraft.title = t.value;
            const m = document.getElementById('incMsg'); if (m) state.incDraft.message = m.value;
            state.incDraft[k] = v; render();
        },
        createIncident: async () => {
            const d = state.incDraft;
            d.title = document.getElementById('incTitle')?.value.trim() || '';
            d.message = document.getElementById('incMsg')?.value.trim() || '';
            if (!d.title) { toast('Olay başlığı girin'); return; }
            await api('/api/admin/incidents', { method: 'POST', body: JSON.stringify(d) });
            state.incDraft = { title: '', status: 'investigating', impact: 'minor', component: 'all', message: '' };
            toast('/status sayfasında yayınlandı');
            state.traffic = await api('/api/admin/traffic'); render();
        },
        resolveIncident: async (id) => {
            await api(`/api/admin/incidents/${id}`, { method: 'PUT', body: JSON.stringify({ status: 'resolved', impact: 'minor', message: 'Sorun giderildi, tüm sistemler normal.' }) });
            toast('Olay çözüldü olarak işaretlendi');
            state.traffic = await api('/api/admin/traffic'); render();
        },
        deleteIncident: async (id) => {
            await api(`/api/admin/incidents/${id}`, { method: 'DELETE' });
            toast('Olay silindi');
            state.traffic = await api('/api/admin/traffic'); render();
        },
        setLogCat: async (c) => { state.logCat = c; await loadLogs(false); render(false); },
        setLogSearch: (q) => {
            state.logSearch = q;
            clearTimeout(state._lsT);
            state._lsT = setTimeout(async () => {
                await loadLogs(false);
                const listEl = document.getElementById('admLogsList');
                const totalLbl = document.getElementById('admLogsTotalLbl');
                if (listEl) listEl.innerHTML = state.logs.length ? state.logs.map(renderLogRowHtml).join('') : '<div class="dev-card adm-logs-empty">Bu filtreye uygun log kaydı henüz yok.</div>';
                if (totalLbl) totalLbl.textContent = `Toplam ${state.logsTotal} kalıcı kayıt`;
            }, 260);
        },
        loadMoreLogs: async () => { await loadLogs(true); render(); },
        closeEditModal: () => document.getElementById('admEditModal')?.classList.add('hidden'),
        openUserEdit: (uname) => { const u = state.users.find((x) => x.username === uname); if (!u) return; state.modalMode = 'user'; state.modalData = { ...u, badge_ids: (u.badges || []).map((b) => b.id) }; renderEditModal(); },
        openCommEdit: (pubID) => { const c = state.communities.find((x) => x.public_id === pubID); if (!c) return; state.modalMode = 'comm'; state.modalData = { ...c, badge_ids: (c.badges || []).map((b) => b.id) }; renderEditModal(); },
        openBotEdit: (pubID) => { const b = state.bots.find((x) => x.public_id === pubID); if (!b) return; state.modalMode = 'bot'; state.modalData = { ...b, badge_ids: (b.badges || []).map((x) => x.id) }; renderEditModal(); },
        savePaymentSettings: async () => {
            try {
                state.paymentSettings = await api('/api/admin/payment-settings', {
                    method: 'PUT',
                    body: JSON.stringify({
                        credits_enabled: Boolean(document.getElementById('admPayCredits')?.checked),
                        shopier_enabled: Boolean(document.getElementById('admPayShopier')?.checked),
                        credits_per_tl: Number(document.getElementById('admPayRate')?.value || 10)
                    })
                });
                toast('Ödeme ayarları kaydedildi');
                render(false);
            } catch (e) { toast(e.message); }
        },
        grantCredits: async () => {
            const username = (document.getElementById('admCreditUser')?.value || '').trim();
            const amount = Math.trunc(Number(document.getElementById('admCreditAmount')?.value || 0));
            const reason = (document.getElementById('admCreditReason')?.value || '').trim();
            if (!username || !amount) { toast('Kullanıcı adı ve miktar gir'); return; }
            try {
                const res = await api('/api/admin/credits', { method: 'POST', body: JSON.stringify({ username, amount, reason }) });
                toast(`@${res.username}: yeni bakiye ${Number(res.credits).toLocaleString('tr-TR')} kredi`);
                const amt = document.getElementById('admCreditAmount'); if (amt) amt.value = '';
            } catch (e) { toast(e.message); }
        },
        openStoreItemEdit: (id) => { const it = (state.storeItems || []).find((x) => x.id === id); if (!it) return; state.modalMode = 'store_item'; state.modalData = { ...it }; renderEditModal(); },
        openTagIconEdit: (id) => { const ic = (state.guildTagIcons || []).find((x) => x.id === id); if (!ic) return; state.modalMode = 'tag_icon'; state.modalData = { ...ic }; renderEditModal(); },
        setModalProp: (k, v) => { if (state.modalData) { state.modalData[k] = v; renderEditModal(); } },
        toggleModalBadge: (bid) => { if (!state.modalData) return; const arr = state.modalData.badge_ids || []; const i = arr.indexOf(bid); if (i >= 0) arr.splice(i, 1); else arr.push(bid); renderEditModal(); },
        saveModal: async () => {
            try {
                if (state.modalMode === 'user') {
                    await api(`/api/admin/users/${encodeURIComponent(state.modalData.username)}`, { method: 'PUT', body: JSON.stringify({ display_name: document.getElementById('edDisp').value.trim(), bio: document.getElementById('edBio').value.trim(), badge_ids: state.modalData.badge_ids }) });
                } else if (state.modalMode === 'store_item') {
                    await api(`/api/admin/store-items/${encodeURIComponent(state.modalData.id)}`, { method: 'PUT', body: JSON.stringify({ name: document.getElementById('edSName').value.trim(), subtitle: document.getElementById('edSSub').value.trim(), description: document.getElementById('edSDesc').value.trim(), price_tl: parseFloat(document.getElementById('edSPrice').value || '0'), is_active: Boolean(state.modalData.is_active) }) });
                } else if (state.modalMode === 'comm') {
                    await api(`/api/admin/communities/${encodeURIComponent(state.modalData.public_id)}`, { method: 'PUT', body: JSON.stringify({ name: document.getElementById('edCName').value.trim(), description: document.getElementById('edCDesc').value.trim(), boost_count: Number(document.getElementById('edCBoost').value || 0), discover_status: state.modalData.discover_status, badge_ids: state.modalData.badge_ids }) });
                } else if (state.modalMode === 'bot') {
                    await api(`/api/admin/bots/${encodeURIComponent(state.modalData.public_id)}`, { method: 'PUT', body: JSON.stringify({ display_name: document.getElementById('edBName').value.trim(), short_description: document.getElementById('edBShort').value.trim(), long_description: document.getElementById('edBLong').value.trim(), is_public: state.modalData.is_public, badge_ids: state.modalData.badge_ids }) });
                } else if (state.modalMode === 'tag_icon') {
                    await api(`/api/admin/guild-tag-icons/${state.modalData.id}`, { method: 'PUT', body: JSON.stringify({ name: document.getElementById('edGtiName').value.trim(), icon: state.modalData.icon || 'bolt', image_url: state.modalData.image_url || '', sort_order: Number(state.modalData.sort_order || 50) }) });
                }
                document.getElementById('admEditModal')?.classList.add('hidden');
                toast('Güncellendi'); await loadAll();
            } catch (err) { toast(err.message); }
        },
        deleteUser: async (u) => { if (confirm(`${u} hesabını silmek istiyor musun?`)) { await api(`/api/admin/users/${encodeURIComponent(u)}`, { method: 'DELETE' }); toast('Kullanıcı silindi'); await loadAll(); } },
        deleteComm: async (id) => { if (confirm(`${id} topluluğunu silmek istiyor musun?`)) { await api(`/api/admin/communities/${encodeURIComponent(id)}`, { method: 'DELETE' }); toast('Topluluk silindi'); await loadAll(); } },
        deleteBot: async (id) => { if (confirm(`${id} botunu silmek istiyor musun?`)) { await api(`/api/admin/bots/${encodeURIComponent(id)}`, { method: 'DELETE' }); toast('Bot silindi'); await loadAll(); } },
        reviewApp: async (id, decision) => { const admin_note = prompt(decision === 'approved' ? 'Onay notu (opsiyonel):' : 'Red sebebi:') || ''; await api(`/api/admin/discover-apps/${id}/review`, { method: 'POST', body: JSON.stringify({ decision, admin_note }) }); toast(decision === 'approved' ? 'Başvuru onaylandı' : 'Başvuru reddedildi'); await loadAll(); },
        reviewBotVerify: async (id, action) => { const note = prompt(action === 'approve' ? 'Onay notu (opsiyonel):' : 'Red sebebi:') || ''; await api(`/api/admin/bot-verifications/${id}/${action}`, { method: 'POST', body: JSON.stringify({ note }) }); toast(action === 'approve' ? 'Bot onaylandı!' : 'Başvuru reddedildi'); await loadAll(); },
        setBadgeField: (k, v) => {
            const d = state.badgeDraft;
            const n = document.getElementById('bdgName'); if (n) d.name = n.value;
            const s = document.getElementById('bdgSlug'); if (s) d.slug = s.value;
            const ds = document.getElementById('bdgDesc'); if (ds) d.description = ds.value;
            d[k] = v; render();
        },
        uploadBadgeImage: async (input) => {
            const file = input?.files?.[0]; if (input) input.value = ''; if (!file) return;
            const fd = new FormData(); fd.append('file', file);
            try {
                const res = await fetch('/api/admin/upload', { method: 'POST', headers: { 'X-Admin-Token': state.token }, body: fd });
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || 'Yüklenemedi');
                state.badgeDraft.image_url = data.url;
                state.badgeDraft.no_bg = true; // Auto-enable transparent background for uploaded PNG badges!
                toast('Rozet görseli yüklendi (Şeffaf mod açıldı)'); render();
            } catch (err) { toast(err.message); }
        },
        createBadge: async () => {
            try {
                const d = state.badgeDraft;
                d.name = document.getElementById('bdgName').value.trim();
                d.slug = document.getElementById('bdgSlug').value.trim() || d.name;
                d.description = document.getElementById('bdgDesc').value.trim();
                await api('/api/admin/badges', { method: 'POST', body: JSON.stringify(d) });
                state.badgeDraft = { slug: '', name: '', description: '', icon: 'verified', image_url: '', color: '#7C9BFF', no_bg: false, target_type: d.target_type };
                toast('Rozet oluşturuldu!'); await loadAll();
            } catch (err) { toast(err.message); }
        },
        toggleBadgeBg: async (id) => {
            const b = state.badges.find((x) => x.id === id); if (!b) return;
            await api(`/api/admin/badges/${id}`, { method: 'PUT', body: JSON.stringify({ ...b, no_bg: !b.no_bg }) });
            toast(!b.no_bg ? 'Rozet arkaplanı kaldırıldı' : 'Rozet arkaplanı eklendi');
            await loadAll();
        },
        deleteBadge: async (id) => { if (confirm('Rozeti silmek istiyor musun?')) { await api(`/api/admin/badges/${id}`, { method: 'DELETE' }); toast('Rozet silindi'); await loadAll(); } },
        setTagIconField: (k, v) => {
            const n = document.getElementById('gtiName'); if (n) state.tagIconDraft.name = n.value;
            state.tagIconDraft[k] = v;
            if (k === 'icon') state.tagIconDraft.image_url = '';
            render();
        },
        uploadTagIconImage: async (input, inModal = false) => {
            const file = input?.files?.[0]; if (input) input.value = ''; if (!file) return;
            const fd = new FormData(); fd.append('file', file);
            try {
                const res = await fetch('/api/admin/upload', { method: 'POST', headers: { 'X-Admin-Token': state.token }, body: fd });
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || 'Yüklenemedi');
                if (inModal && state.modalData) {
                    const nm = document.getElementById('edGtiName'); if (nm) state.modalData.name = nm.value;
                    state.modalData.image_url = data.url;
                    renderEditModal();
                } else {
                    const nm = document.getElementById('gtiName'); if (nm) state.tagIconDraft.name = nm.value;
                    state.tagIconDraft.image_url = data.url;
                    render();
                }
                toast('GUILD TAG görseli yüklendi!');
            } catch (err) { toast(err.message); }
        },
        createTagIcon: async () => {
            try {
                const d = state.tagIconDraft;
                d.name = document.getElementById('gtiName')?.value.trim() || '';
                if (!d.name) { toast('İkon adı girin'); return; }
                await api('/api/admin/guild-tag-icons', { method: 'POST', body: JSON.stringify(d) });
                state.tagIconDraft = { name: '', slug: '', icon: 'bolt', image_url: '' };
                toast('GUILD TAG ikonu eklendi!');
                await loadAll();
            } catch (err) { toast(err.message); }
        },
        deleteTagIcon: async (id) => {
            if (confirm('Bu GUILD TAG ikonunu silmek istiyor musun?')) {
                await api(`/api/admin/guild-tag-icons/${id}`, { method: 'DELETE' });
                toast('GUILD TAG ikonu silindi');
                await loadAll();
            }
        }
    };
})();

document.addEventListener('DOMContentLoaded', () => window.ZaynoraAdmin.init());
