// ZAYNORA v15: Platform Ayarları Tabbed Modal + Ses & Mikrofon + Bas-Konuş (Push-to-Talk)
(function () {
    const PREF_KEY = 'zaynora_voice_prefs_v1';

    function loadVoicePrefs() {
        try {
            const raw = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
            return {
                inputDeviceId: raw.inputDeviceId || 'default',
                outputDeviceId: raw.outputDeviceId || 'default',
                inputMode: raw.inputMode === 'ptt' ? 'ptt' : 'vad',
                pttKey: raw.pttKey || 'KeyV',
                pttLabel: raw.pttLabel || 'V',
                noiseSuppression: raw.noiseSuppression !== false,
                echoCancellation: raw.echoCancellation !== false,
            };
        } catch (_) {
            return { inputDeviceId: 'default', outputDeviceId: 'default', inputMode: 'vad', pttKey: 'KeyV', pttLabel: 'V', noiseSuppression: true, echoCancellation: true };
        }
    }

    function saveVoicePrefs(next) {
        const merged = { ...loadVoicePrefs(), ...next };
        localStorage.setItem(PREF_KEY, JSON.stringify(merged));
        window.ZaynoraVoice?.applyAudioPrefs?.(merged);
        return merged;
    }

    const st = {
        activeTab: 'account',
        testingMic: false,
        testStream: null,
        testCtx: null,
        testRaf: 0,
        testAudioEl: null,
        capturingKey: false,
        draft: loadVoicePrefs(),
        devices: { inputs: [], outputs: [] },
        oauthApps: null,
        oauthLoading: false,
    };

    function esc(s) {
        return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function formatKeyLabel(code, key) {
        if (code === 'Space') return 'Boşluk (Space)';
        if (code && code.startsWith('Key')) return code.slice(3);
        if (code && code.startsWith('Digit')) return code.slice(5);
        return (key && key.length === 1 ? key.toUpperCase() : code || 'V');
    }

    function stopMicTest() {
        st.testingMic = false;
        if (st.testRaf) { cancelAnimationFrame(st.testRaf); st.testRaf = 0; }
        if (st.testStream) {
            st.testStream.getTracks().forEach((t) => t.stop());
            st.testStream = null;
        }
        if (st.testAudioEl) {
            st.testAudioEl.pause();
            st.testAudioEl.srcObject = null;
            st.testAudioEl = null;
        }
        if (st.testCtx) {
            try { st.testCtx.close(); } catch (_) { }
            st.testCtx = null;
        }
        const bar = document.getElementById('micTestLevelBar');
        if (bar) bar.style.width = '0%';
        const btn = document.getElementById('micTestToggleBtn');
        if (btn) btn.innerHTML = `<span class="ms-icon">mic</span><span>Mikrofonu Test Et</span>`;
    }

    async function toggleMicTest() {
        if (st.testingMic) {
            stopMicTest();
            return;
        }
        try {
            const audioConstraints = {
                echoCancellation: st.draft.echoCancellation,
                noiseSuppression: st.draft.noiseSuppression,
            };
            if (st.draft.inputDeviceId && st.draft.inputDeviceId !== 'default') {
                audioConstraints.deviceId = { exact: st.draft.inputDeviceId };
            }
            const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
            st.testStream = stream;
            st.testingMic = true;
            const AC = window.AudioContext || window.webkitAudioContext;
            st.testCtx = new AC();
            const src = st.testCtx.createMediaStreamSource(stream);
            const analyser = st.testCtx.createAnalyser();
            analyser.fftSize = 256;
            src.connect(analyser);

            const audioEl = new Audio();
            audioEl.srcObject = stream;
            audioEl.autoplay = true;
            if (typeof audioEl.setSinkId === 'function' && st.draft.outputDeviceId && st.draft.outputDeviceId !== 'default') {
                try { await audioEl.setSinkId(st.draft.outputDeviceId); } catch (_) { }
            }
            audioEl.play().catch(() => { });
            st.testAudioEl = audioEl;

            const btn = document.getElementById('micTestToggleBtn');
            if (btn) btn.innerHTML = `<span class="ms-icon">stop</span><span>Testi Durdur</span>`;
            const data = new Uint8Array(analyser.frequencyBinCount);
            const loop = () => {
                if (!st.testingMic) return;
                analyser.getByteTimeDomainData(data);
                let peak = 0;
                for (let i = 0; i < data.length; i++) {
                    const v = Math.abs(data[i] - 128) / 128;
                    if (v > peak) peak = v;
                }
                const pct = Math.min(100, Math.round(peak * 220));
                const bar = document.getElementById('micTestLevelBar');
                if (bar) bar.style.width = `${pct}%`;
                st.testRaf = requestAnimationFrame(loop);
            };
            loop();
        } catch (err) {
            M3UI.showToast({ title: 'Mikrofon erişilemedi', body: err.message || 'Tarayıcı izinlerini kontrol edin.', icon: 'mic_off' });
            stopMicTest();
        }
    }

    async function loadAudioDevices() {
        try {
            if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
            const list = await navigator.mediaDevices.enumerateDevices();
            st.devices.inputs = list.filter((d) => d.kind === 'audioinput');
            st.devices.outputs = list.filter((d) => d.kind === 'audiooutput');
        } catch (_) { }
    }

    function open(tab = 'account') {
        if (!window.App?.state?.me) {
            window.App?.openAuthModal('login');
            return;
        }
        st.activeTab = tab;
        st.draft = loadVoicePrefs();
        stopMicTest();
        renderModal();
        M3UI.openModal('platformSettingsModal');
        if (tab === 'voice') {
            loadAudioDevices().then(() => { if (st.activeTab === 'voice') renderTabContent(); });
        }
    }

    function close() {
        stopMicTest();
        st.capturingKey = false;
        M3UI.closeModal('platformSettingsModal');
    }

    function switchTab(tab) {
        if (st.activeTab === 'voice' && tab !== 'voice') stopMicTest();
        st.activeTab = tab;
        document.querySelectorAll('#psModalTabs .ps-nav-item').forEach((b) => {
            b.classList.toggle('active', b.dataset.tab === tab);
        });
        renderTabContent();
        if (tab === 'voice') {
            loadAudioDevices().then(() => { if (st.activeTab === 'voice') renderTabContent(); });
        } else if (tab === 'oauth') {
            loadOAuthApps();
        }
    }

    async function loadOAuthApps() {
        st.oauthLoading = true;
        if (st.activeTab === 'oauth') renderTabContent();
        try {
            const list = await window.App.api('/api/me/oauth2-apps');
            st.oauthApps = Array.isArray(list) ? list : [];
        } catch (_) {
            st.oauthApps = [];
        }
        st.oauthLoading = false;
        if (st.activeTab === 'oauth') renderTabContent();
    }

    async function revokeOAuthApp(botPub, appName) {
        try {
            await window.App.api(`/api/me/oauth2-apps/${encodeURIComponent(botPub)}`, { method: 'DELETE' });
            st.oauthApps = (st.oauthApps || []).filter((a) => a.bot_public_id !== botPub);
            renderTabContent();
            M3UI.showToast({ title: 'Yetki kaldırıldı', body: `${appName || 'Uygulama'} bağlantısı kesildi.`, icon: 'link_off' });
        } catch (err) {
            M3UI.showToast({ title: 'Kaldırılamadı', body: err.message, icon: 'error' });
        }
    }

    function renderModal() {
        const dialog = document.getElementById('platformSettingsDialog');
        if (!dialog) return;
        const me = window.App.state.me;
        const tabs = [
            { id: 'account', icon: 'badge', label: 'Hesap' },
            { id: 'billing', icon: 'workspace_premium', label: 'Faturalandırma' },
            { id: 'boosts', icon: 'rocket_launch', label: 'Takviyeler' },
            { id: 'voice', icon: 'headset_mic', label: 'Ses & Mikrofon' },
            { id: 'notifications', icon: 'notifications', label: 'Bildirimler' },
            { id: 'privacy', icon: 'shield', label: 'Gizlilik & Mesajlar' },
            { id: 'oauth', icon: 'apps', label: 'Yetkili Uygulamalar' },
            { id: 'appearance', icon: 'tune', label: 'Oynatıcı & Görünüm' },
            { id: 'shortcuts', icon: 'keyboard', label: 'Kısayollar' },
        ];
        dialog.innerHTML = `
            <div class="ps-sidebar">
                <div class="ps-sidebar-title">Platform Ayarları</div>
                <div class="ps-nav-list" id="psModalTabs">
                    ${tabs.map((t) => `
                        <button type="button" class="ps-nav-item ${st.activeTab === t.id ? 'active' : ''}" data-tab="${t.id}" onclick="ZaynoraSettingsModal.switchTab('${t.id}')">
                            <span class="ms-icon">${t.icon}</span><span>${t.label}</span>
                        </button>`).join('')}
                </div>
                <div class="ps-sidebar-footer">
                    <div class="ps-user-mini">
                        ${window.App.renderAvatarWithDot(me, 32)}
                        <div class="ps-user-mini-copy">
                            <strong>${esc(me.display_name || me.username)}</strong>
                            <span>@${esc(me.username)}</span>
                        </div>
                    </div>
                    <button type="button" class="ps-nav-item danger" onclick="ZaynoraSettingsModal.close();App.logout()">
                        <span class="ms-icon">logout</span><span>Çıkış Yap</span>
                    </button>
                </div>
            </div>
            <div class="ps-content">
                <div class="ps-content-head">
                    <div>
                        <h2 id="psTabTitle">Hesap</h2>
                        <p class="muted small" id="psTabSub"></p>
                    </div>
                    <button type="button" class="m3-icon-btn" onclick="ZaynoraSettingsModal.close()"><span class="ms-icon">close</span></button>
                </div>
                <div class="ps-content-body" id="psTabBody"></div>
            </div>`;
        window.App?.activateAvatarDecorations?.(dialog);
        renderTabContent();
    }

    function renderTabContent() {
        const me = window.App?.state?.me;
        const body = document.getElementById('psTabBody');
        const titleEl = document.getElementById('psTabTitle');
        const subEl = document.getElementById('psTabSub');
        if (!body || !me) return;

        if (st.activeTab === 'account') {
            titleEl.textContent = 'Hesap & Kimlik';
            subEl.textContent = 'Kullanıcı adın, kimlik numaran ve hesap yönetimi.';
            body.innerHTML = `
                <div class="ps-card">
                    <div class="account-id-banner">
                        <div>
                            <div class="muted small">12 Haneli Kalıcı Kimlik ID</div>
                            <div class="account-id-code mono">#${esc(me.public_id)}</div>
                        </div>
                        <button class="m3-btn m3-btn-tonal small" onclick="App.copyText('${esc(me.public_id)}','Kimlik ID kopyalandı')">
                            <span class="ms-icon">content_copy</span><span>Kopyala</span>
                        </button>
                    </div>
                    ${(me.email || App.state.mePrivate?.email) ? `<div class="muted small" style="margin-top:10px;">E-posta: <strong>${esc(me.email || App.state.mePrivate?.email)}</strong></div>` : ''}
                    ${(me.birth_date || App.state.mePrivate?.birth_date) ? `<div class="muted small" style="margin-top:4px;">Doğum Tarihi: <strong>${esc(me.birth_date || App.state.mePrivate?.birth_date)}</strong></div>` : ''}
                    <div style="margin-top:14px;">
                        <button class="m3-btn m3-btn-tonal small" onclick="ZaynoraSettingsModal.close();App.openEditProfileModal()">
                            <span class="ms-icon">edit</span><span>Profili, Fontu & İsim Plakasını Düzenle</span>
                        </button>
                    </div>
                </div>
                <div class="ps-card">
                    <h4>Kullanıcı Adı Değiştir</h4>
                    <div class="m3-field" style="margin-top:10px;">
                        <input type="text" id="psUsernameInput" class="m3-input" value="${esc(me.username)}" maxlength="16">
                        <span class="field-hint">Yalnızca İngilizce karakterler (a-z, 0-9, ., _) · 3-16 karakter.</span>
                    </div>
                    <button class="m3-btn m3-btn-filled small" style="margin-top:10px;" onclick="ZaynoraSettingsModal.saveUsername()">Kullanıcı Adını Güncelle</button>
                </div>
                <div class="ps-card danger-card">
                    <h4 style="color:var(--md-dnd);">Hesabı Kalıcı Olarak Sil</h4>
                    <p class="muted small" style="margin:6px 0 10px;">Tüm mesajların, playlistlerin, botların ve abonelik geçmişin geri döndürülemez biçimde silinir.</p>
                    <button class="m3-btn m3-btn-outlined small" style="color:var(--md-dnd);border-color:rgba(239,68,68,.4);" onclick="ZaynoraSettingsModal.close();App.openDeleteAccountModal()">
                        <span class="ms-icon">delete_forever</span><span>Hesabımı Sil</span>
                    </button>
                </div>`;
        } else if (st.activeTab === 'billing') {
            titleEl.textContent = 'Faturalandırma & ZAYNORA Premium';
            subEl.textContent = 'Abonelik durumun, kalan süren, sipariş geçmişin ve iptal seçeneklerin.';
            body.innerHTML = `<div id="settingsBillingMount"></div>`;
            window.ZaynoraPremiumStoreV36?.renderBillingTab?.(document.getElementById('settingsBillingMount'));
        } else if (st.activeTab === 'boosts') {
            titleEl.textContent = 'Takviye Envanterim';
            subEl.textContent = 'Sunuculara aktardığın takviyeleri buradan yönet.';
            body.innerHTML = `<div id="settingsBoostsMount"><div class="muted small">Takviyeler yükleniyor...</div></div>`;
            window.ZaynoraUserBoosts?.renderPanel?.('settingsBoostsMount');
        } else if (st.activeTab === 'voice') {
            titleEl.textContent = 'Ses & Mikrofon';
            subEl.textContent = 'Mikrofon, hoparlör, test ve Bas-Konuş (Push-to-Talk) ayarları.';
            const inOpts = [{ value: 'default', label: 'Sistem Varsayılan Mikrofonu' }, ...st.devices.inputs.map((d, i) => ({ value: d.deviceId, label: d.label || `Mikrofon ${i + 1}` }))];
            const outOpts = [{ value: 'default', label: 'Sistem Varsayılan Hoparlörü' }, ...st.devices.outputs.map((d, i) => ({ value: d.deviceId, label: d.label || `Hoparlör ${i + 1}` }))];
            body.innerHTML = `
                <div class="ps-card">
                    <div class="voice-grid-2">
                        <div class="m3-field">
                            <label>Giriş Aygıtı (Mikrofon)</label>
                            <div id="psMicSelectMount"></div>
                        </div>
                        <div class="m3-field">
                            <label>Çıkış Aygıtı (Hoparlör / Kulaklık)</label>
                            <div id="psSpkSelectMount"></div>
                        </div>
                    </div>
                    <div class="mic-test-box">
                        <div class="mic-test-head">
                            <button class="m3-btn m3-btn-tonal small" id="micTestToggleBtn" onclick="ZaynoraSettingsModal.toggleMicTest()">
                                <span class="ms-icon">${st.testingMic ? 'stop' : 'mic'}</span><span>${st.testingMic ? 'Testi Durdur' : 'Mikrofonu Test Et'}</span>
                            </button>
                            <span class="muted small">Konuştuğunda kendi sesini ve seviye çubuğunu anlık duyarsın.</span>
                        </div>
                        <div class="mic-meter-track"><div class="mic-meter-fill" id="micTestLevelBar"></div></div>
                    </div>
                </div>
                <div class="ps-card">
                    <h4>Giriş Modu (Bas-Konuş)</h4>
                    <div class="m3-segmented" style="margin-top:10px;">
                        <button class="seg-btn ${st.draft.inputMode === 'vad' ? 'active' : ''}" onclick="ZaynoraSettingsModal.setInputMode('vad')">Ses Etkinliği (Açık Mikrofon)</button>
                        <button class="seg-btn ${st.draft.inputMode === 'ptt' ? 'active' : ''}" onclick="ZaynoraSettingsModal.setInputMode('ptt')">Bas-Konuş (Push-to-Talk)</button>
                    </div>
                    <div class="ptt-key-row ${st.draft.inputMode === 'ptt' ? '' : 'hidden'}" id="pttKeyRow">
                        <div>
                            <strong>Bas-Konuş Tuşu</strong>
                            <div class="muted small">Sesli kanalda bu tuşa basılı tuttuğun sürece mikrofon açılır.</div>
                        </div>
                        <button class="m3-btn m3-btn-outlined small mono" id="pttKeyBindBtn" onclick="ZaynoraSettingsModal.capturePTTKey()">
                            ${st.capturingKey ? 'Bir tuşa bas...' : esc(st.draft.pttLabel || 'V')}
                        </button>
                    </div>
                    <div class="setting-row" style="margin-top:14px;">
                        <div><strong>Gürültü Bastırma</strong><div class="muted small">Arka plan klavye ve fan seslerini azalt.</div></div>
                        <label class="m3-switch"><input type="checkbox" ${st.draft.noiseSuppression ? 'checked' : ''} onchange="ZaynoraSettingsModal.setDraftFlag('noiseSuppression', this.checked)"><span class="m3-switch-track"></span></label>
                    </div>
                    <div class="setting-row">
                        <div><strong>Yankı Engelleme</strong><div class="muted small">Hoparlörden mikrofona seken yankıyı önle.</div></div>
                        <label class="m3-switch"><input type="checkbox" ${st.draft.echoCancellation ? 'checked' : ''} onchange="ZaynoraSettingsModal.setDraftFlag('echoCancellation', this.checked)"><span class="m3-switch-track"></span></label>
                    </div>
                    <div style="margin-top:16px;display:flex;justify-content:flex-end;">
                        <button class="m3-btn m3-btn-filled" onclick="ZaynoraSettingsModal.saveVoice()">
                            <span class="ms-icon">save</span><span>Ses Ayarlarını Kaydet</span>
                        </button>
                    </div>
                </div>`;
            new M3UI.M3Select(document.getElementById('psMicSelectMount'), {
                value: st.draft.inputDeviceId || 'default',
                options: inOpts,
                onChange: (val) => { st.draft.inputDeviceId = val; }
            });
            new M3UI.M3Select(document.getElementById('psSpkSelectMount'), {
                value: st.draft.outputDeviceId || 'default',
                options: outOpts,
                onChange: (val) => { st.draft.outputDeviceId = val; }
            });
        } else if (st.activeTab === 'notifications') {
            titleEl.textContent = 'Bildirimler';
            subEl.textContent = 'Etiketlenme (@mention), DM sesleri ve platform bildirim tercihleri.';
            const notifOn = window.ZaynoraEmbeds?.state?.notifEnabled !== false;
            const soundOn = window.ZaynoraVoice?.isNotifSoundEnabled ? window.ZaynoraVoice.isNotifSoundEnabled() : true;
            body.innerHTML = `
                <div class="ps-card">
                    <div class="setting-row">
                        <div><strong>Genel Bildirimleri Aç</strong><div class="muted small">Kapatıldığında hiçbir sunucudan @etiketleme bildirimi gelmez.</div></div>
                        <label class="m3-switch"><input type="checkbox" ${notifOn ? 'checked' : ''} onchange="ZaynoraSettingsModal.toggleGlobalNotif(this.checked)"><span class="m3-switch-track"></span></label>
                    </div>
                    <div class="setting-row">
                        <div>
                            <strong>Bildirim ve DM Sesleri</strong>
                            <div class="muted small">Yalnızca <strong>Çevrimiçi</strong> durumundayken gelen DM ve @etiketleme bildirimlerinde yumuşak ses çalar. <em>Rahatsız Etmeyin</em> modunda sessizdir.</div>
                        </div>
                        <div style="display:flex;align-items:center;gap:10px;flex-shrink:0;">
                            <button type="button" class="m3-btn m3-btn-tonal small" onclick="ZaynoraVoice?.playNotificationSound?.(true)" title="Bildirim sesini dinle"><span class="ms-icon">volume_up</span><span>Test</span></button>
                            <label class="m3-switch"><input type="checkbox" ${soundOn ? 'checked' : ''} onchange="ZaynoraVoice?.setNotifSoundEnabled?.(this.checked);M3UI.showToast({title:this.checked?'Bildirim sesleri açıldı':'Bildirim sesleri kapatıldı',icon:this.checked?'notifications_active':'notifications_off'})"><span class="m3-switch-track"></span></label>
                        </div>
                    </div>
                    <p class="muted small" style="margin:12px 0 0;">Belirli bir sunucuyu susturmak için en soldaki sunucu ikonuna sağ tıklayıp <strong>Bildirimleri Sustur</strong> seçeneğini kullanabilirsin.</p>
                </div>`;
        } else if (st.activeTab === 'privacy') {
            titleEl.textContent = 'Gizlilik & Mesajlar';
            subEl.textContent = 'Direkt mesajlar ve dinleme etkinliği paylaşımı.';
            body.innerHTML = `
                <div class="ps-card">
                    <div class="setting-row">
                        <div><strong>Kimler Direkt Mesaj Gönderebilir?</strong><div class="muted small">Sana DM atabilecek kişileri belirle.</div></div>
                        <div id="psDmPrivacyMount" style="min-width:190px;"></div>
                    </div>
                    <div class="setting-row">
                        <div><strong>Canlı Dinleme Etkinliğini Paylaş</strong><div class="muted small">Kapatıldığında çaldığın parçalar profilinde görünmez.</div></div>
                        <label class="m3-switch"><input type="checkbox" ${me.share_activity ? 'checked' : ''} onchange="App.saveSettings({share_activity: this.checked})"><span class="m3-switch-track"></span></label>
                    </div>
                </div>`;
            new M3UI.M3Select(document.getElementById('psDmPrivacyMount'), {
                value: me.dm_privacy || 'everyone',
                options: [
                    { value: 'everyone', label: 'Herkes' },
                    { value: 'friends', label: 'Sadece Arkadaşlar' },
                    { value: 'nobody', label: 'Hiç Kimse' }
                ],
                onChange: (val) => window.App.saveSettings({ dm_privacy: val })
            });
        } else if (st.activeTab === 'oauth') {
            titleEl.textContent = 'Yetkili Uygulamalar (OAuth2)';
            subEl.textContent = 'ZAYNORA hesabınla giriş yaptığın üçüncü parti uygulamalar ve paylaştığın izinler.';
            const SCOPE_DESC = {
                identify: 'Temel profil bilgilerin (kullanıcı adı, görünen ad, avatar ve ID)',
                email: 'Kayıtlı e-posta adresin'
            };
            if (st.oauthLoading && st.oauthApps === null) {
                body.innerHTML = `<div class="ps-card"><div class="muted small">Yetkili uygulamalar yükleniyor...</div></div>`;
            } else if (!st.oauthApps || !st.oauthApps.length) {
                body.innerHTML = `<div class="ps-card"><div class="empty-state" style="padding:26px 12px;"><span class="ms-icon">verified_user</span><h3>Yetkili uygulama yok</h3><p class="muted small">Henüz ZAYNORA hesabınla herhangi bir harici uygulamaya izin vermedin.</p></div></div>`;
            } else {
                body.innerHTML = st.oauthApps.map((a) => {
                    const scopes = String(a.scope || 'identify').split(/\s+/).filter(Boolean);
                    const av = a.avatar_url
                        ? `<img src="${esc(a.avatar_url)}" alt="${esc(a.name)}">`
                        : `<span>${esc((a.name || 'A')[0].toUpperCase())}</span>`;
                    return `
                        <div class="ps-card oauth-app-card">
                            <div class="oauth-app-head">
                                <div class="oauth-app-av" style="background:${esc(a.avatar_color || '#7C9BFF')};">${av}</div>
                                <div style="min-width:0;flex:1;">
                                    <div class="oauth-app-title">
                                        <strong>${esc(a.name)}</strong>
                                        ${a.is_verified ? `<span class="bot-badge is-verified"><span class="ms-icon">check</span>ONAYLI</span>` : ''}
                                    </div>
                                    <div class="muted small">${esc(a.short_description || 'ZAYNORA OAuth2 Uygulaması')} · Yetkilendirildi: ${esc(a.granted_at || '—')}</div>
                                </div>
                                <button type="button" class="m3-btn m3-btn-outlined small" style="color:var(--md-dnd);border-color:rgba(239,68,68,.42);" onclick="ZaynoraSettingsModal.revokeOAuthApp('${esc(a.bot_public_id)}', '${esc(a.name)}')">
                                    <span class="ms-icon">link_off</span><span>Bağlantıyı Kes</span>
                                </button>
                            </div>
                            <div class="oauth-scopes-wrap">
                                <div class="muted small" style="font-weight:700;margin-bottom:6px;">BU UYGULAMANIN ERİŞEBİLDİĞİ BİLGİLER</div>
                                ${scopes.map((sc) => `<div class="oauth-scope-chip"><span class="ms-icon">check_circle</span><span><strong>${esc(sc)}</strong> — ${esc(SCOPE_DESC[sc] || 'Standart uygulama erişimi')}</span></div>`).join('')}
                            </div>
                        </div>`;
                }).join('');
            }
        } else if (st.activeTab === 'appearance') {
            titleEl.textContent = 'Oynatıcı & Görünüm';
            subEl.textContent = 'Tema tercihi ve oynatıcı davranışı.';
            const isDark = window.App.state.theme !== 'light';
            body.innerHTML = `
                <div class="ps-card">
                    <div class="setting-row">
                        <div><strong>Koyu Tema</strong><div class="muted small">Gece modu / açık tema arasında geçiş yap.</div></div>
                        <label class="m3-switch"><input type="checkbox" ${isDark ? 'checked' : ''} onchange="App.toggleTheme()"><span class="m3-switch-track"></span></label>
                    </div>
                    <div class="setting-row">
                        <div><strong>Otomatik Video Önizlemesi</strong><div class="muted small">Parça başladığında video penceresini otomatik aç.</div></div>
                        <label class="m3-switch"><input type="checkbox" ${me.auto_open_video ? 'checked' : ''} onchange="App.saveSettings({auto_open_video: this.checked})"><span class="m3-switch-track"></span></label>
                    </div>
                </div>`;
        } else if (st.activeTab === 'shortcuts') {
            titleEl.textContent = 'Klavye Kısayolları';
            subEl.textContent = 'Herhangi bir tuşa tıklayıp yeni kısayol atayabilirsin.';
            const sc = window.App?.state?.shortcuts || {};
            const fmt = (c) => window.App?.formatKeyCode ? window.App.formatKeyCode(c) : (c || '—');
            const rows = [
                { id: 'playPause', label: 'Oynat / Duraklat', code: sc.playPause || 'Space' },
                { id: 'seekBack', label: '10 Saniye Geri', code: sc.seekBack || 'ArrowLeft' },
                { id: 'seekFwd', label: '10 Saniye İleri', code: sc.seekFwd || 'ArrowRight' },
                { id: 'mute', label: 'Oynatıcı Sesi Kapat / Aç', code: sc.mute || 'KeyM' },
                { id: 'toggleVideo', label: 'Video Penceresini Aç / Kapat', code: sc.toggleVideo || '' },
            ];
            body.innerHTML = `
                <div class="ps-card">
                    <div class="shortcut-list">
                        ${rows.map((r) => `
                            <div class="shortcut-item">
                                <span>${esc(r.label)}</span>
                                <div style="display:inline-flex;align-items:center;gap:6px;">
                                    <button type="button" class="shortcut-rebind-btn ${st.rebindingShortcut === r.id ? 'is-listening' : ''}" onclick="ZaynoraSettingsModal.rebindShortcut('${r.id}')">
                                        ${st.rebindingShortcut === r.id ? 'Tuşa bas...' : (r.code ? esc(fmt(r.code)) : 'Atanmadı')}
                                    </button>
                                    ${r.code ? `<button type="button" class="m3-icon-btn xs" title="Kısayolu Kaldır" onclick="ZaynoraSettingsModal.clearShortcut('${r.id}')"><span class="ms-icon" style="font-size:15px;">close</span></button>` : ''}
                                </div>
                            </div>`).join('')}
                        <div class="shortcut-item">
                            <span>Bas-Konuş (Ses &amp; Mikrofon sekmesinden değişir)</span>
                            <kbd>${esc(loadVoicePrefs().pttLabel || 'V')}</kbd>
                        </div>
                    </div>
                    <div style="margin-top:14px;display:flex;justify-content:flex-end;">
                        <button type="button" class="m3-btn m3-btn-tonal small" onclick="ZaynoraSettingsModal.resetShortcuts()">
                            <span class="ms-icon">restart_alt</span><span>Varsayılanlara Sıfırla</span>
                        </button>
                    </div>
                </div>`;
        }
    }

    function setInputMode(mode) {
        st.draft.inputMode = mode === 'ptt' ? 'ptt' : 'vad';
        renderTabContent();
    }

    function setDraftFlag(key, val) {
        st.draft[key] = Boolean(val);
    }

    function capturePTTKey() {
        st.capturingKey = true;
        const btn = document.getElementById('pttKeyBindBtn');
        if (btn) btn.textContent = 'Bir tuşa bas...';
        const handler = (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (e.code === 'Escape') {
                st.capturingKey = false;
                renderTabContent();
                window.removeEventListener('keydown', handler, true);
                return;
            }
            st.draft.pttKey = e.code;
            st.draft.pttLabel = formatKeyLabel(e.code, e.key);
            st.capturingKey = false;
            window.removeEventListener('keydown', handler, true);
            renderTabContent();
        };
        window.addEventListener('keydown', handler, true);
    }

    function saveVoice() {
        saveVoicePrefs(st.draft);
        M3UI.showToast({ title: 'Ses ayarları kaydedildi', body: st.draft.inputMode === 'ptt' ? `Bas-Konuş tuşu: ${st.draft.pttLabel}` : 'Açık mikrofon modu aktif.', icon: 'headset_mic' });
    }

    async function saveUsername() {
        const inp = document.getElementById('psUsernameInput');
        if (!inp) return;
        const username = inp.value.trim();
        try {
            const res = await window.App.api('/api/account/username', { method: 'POST', body: JSON.stringify({ username }) });
            window.App.state.me = res.user;
            window.App.renderUserControls();
            window.App.refreshUsers();
            renderModal();
            M3UI.showToast({ title: 'Kullanıcı adı güncellendi', body: '@' + res.user.username, icon: 'check_circle' });
        } catch (err) {
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }

    async function toggleGlobalNotif(enabled) {
        try {
            await window.App.api('/api/settings/notifications', { method: 'POST', body: JSON.stringify({ enabled: Boolean(enabled) }) });
            if (window.ZaynoraEmbeds?.state) window.ZaynoraEmbeds.state.notifEnabled = Boolean(enabled);
            M3UI.showToast({ title: enabled ? 'Bildirimler açıldı' : 'Bildirimler kapatıldı', icon: enabled ? 'notifications_active' : 'notifications_off' });
        } catch (err) {
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }

    function rebindShortcut(actionId) {
        st.rebindingShortcut = actionId;
        renderTabContent();
        const handler = (e) => {
            e.preventDefault();
            e.stopPropagation();
            window.removeEventListener('keydown', handler, true);
            st.rebindingShortcut = null;
            if (e.code !== 'Escape' && window.App?.state?.shortcuts) {
                window.App.state.shortcuts[actionId] = e.code;
                localStorage.setItem('zaynora_shortcuts', JSON.stringify(window.App.state.shortcuts));
                M3UI.showToast({ title: 'Kısayol kaydedildi', body: window.App.formatKeyCode?.(e.code) || e.code, icon: 'keyboard' });
            }
            renderTabContent();
        };
        window.addEventListener('keydown', handler, true);
    }

    function clearShortcut(actionId) {
        if (!window.App?.state?.shortcuts) return;
        window.App.state.shortcuts[actionId] = '';
        localStorage.setItem('zaynora_shortcuts', JSON.stringify(window.App.state.shortcuts));
        renderTabContent();
        M3UI.showToast({ title: 'Kısayol kaldırıldı', icon: 'keyboard' });
    }

    function resetShortcuts() {
        window.App?.resetDefaultShortcuts?.();
        renderTabContent();
        M3UI.showToast({ title: 'Kısayollar sıfırlandı', icon: 'restart_alt' });
    }

    function openDeleteAccountModal() {
        const inp = document.getElementById('delAccPasswordInput');
        const err = document.getElementById('delAccErr');
        if (inp) inp.value = '';
        if (err) err.textContent = '';
        M3UI.openModal('deleteAccountModal');
        setTimeout(() => inp?.focus(), 60);
    }

    async function confirmDeleteAccount() {
        const pw = document.getElementById('delAccPasswordInput')?.value || '';
        const err = document.getElementById('delAccErr');
        if (!pw) { if (err) err.textContent = 'Onay için mevcut şifreni girmelisin.'; return; }
        try {
            await window.App.api('/api/account/delete', { method: 'POST', body: JSON.stringify({ password: pw }) });
            M3UI.closeModal('deleteAccountModal');
            await window.App.logout();
            M3UI.showToast({ title: 'Hesabın kalıcı olarak silindi', icon: 'delete_forever' });
        } catch (e) {
            if (err) err.textContent = e.message;
        }
    }

    window.ZaynoraVoicePrefs = { load: loadVoicePrefs, save: saveVoicePrefs };
    window.ZaynoraSettingsModal = {
        open,
        close,
        switchTab,
        toggleMicTest,
        setInputMode,
        setDraftFlag,
        capturePTTKey,
        saveVoice,
        saveUsername,
        toggleGlobalNotif,
        rebindShortcut,
        clearShortcut,
        resetShortcuts,
        openDeleteAccountModal,
        confirmDeleteAccount,
        revokeOAuthApp,
    };
})();
