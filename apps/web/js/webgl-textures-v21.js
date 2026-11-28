/* ============================================================
   ZAYNORA v21 High-Resolution Offscreen 2D Canvas Texture Atlas
   - Paints rich, multi-layered, shaded, beveled illustrations
     onto invisible Offscreen 2D Canvases (512x512 Avatars,
     640x960 Profile Cards) for direct WebGL gl.texImage2D upload.
   - ZERO simple floating dots, basic circles, or flat lines.
   ============================================================ */
window.ZaynoraWebGLTexturesV21 = (() => {
    'use strict';
    const texCache = new Map();

    /* ---------- Shared Procedural Brush Helpers ---------- */
    function createCanvas(w, h) {
        const cv = document.createElement('canvas');
        cv.width = w;
        cv.height = h;
        return cv;
    }

    function drawSakuraBlossom(ctx, x, y, r, rot, tint = 0) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        for (let i = 0; i < 5; i++) {
            ctx.save();
            ctx.rotate((i * Math.PI * 2) / 5);
            const g = ctx.createRadialGradient(0, -r * 0.25, r * 0.06, 0, -r * 0.58, r * 0.95);
            if (tint === 1) {
                g.addColorStop(0, '#fff5f8');
                g.addColorStop(0.38, '#fbcfe8');
                g.addColorStop(0.78, '#f472b6');
                g.addColorStop(1, '#be185d');
            } else {
                g.addColorStop(0, '#fff7fb');
                g.addColorStop(0.32, '#ffd6ea');
                g.addColorStop(0.74, '#fb7185');
                g.addColorStop(1, '#9d174d');
            }
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.bezierCurveTo(-r * 0.42, -r * 0.24, -r * 0.52, -r * 0.88, -r * 0.14, -r);
            ctx.quadraticCurveTo(0, -r * 0.84, r * 0.14, -r);
            ctx.bezierCurveTo(r * 0.52, -r * 0.88, r * 0.42, -r * 0.24, 0, 0);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = 'rgba(255,245,250,0.45)';
            ctx.lineWidth = Math.max(1, r * 0.035);
            ctx.stroke();
            // Petal vein crease
            ctx.beginPath();
            ctx.moveTo(0, -r * 0.12);
            ctx.quadraticCurveTo(r * 0.03, -r * 0.48, 0, -r * 0.78);
            ctx.strokeStyle = 'rgba(190,24,93,0.28)';
            ctx.stroke();
            ctx.restore();
        }
        // Golden stamen crown
        const cg = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.26);
        cg.addColorStop(0, '#fef08a');
        cg.addColorStop(0.6, '#f59e0b');
        cg.addColorStop(1, 'rgba(180,83,9,0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.26, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    function drawSinglePetal(ctx, x, y, rx, ry, rot) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        const g = ctx.createLinearGradient(-rx, -ry, rx, ry);
        g.addColorStop(0, '#fff1f5');
        g.addColorStop(0.45, '#f9a8d4');
        g.addColorStop(1, '#db2777');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, ry);
        ctx.bezierCurveTo(-rx, ry * 0.35, -rx * 0.95, -ry * 0.75, -rx * 0.18, -ry);
        ctx.quadraticCurveTo(0, -ry * 0.76, rx * 0.18, -ry);
        ctx.bezierCurveTo(rx * 0.95, -ry * 0.75, rx, ry * 0.35, 0, ry);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }

    function drawPlumeFeather(ctx, x, y, len, wid, angle, colors) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        const g = ctx.createLinearGradient(0, 0, len, 0);
        g.addColorStop(0, colors[0]);
        g.addColorStop(0.5, colors[1]);
        g.addColorStop(0.85, colors[2]);
        g.addColorStop(1, colors[3] || colors[2]);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(len * 0.28, -wid * 0.95, len * 0.72, -wid * 0.85, len, -wid * 0.08);
        ctx.quadraticCurveTo(len * 0.95, wid * 0.18, len * 0.86, wid * 0.12);
        ctx.bezierCurveTo(len * 0.68, wid * 0.65, len * 0.28, wid * 0.55, 0, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.42)';
        ctx.lineWidth = Math.max(1, wid * 0.08);
        ctx.beginPath();
        ctx.moveTo(len * 0.04, 0);
        ctx.quadraticCurveTo(len * 0.5, -wid * 0.08, len * 0.92, -wid * 0.02);
        ctx.stroke();
        ctx.restore();
    }

    function drawGem(ctx, x, y, rx, ry, colLight, colMid, colDark) {
        ctx.save();
        ctx.translate(x, y);
        const g = ctx.createLinearGradient(-rx, -ry, rx, ry);
        g.addColorStop(0, colLight);
        g.addColorStop(0.5, colMid);
        g.addColorStop(1, colDark);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, -ry);
        ctx.lineTo(rx, 0);
        ctx.lineTo(0, ry);
        ctx.lineTo(-rx, 0);
        ctx.closePath();
        ctx.fill();
        // Facet highlight
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.beginPath();
        ctx.moveTo(0, -ry * 0.86);
        ctx.lineTo(rx * 0.5, -ry * 0.12);
        ctx.lineTo(0, ry * 0.05);
        ctx.lineTo(-rx * 0.5, -ry * 0.12);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(254,240,138,0.85)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
    }

    function drawCathedralStar(ctx, x, y, r, color) {
        ctx.save();
        ctx.translate(x, y);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.28, color);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, -r);
        ctx.quadraticCurveTo(r * 0.11, -r * 0.11, r, 0);
        ctx.quadraticCurveTo(r * 0.11, r * 0.11, 0, r);
        ctx.quadraticCurveTo(-r * 0.11, r * 0.11, -r, 0);
        ctx.quadraticCurveTo(-r * 0.11, -r * 0.11, 0, -r);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }

    function drawFlameTongue(ctx, x, y, len, wid, angle, palette) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        const g = ctx.createLinearGradient(0, 0, len, 0);
        g.addColorStop(0, palette[0]);
        g.addColorStop(0.45, palette[1]);
        g.addColorStop(0.82, palette[2]);
        g.addColorStop(1, 'rgba(255,240,180,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, -wid * 0.35);
        ctx.bezierCurveTo(len * 0.32, -wid * 1.15, len * 0.65, -wid * 0.1, len, -wid * 0.25);
        ctx.bezierCurveTo(len * 0.72, wid * 0.48, len * 0.35, wid * 0.95, 0, wid * 0.42);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }

    /* ============================================================
       CARD EFFECT ILLUSTRATION PAINTERS (512 x 512 Power-of-Two)
       Full-frame Discord Nitro-grade artwork visible in BOTH Store
       cards & Profile Modal with zero aspect cropping or squishing!
       ============================================================ */
    function paintCardClashBlades(ctx, w, h) {
        // Forged Dragon Wing Crests along upper flanks
        for (const side of [-1, 1]) {
            ctx.save(); ctx.translate(side < 0 ? 10 : w - 10, h * 0.14); ctx.scale(side, 1);
            for (let i = 0; i < 6; i++) {
                drawPlumeFeather(ctx, 0, i * 19, 150 - i * 14, 22 - i * 1.6, 0.22 + i * 0.14, ['#450a0a', '#b91c1c', '#f97316', '#fde047']);
            }
            ctx.restore();
        }
        // Twin Crossed Damascus Dragon Katanas sweeping dramatically across upper half
        const drawBlade = (x1, y1, x2, y2, flip) => {
            ctx.save();
            const ang = Math.atan2(y2 - y1, x2 - x1), len = Math.hypot(x2 - x1, y2 - y1);
            ctx.translate(x1, y1); ctx.rotate(ang);
            ctx.shadowColor = 'rgba(249,115,22,0.85)'; ctx.shadowBlur = 22;
            const bg = ctx.createLinearGradient(0, -15, 0, 15);
            bg.addColorStop(0, '#ffffff'); bg.addColorStop(0.3, '#e2e8f0'); bg.addColorStop(0.52, '#475569'); bg.addColorStop(0.78, '#f8fafc'); bg.addColorStop(1, '#ef4444');
            ctx.fillStyle = bg;
            ctx.beginPath(); ctx.moveTo(62, -11 * flip); ctx.quadraticCurveTo(len * 0.55, -16 * flip, len, 0); ctx.quadraticCurveTo(len * 0.62, 10 * flip, 62, 8 * flip); ctx.closePath(); ctx.fill();
            ctx.strokeStyle = '#fb923c'; ctx.lineWidth = 2.4;
            ctx.beginPath(); ctx.moveTo(72, -2 * flip); ctx.quadraticCurveTo(len * 0.56, -5 * flip, len * 0.92, -1 * flip); ctx.stroke();
            const tg = ctx.createLinearGradient(48, -28, 70, 28);
            tg.addColorStop(0, '#fef08a'); tg.addColorStop(0.5, '#d97706'); tg.addColorStop(1, '#78350f');
            ctx.fillStyle = tg; ctx.beginPath(); ctx.ellipse(60, 0, 12, 28, 0, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = '#fef9c3'; ctx.lineWidth = 2; ctx.stroke();
            ctx.fillStyle = '#450a0a'; ctx.fillRect(-8, -8, 68, 16);
            ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 2.5;
            for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.moveTo(k * 12, -7); ctx.lineTo(k * 12 + 10, 7); ctx.moveTo(k * 12 + 10, -7); ctx.lineTo(k * 12, 7); ctx.stroke(); }
            drawGem(ctx, 60, 0, 6, 9, '#fecaca', '#ef4444', '#7f1d1d');
            ctx.restore();
        };
        drawBlade(18, h * 0.09, w * 0.78, h * 0.48, 1);
        drawBlade(w - 18, h * 0.09, w * 0.22, h * 0.48, -1);
        for (const side of [-1, 1]) {
            ctx.save(); ctx.translate(side < 0 ? 0 : w, h); ctx.scale(side, 1);
            for (let i = 0; i < 6; i++) {
                drawFlameTongue(ctx, 10 + i * 20, -14 - i * 22, 138 - i * 10, 30 - i * 1.5, -1.25 + i * 0.08, ['rgba(153,27,27,0.92)', 'rgba(239,68,68,0.9)', 'rgba(251,191,36,0.95)']);
            }
            ctx.restore();
        }
        drawCathedralStar(ctx, w * 0.5, h * 0.28, 50, '#fde047');
    }

    function paintCardSakuraStorm(ctx, w, h) {
        const drawBranch = (pts, baseW) => {
            ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
            const g = ctx.createLinearGradient(pts[0][0], pts[0][1], pts[pts.length - 1][0], pts[pts.length - 1][1]);
            g.addColorStop(0, '#29151c'); g.addColorStop(0.55, '#522536'); g.addColorStop(1, '#7c3a50');
            ctx.strokeStyle = g; ctx.lineWidth = baseW; ctx.shadowColor = 'rgba(244,114,182,0.55)'; ctx.shadowBlur = 16;
            ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
            for (let i = 1; i < pts.length - 1; i += 2) ctx.quadraticCurveTo(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
            ctx.stroke(); ctx.restore();
        };
        drawBranch([[w + 14, 18], [w * 0.72, h * 0.14], [w * 0.46, h * 0.22], [w * 0.26, h * 0.19], [w * 0.12, h * 0.28]], 18);
        drawBranch([[w * 0.68, h * 0.14], [w * 0.80, h * 0.30], [w * 0.90, h * 0.44]], 10);
        drawBranch([[-14, h * 0.88], [w * 0.20, h * 0.76], [w * 0.38, h * 0.86], [w * 0.56, h * 0.94]], 15);
        [[w * 0.82, h * 0.12, -0.5, 34], [w * 0.60, h * 0.20, 0.7, 30], [w * 0.32, h * 0.25, -0.8, 28], [w * 0.18, h * 0.78, -0.35, 32], [w * 0.42, h * 0.88, 0.55, 28]].forEach(([lx, ly, lr, ls]) => {
            ctx.save(); ctx.translate(lx, ly); ctx.rotate(lr);
            const lg = ctx.createLinearGradient(-ls, 0, ls, 0);
            lg.addColorStop(0, '#064e3b'); lg.addColorStop(0.55, '#10b981'); lg.addColorStop(1, '#6ee7b7');
            ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(-ls, 0); ctx.quadraticCurveTo(0, -ls * 0.45, ls, 0); ctx.quadraticCurveTo(0, ls * 0.45, -ls, 0); ctx.fill();
            ctx.restore();
        });
        [
            [w * 0.88, h * 0.10, 42, 0.2, 0], [w * 0.74, h * 0.16, 36, 0.9, 1], [w * 0.58, h * 0.20, 34, 1.5, 0],
            [w * 0.42, h * 0.23, 38, 0.4, 1], [w * 0.26, h * 0.21, 30, 2.1, 0], [w * 0.14, h * 0.28, 28, 0.8, 1],
            [w * 0.87, h * 0.36, 32, 1.1, 0], [w * 0.91, h * 0.50, 25, 0.3, 1],
            [w * 0.10, h * 0.82, 38, 0.5, 0], [w * 0.26, h * 0.77, 34, 1.7, 1], [w * 0.40, h * 0.88, 30, 0.2, 0], [w * 0.86, h * 0.86, 32, 1.2, 1]
        ].forEach(([bx, by, br, rot, t]) => drawSakuraBlossom(ctx, bx, by, br, rot, t));
        [[w * 0.14, h * 0.46, 15, 24, 0.6], [w * 0.08, h * 0.62, 13, 21, -0.4], [w * 0.90, h * 0.64, 15, 23, 0.9], [w * 0.74, h * 0.44, 13, 20, -0.7], [w * 0.32, h * 0.42, 12, 19, 0.4], [w * 0.68, h * 0.84, 14, 22, 0.8]].forEach(([px, py, rx, ry, rot]) => drawSinglePetal(ctx, px, py, rx, ry, rot));
    }

    function paintCardThunderStrike(ctx, w, h) {
        for (const side of [-1, 1]) {
            ctx.save(); ctx.translate(side < 0 ? 10 : w - 10, h * 0.08); ctx.scale(side, 1);
            for (let i = 0; i < 6; i++) {
                drawPlumeFeather(ctx, 0, i * 20, 170 - i * 18, 23 - i * 2, 0.16 + i * 0.15, ['#1e1b4b', '#4f46e5', '#38bdf8', '#e0f2fe']);
            }
            ctx.restore();
        }
        const drawBolt = (pts, width) => {
            ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
            [[width * 3.8, 'rgba(99,102,241,0.34)', 24], [width * 1.9, 'rgba(56,189,248,0.82)', 14], [width * 0.75, '#ffffff', 6]].forEach(([lw, col, blur]) => {
                ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.shadowColor = '#38bdf8'; ctx.shadowBlur = blur;
                ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
                for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
                ctx.stroke();
            });
            ctx.restore();
        };
        drawBolt([[w * 0.11, 0], [w * 0.20, h * 0.20], [w * 0.09, h * 0.38], [w * 0.19, h * 0.56], [w * 0.08, h * 0.76], [w * 0.14, h * 0.94]], 6);
        drawBolt([[w * 0.20, h * 0.20], [w * 0.36, h * 0.29], [w * 0.46, h * 0.21]], 3.6);
        drawBolt([[w * 0.89, 0], [w * 0.80, h * 0.22], [w * 0.91, h * 0.42], [w * 0.81, h * 0.62], [w * 0.92, h * 0.80], [w * 0.86, h * 0.96]], 6);
        drawBolt([[w * 0.80, h * 0.22], [w * 0.64, h * 0.30], [w * 0.54, h * 0.22]], 3.6);
        drawBolt([[w * 0.10, h * 0.94], [w * 0.32, h * 0.89], [w * 0.50, h * 0.93], [w * 0.70, h * 0.88], [w * 0.90, h * 0.94]], 4.5);
        drawGem(ctx, w * 0.5, h * 0.09, 22, 30, '#f0f9ff', '#38bdf8', '#312e81');
        drawCathedralStar(ctx, w * 0.5, h * 0.09, 58, '#7dd3fc');
        drawCathedralStar(ctx, w * 0.20, h * 0.20, 36, '#a5b4fc');
        drawCathedralStar(ctx, w * 0.80, h * 0.22, 36, '#a5b4fc');
    }

    function paintCardStarlightFall(ctx, w, h) {
        ctx.save(); ctx.translate(w * 0.5, h * 0.20);
        for (const [rx, ry, rot, lw] of [[210, 74, -0.18, 5], [188, 62, 0.22, 3.5], [128, 128, 0, 2.5]]) {
            ctx.save(); ctx.rotate(rot);
            const g = ctx.createLinearGradient(-rx, -ry, rx, ry);
            g.addColorStop(0, '#fef08a'); g.addColorStop(0.4, '#818cf8'); g.addColorStop(0.75, '#f472b6'); g.addColorStop(1, '#fef9c3');
            ctx.strokeStyle = g; ctx.lineWidth = lw; ctx.shadowColor = 'rgba(167,139,250,0.8)'; ctx.shadowBlur = 16;
            ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
            ctx.restore();
        }
        ctx.restore();
        const drawCrescent = (cx, cy, r, rot) => {
            ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot);
            const g = ctx.createLinearGradient(-r, -r, r, r);
            g.addColorStop(0, '#fffbeb'); g.addColorStop(0.45, '#fde047'); g.addColorStop(1, '#b45309');
            ctx.fillStyle = g; ctx.shadowColor = 'rgba(253,224,71,0.85)'; ctx.shadowBlur = 20;
            ctx.beginPath(); ctx.arc(0, 0, r, 0.35, Math.PI * 2 - 0.35); ctx.arc(r * 0.42, -r * 0.08, r * 0.78, Math.PI * 2 - 0.52, 0.52, true); ctx.closePath(); ctx.fill();
            ctx.restore();
        };
        drawCrescent(w * 0.15, h * 0.16, 38, -0.4);
        drawCrescent(w * 0.85, h * 0.84, 34, 2.5);
        for (const side of [-1, 1]) {
            ctx.save();
            const sx = side < 0 ? 34 : w - 34;
            const g = ctx.createLinearGradient(sx, 60, sx + side * 44, h - 60);
            g.addColorStop(0, 'rgba(253,224,71,0.78)'); g.addColorStop(0.5, 'rgba(167,139,250,0.74)'); g.addColorStop(1, 'rgba(56,189,248,0.82)');
            ctx.strokeStyle = g; ctx.lineWidth = 7; ctx.shadowColor = '#c084fc'; ctx.shadowBlur = 18;
            ctx.beginPath(); ctx.moveTo(sx, h * 0.16); ctx.bezierCurveTo(sx + side * 48, h * 0.38, sx - side * 32, h * 0.66, sx + side * 18, h * 0.88); ctx.stroke();
            ctx.restore();
        }
        [[w * 0.5, h * 0.09, 48, '#fde047'], [w * 0.84, h * 0.18, 38, '#c4b5fd'], [w * 0.12, h * 0.52, 30, '#7dd3fc'], [w * 0.88, h * 0.56, 32, '#f9a8d4'], [w * 0.15, h * 0.84, 38, '#fde047'], [w * 0.5, h * 0.92, 36, '#a5b4fc']].forEach(([sx, sy, sr, col]) => drawCathedralStar(ctx, sx, sy, sr, col));
    }

    function paintCardCyberMatrix(ctx, w, h) {
        const drawCornerBracket = (cx, cy, sx, sy) => {
            ctx.save(); ctx.translate(cx, cy); ctx.scale(sx, sy);
            const g = ctx.createLinearGradient(0, 0, 150, 150);
            g.addColorStop(0, '#6ee7b7'); g.addColorStop(0.45, '#10b981'); g.addColorStop(1, '#06b6d4');
            ctx.strokeStyle = g; ctx.lineWidth = 6; ctx.shadowColor = '#10b981'; ctx.shadowBlur = 18;
            ctx.beginPath(); ctx.moveTo(14, 148); ctx.lineTo(14, 38); ctx.lineTo(38, 14); ctx.lineTo(156, 14); ctx.stroke();
            ctx.fillStyle = 'rgba(16,185,129,0.26)';
            ctx.beginPath(); ctx.moveTo(24, 98); ctx.lineTo(24, 44); ctx.lineTo(44, 24); ctx.lineTo(114, 24); ctx.lineTo(96, 42); ctx.lineTo(50, 42); ctx.lineTo(42, 50); ctx.lineTo(42, 82); ctx.closePath(); ctx.fill();
            ctx.strokeStyle = '#a7f3d0'; ctx.lineWidth = 2; ctx.stroke();
            ctx.strokeStyle = 'rgba(52,211,153,0.9)'; ctx.lineWidth = 2.8;
            ctx.beginPath(); ctx.moveTo(56, 42); ctx.lineTo(76, 62); ctx.lineTo(130, 62); ctx.moveTo(42, 66); ctx.lineTo(64, 88); ctx.lineTo(64, 142); ctx.stroke();
            drawGem(ctx, 130, 62, 6, 6, '#ecfdf5', '#34d399', '#047857');
            drawGem(ctx, 64, 142, 6, 6, '#ecfdf5', '#22d3ee', '#0e7490');
            ctx.restore();
        };
        drawCornerBracket(0, 0, 1, 1); drawCornerBracket(w, 0, -1, 1); drawCornerBracket(0, h, 1, -1); drawCornerBracket(w, h, -1, -1);
        for (const side of [-1, 1]) {
            ctx.save(); ctx.translate(side < 0 ? 18 : w - 18, h * 0.5); ctx.scale(side, 1);
            for (let i = -3; i <= 3; i++) {
                const y = i * 32;
                ctx.fillStyle = i % 2 === 0 ? 'rgba(52,211,153,0.85)' : 'rgba(34,211,238,0.78)';
                ctx.beginPath(); ctx.moveTo(0, y - 12); ctx.lineTo(15, y); ctx.lineTo(0, y + 12); ctx.lineTo(5, y); ctx.closePath(); ctx.fill();
            }
            ctx.restore();
        }
        ctx.save(); ctx.translate(w * 0.5, 26);
        const cg = ctx.createLinearGradient(-96, 0, 96, 0);
        cg.addColorStop(0, 'rgba(16,185,129,0)'); cg.addColorStop(0.5, '#34d399'); cg.addColorStop(1, 'rgba(6,182,212,0)');
        ctx.fillStyle = cg; ctx.beginPath(); ctx.moveTo(-96, 0); ctx.lineTo(-64, -12); ctx.lineTo(64, -12); ctx.lineTo(96, 0); ctx.lineTo(64, 10); ctx.lineTo(-64, 10); ctx.closePath(); ctx.fill();
        ctx.restore();
    }

    function paintCardAuroraRibbon(ctx, w, h) {
        const drawCurtain = (pts, c1, c2, c3, lw) => {
            ctx.save();
            const g = ctx.createLinearGradient(pts[0][0], pts[0][1], pts[3][0], pts[3][1]);
            g.addColorStop(0, c1); g.addColorStop(0.5, c2); g.addColorStop(1, c3);
            ctx.strokeStyle = g; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.shadowColor = c2; ctx.shadowBlur = 28;
            ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); ctx.bezierCurveTo(pts[1][0], pts[1][1], pts[2][0], pts[2][1], pts[3][0], pts[3][1]); ctx.stroke();
            ctx.restore();
        };
        drawCurtain([[-18, h * 0.20], [w * 0.28, h * 0.03], [w * 0.68, h * 0.34], [w + 18, h * 0.14]], 'rgba(52,211,153,0.92)', 'rgba(34,211,238,0.88)', 'rgba(192,132,252,0.92)', 48);
        drawCurtain([[-18, h * 0.30], [w * 0.35, h * 0.14], [w * 0.65, h * 0.40], [w + 18, h * 0.24]], 'rgba(16,185,129,0.78)', 'rgba(129,140,248,0.84)', 'rgba(244,114,182,0.84)', 28);
        drawCurtain([[24, h * 0.20], [66, h * 0.48], [18, h * 0.74], [76, h * 0.96]], 'rgba(52,211,153,0.72)', 'rgba(56,189,248,0.62)', 'rgba(167,139,250,0.78)', 22);
        drawCurtain([[w - 24, h * 0.20], [w - 66, h * 0.48], [w - 18, h * 0.74], [w - 76, h * 0.96]], 'rgba(192,132,252,0.72)', 'rgba(56,189,248,0.62)', 'rgba(52,211,153,0.78)', 22);
        const drawCrystalCluster = (cx, cy, sx, sy) => {
            ctx.save(); ctx.translate(cx, cy); ctx.scale(sx, sy);
            [[0, 0, 26, 94, 0.36], [28, 6, 20, 74, 0.82], [10, 28, 18, 64, 1.24]].forEach(([ox, oy, sw, sh, ang]) => {
                ctx.save(); ctx.translate(ox, oy); ctx.rotate(ang);
                const g = ctx.createLinearGradient(-sw, 0, sw, sh);
                g.addColorStop(0, '#ecfeff'); g.addColorStop(0.45, '#67e8f9'); g.addColorStop(1, '#3b82f6');
                ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(sw * 0.55, sh * 0.65); ctx.lineTo(0, sh); ctx.lineTo(-sw * 0.55, sh * 0.65); ctx.closePath(); ctx.fill();
                ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.5; ctx.stroke();
                ctx.restore();
            });
            ctx.restore();
        };
        drawCrystalCluster(12, 12, 1, 1); drawCrystalCluster(w - 12, 12, -1, 1); drawCrystalCluster(12, h - 12, 1, -1); drawCrystalCluster(w - 12, h - 12, -1, -1);
        drawCathedralStar(ctx, w * 0.5, h * 0.18, 42, '#a7f3d0');
    }

    function paintCardEmberRise(ctx, w, h) {
        for (const side of [-1, 1]) {
            ctx.save(); ctx.translate(side < 0 ? 10 : w - 10, h - 22); ctx.scale(side, 1);
            for (let i = 0; i < 8; i++) {
                const ang = -1.48 + i * 0.15;
                const len = 250 - Math.abs(i - 3) * 22;
                drawPlumeFeather(ctx, 0, -i * 15, len, 28 - i * 1.2, ang, ['#450a0a', '#dc2626', '#f97316', '#fef08a']);
            }
            for (let i = 0; i < 6; i++) {
                drawFlameTongue(ctx, 18 + i * 18, -8 - i * 14, 145 - i * 10, 28, -1.35 + i * 0.08, ['rgba(185,28,28,0.92)', 'rgba(249,115,22,0.92)', 'rgba(254,240,138,0.96)']);
            }
            ctx.restore();
        }
        ctx.save(); ctx.translate(w * 0.5, h * 0.10);
        for (const side of [-1, 1]) {
            ctx.save(); ctx.scale(side, 1);
            for (let i = 0; i < 4; i++) drawPlumeFeather(ctx, 14, 0, 108 - i * 14, 18 - i * 1.8, -0.25 + i * 0.24, ['#7c2d12', '#ea580c', '#fbbf24', '#fef9c3']);
            ctx.restore();
        }
        drawGem(ctx, 0, 0, 19, 26, '#fef9c3', '#f97316', '#991b1b');
        drawCathedralStar(ctx, 0, 0, 48, '#fde047');
        ctx.restore();
    }

    /* ============================================================
       AVATAR DECORATION ILLUSTRATION PAINTERS (512 x 512)
       Center = (256, 256), Avatar Circle Radius ≈ 168px
       ============================================================ */
    function linGrad(ctx, x0, y0, x1, y1, stops) {
        const g = ctx.createLinearGradient(x0, y0, x1, y1);
        stops.forEach(([o, c]) => g.addColorStop(o, c));
        return g;
    }

    function paintAvHeadphones(ctx, s) {
        const cx = s * 0.5, cy = s * 0.5, r = s * 0.345;
        ctx.save(); ctx.lineCap = 'round';
        ctx.strokeStyle = linGrad(ctx, cx - r, cy - r, cx + r, cy, [[0, '#475569'], [0.35, '#e2e8f0'], [0.55, '#94a3b8'], [1, '#1e293b']]);
        ctx.lineWidth = 34; ctx.shadowColor = 'rgba(124,155,255,0.65)'; ctx.shadowBlur = 22;
        ctx.beginPath(); ctx.arc(cx, cy + 6, r * 1.07, Math.PI * 1.04, Math.PI * 1.96); ctx.stroke();
        ctx.strokeStyle = '#6366f1'; ctx.lineWidth = 10;
        ctx.beginPath(); ctx.arc(cx, cy + 12, r * 0.99, Math.PI * 1.14, Math.PI * 1.86); ctx.stroke();
        for (const side of [-1, 1]) {
            ctx.save(); ctx.translate(cx + side * r * 1.03, cy + 20); ctx.rotate(side * 0.08);
            ctx.fillStyle = linGrad(ctx, -34, -56, 34, 56, [[0, '#f1f5f9'], [0.45, '#475569'], [1, '#0f172a']]);
            ctx.beginPath(); ctx.roundRect(-28, -58, 56, 116, 26); ctx.fill();
            ctx.strokeStyle = '#60a5fa'; ctx.lineWidth = 6; ctx.shadowColor = '#60a5fa'; ctx.shadowBlur = 16;
            ctx.beginPath(); ctx.roundRect(-16, -38, 32, 76, 16); ctx.stroke();
            ctx.strokeStyle = 'rgba(167,139,250,0.85)'; ctx.lineWidth = 6;
            ctx.beginPath(); ctx.arc(side * 24, 0, 44, side < 0 ? Math.PI * 0.72 : -Math.PI * 0.28, side < 0 ? Math.PI * 1.28 : Math.PI * 0.28); ctx.stroke();
            ctx.restore();
        }
        ctx.restore();
    }

    function paintAvGoldenCrown(ctx, s) {
        const cx = s * 0.5, cy = s * 0.5, r = s * 0.35;
        for (const side of [-1, 1]) {
            ctx.save(); ctx.translate(cx, cy); ctx.scale(side, 1);
            for (let i = 0; i < 6; i++) {
                const a = 0.28 + i * 0.21;
                drawPlumeFeather(ctx, Math.cos(a) * r * 1.02, Math.sin(a) * r * 1.02, 54, 15, a - 1.25, ['#78350f', '#d97706', '#fde047', '#fffbeb']);
            }
            ctx.restore();
        }
        ctx.save(); ctx.translate(cx, cy - r * 0.96); ctx.shadowColor = 'rgba(250,204,21,0.78)'; ctx.shadowBlur = 24;
        ctx.fillStyle = linGrad(ctx, -115, -75, 115, 42, [[0, '#fffbeb'], [0.28, '#fde047'], [0.62, '#d97706'], [1, '#fef08a']]);
        ctx.beginPath(); ctx.moveTo(-104, 34); ctx.lineTo(-124, -44); ctx.lineTo(-56, -6); ctx.lineTo(0, -82); ctx.lineTo(56, -6); ctx.lineTo(124, -44); ctx.lineTo(104, 34); ctx.quadraticCurveTo(0, 52, -104, 34); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#fffbeb'; ctx.lineWidth = 3.5; ctx.stroke();
        ctx.fillStyle = '#78350f';
        ctx.beginPath(); ctx.moveTo(-98, 20); ctx.quadraticCurveTo(0, 38, 98, 20); ctx.lineTo(104, 34); ctx.quadraticCurveTo(0, 52, -104, 34); ctx.closePath(); ctx.fill();
        drawGem(ctx, 0, -22, 16, 22, '#fecaca', '#ef4444', '#7f1d1d');
        drawGem(ctx, -62, 10, 12, 16, '#bfdbfe', '#3b82f6', '#1e3a8a');
        drawGem(ctx, 62, 10, 12, 16, '#bfdbfe', '#3b82f6', '#1e3a8a');
        drawCathedralStar(ctx, 0, -82, 34, '#fef08a');
        ctx.restore();
    }

    function paintAvVinylAura(ctx, s) {
        const cx = s * 0.5, cy = s * 0.5, r = s * 0.43;
        ctx.save();
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.arc(cx, cy, s * 0.335, 0, Math.PI * 2, true);
        const vg = ctx.createConicGradient(0, cx, cy);
        [[0, '#0f172a'], [0.18, '#ec4899'], [0.32, '#0f172a'], [0.5, '#38bdf8'], [0.68, '#1e1b4b'], [0.84, '#a855f7'], [1, '#0f172a']].forEach(([o, c]) => vg.addColorStop(o, c));
        ctx.fillStyle = vg; ctx.fill();
        for (let gr = s * 0.35; gr < r - 4; gr += 7) {
            ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 1.6;
            ctx.beginPath(); ctx.arc(cx, cy, gr, 0, Math.PI * 2); ctx.stroke();
        }
        ctx.translate(cx + r * 0.72, cy - r * 0.72);
        ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 10; ctx.lineCap = 'round'; ctx.shadowColor = '#ec4899'; ctx.shadowBlur = 14;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(18, 128); ctx.lineTo(-18, 178); ctx.stroke();
        drawGem(ctx, 0, 0, 18, 18, '#ffffff', '#94a3b8', '#1e293b');
        ctx.restore();
    }

    function paintAvOrbitHalo(ctx, s) {
        const cx = s * 0.5, cy = s * 0.5;
        ctx.save(); ctx.translate(cx, cy);
        for (const [rx, ry, rot, c1, c2] of [[230, 92, -0.45, '#fde047', '#38bdf8'], [224, 88, 0.52, '#c084fc', '#f472b6']]) {
            ctx.save(); ctx.rotate(rot);
            ctx.strokeStyle = linGrad(ctx, -rx, 0, rx, 0, [[0, c1], [0.5, '#ffffff'], [1, c2]]);
            ctx.lineWidth = 12; ctx.shadowColor = c2; ctx.shadowBlur = 20;
            ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
            ctx.restore();
        }
        drawGem(ctx, -184, -108, 22, 22, '#f0f9ff', '#38bdf8', '#1e3a8a');
        drawGem(ctx, 188, 102, 20, 20, '#fef9c3', '#f59e0b', '#78350f');
        drawCathedralStar(ctx, 152, -162, 42, '#fde047');
        drawCathedralStar(ctx, -158, 156, 36, '#c4b5fd');
        ctx.restore();
    }

    function paintAvCatEarsNeon(ctx, s) {
        const cx = s * 0.5, cy = s * 0.5, r = s * 0.35;
        for (const side of [-1, 1]) {
            ctx.save(); ctx.translate(cx + side * r * 0.68, cy - r * 0.78); ctx.rotate(side * 0.34);
            ctx.shadowColor = '#ec4899'; ctx.shadowBlur = 24;
            ctx.fillStyle = linGrad(ctx, -52, -94, 52, 48, [[0, '#f472b6'], [0.45, '#7e22ce'], [1, '#1e1b4b']]);
            ctx.beginPath(); ctx.moveTo(0, -104); ctx.bezierCurveTo(46, -42, 66, 18, 56, 52); ctx.quadraticCurveTo(0, 26, -56, 52); ctx.bezierCurveTo(-66, 18, -46, -42, 0, -104); ctx.closePath(); ctx.fill();
            ctx.strokeStyle = '#fbcfe8'; ctx.lineWidth = 4; ctx.stroke();
            ctx.fillStyle = linGrad(ctx, 0, -68, 0, 32, [[0, '#fff1f5'], [0.5, '#f472b6'], [1, '#a855f7']]);
            ctx.beginPath(); ctx.moveTo(0, -68); ctx.quadraticCurveTo(34, -8, 28, 30); ctx.quadraticCurveTo(0, 14, -28, 30); ctx.quadraticCurveTo(-34, -8, 0, -68); ctx.closePath(); ctx.fill();
            ctx.restore();
            ctx.save(); ctx.translate(cx + side * r * 1.05, cy + 36); ctx.scale(side, 1);
            ctx.strokeStyle = '#f472b6'; ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.shadowColor = '#f472b6'; ctx.shadowBlur = 16;
            for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(0, k * 20); ctx.quadraticCurveTo(28, k * 24 - 6, 52, k * 30); ctx.stroke(); }
            ctx.restore();
        }
    }

    function paintAvFlameRing(ctx, s) {
        const cx = s * 0.5, cy = s * 0.5, r = s * 0.355;
        ctx.save();
        for (let i = 0; i < 18; i++) {
            const a = (i / 18) * Math.PI * 2;
            drawFlameTongue(ctx, cx + Math.cos(a) * r, cy + Math.sin(a) * r, 96 + (i % 3) * 24, 34, a + 1.12, ['rgba(153,27,27,0.94)', 'rgba(249,115,22,0.92)', 'rgba(254,240,138,0.96)']);
        }
        for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2 + 0.25;
            drawFlameTongue(ctx, cx + Math.cos(a) * (r * 0.96), cy + Math.sin(a) * (r * 0.96), 68, 22, a + 1.32, ['rgba(234,88,12,0.9)', 'rgba(251,191,36,0.95)', '#ffffff']);
        }
        ctx.restore();
    }

    function paintAvAngelHalo(ctx, s) {
        const cx = s * 0.5, cy = s * 0.5, r = s * 0.34;
        for (const side of [-1, 1]) {
            ctx.save(); ctx.translate(cx + side * r * 0.88, cy + 16); ctx.scale(side, 1);
            for (let i = 0; i < 7; i++) drawPlumeFeather(ctx, 0, -48 + i * 20, 128 - i * 8, 22 - i * 1.1, -0.58 + i * 0.22, ['#fef3c7', '#ffffff', '#e0f2fe', '#fde68a']);
            ctx.restore();
        }
        ctx.save(); ctx.translate(cx, cy - r * 1.16);
        ctx.strokeStyle = linGrad(ctx, -122, -24, 122, 24, [[0, '#f59e0b'], [0.35, '#fffbeb'], [0.65, '#fde047'], [1, '#d97706']]);
        ctx.lineWidth = 20; ctx.shadowColor = '#fde047'; ctx.shadowBlur = 28;
        ctx.beginPath(); ctx.ellipse(0, 0, 118, 30, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.ellipse(0, -3, 114, 24, 0, Math.PI * 0.1, Math.PI * 0.9); ctx.stroke();
        drawCathedralStar(ctx, 0, -24, 38, '#fef08a');
        ctx.restore();
    }

    function paintAvCyberVisor(ctx, s) {
        const cx = s * 0.5, cy = s * 0.5, r = s * 0.36;
        ctx.save(); ctx.translate(cx, cy - r * 0.52); ctx.shadowColor = '#22d3ee'; ctx.shadowBlur = 24;
        ctx.fillStyle = linGrad(ctx, -170, -40, 170, 50, [[0, 'rgba(14,116,144,0.92)'], [0.3, 'rgba(34,211,238,0.88)'], [0.5, 'rgba(236,254,255,0.94)'], [0.75, 'rgba(59,130,246,0.9)'], [1, 'rgba(124,58,237,0.92)']]);
        ctx.beginPath(); ctx.moveTo(-174, -8); ctx.lineTo(-132, -52); ctx.lineTo(132, -52); ctx.lineTo(174, -8); ctx.lineTo(148, 34); ctx.lineTo(42, 16); ctx.lineTo(0, 32); ctx.lineTo(-42, 16); ctx.lineTo(-148, 34); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#cffafe'; ctx.lineWidth = 4; ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.beginPath(); ctx.moveTo(-88, -46); ctx.lineTo(-46, -46); ctx.lineTo(-92, 22); ctx.lineTo(-124, 22); ctx.closePath(); ctx.fill();
        ctx.restore();
        for (const side of [-1, 1]) {
            ctx.save(); ctx.translate(cx + side * r * 1.05, cy + 28);
            ctx.fillStyle = '#0f172a'; ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 5;
            ctx.beginPath(); ctx.roundRect(-22, -44, 44, 88, 14); ctx.fill(); ctx.stroke();
            ctx.restore();
        }
        ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 8;
        ctx.beginPath(); ctx.arc(cx, cy, r * 1.08, Math.PI * 0.25, Math.PI * 0.75); ctx.stroke();
    }

    function paintAvSakuraBloom(ctx, s) {
        const cx = s * 0.5, cy = s * 0.5, r = s * 0.37;
        ctx.save(); ctx.strokeStyle = '#4a1d2d'; ctx.lineWidth = 18; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(cx, cy, r * 1.01, -Math.PI * 0.85, Math.PI * 0.42); ctx.stroke();
        for (const [ang, sz] of [[-2.1, 34], [-1.1, 32], [-0.15, 36], [0.82, 30], [2.4, 32]]) {
            ctx.save(); ctx.translate(cx + Math.cos(ang) * r * 1.04, cy + Math.sin(ang) * r * 1.04); ctx.rotate(ang + 0.9);
            ctx.fillStyle = linGrad(ctx, -sz, 0, sz, 0, [[0, '#065f46'], [1, '#34d399']]);
            ctx.beginPath(); ctx.moveTo(-sz, 0); ctx.quadraticCurveTo(0, -sz * 0.48, sz, 0); ctx.quadraticCurveTo(0, sz * 0.48, -sz, 0); ctx.fill();
            ctx.restore();
        }
        [[-2.4, 46, 0], [-1.62, 52, 1], [-0.82, 44, 0], [-0.04, 48, 1], [0.72, 42, 0], [1.98, 38, 1], [2.72, 36, 0]]
            .forEach(([a, br, t]) => drawSakuraBlossom(ctx, cx + Math.cos(a) * r, cy + Math.sin(a) * r, br, a * 1.4, t));
        ctx.restore();
    }

    function paintAvVoidEclipse(ctx, s) {
        const cx = s * 0.5, cy = s * 0.5, r = s * 0.36;
        ctx.save();
        ctx.strokeStyle = '#090516'; ctx.lineWidth = 26; ctx.shadowColor = '#a855f7'; ctx.shadowBlur = 32;
        ctx.beginPath(); ctx.arc(cx, cy, r * 1.04, 0, Math.PI * 2); ctx.stroke();
        for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2;
            drawFlameTongue(ctx, cx + Math.cos(a) * r * 1.02, cy + Math.sin(a) * r * 1.02, 110, 28, a + 1.25, ['rgba(59,7,100,0.92)', 'rgba(168,85,247,0.92)', 'rgba(240,171,252,0.96)']);
        }
        for (const side of [-1, 1]) {
            ctx.save(); ctx.translate(cx + side * r * 0.72, cy - r * 0.76); ctx.scale(side, 1);
            ctx.fillStyle = linGrad(ctx, 0, 30, 52, -96, [[0, '#3b0764'], [0.55, '#c084fc'], [1, '#fdf4ff']]);
            ctx.beginPath(); ctx.moveTo(-22, 24); ctx.quadraticCurveTo(18, -28, 66, -86); ctx.quadraticCurveTo(38, -12, 26, 36); ctx.closePath(); ctx.fill();
            ctx.restore();
        }
        drawCathedralStar(ctx, cx, cy - r * 1.08, 48, '#e879f9');
        drawCathedralStar(ctx, cx, cy + r * 1.08, 38, '#a78bfa');
        ctx.restore();
    }

    function paintCardCrystalFrost(ctx, w, h) {
        const drawShard = (x, y, len, wid, ang) => {
            ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
            ctx.shadowColor = '#38bdf8'; ctx.shadowBlur = 18;
            ctx.fillStyle = linGrad(ctx, 0, -len * 0.5, 0, len * 0.5, [[0, 'rgba(240,249,255,0.96)'], [0.35, 'rgba(125,211,252,0.88)'], [0.72, 'rgba(56,189,248,0.84)'], [1, 'rgba(14,116,144,0.88)']]);
            ctx.beginPath(); ctx.moveTo(0, -len * 0.52); ctx.lineTo(wid * 0.52, -len * 0.08); ctx.lineTo(wid * 0.34, len * 0.5); ctx.lineTo(-wid * 0.34, len * 0.5); ctx.lineTo(-wid * 0.52, -len * 0.08); ctx.closePath(); ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.48)';
            ctx.beginPath(); ctx.moveTo(0, -len * 0.52); ctx.lineTo(wid * 0.52, -len * 0.08); ctx.lineTo(0, len * 0.14); ctx.closePath(); ctx.fill();
            ctx.strokeStyle = 'rgba(224,242,254,0.92)'; ctx.lineWidth = 2.4; ctx.stroke();
            ctx.restore();
        };
        const drawSnowflake = (cx, cy, rad) => {
            ctx.save(); ctx.translate(cx, cy); ctx.strokeStyle = 'rgba(224,242,254,0.94)'; ctx.shadowColor = '#7dd3fc'; ctx.shadowBlur = 14; ctx.lineCap = 'round';
            for (let i = 0; i < 6; i++) {
                ctx.save(); ctx.rotate((i / 6) * Math.PI * 2);
                ctx.lineWidth = 3.2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -rad); ctx.stroke();
                ctx.lineWidth = 2.1;
                for (const d of [0.42, 0.72]) {
                    const y = -rad * d, b = rad * (0.28 - d * 0.12);
                    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(-b, y - b * 0.9); ctx.moveTo(0, y); ctx.lineTo(b, y - b * 0.9); ctx.stroke();
                }
                ctx.restore();
            }
            ctx.restore();
        };
        [[46, 86, 155, 42, 0.42], [96, 48, 128, 34, 0.96], [468, 92, 162, 44, -0.46], [416, 48, 124, 34, -0.98],
         [48, 428, 166, 44, 2.55], [104, 466, 126, 36, 2.12], [464, 424, 164, 44, -2.52], [408, 468, 128, 36, -2.10],
         [22, 256, 118, 32, 1.52], [490, 256, 118, 32, -1.52]].forEach((p) => drawShard(...p));
        [[112, 132, 34], [404, 124, 38], [94, 384, 36], [420, 390, 32], [256, 44, 28], [256, 468, 30]].forEach((p) => drawSnowflake(...p));
        [[170, 74, 24], [344, 70, 22], [166, 440, 24], [350, 444, 26]].forEach(([x, y, r]) => drawCathedralStar(ctx, x, y, r, '#e0f2fe'));
    }

    function paintCardCrimsonRoses(ctx, w, h) {
        const drawRose = (cx, cy, rad, rot) => {
            ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot);
            ctx.shadowColor = '#be123c'; ctx.shadowBlur = 20;
            const rings = [
                { n: 7, d: rad * 0.42, pw: rad * 0.46, ph: rad * 0.40, cols: ['#881337', '#be123c', '#f43f5e'] },
                { n: 6, d: rad * 0.28, pw: rad * 0.38, ph: rad * 0.34, cols: ['#9f1239', '#e11d48', '#fb7185'] },
                { n: 5, d: rad * 0.14, pw: rad * 0.27, ph: rad * 0.25, cols: ['#be123c', '#f43f5e', '#fecdd3'] }
            ];
            rings.forEach((rg, ri) => {
                for (let i = 0; i < rg.n; i++) {
                    const a = (i / rg.n) * Math.PI * 2 + ri * 0.55;
                    ctx.save(); ctx.rotate(a); ctx.translate(0, -rg.d);
                    ctx.fillStyle = linGrad(ctx, 0, -rg.ph, 0, rg.ph * 0.6, [[0, rg.cols[2]], [0.55, rg.cols[1]], [1, rg.cols[0]]]);
                    ctx.beginPath(); ctx.ellipse(0, 0, rg.pw * 0.62, rg.ph * 0.54, 0, 0, Math.PI * 2); ctx.fill();
                    ctx.strokeStyle = 'rgba(255,228,230,0.42)'; ctx.lineWidth = 1.6; ctx.stroke();
                    ctx.restore();
                }
            });
            ctx.fillStyle = '#fff1f2'; ctx.beginPath(); ctx.arc(0, 0, rad * 0.12, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
        };
        const drawLeaf = (x, y, sz, ang) => {
            ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
            ctx.fillStyle = linGrad(ctx, -sz, 0, sz, 0, [[0, '#064e3b'], [0.55, '#059669'], [1, '#34d399']]);
            ctx.beginPath(); ctx.moveTo(-sz, 0); ctx.quadraticCurveTo(0, -sz * 0.52, sz, 0); ctx.quadraticCurveTo(0, sz * 0.52, -sz, 0); ctx.fill();
            ctx.strokeStyle = 'rgba(167,243,208,0.55)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-sz * 0.8, 0); ctx.lineTo(sz * 0.85, 0); ctx.stroke();
            ctx.restore();
        };
        ctx.save(); ctx.strokeStyle = '#065f46'; ctx.lineWidth = 7; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(28, 220); ctx.bezierCurveTo(22, 110, 82, 34, 210, 28); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(484, 290); ctx.bezierCurveTo(490, 400, 430, 478, 300, 484); ctx.stroke();
        ctx.restore();
        [[112, 48, 38, -0.35], [52, 128, 36, -1.2], [404, 466, 38, 2.8], [462, 386, 36, 1.9], [438, 92, 34, 0.7], [78, 422, 34, -2.3]].forEach((p) => drawLeaf(...p));
        [[64, 68, 56, 0.2], [448, 444, 58, 1.1], [452, 74, 46, -0.5], [66, 446, 46, 0.8]].forEach((p) => drawRose(...p));
        [[214, 54, 18, 0.6], [312, 68, 16, -0.4], [190, 456, 18, 0.9], [330, 446, 16, -0.8], [472, 220, 17, 1.3], [38, 296, 16, -1.1]].forEach(([x, y, r, a]) => {
            ctx.save(); ctx.translate(x, y); ctx.rotate(a);
            ctx.fillStyle = linGrad(ctx, -r, -r, r, r, [[0, '#fda4af'], [0.6, '#e11d48'], [1, '#881337']]);
            ctx.beginPath(); ctx.moveTo(0, -r); ctx.bezierCurveTo(r * 1.1, -r * 0.4, r * 0.85, r * 0.9, 0, r); ctx.bezierCurveTo(-r * 0.85, r * 0.9, -r * 1.1, -r * 0.4, 0, -r); ctx.fill();
            ctx.restore();
        });
    }

    function paintCardRoyalGold(ctx, w, h) {
        const drawCornerFiligree = (sx, sy) => {
            ctx.save();
            ctx.translate(sx < 0 ? w : 0, sy < 0 ? h : 0); ctx.scale(sx, sy);
            ctx.shadowColor = '#f59e0b'; ctx.shadowBlur = 18;
            ctx.strokeStyle = linGrad(ctx, 0, 0, 180, 180, [[0, '#fef9c3'], [0.45, '#facc15'], [0.8, '#d97706'], [1, '#78350f']]);
            ctx.lineWidth = 10; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(22, 168); ctx.bezierCurveTo(18, 56, 56, 18, 168, 22); ctx.stroke();
            ctx.lineWidth = 5;
            ctx.beginPath(); ctx.moveTo(40, 134); ctx.bezierCurveTo(42, 62, 62, 42, 134, 40); ctx.stroke();
            ctx.fillStyle = linGrad(ctx, 20, 20, 74, 74, [[0, '#fffbeb'], [0.5, '#fbbf24'], [1, '#b45309']]);
            ctx.beginPath(); ctx.moveTo(34, 34); ctx.lineTo(66, 24); ctx.lineTo(54, 54); ctx.lineTo(24, 66); ctx.closePath(); ctx.fill();
            for (let i = 0; i < 4; i++) {
                const t = 0.22 + i * 0.2;
                const lx = 26 + t * 116, ly = 148 - t * 116;
                ctx.save(); ctx.translate(lx, ly); ctx.rotate(-0.78);
                ctx.fillStyle = '#fde047';
                ctx.beginPath(); ctx.ellipse(0, -10, 7, 16, 0.35, 0, Math.PI * 2); ctx.ellipse(0, 10, 7, 16, -0.35, 0, Math.PI * 2); ctx.fill();
                ctx.restore();
            }
            ctx.restore();
        };
        drawCornerFiligree(1, 1); drawCornerFiligree(-1, 1); drawCornerFiligree(1, -1); drawCornerFiligree(-1, -1);
        ctx.save();
        ctx.strokeStyle = 'rgba(253,224,71,0.52)'; ctx.lineWidth = 3;
        ctx.strokeRect(20, 20, w - 40, h - 40);
        ctx.restore();
        [[256, 26, 32], [256, 486, 32], [26, 256, 26], [486, 256, 26]].forEach(([x, y, r]) => drawCathedralStar(ctx, x, y, r, '#fef08a'));
    }

    /* ---------- Registry + Shader Config Metadata ---------- */
    const META = {
        // Card Effects (kind: 1)
        clash_blades:   { kind: 1, painter: paintCardClashBlades,   colA: [0.96, 0.25, 0.22], colB: [0.98, 0.58, 0.14], colC: [1.0, 0.92, 0.55], params: [0.011, 0.85, 1.15, 1.0] },
        sakura_storm:   { kind: 1, painter: paintCardSakuraStorm,   colA: [0.96, 0.45, 0.72], colB: [0.99, 0.78, 0.88], colC: [1.0, 0.95, 0.98], params: [0.014, 0.65, 0.95, 2.0] },
        thunder_strike: { kind: 1, painter: paintCardThunderStrike, colA: [0.38, 0.40, 0.98], colB: [0.22, 0.74, 0.97], colC: [0.88, 0.96, 1.0], params: [0.012, 0.92, 1.35, 3.0] },
        starlight_fall: { kind: 1, painter: paintCardStarlightFall, colA: [0.58, 0.44, 0.98], colB: [0.99, 0.84, 0.34], colC: [0.65, 0.85, 1.0], params: [0.010, 0.76, 1.10, 4.0] },
        cyber_matrix:   { kind: 1, painter: paintCardCyberMatrix,   colA: [0.06, 0.78, 0.52], colB: [0.13, 0.83, 0.93], colC: [0.72, 1.0, 0.88], params: [0.008, 0.72, 1.25, 5.0] },
        aurora_ribbon:  { kind: 1, painter: paintCardAuroraRibbon,  colA: [0.20, 0.85, 0.62], colB: [0.22, 0.74, 0.97], colC: [0.76, 0.52, 0.99], params: [0.016, 0.88, 1.05, 6.0] },
        ember_rise:     { kind: 1, painter: paintCardEmberRise,     colA: [0.88, 0.18, 0.14], colB: [0.98, 0.48, 0.10], colC: [1.0, 0.92, 0.48], params: [0.014, 0.96, 1.28, 1.0] },
        crystal_frost:  { kind: 1, painter: paintCardCrystalFrost,  colA: [0.32, 0.78, 0.99], colB: [0.68, 0.92, 1.0],  colC: [0.94, 0.99, 1.0], params: [0.011, 0.84, 1.24, 3.0] },
        crimson_roses:  { kind: 1, painter: paintCardCrimsonRoses,  colA: [0.88, 0.14, 0.28], colB: [0.98, 0.42, 0.56], colC: [1.0, 0.86, 0.90], params: [0.013, 0.76, 1.08, 2.0] },
        royal_gold:     { kind: 1, painter: paintCardRoyalGold,     colA: [0.95, 0.68, 0.12], colB: [1.0, 0.88, 0.36],  colC: [1.0, 0.98, 0.82], params: [0.009, 0.80, 1.30, 4.0] },
        // Avatar Decorations (kind: 0)
        studio_headphones: { kind: 0, painter: paintAvHeadphones,   colA: [0.45, 0.56, 0.99], colB: [0.22, 0.74, 0.97], colC: [0.88, 0.93, 1.0], params: [0.009, 0.68, 1.15, 3.0] },
        golden_crown:      { kind: 0, painter: paintAvGoldenCrown,  colA: [0.96, 0.68, 0.12], colB: [1.0, 0.90, 0.38], colC: [1.0, 0.98, 0.84], params: [0.008, 0.74, 1.30, 4.0] },
        vinyl_aura:        { kind: 0, painter: paintAvVinylAura,    colA: [0.93, 0.28, 0.60], colB: [0.22, 0.74, 0.97], colC: [0.66, 0.33, 0.97], params: [0.011, 0.72, 1.18, 6.0] },
        orbit_halo:        { kind: 0, painter: paintAvOrbitHalo,    colA: [0.55, 0.42, 0.98], colB: [0.22, 0.78, 0.98], colC: [1.0, 0.90, 0.44], params: [0.012, 0.78, 1.22, 4.0] },
        cat_ears_neon:     { kind: 0, painter: paintAvCatEarsNeon,  colA: [0.96, 0.34, 0.72], colB: [0.66, 0.33, 0.97], colC: [1.0, 0.82, 0.94], params: [0.011, 0.76, 1.26, 2.0] },
        flame_ring:        { kind: 0, painter: paintAvFlameRing,    colA: [0.92, 0.20, 0.14], colB: [0.98, 0.52, 0.12], colC: [1.0, 0.93, 0.52], params: [0.015, 0.95, 1.32, 1.0] },
        angel_halo:        { kind: 0, painter: paintAvAngelHalo,    colA: [1.0, 0.88, 0.45], colB: [0.85, 0.95, 1.0], colC: [1.0, 0.99, 0.92], params: [0.012, 0.72, 1.20, 4.0] },
        cyber_visor:       { kind: 0, painter: paintAvCyberVisor,   colA: [0.10, 0.80, 0.94], colB: [0.36, 0.52, 0.99], colC: [0.82, 0.98, 1.0], params: [0.008, 0.74, 1.32, 5.0] },
        sakura_bloom:      { kind: 0, painter: paintAvSakuraBloom,  colA: [0.96, 0.45, 0.72], colB: [0.99, 0.80, 0.90], colC: [1.0, 0.96, 0.98], params: [0.013, 0.68, 1.02, 2.0] },
        void_eclipse:      { kind: 0, painter: paintAvVoidEclipse,  colA: [0.58, 0.20, 0.92], colB: [0.90, 0.44, 0.98], colC: [0.78, 0.62, 1.0], params: [0.014, 0.94, 1.34, 3.0] }
    };

    function getTextureCanvas(effectId) {
        const meta = META[effectId];
        if (!meta) return null;
        if (texCache.has(effectId)) return texCache.get(effectId);
        const w = 512;
        const h = 512;
        const cv = createCanvas(w, h);
        const ctx = cv.getContext('2d');
        ctx.clearRect(0, 0, w, h);
        if (meta.kind === 1) meta.painter(ctx, w, h);
        else meta.painter(ctx, w);
        texCache.set(effectId, cv);
        return cv;
    }

    return { META, getTextureCanvas, has: (id) => Boolean(META[id]) };
})();
