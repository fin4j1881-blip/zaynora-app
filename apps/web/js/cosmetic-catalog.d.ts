/**
 * ZAYNORA Kozmetik Katalog ve WebGL Profil Efekti Tip Tanımları
 * Vanilla JS ortamında IDE / TypeScript (`tsc --noEmit --allowJs`) doğrulaması için.
 */

export type CosmeticCategory = 'avatar' | 'card' | 'nameplate';
export type EffectSourceMode = 'spritesheet' | 'frames';
export type EffectBlendMode = 'luminance' | 'additive' | 'normal';
export type EffectPlayMode = 'always' | 'hover' | 'active';

export interface SpriteSheetSource {
    mode: 'spritesheet';
    atlasUrl: string;
    cols: number;
    rows: number;
    frameCount: number;
    fps: number;
}

export interface FrameSequenceSource {
    mode: 'frames';
    frameUrls: string[];
    fps: number;
}

export type ProfileEffectSource = SpriteSheetSource | FrameSequenceSource;

export interface ProfileEffectShaderConfig {
    blendMode: EffectBlendMode;
    /** Siyah zeminin tamamen şeffaflaşacağı alt eşik (0..1) */
    lumaLow: number;
    /** Efekt piksellerinin tam görünürlüğe ulaşacağı üst eşik (0..1) */
    lumaHigh: number;
    /** Koyu kırmızı duman gibi doygun renkleri korumak için max(r,g,b) ağırlığı (0..1) */
    maxChannelWeight: number;
    /** Renk canlılık çarpanı */
    boost: number;
    /** Genel katman opaklığı (0..1) */
    opacity: number;
}

export interface ProfileEffectDef {
    id: string;
    bundleId?: string;
    name: string;
    subtitle: string;
    description: string;
    category: 'card';
    tier: string;
    price: number;
    previewColors: string[];
    posterUrl: string;
    source: ProfileEffectSource;
    shader: ProfileEffectShaderConfig;
}

export interface CosmeticBundleDef {
    id: string;
    name: string;
    subtitle: string;
    description: string;
    palette: string[];
    effectId?: string;
    avatarDecorId?: string;
    nameplateId?: string;
}

export interface WebGLProfilEfektiOptions {
    /** Oynatma politikası: modal açıkken 'always', liste/kartlarda 'hover' */
    playMode?: EffectPlayMode;
    /** Hover / focus dinlenecek etkileşim öğesi (varsayılan: kapsayıcının kendisi) */
    interactionEl?: HTMLElement | null;
    /** Başlangıçta aktif/seçili durumu */
    active?: boolean;
    /** Hover dışı kalınca WebGL context'ini serbest bırakma gecikmesi (ms, 0 = kapalı) */
    idleDisposeMs?: number;
    /** Kart köşe yuvarlatması (varsayılan: 'inherit') */
    borderRadius?: string;
    /** Maksimum cihaz piksel oranı (varsayılan: 2) */
    maxDpr?: number;
    /** Reduced motion durumunda statik poster göster */
    respectReducedMotion?: boolean;
}

export declare class WebGLProfilEfekti {
    constructor(
        container: HTMLElement,
        effectOrId: string | ProfileEffectDef,
        options?: WebGLProfilEfektiOptions
    );
    readonly effect: ProfileEffectDef | null;
    readonly isDisposed: boolean;
    readonly isPlaying: boolean;
    setActive(active: boolean): void;
    play(): void;
    pause(): void;
    resize(): void;
    dispose(): void;

    static mount(
        container: HTMLElement,
        effectOrId: string | ProfileEffectDef,
        options?: WebGLProfilEfektiOptions
    ): WebGLProfilEfekti | null;
    static getInstance(container: HTMLElement): WebGLProfilEfekti | null;
    static unmount(container: HTMLElement | null | undefined): void;
    static unmountAllIn(root: ParentNode | null | undefined): void;
    static disposeAll(): void;
}

export interface ZaynoraCosmeticCatalogAPI {
    BUNDLES: Record<string, CosmeticBundleDef>;
    PROFILE_EFFECTS: Record<string, ProfileEffectDef>;
    getProfileEffect(id: string | null | undefined): ProfileEffectDef | null;
    hasWebGLProfileEffect(id: string | null | undefined): boolean;
    getBundle(id: string | null | undefined): CosmeticBundleDef | null;
    listProfileEffects(): ProfileEffectDef[];
    mergeIntoStoreEffects<T extends { id: string }>(effects: T[] | null | undefined): T[];
}

declare global {
    interface Window {
        ZaynoraCosmeticCatalog?: ZaynoraCosmeticCatalogAPI;
        WebGLProfilEfekti?: typeof WebGLProfilEfekti;
        THREE?: unknown;
        __zaynoraThreePromise?: Promise<unknown>;
    }
}
