/* ZAYNORA v34 Live Discord-Style Status Page (/status) */
(() => {
    'use strict';
    const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const STATUS_TEXT = {
        operational: { title: 'Tüm Sistemler Sorunsuz Çalışıyor', tag: 'Çalışıyor' },
        degraded: { title: 'Bazı Servislerde Performans Düşüşü Var', tag: 'Yavaşlama' },
        outage: { title: 'Aktif Sistem Kesintisi Tespit Edildi', tag: 'Kesinti' }
    };
    const INC_LABELS = {
        investigating: 'İnceleniyor', identified: 'Tespit Edildi',
        monitoring: 'İzleniyor', maintenance: 'Planlı Bakım', resolved: 'Çözüldü'
    };

    function fmtUptime(sec) {
        const s = Math.max(0, Number(sec || 0));
        const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
        return d > 0 ? `${d} gün ${h} saat ${m} dk` : (h > 0 ? `${h} saat ${m} dk` : `${m} dk ${s % 60} sn`);
    }

    function buildChartSvg(points) {
        if (!Array.isArray(points) || points.length < 2) {
            return '<div style="font-size:12.5px;color:var(--mut);padding:16px 0;">Canlı gecikme grafiği veri topluyor (her 30 saniyede bir güncellenir)...</div>';
        }
        const W = 900, H = 120, pad = 12;
        const maxV = Math.max(25, ...points.map((p) => Math.max(p.db_ms || 1, p.api_ms || 1)));
        const pts = points.map((p, i) => {
            const x = pad + (i / (points.length - 1)) * (W - pad * 2);
            const y = H - pad - ((p.db_ms || 1) / maxV) * (H - pad * 2);
            return [x.toFixed(1), y.toFixed(1)];
        });
        const line = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x},${y}`).join(' ');
        const area = `${line} L${pts[pts.length - 1][0]},${H - pad} L${pts[0][0]},${H - pad} Z`;
        const avg = Math.round(points.reduce((a, p) => a + (p.db_ms || 1), 0) / points.length);
        return `
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                <span style="font-size:13px;font-weight:700;">Canlı Sunucu &amp; Veritabanı Yanıt Süresi</span>
                <span style="font-size:12px;color:#4ade80;font-family:'JetBrains Mono',monospace;">Ortalama: ${avg} ms · Zirve: ${maxV} ms</span>
            </div>
            <svg class="st-chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
                <defs><linearGradient id="stG" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#22c55e" stop-opacity="0.38"/><stop offset="100%" stop-color="#22c55e" stop-opacity="0.02"/></linearGradient></defs>
                <path d="${area}" fill="url(#stG)"/>
                <path d="${line}" fill="none" stroke="#22c55e" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
            <div class="st-bar-foot"><span>${esc(points[0].time)}</span><span>Son ${points.length} ölçüm</span><span>${esc(points[points.length - 1].time)}</span></div>`;
    }

    let tipEl = null;
    function bindTooltips(root) {
        tipEl = document.getElementById('stTip');
        root.querySelectorAll('.st-bar[data-day]').forEach((el) => {
            el.addEventListener('pointerenter', (e) => {
                if (!tipEl) return;
                const d = el.getAttribute('data-day'), u = el.getAttribute('data-up'), ms = el.getAttribute('data-ms'), st = el.getAttribute('data-st');
                const lbl = st === 'nodata' ? 'Kayıt yok' : (st === 'operational' ? 'Sorunsuz' : (st === 'degraded' ? 'Yavaşlama' : 'Kesinti'));
                tipEl.innerHTML = `<strong>${esc(d)}</strong><br>${lbl}${st !== 'nodata' ? ` · %${esc(u)} · ${esc(ms)} ms` : ''}`;
                tipEl.style.display = 'block';
                tipEl.style.left = `${Math.min(window.innerWidth - 190, e.clientX + 12)}px`;
                tipEl.style.top = `${Math.max(12, e.clientY - 54)}px`;
            });
            el.addEventListener('pointerleave', () => { if (tipEl) tipEl.style.display = 'none'; });
        });
    }

    async function load() {
        const root = document.getElementById('statusRoot');
        if (!root) return;
        const t0 = performance.now();
        try {
            const res = await fetch('/api/status', { cache: 'no-store' });
            const clientMs = Math.max(1, Math.round(performance.now() - t0));
            const data = await res.json();
            const ov = STATUS_TEXT[data.overall] || STATUS_TEXT.operational;
            const comps = data.components || [];
            const incs = data.incidents || [];

            root.innerHTML = `
                <section class="st-hero ${esc(data.overall)}">
                    <div>
                        <h1><span class="st-pulse ${esc(data.overall)}"></span>${ov.title}</h1>
                        <p>Son kontrol: <strong>${esc(data.checked_at)}</strong> · Kesintisiz çalışma: <strong>${fmtUptime(data.uptime_sec)}</strong> · Senin bağlantın: <strong>${clientMs} ms</strong></p>
                    </div>
                    <button type="button" class="st-btn" onclick="location.reload()"><span class="ms-icon">refresh</span><span>Yenile</span></button>
                </section>

                <section class="st-card">
                    ${comps.map((c) => {
                        const t = STATUS_TEXT[c.status] || STATUS_TEXT.operational;
                        return `
                            <div class="st-comp">
                                <div class="st-comp-head">
                                    <div>
                                        <div class="st-comp-name">${esc(c.name)}</div>
                                        <div class="st-comp-desc">${esc(c.detail || c.description)}</div>
                                    </div>
                                    <div style="display:flex;align-items:center;gap:8px;">
                                        <span style="font-size:12px;color:var(--mut);font-family:'JetBrains Mono',monospace;">${c.latency_ms} ms</span>
                                        <span class="st-tag ${esc(c.status)}">${t.tag}</span>
                                    </div>
                                </div>
                                <div class="st-bars">
                                    ${(c.days || []).map((d) => `<div class="st-bar ${esc(d.status)}" data-day="${esc(d.day)}" data-up="${d.uptime}" data-ms="${d.avg_ms}" data-st="${esc(d.status)}"></div>`).join('')}
                                </div>
                                <div class="st-bar-foot"><span>90 gün önce</span><span>%${c.uptime_pct} erişilebilirlik</span><span>Bugün</span></div>
                            </div>`;
                    }).join('')}
                </section>

                <section class="st-card">${buildChartSvg(data.points || [])}</section>

                <section class="st-card">
                    <h2 style="margin:0 0 14px;font-size:18px;font-family:'Bricolage Grotesque',sans-serif;">Olay &amp; Bakım Geçmişi</h2>
                    ${incs.length ? incs.map((i) => `
                        <div class="st-inc">
                            <div class="st-inc-head">
                                <strong>${esc(i.title)}</strong>
                                <span class="st-tag ${i.status === 'resolved' ? 'operational' : (i.impact === 'critical' ? 'outage' : 'degraded')}">${esc(INC_LABELS[i.status] || i.status)}</span>
                            </div>
                            <div style="font-size:13px;color:var(--mut);line-height:1.55;">${esc(i.message || 'Durum izleniyor.')}</div>
                            <div style="font-size:11.5px;color:var(--mut);margin-top:6px;">${esc(i.created_at)} · Güncelleme: ${esc(i.updated_at)}</div>
                        </div>`).join('') : '<div style="font-size:13.5px;color:#4ade80;">Son dönemde bildirilen herhangi bir kesinti veya bakım olayı yok.</div>'}
                </section>`;
            bindTooltips(root);
        } catch (_) {
            root.innerHTML = `<section class="st-hero outage"><div><h1><span class="st-pulse outage"></span>Sunucuya Ulaşılamıyor</h1><p>ZAYNORA API yanıt vermedi. Sayfa 15 saniye içinde tekrar deneyecek.</p></div></section>`;
        }
    }

    load();
    setInterval(load, 15000);
})();
