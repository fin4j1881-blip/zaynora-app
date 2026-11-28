/* ============================================================
   ZAYNORA v35 — Cinema-Grade Procedural WebGL GLSL Card Effects
   - Shared Single-Context Offscreen WebGL Renderer (ZERO context cap!)
   - True Per-Pixel FBM Volumetric Shaders + Seamless Full-Card Falloff
   - ZERO Hard Cutoffs, ZERO Box Seams, ZERO Clipped Arcs
   - 8 Distinct High-Craft Themes:
     1. solar_eclipse      (Volumetric Solar Eclipse Corona + God Rays)
     2. moonlit_ravens     (Cratered Full Moon + Mist + Swooping Ravens)
     3. obsidian_gothic    (Ornate Scalloped Gothic Lace Frame + Ink Mist)
     4. astral_singularity (Gravitational-Lensed Black Hole Accretion Disk)
     5. ember_rise         (Luminous Golden Phoenix Plumes + Rising Embers)
     6. abyssal_biolum     (Deep Ocean Caustic Rays + Bioluminescent Motes)
     7. cyber_matrix       (Iridescent Holographic Prism Glass Frame)
     8. royal_gold         (Liquid Molten Gold Baroque Frame + Specular)
   ============================================================ */
window.ZaynoraCardEffectsV18 = (() => {
    'use strict';

    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const lerp = (a, b, t) => a + (b - a) * t;
    const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
    const easeInOut = (t) => { const x = clamp(t, 0, 1); return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; };

    // Legacy ID mapping so users who owned retired effects automatically get an upgraded shader
    const LEGACY_MAP = {
        crystal_frost: 'rain_noir',
        clash_blades: 'crimson_velvet',
        blood_moon: 'crimson_velvet',
        crimson_roses: 'crimson_velvet',
        starlight_fall: 'celestial_halo',
        thunder_strike: 'celestial_halo',
        aurora_ribbon: 'rain_noir',
        sakura_storm: 'sakura_moonlight',
        ember_rise: 'crimson_velvet',
        abyssal_biolum: 'rain_noir',
        cyber_matrix: 'celestial_halo',
        royal_gold: 'sakura_moonlight'
    };

    const EFFECT_INDEX = {
        solar_eclipse: 0,
        moonlit_ravens: 1,
        obsidian_gothic: 2,
        astral_singularity: 3,
        rain_noir: 4,
        crimson_velvet: 5,
        sakura_moonlight: 6,
        celestial_halo: 7
    };

    function resolveId(id) {
        if (EFFECT_INDEX[id] !== undefined) return id;
        return LEGACY_MAP[id] || '';
    }

    function introEnv(t, peakEnd = 2.1, fadeEnd = 3.8) {
        if (t <= 0 || t >= fadeEnd) return 0;
        if (t < 0.5) return easeOut(t / 0.5);
        if (t < peakEnd) return 1;
        return 1 - easeInOut((t - peakEnd) / (fadeEnd - peakEnd));
    }

    const VERT_SRC = `
        attribute vec2 a_pos;
        varying vec2 v_uv;
        void main() {
            v_uv = a_pos * 0.5 + 0.5;
            v_uv.y = 1.0 - v_uv.y;
            gl_Position = vec4(a_pos, 0.0, 1.0);
        }
    `;

    const GLSL_COMMON = `
        precision highp float;
        varying vec2 v_uv;
        uniform float u_time;
        uniform float u_burst;
        uniform vec2 u_res;
        uniform float u_mode;

        float hash21(vec2 p) {
            p = fract(p * vec2(234.34, 435.345));
            p += dot(p, p + 34.23);
            return fract(p.x * p.y);
        }
        float vnoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(
                mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
                mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
                u.y
            );
        }
        float fbm(vec2 p) {
            float v = 0.0;
            float a = 0.54;
            mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
            for (int i = 0; i < 4; i++) {
                v += a * vnoise(p);
                p = rot * p * 2.04 + vec2(1.7, 9.2);
                a *= 0.48;
            }
            return v;
        }
        float sq(float x) { return x * x; }
        float spow(float x, float y) { return pow(max(x, 0.0001), y); }
        float sdRoundBox(vec2 p, vec2 b, float r) {
            vec2 q = abs(p) - b + vec2(r);
            return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
        }
        vec3 hsv2rgb(vec3 c) {
            vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0/3.0, 1.0/3.0)) * 6.0 - 3.0);
            return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
        }

        /* 0. SOLAR ECLIPSE — Seamless Full-Card Volumetric Corona + God Rays (ZERO cutoffs!) */
        vec4 fxSolarEclipse(vec2 uv, vec2 p, float asp, float t, float burst) {
            // Sun center sits gracefully above top center so its ring crowns the full width seamlessly
            vec2 c = vec2(0.02, -0.58 * (1.0 / max(asp, 0.45)) + 0.02 * sin(t * 0.6));
            float r = 0.43;
            vec2 d = p - c;
            float dist = length(d);
            float ang = atan(d.y, d.x);

            // Turbulent rotating solar plasma prominences (domain-warped FBM)
            vec2 pol = vec2(ang * 2.8, dist * 4.5 - t * 0.42);
            float turb = fbm(pol + vec2(fbm(pol * 1.4 + t * 0.25), t * 0.18));
            float turb2 = fbm(vec2(ang * 5.2 - t * 0.22, dist * 6.5 - t * 0.55));
            float warpedR = r + (turb - 0.5) * 0.055 + (turb2 - 0.5) * 0.02;

            // Blazing white-hot eclipse rim (smooth Gaussian ring — zero clipped endpoints!)
            float ringDist = abs(dist - warpedR);
            float innerCore = exp(-ringDist * 72.0) * (1.15 + burst * 0.65);
            float midCorona = exp(-max(dist - r, 0.0) * 8.5) * (0.65 + 0.55 * turb) * smoothstep(r - 0.04, r + 0.015, dist);
            float outerGlow = exp(-max(dist - r, 0.0) * 2.6) * (0.30 + burst * 0.35);

            // Volumetric downward solar god-rays smoothly fading all the way down the full card
            float rayMask = smoothstep(0.0, 0.65, d.y / max(dist, 0.001));
            float rays = spow(0.5 + 0.5 * sin(ang * 14.0 + turb * 3.2 + sin(t * 0.45)), 3.0) * 0.55
                       + spow(0.5 + 0.5 * cos(ang * 23.0 - t * 0.35 + turb2 * 2.0), 4.0) * 0.45;
            float rayFalloff = exp(-max(dist - r, 0.0) * 1.85) * smoothstep(r - 0.02, r + 0.08, dist);
            float godRays = rays * rayMask * rayFalloff * (0.28 + burst * 0.62);

            // Warm golden stardust motes drifting organically across upper/mid card
            vec2 sp = uv * vec2(12.0, 18.0) + vec2(sin(t * 0.25) * 0.6, -t * 0.35);
            vec2 sc = floor(sp);
            vec2 sf = fract(sp) - 0.5;
            float rnd = hash21(sc);
            float mote = step(0.84, rnd) * exp(-dot(sf, sf) * 48.0) * (0.45 + 0.55 * sin(t * 2.8 + rnd * 30.0));
            mote *= exp(-uv.y * 1.6);

            // Smooth atmospheric top-to-bottom tint (never clipped!)
            float warmAtmo = exp(-uv.y * 2.15) * (0.22 + burst * 0.22);

            vec3 col = vec3(0.0);
            col += vec3(1.00, 0.96, 0.80) * innerCore;
            col += mix(vec3(0.98, 0.68, 0.14), vec3(1.0, 0.88, 0.42), turb) * midCorona;
            col += vec3(0.86, 0.42, 0.06) * (outerGlow + warmAtmo);
            col += vec3(1.00, 0.84, 0.42) * godRays;
            col += vec3(1.00, 0.92, 0.65) * mote * (0.55 + burst * 0.55);

            // Dark occluded moon disc inside the eclipse ring (smooth soft edge)
            float occ = smoothstep(r + 0.015, r - 0.045, dist);
            vec3 discCol = vec3(0.07, 0.04, 0.02) + vec3(0.28, 0.12, 0.02) * exp(-abs(dist - r) * 18.0);
            float discA = occ * (0.68 + burst * 0.20);

            float glowA = clamp(innerCore * 0.95 + midCorona * 0.62 + outerGlow * 0.45 + godRays * 0.55 + warmAtmo * 0.40 + mote * 0.7, 0.0, 0.92);
            vec3 finalRgb = mix(col, discCol + col * 0.45, discA);
            float finalA = max(glowA, discA);
            // Smooth full-card vertical feather so lower bio/text always stays crystal clear
            float bottomSafe = mix(1.0, 0.52, smoothstep(0.55, 1.0, uv.y));
            return vec4(finalRgb * bottomSafe, clamp(finalA * bottomSafe, 0.0, 0.94));
        }

        /* 1. MOONLIT RAVENS — Procedural Cratered Full Moon + Swirling Nocturnal Mist + Silver Rim */
        vec4 fxMoonlitRavens(vec2 uv, vec2 p, float asp, float t, float burst) {
            vec2 mc = vec2(0.24, -0.34 / max(asp, 0.45));
            float mr = 0.21;
            vec2 md = p - mc;
            float mDist = length(md);

            // Cratered lunar surface with realistic limb darkening
            float inMoon = smoothstep(mr + 0.008, mr - 0.008, mDist);
            float craters = fbm(md * 14.0 + vec2(2.3, 1.1));
            float microC = fbm(md * 28.0 - vec2(1.4, 3.2));
            float limb = sqrt(max(0.0, 1.0 - (mDist * mDist) / (mr * mr + 0.0001)));
            vec3 moonCol = mix(vec3(0.42, 0.50, 0.62), vec3(0.94, 0.97, 1.0), 0.35 + 0.55 * limb)
                         * (0.76 + 0.28 * craters - 0.10 * smoothstep(0.55, 0.78, microC));

            // Multi-layer lunar atmospheric scattering halo
            float halo1 = exp(-max(mDist - mr, 0.0) * 7.5) * 0.72;
            float halo2 = exp(-max(mDist - mr, 0.0) * 2.1) * (0.28 + burst * 0.32);

            // Swirling nocturnal silver-indigo mist streaming across top & card edges
            vec2 q = uv * vec2(2.6, 3.2);
            float m1 = fbm(q + vec2(t * 0.14, -t * 0.06));
            float m2 = fbm(q * 1.5 + vec2(m1 * 1.4 - t * 0.10, t * 0.08));
            float edgeFrame = smoothstep(0.32, 0.50, max(abs(uv.x - 0.5), abs(uv.y - 0.5)));
            float mistMask = (exp(-uv.y * 2.2) * 0.75 + edgeFrame * 0.7) * smoothstep(0.32, 0.78, m2);

            // Twinkling nocturnal stars in upper sky
            vec2 sg = uv * vec2(18.0, 26.0);
            float sr = hash21(floor(sg));
            vec2 sf = fract(sg) - 0.5;
            float star = step(0.90, sr) * exp(-dot(sf, sf) * 60.0) * (0.4 + 0.6 * sin(t * 3.1 + sr * 40.0)) * exp(-uv.y * 2.6) * (1.0 - inMoon);

            float moonVis = 0.45 + burst * 0.52;
            vec3 col = vec3(0.0);
            col += vec3(0.52, 0.74, 0.96) * (halo1 * moonVis + halo2);
            col += vec3(0.28, 0.44, 0.68) * mistMask * (0.42 + burst * 0.45);
            col += vec3(0.88, 0.95, 1.0) * star * 0.85;
            col = mix(col, moonCol, inMoon * moonVis);

            float alpha = clamp(max(inMoon * moonVis, halo1 * 0.65 * moonVis + halo2 * 0.45 + mistMask * (0.36 + burst * 0.35) + star * 0.7), 0.0, 0.92);
            return vec4(col, alpha);
        }

        /* 2. OBSIDIAN GOTHIC — Ornate Scalloped Black-Silver Lace Border + Pearl Glints + Dark Ink Mist */
        vec4 fxObsidianGothic(vec2 uv, vec2 p, float asp, float t, float burst) {
            // Distance to rounded card perimeter
            vec2 halfB = vec2(0.5, 0.5 / max(asp, 0.35));
            vec2 q = p;
            float dBox = sdRoundBox(q, halfB - vec2(0.018), 0.045);

            // Scalloped gothic lace arc wave along all 4 sides!
            float perimCoord = (abs(q.x) / max(halfB.x, 0.01) > abs(q.y) / max(halfB.y, 0.01)) ? q.y : q.x;
            float scallop = abs(sin(perimCoord * 36.0)) * 0.018;
            float innerLace = abs(sin(perimCoord * 72.0)) * 0.008;
            float borderDist = -dBox; // 0 at outer edge, grows inward

            // Outer obsidian velvet frame + silver embroidered inner trim
            float laceMask = smoothstep(0.044 + scallop, 0.022 + scallop, borderDist);
            float pearlBead = exp(-sq((borderDist - (0.020 + scallop * 0.72)) * 125.0)) * (0.55 + 0.45 * sq(abs(sin(perimCoord * 36.0))));
            float innerThread = exp(-sq((borderDist - (0.036 + innerLace)) * 140.0));

            // Ornate gothic corner crests (4 corners)
            vec2 corner = abs(q) - (halfB - vec2(0.068));
            float cDist = length(corner);
            float cAng = atan(corner.y, corner.x);
            float rosette = smoothstep(0.062 + 0.014 * cos(cAng * 6.0), 0.026, cDist);
            float rosetteRim = exp(-abs(cDist - (0.046 + 0.010 * cos(cAng * 6.0))) * 90.0);

            // Traveling silver moonlight sheen around the entire gothic border
            float borderAngle = atan(q.y, q.x);
            float glint = spow(0.5 + 0.5 * sin(borderAngle * 2.0 - t * 1.45), 6.0);
            float glint2 = spow(0.5 + 0.5 * cos(borderAngle * 3.0 + t * 1.1), 8.0);

            // Swirling dark monochrome ink smoke drifting from corners on intro & subtly in ambient
            float inkN = fbm(uv * vec2(4.2, 5.2) + vec2(sin(t * 0.28) * 0.5, -t * 0.22));
            float inkEdge = smoothstep(0.24, 0.52, max(abs(uv.x - 0.5), abs(uv.y - 0.5)));
            float inkSmoke = inkEdge * smoothstep(0.36, 0.74, inkN) * (0.38 + burst * 0.48);

            // Crisp specular silver highlights on lace & rosettes
            vec3 laceCol = mix(vec3(0.05, 0.05, 0.07), vec3(0.16, 0.18, 0.22), inkN);
            vec3 silverCol = vec3(0.86, 0.90, 0.96) * (0.75 + 0.65 * glint + 0.45 * glint2);

            vec3 col = vec3(0.03, 0.03, 0.05) * inkSmoke;
            col = mix(col, laceCol, clamp(laceMask + rosette * 0.7, 0.0, 1.0));
            col += silverCol * (pearlBead * 0.95 + innerThread * 0.55 + rosetteRim * 0.95);
            col += vec3(0.75, 0.82, 0.92) * smoothstep(0.65, 0.95, inkN) * inkEdge * (0.14 + burst * 0.24);

            float alpha = clamp(max(max(laceMask * 0.92, rosette * 0.82), max(inkSmoke * 0.72, (pearlBead + rosetteRim) * 0.95)), 0.0, 0.96);
            return vec4(col, alpha);
        }

        /* 3. ASTRAL SINGULARITY — Interstellar Relativistic Black Hole + Lensed Accretion Disk */
        vec4 fxAstralSingularity(vec2 uv, vec2 p, float asp, float t, float burst) {
            vec2 bhC = vec2(0.0, -0.24 / max(asp, 0.45));
            vec2 d = p - bhC;
            // Subtle tilt for cinematic accretion plane
            float cs = cos(-0.19), sn = sin(-0.19);
            vec2 dp = mat2(cs, -sn, sn, cs) * d;

            float r = length(dp);
            float ehR = 0.145;
            float ang = atan(dp.y, dp.x);

            // Flat foreshortened accretion disk (y compressed 4.2x)
            vec2 diskP = vec2(dp.x, dp.y * 4.4);
            float diskR = length(diskP);
            float swirl = fbm(vec2(atan(diskP.y, diskP.x) * 3.0 - t * 1.15 + 3.5 / max(diskR, 0.12), diskR * 9.0 - t * 0.3));
            float diskBand = exp(-abs(diskR - 0.30) * 9.5) * smoothstep(ehR * 0.85, ehR * 1.25, diskR) * (0.55 + 0.65 * swirl);

            // Gravitationally lensed upper/lower halo arch curving around the event horizon
            float lensArch = exp(-abs(r - (ehR + 0.042)) * 34.0) * (0.70 + 0.45 * swirl);
            float photonRing = exp(-abs(r - (ehR + 0.012)) * 95.0) * 1.25;

            // Relativistic Doppler beaming (left side brighter white-gold, right side deep violet-crimson)
            float doppler = clamp(0.5 - dp.x * 1.55, 0.0, 1.0);
            vec3 hotCol = mix(vec3(0.52, 0.20, 0.96), vec3(1.0, 0.76, 0.34), doppler);
            vec3 coreCol = mix(vec3(0.82, 0.56, 1.0), vec3(1.0, 0.96, 0.86), doppler);

            // Outer nebula gravity haze & warped orbiting stardust
            float outerHaze = exp(-r * 2.3) * (0.28 + burst * 0.38);
            vec2 sp = uv * vec2(15.0, 22.0);
            float sr = hash21(floor(sp));
            vec2 sf = fract(sp) - 0.5;
            float star = step(0.88, sr) * exp(-dot(sf, sf) * 55.0) * (0.4 + 0.6 * sin(t * 2.5 + sr * 30.0)) * smoothstep(ehR * 1.1, ehR * 2.2, r);

            float intensity = 0.65 + burst * 0.55;
            vec3 col = vec3(0.0);
            col += hotCol * (diskBand * 1.15 + lensArch * 0.85) * intensity;
            col += coreCol * photonRing * intensity;
            col += mix(vec3(0.28, 0.12, 0.58), vec3(0.75, 0.32, 0.12), doppler) * outerHaze;
            col += vec3(0.92, 0.88, 1.0) * star * 0.75;

            // Pitch-black event horizon core (masked cleanly behind front half of disk!)
            float bhCore = smoothstep(ehR + 0.01, ehR - 0.015, r) * (1.0 - smoothstep(-0.01, 0.04, dp.y) * diskBand * 0.85);
            col = mix(col, vec3(0.01, 0.01, 0.02), bhCore);

            float bottomSafe = mix(1.0, 0.42, smoothstep(0.58, 1.0, uv.y));
            float alpha = clamp(max(bhCore * 0.92, (diskBand * 0.85 + lensArch * 0.72 + photonRing * 0.95 + outerHaze * 0.55 + star * 0.65) * intensity), 0.0, 0.94) * bottomSafe;
            return vec4(col * bottomSafe, alpha);
        }

        /* 4. RAIN NOIR — Realistic Midnight Window Rain Streaks + Soft City Bokeh + Cool Rim Mist */
        vec4 fxRainNoir(vec2 uv, vec2 p, float asp, float t, float burst) {
            // Slanted fine midnight rain streaks (2 parallax depth layers)
            vec2 r1 = vec2(uv.x * 26.0 + uv.y * 2.4, uv.y * 4.2 - t * 2.65);
            float h1 = hash21(vec2(floor(r1.x), floor(r1.y)));
            vec2 f1 = fract(r1);
            float drop1 = step(0.76, h1) * exp(-sq((f1.x - 0.5) * 14.0)) * smoothstep(0.0, 0.25, f1.y) * smoothstep(1.0, 0.22, f1.y);

            vec2 r2 = vec2(uv.x * 42.0 + uv.y * 3.1, uv.y * 6.5 - t * 3.85);
            float h2 = hash21(vec2(floor(r2.x), floor(r2.y)));
            vec2 f2 = fract(r2);
            float drop2 = step(0.82, h2) * exp(-sq((f2.x - 0.5) * 18.0)) * smoothstep(0.0, 0.2, f2.y) * smoothstep(1.0, 0.18, f2.y);

            // Soft out-of-focus midnight bokeh lights near top banner & edges
            vec2 bkG = uv * vec2(5.5, 7.5) + vec2(0.0, t * 0.04);
            float bkR = hash21(floor(bkG));
            vec2 bkF = fract(bkG) - 0.5;
            float bkD = length(bkF);
            float bokeh = step(0.84, bkR) * smoothstep(0.32, 0.06, bkD) * (0.28 + 0.22 * sin(t * 1.4 + bkR * 20.0));
            float edgeZone = max(exp(-uv.y * 2.3), smoothstep(0.30, 0.50, max(abs(uv.x - 0.5), abs(uv.y - 0.5))));

            // Subtle rainy glass mist & cool sapphire top rim
            float mist = fbm(uv * vec2(3.2, 4.2) + vec2(-t * 0.08, -t * 0.14));
            float topWash = exp(-uv.y * 2.5) * (0.26 + burst * 0.26) * (0.65 + 0.35 * mist);
            float frameRim = smoothstep(0.42, 0.50, max(abs(uv.x - 0.5), abs(uv.y - 0.5))) * 0.45;

            vec3 bokehCol = mix(vec3(0.45, 0.72, 1.0), vec3(0.95, 0.76, 0.48), step(0.92, bkR));
            vec3 col = vec3(0.0);
            col += vec3(0.68, 0.84, 1.0) * (drop1 * 0.72 + drop2 * 0.48) * (0.55 + burst * 0.45);
            col += bokehCol * bokeh * edgeZone * (0.55 + burst * 0.35);
            col += vec3(0.14, 0.28, 0.52) * (topWash + frameRim * 0.6);

            float bottomSafe = mix(1.0, 0.46, smoothstep(0.58, 1.0, uv.y));
            float alpha = clamp((drop1 * 0.58 + drop2 * 0.42) * (0.55 + burst * 0.40) + bokeh * edgeZone * 0.42 + topWash * 0.55 + frameRim * 0.40, 0.0, 0.86) * bottomSafe;
            return vec4(col * bottomSafe, alpha);
        }

        /* 5. CRIMSON VELVET — Aristocratic Dark Ruby Edge Smoke + Slow Realistic Drifting Embers */
        vec4 fxCrimsonVelvet(vec2 uv, vec2 p, float asp, float t, float burst) {
            vec2 halfB = vec2(0.5, 0.5 / max(asp, 0.35));
            float dBox = sdRoundBox(p, halfB - vec2(0.012), 0.042);
            float bd = -dBox;

            // Fine aristocratic crimson-rose metallic hairline border
            float hairline = exp(-sq((bd - 0.008) * 180.0));
            float softEdge = smoothstep(0.068, 0.0, bd);

            // Restrained dark velvet smoke curling exclusively around outer perimeter & top
            float sm1 = fbm(uv * vec2(3.4, 4.4) + vec2(sin(t * 0.22) * 0.3, t * 0.16));
            float edgeMask = max(exp(-uv.y * 2.8) * 0.68, smoothstep(0.33, 0.50, max(abs(uv.x - 0.5), abs(uv.y - 0.5))));
            float velvet = edgeMask * smoothstep(0.32, 0.78, sm1) * (0.42 + burst * 0.38);

            // Slow realistic glowing ember flecks floating gently upward near borders
            vec2 ep = vec2(uv.x * 14.0 + sin(uv.y * 4.0 + t * 0.9) * 0.35, uv.y * 20.0 + t * 0.95);
            float er = hash21(floor(ep));
            vec2 ef = fract(ep) - 0.5;
            float ember = step(0.88, er) * exp(-dot(ef, ef) * 46.0) * (0.5 + 0.5 * sin(t * 2.6 + er * 30.0)) * (0.35 + 0.65 * edgeMask);
            float emberHalo = step(0.88, er) * exp(-dot(ef, ef) * 11.0) * 0.28 * (0.35 + 0.65 * edgeMask);

            float ang = atan(p.y, p.x);
            float sheen = spow(0.5 + 0.5 * sin(ang * 2.0 - t * 1.2), 6.0);

            vec3 col = vec3(0.0);
            col += mix(vec3(0.36, 0.03, 0.10), vec3(0.76, 0.10, 0.24), sm1) * (velvet + softEdge * 0.42);
            col += mix(vec3(0.88, 0.16, 0.32), vec3(1.0, 0.68, 0.58), sheen) * hairline * (0.85 + burst * 0.35);
            col += vec3(1.0, 0.72, 0.38) * ember + vec3(0.92, 0.18, 0.22) * emberHalo;

            float alpha = clamp(max(hairline * 0.88, velvet * 0.68 + softEdge * 0.36 + ember * 0.92 + emberHalo * 0.45), 0.0, 0.90);
            return vec4(col, alpha);
        }

        /* 6. SAKURA MOONLIGHT — Soft Silver-Rose Moonlight Wash + Delicate Drifting Blossoms */
        vec4 fxSakuraMoonlight(vec2 uv, vec2 p, float asp, float t, float burst) {
            // Soft silver-pink crescent glow in top-right sky
            vec2 mc = vec2(0.32, -0.34 / max(asp, 0.45));
            float mDist = length(p - mc);
            float moonGlow = exp(-mDist * 3.4) * (0.36 + burst * 0.32);
            float moonRim = exp(-abs(mDist - 0.13) * 48.0) * 0.45 * smoothstep(-0.08, 0.06, (p.x - mc.x) + (p.y - mc.y) * 0.5);

            // Soft backlit rose-indigo atmospheric haze at top
            float n = fbm(uv * vec2(3.0, 3.8) + vec2(t * 0.09, -t * 0.05));
            float topBloom = exp(-uv.y * 2.35) * (0.28 + burst * 0.26) * (0.68 + 0.32 * n);

            // Delicate hairline rose-pearl edge framing
            vec2 halfB = vec2(0.5, 0.5 / max(asp, 0.35));
            float bd = -sdRoundBox(p, halfB - vec2(0.012), 0.044);
            float rim = exp(-sq((bd - 0.008) * 170.0)) * 0.62;

            vec3 col = vec3(0.0);
            col += mix(vec3(0.76, 0.42, 0.62), vec3(0.98, 0.80, 0.88), n) * topBloom;
            col += vec3(1.0, 0.90, 0.95) * (moonGlow + moonRim);
            col += vec3(0.96, 0.72, 0.84) * rim;

            float bottomSafe = mix(1.0, 0.38, smoothstep(0.55, 1.0, uv.y));
            float alpha = clamp((topBloom * 0.58 + moonGlow * 0.52 + moonRim * 0.65 + rim * 0.72), 0.0, 0.86) * bottomSafe;
            return vec4(col * bottomSafe, alpha);
        }

        /* 7. CELESTIAL HALO — Deep Midnight Starfield Rim + Crisp Shooting Meteors + Soft Astral Bloom */
        vec4 fxCelestialHalo(vec2 uv, vec2 p, float asp, float t, float burst) {
            vec2 halfB = vec2(0.5, 0.5 / max(asp, 0.35));
            float bd = -sdRoundBox(p, halfB - vec2(0.012), 0.044);
            float edgeRim = exp(-sq((bd - 0.009) * 165.0));
            float outerAura = smoothstep(0.052, 0.0, bd) * 0.38;

            // Crisp twinkling deep-space stars concentrated in upper sky & border
            vec2 sg = uv * vec2(17.0, 24.0);
            float sr = hash21(floor(sg));
            vec2 sf = fract(sg) - 0.5;
            float starZone = max(exp(-uv.y * 2.1), smoothstep(0.32, 0.50, max(abs(uv.x - 0.5), abs(uv.y - 0.5))));
            float twinkle = 0.35 + 0.65 * sin(t * 2.4 + sr * 40.0);
            float starCore = step(0.87, sr) * exp(-dot(sf, sf) * 62.0) * twinkle * starZone;
            float starCross = step(0.94, sr) * (exp(-abs(sf.x) * 34.0) * exp(-abs(sf.y) * 9.0) + exp(-abs(sf.y) * 34.0) * exp(-abs(sf.x) * 9.0)) * 0.55 * twinkle * starZone;

            // Smooth diagonal shooting meteor streaking across upper banner
            float mPhase = fract(t * 0.22);
            vec2 mHead = vec2(1.15 - mPhase * 1.45, 0.06 + mPhase * 0.36);
            vec2 mDir = normalize(vec2(1.45, -0.36));
            vec2 mp = uv - mHead;
            float proj = clamp(dot(mp, mDir), 0.0, 0.34);
            float perp = length(mp - mDir * proj);
            float mFade = sin(mPhase * 3.14159) * smoothstep(0.34, 0.0, proj);
            float meteor = exp(-perp * 155.0) * mFade * (0.75 + burst * 0.55);

            // Second delayed meteor
            float mPhase2 = fract(t * 0.22 + 0.48);
            vec2 mHead2 = vec2(0.92 - mPhase2 * 1.25, 0.14 + mPhase2 * 0.30);
            vec2 mp2 = uv - mHead2;
            float proj2 = clamp(dot(mp2, mDir), 0.0, 0.26);
            float perp2 = length(mp2 - mDir * proj2);
            float meteor2 = exp(-perp2 * 165.0) * sin(mPhase2 * 3.14159) * smoothstep(0.26, 0.0, proj2) * 0.72;

            float ang = atan(p.y, p.x);
            float orbit = spow(0.5 + 0.5 * sin(ang * 2.0 - t * 1.3), 7.0);
            float topSky = exp(-uv.y * 2.7) * (0.20 + burst * 0.24);

            vec3 col = vec3(0.0);
            col += mix(vec3(0.38, 0.50, 0.96), vec3(0.98, 0.90, 0.64), orbit) * (edgeRim * 0.95 + outerAura);
            col += vec3(0.18, 0.24, 0.58) * topSky;
            col += mix(vec3(0.84, 0.90, 1.0), vec3(1.0, 0.92, 0.72), fract(sr * 5.7)) * (starCore + starCross);
            col += vec3(1.0, 0.97, 0.86) * (meteor + meteor2);

            float alpha = clamp(max(edgeRim * 0.88, outerAura * 0.55 + topSky * 0.50 + starCore * 0.88 + starCross * 0.75 + (meteor + meteor2) * 0.95), 0.0, 0.92);
            return vec4(col, alpha);
        }

        void main() {
            float asp = u_res.x / max(u_res.y, 1.0);
            vec2 p = vec2(v_uv.x - 0.5, (v_uv.y - 0.5) / max(asp, 0.35));
            vec4 outC = vec4(0.0);
            int m = int(u_mode + 0.5);
            if (m == 0) outC = fxSolarEclipse(v_uv, p, asp, u_time, u_burst);
            else if (m == 1) outC = fxMoonlitRavens(v_uv, p, asp, u_time, u_burst);
            else if (m == 2) outC = fxObsidianGothic(v_uv, p, asp, u_time, u_burst);
            else if (m == 3) outC = fxAstralSingularity(v_uv, p, asp, u_time, u_burst);
            else if (m == 4) outC = fxRainNoir(v_uv, p, asp, u_time, u_burst);
            else if (m == 5) outC = fxCrimsonVelvet(v_uv, p, asp, u_time, u_burst);
            else if (m == 6) outC = fxSakuraMoonlight(v_uv, p, asp, u_time, u_burst);
            else outC = fxCelestialHalo(v_uv, p, asp, u_time, u_burst);

            // Premultiplied output for silky alpha compositing onto target canvas
            outC.a = clamp(outC.a, 0.0, 1.0);
            gl_FragColor = vec4(clamp(outC.rgb, 0.0, 1.0) * outC.a, outC.a);
        }
    `;

    /* ==================== SHARED SINGLETON WEBGL ENGINE ==================== */
    let shared = null;
    function getSharedGL() {
        if (shared !== null) return shared;
        try {
            const cv = document.createElement('canvas');
            cv.width = 480;
            cv.height = 680;
            const gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: true });
            if (!gl) { shared = false; return false; }

            const compile = (type, src) => {
                const sh = gl.createShader(type);
                gl.shaderSource(sh, src);
                gl.compileShader(sh);
                if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
                    console.warn('[ZAYNORA CardGL] Shader error:', gl.getShaderInfoLog(sh));
                    return null;
                }
                return sh;
            };
            const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
            const fs = compile(gl.FRAGMENT_SHADER, GLSL_COMMON);
            if (!vs || !fs) { shared = false; return false; }

            const prog = gl.createProgram();
            gl.attachShader(prog, vs);
            gl.attachShader(prog, fs);
            gl.linkProgram(prog);
            if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
                console.warn('[ZAYNORA CardGL] Link error:', gl.getProgramInfoLog(prog));
                shared = false;
                return false;
            }

            const buf = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, buf);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
            const aPos = gl.getAttribLocation(prog, 'a_pos');
            gl.useProgram(prog);
            gl.enableVertexAttribArray(aPos);
            gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

            shared = {
                cv, gl, prog,
                uTime: gl.getUniformLocation(prog, 'u_time'),
                uBurst: gl.getUniformLocation(prog, 'u_burst'),
                uRes: gl.getUniformLocation(prog, 'u_res'),
                uMode: gl.getUniformLocation(prog, 'u_mode')
            };
            return shared;
        } catch (err) {
            console.warn('[ZAYNORA CardGL] Init fallback:', err);
            shared = false;
            return false;
        }
    }

    /* ==================== CRISP 2D VECTOR OVERLAYS (e.g. Swooping Ravens) ==================== */
    function drawRavenSilhouette(ctx, x, y, scale, wingPhase, alpha) {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(scale, scale);
        ctx.globalAlpha = alpha;
        const flap = Math.sin(wingPhase) * 14;
        ctx.fillStyle = '#070a12';
        ctx.shadowColor = 'rgba(148, 197, 255, 0.55)';
        ctx.shadowBlur = 8;
        ctx.beginPath(); ctx.ellipse(0, 0, 11, 4.1, -0.22, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-2, -1); ctx.quadraticCurveTo(-15, -16 + flap, -31, -8 + flap * 1.15);
        ctx.quadraticCurveTo(-18, 2 + flap * 0.45, -3, 2); ctx.closePath(); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(2, -1); ctx.quadraticCurveTo(13, -18 - flap * 0.65, 28, -12 - flap * 0.85);
        ctx.quadraticCurveTo(15, 0 - flap * 0.3, 4, 2); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-9, 2); ctx.lineTo(-19, 8); ctx.lineTo(-13, 1); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(10, -2); ctx.lineTo(16, -4); ctx.lineTo(10, 0); ctx.closePath(); ctx.fill();
        ctx.restore();
    }

    function drawSakuraOverlay(ctx, w, h, elapsed) {
        // Ink-wash cherry branch silhouette gently swaying at top-left corner + drifting backlit petals
        ctx.save();
        const sway = Math.sin(elapsed * 0.9) * 3.5;
        ctx.strokeStyle = 'rgba(20, 10, 22, 0.78)';
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(2.2, w * 0.014);
        ctx.beginPath();
        ctx.moveTo(-6, h * 0.06);
        ctx.quadraticCurveTo(w * 0.22, h * 0.08 + sway * 0.4, w * 0.44, h * 0.04 + sway);
        ctx.stroke();
        ctx.lineWidth = Math.max(1.4, w * 0.008);
        ctx.beginPath();
        ctx.moveTo(w * 0.16, h * 0.07 + sway * 0.3);
        ctx.quadraticCurveTo(w * 0.25, h * 0.12 + sway * 0.6, w * 0.33, h * 0.14 + sway * 0.8);
        ctx.stroke();

        // Soft blossoms along branch
        const blooms = [
            [0.14, 0.068, 5.5], [0.24, 0.065, 6.2], [0.35, 0.052, 5.8],
            [0.42, 0.042, 4.8], [0.28, 0.125, 5.2], [0.33, 0.140, 4.4]
        ];
        blooms.forEach(([bx, by, br], idx) => {
            const px = w * bx, py = h * by + sway * (0.3 + idx * 0.12);
            const grad = ctx.createRadialGradient(px, py, 0, px, py, br * 1.6);
            grad.addColorStop(0, 'rgba(255, 240, 248, 0.92)');
            grad.addColorStop(0.55, 'rgba(244, 143, 185, 0.72)');
            grad.addColorStop(1, 'rgba(244, 143, 185, 0)');
            ctx.fillStyle = grad;
            ctx.beginPath(); ctx.arc(px, py, br * 1.6, 0, Math.PI * 2); ctx.fill();
        });

        // 10 delicate falling cherry petals
        for (let i = 0; i < 10; i++) {
            const p = ((elapsed * (0.14 + (i % 4) * 0.03) + i * 0.19) % 1);
            const px = ((i * 0.13 + p * 0.38 + Math.sin(elapsed * 1.2 + i * 1.7) * 0.05) % 1.08) * w;
            const py = (p * 0.92) * h;
            const alpha = Math.sin(p * Math.PI) * 0.78 * (1 - Math.max(0, (p - 0.55) / 0.45) * 0.55);
            ctx.save();
            ctx.translate(px, py);
            ctx.rotate(elapsed * 1.1 + i * 2.1);
            ctx.fillStyle = `rgba(252, 207, 232, ${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.ellipse(0, 0, 4.2, 2.2, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
        ctx.restore();
    }

    function drawVectorOverlay(ctx, w, h, id, elapsed, loop) {
        if (id === 'sakura_moonlight') {
            drawSakuraOverlay(ctx, w, h, elapsed);
            return;
        }
        if (id !== 'moonlit_ravens') return;
        const t = loop ? (elapsed % 9.5) : elapsed;
        if (t > 4.6) return;
        const flock = [
            { d: 0.0, sx: -0.08, sy: 0.76, ex: 1.14, ey: 0.16, sc: 0.90, spd: 8.6 },
            { d: 0.20, sx: -0.12, sy: 0.55, ex: 1.10, ey: 0.06, sc: 0.68, spd: 9.8 },
            { d: 0.36, sx: 0.06, sy: 0.92, ex: 1.12, ey: 0.32, sc: 0.78, spd: 7.9 },
            { d: 0.55, sx: -0.05, sy: 0.40, ex: 0.96, ey: -0.06, sc: 0.56, spd: 10.4 },
            { d: 0.72, sx: 0.22, sy: 0.96, ex: 1.15, ey: 0.50, sc: 0.62, spd: 8.8 }
        ];
        flock.forEach((rv, idx) => {
            const p = clamp((t - rv.d) / 3.3, 0, 1);
            if (p <= 0 || p >= 1) return;
            const px = lerp(rv.sx * w, rv.ex * w, easeInOut(p));
            const py = lerp(rv.sy * h, rv.ey * h, p) - Math.sin(p * Math.PI) * (h * 0.08);
            drawRavenSilhouette(ctx, px, py, rv.sc * (w / 340), elapsed * rv.spd + idx * 1.4, Math.sin(p * Math.PI) * 0.92);
        });
    }

    function renderFrame(canvas, id, elapsed, loop) {
        const sh = getSharedGL();
        const rect = canvas.getBoundingClientRect();
        const cssW = Math.round(rect.width || canvas.clientWidth || 0);
        const cssH = Math.round(rect.height || canvas.clientHeight || 0);
        if (cssW < 4 || cssH < 4) return;

        // Low-GPU resolution cap: silky crisp without burning GPU fill-rate!
        const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
        const bw = Math.round(cssW * dpr);
        const bh = Math.round(cssH * dpr);
        if (canvas.width !== bw || canvas.height !== bh) {
            canvas.width = bw;
            canvas.height = bh;
        }
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const tCycle = loop ? (elapsed % 9.5) : elapsed;
        const burst = introEnv(tCycle, 2.2, 4.0);

        if (sh) {
            // Cap offscreen GL render buffer to max 300x440 (~4x lower GPU load, zero visual loss!)
            const rw = Math.min(300, Math.max(160, Math.round(bw * 0.78)));
            const rh = Math.min(440, Math.max(160, Math.round(bh * 0.78)));
            if (sh.cv.width !== rw || sh.cv.height !== rh) {
                sh.cv.width = rw;
                sh.cv.height = rh;
            }
            const gl = sh.gl;
            gl.viewport(0, 0, rw, rh);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.useProgram(sh.prog);
            gl.uniform1f(sh.uTime, elapsed);
            gl.uniform1f(sh.uBurst, burst);
            gl.uniform2f(sh.uRes, rw, rh);
            gl.uniform1f(sh.uMode, EFFECT_INDEX[id] ?? 0);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, bw, bh);
            ctx.drawImage(sh.cv, 0, 0, bw, bh);
        } else {
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, bw, bh);
        }

        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawVectorOverlay(ctx, cssW, cssH, id, elapsed, loop);
        ctx.restore();
    }

    const runs = new WeakMap();

    function stop(canvas) {
        const st = runs.get(canvas);
        if (st) {
            st.stopped = true;
            if (st.raf) cancelAnimationFrame(st.raf);
            if (st.io) st.io.disconnect();
            runs.delete(canvas);
        }
        const ctx = canvas?.getContext?.('2d');
        if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    function drawStatic(canvas, effectId) {
        const id = resolveId(effectId);
        if (!canvas || !id) return false;
        stop(canvas);
        renderFrame(canvas, id, 1.45, true);
        return true;
    }

    function start(canvas, effectId, opts = {}) {
        const id = resolveId(effectId);
        if (!canvas || !id) return false;
        stop(canvas);
        const isProfileModal = canvas.id === 'profileDecorCanvas';
        const st = {
            stopped: false,
            inView: true,
            loop: !isProfileModal && Boolean(opts.loop),
            startAt: performance.now(),
            lastDraw: 0,
            raf: 0,
            io: null
        };
        if (typeof IntersectionObserver !== 'undefined') {
            st.io = new IntersectionObserver((entries) => {
                const vis = !entries[0] || entries[0].isIntersecting;
                if (vis && !st.inView && !st.stopped) {
                    st.inView = true;
                    st.raf = requestAnimationFrame(tick);
                } else {
                    st.inView = vis;
                }
            }, { threshold: 0.02 });
            st.io.observe(canvas);
        }
        runs.set(canvas, st);
        const tick = (now) => {
            if (st.stopped || !canvas.isConnected) {
                if (st.io) st.io.disconnect();
                runs.delete(canvas);
                return;
            }
            if (!st.inView) { st.raf = 0; return; }
            // Cap to 30fps & skip while tab is hidden -> silky smooth, zero lag!
            if (document.hidden || now - st.lastDraw < 33) {
                st.raf = requestAnimationFrame(tick);
                return;
            }
            st.lastDraw = now;
            renderFrame(canvas, id, (now - st.startAt) / 1000, st.loop);
            st.raf = requestAnimationFrame(tick);
        };
        st.raf = requestAnimationFrame(tick);
        return true;
    }

    return {
        has: (id) => Boolean(resolveId(id)),
        resolveId,
        start,
        stop,
        drawStatic
    };
})();
