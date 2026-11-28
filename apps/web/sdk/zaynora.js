/**
 * ZAYNORA.js — Official Discord.js-Style Bot SDK for ZAYNORA Platform (API v2)
 * Node.js 18+ | Uses `ws` if installed, or Node 22+ built-in WebSocket automatically.
 *
 * Quick Example:
 *   const { Client, SlashCommandBuilder, EmbedBuilder } = require('./zaynora');
 *   const client = new Client({ token: process.env.ZAYNORA_TOKEN, baseUrl: 'https://zaynora.example.com' });
 *   client.on('ready', () => console.log('Ready as', client.user.display_name));
 *   client.on('messageCreate', (m) => { if (!m.author.isBot && m.content === '!ping') m.reply('Pong!'); });
 *   client.login();
 */
'use strict';

const { EventEmitter } = require('events');
const { Readable } = require('stream');

let WSImpl = null;
try { WSImpl = require('ws'); } catch (_) { WSImpl = globalThis.WebSocket || null; }

const PermissionsBitField = Object.freeze({
    Flags: Object.freeze({
        ViewChannels: 1,
        SendMessages: 2,
        ManageChannels: 4,
        ManageMessages: 8,
        BanMembers: 16,
        KickMembers: 32,
        AttachFiles: 64,
        DisconnectMembers: 128,
        ManageNicknames: 256,
        MuteMembers: 512,
        DeafenMembers: 1024,
        AddReactions: 2048,
        MoveMembers: 4096,
        Connect: 8192,
        Speak: 16384,
        ScreenShare: 32768,
        MentionEveryone: 65536,
        All: 131071
    })
});

const SDK_VERSION = '2.5.0';

const ButtonStyle = Object.freeze({
    Primary: 'primary',
    Secondary: 'secondary',
    Success: 'success',
    Danger: 'danger',
    Link: 'link'
});

const ActivityType = Object.freeze({
    Playing: 'playing',
    Listening: 'listening',
    Watching: 'watching',
    Streaming: 'streaming',
    Custom: 'custom',
    None: 'none'
});

const GatewayOpcodes = Object.freeze({
    Dispatch: 0,
    Heartbeat: 1,
    Identify: 2,
    PresenceUpdate: 3,
    RequestGuilds: 8,
    Hello: 10,
    HeartbeatAck: 11
});

/* ==================== BUILDERS (100% Discord.js Ergonomics) ==================== */

class SlashOptionBuilder {
    constructor(type) {
        this.data = { name: '', type, description: '', required: false };
    }
    setName(name) { this.data.name = String(name || '').trim().toLowerCase(); return this; }
    setDescription(desc) { this.data.description = String(desc || '').trim(); return this; }
    setRequired(req = true) { this.data.required = Boolean(req); return this; }
    addChoices(...choices) {
        if (!this.data.choices) this.data.choices = [];
        for (const c of choices.flat()) {
            if (c && c.name !== undefined && c.value !== undefined) {
                this.data.choices.push({ name: String(c.name), value: String(c.value) });
            }
        }
        return this;
    }
    toJSON() { return { ...this.data }; }
}

class SlashCommandBuilder {
    constructor() {
        this.data = { name: '', description: '', options: [] };
    }
    setName(name) { this.data.name = String(name || '').trim().toLowerCase(); return this; }
    setDescription(desc) { this.data.description = String(desc || '').trim(); return this; }
    _addOpt(type, fn) {
        const opt = new SlashOptionBuilder(type);
        if (typeof fn === 'function') fn(opt);
        this.data.options.push(opt.toJSON());
        return this;
    }
    addStringOption(fn) { return this._addOpt('string', fn); }
    addNumberOption(fn) { return this._addOpt('number', fn); }
    addIntegerOption(fn) { return this._addOpt('integer', fn); }
    addBooleanOption(fn) { return this._addOpt('boolean', fn); }
    addUserOption(fn) { return this._addOpt('user', fn); }
    addChannelOption(fn) { return this._addOpt('channel', fn); }
    addRoleOption(fn) { return this._addOpt('role', fn); }
    addUrlOption(fn) { return this._addOpt('url', fn); }
    addFileOption(fn) { return this._addOpt('file', fn); }
    toJSON() { return { ...this.data }; }
}

class EmbedBuilder {
    constructor(init = {}) { this.data = { ...init }; }
    setTitle(v) { this.data.title = String(v || ''); return this; }
    setDescription(v) { this.data.description = String(v || ''); return this; }
    setColor(c) {
        if (typeof c === 'number') this.data.color = '#' + c.toString(16).padStart(6, '0').toUpperCase();
        else this.data.color = String(c || '#7C9BFF');
        return this;
    }
    setURL(u) { this.data.url = String(u || ''); return this; }
    setAuthor(opts) {
        if (typeof opts === 'string') this.data.author_name = opts;
        else if (opts) {
            this.data.author_name = opts.name || '';
            if (opts.iconURL || opts.icon_url) this.data.author_icon = opts.iconURL || opts.icon_url;
            if (opts.url) this.data.author_url = opts.url;
        }
        return this;
    }
    setThumbnail(url) { this.data.thumbnail_url = typeof url === 'object' ? (url?.url || '') : String(url || ''); return this; }
    setImage(url) { this.data.image_url = typeof url === 'object' ? (url?.url || '') : String(url || ''); return this; }
    setFooter(opts) {
        if (typeof opts === 'string') this.data.footer = opts;
        else if (opts) {
            this.data.footer = String(opts.text || '');
            if (opts.iconURL || opts.icon_url) this.data.footer_icon = opts.iconURL || opts.icon_url;
        }
        return this;
    }
    setTimestamp(ts = new Date()) {
        this.data.timestamp = ts instanceof Date ? ts.toISOString() : String(ts || '');
        return this;
    }
    addFields(...fields) {
        if (!this.data.fields) this.data.fields = [];
        for (const f of fields.flat()) {
            if (f) this.data.fields.push({ name: String(f.name || ''), value: String(f.value || ''), inline: Boolean(f.inline) });
        }
        return this;
    }
    addButtons(...buttons) {
        if (!this.data.buttons) this.data.buttons = [];
        for (const b of buttons.flat()) {
            if (b) this.data.buttons.push(typeof b.toJSON === 'function' ? b.toJSON() : b);
        }
        return this;
    }
    toJSON() { return { ...this.data }; }
}

class ButtonBuilder {
    constructor() { this.data = { type: 'button', custom_id: '', label: 'Buton', style: ButtonStyle.Primary }; }
    setCustomId(id) { this.data.custom_id = String(id || ''); return this; }
    setLabel(lbl) { this.data.label = String(lbl || ''); return this; }
    setStyle(st) { this.data.style = st || ButtonStyle.Primary; return this; }
    setURL(url) { this.data.url = String(url || ''); this.data.style = ButtonStyle.Link; return this; }
    setEmoji(em) { this.data.emoji = String(em || ''); return this; }
    setDisabled(dis = true) { this.data.disabled = Boolean(dis); return this; }
    toJSON() { return { ...this.data }; }
}

class StringSelectMenuBuilder {
    constructor() { this.data = { type: 'select', custom_id: '', placeholder: 'Bir seçenek seçin...', options: [] }; }
    setCustomId(id) { this.data.custom_id = String(id || ''); return this; }
    setPlaceholder(ph) { this.data.placeholder = String(ph || ''); return this; }
    addOptions(...opts) {
        for (const o of opts.flat()) {
            if (o) this.data.options.push({
                label: String(o.label || o.value || ''),
                value: String(o.value ?? o.label ?? ''),
                description: o.description ? String(o.description) : undefined
            });
        }
        return this;
    }
    toJSON() { return { ...this.data }; }
}

class ActionRowBuilder {
    constructor() { this.components = []; }
    addComponents(...items) {
        for (const c of items.flat()) {
            if (c) this.components.push(typeof c.toJSON === 'function' ? c.toJSON() : c);
        }
        return this;
    }
    toJSON() { return { type: 'action_row', components: this.components }; }
}

class ModalBuilder {
    constructor() { this.data = { custom_id: '', title: 'Form', fields: [] }; }
    setCustomId(id) { this.data.custom_id = String(id || ''); return this; }
    setTitle(t) { this.data.title = String(t || ''); return this; }
    addField({ id, label, style = 'short', placeholder = '', required = false, maxLength = 400 }) {
        this.data.fields.push({ id: String(id), label: String(label || id), style, placeholder, required: Boolean(required), max_length: maxLength });
        return this;
    }
    toJSON() { return { ...this.data }; }
}

function normalizeMessagePayload(input) {
    if (typeof input === 'string') return { content: input };
    const out = { ...(input || {}) };
    if (out.embed && typeof out.embed.toJSON === 'function') out.embed = out.embed.toJSON();
    if (Array.isArray(out.embeds)) out.embeds = out.embeds.map((e) => (e && typeof e.toJSON === 'function' ? e.toJSON() : e));
    if (Array.isArray(out.components)) out.components = out.components.map((c) => (c && typeof c.toJSON === 'function' ? c.toJSON() : c));
    return out;
}

/* ==================== ENTITY WRAPPERS ==================== */

class Message {
    constructor(client, raw) {
        this.client = client;
        this.raw = raw;
        this.id = raw.id;
        this.guildId = raw.guild_id || raw.community_public_id || '';
        this.communityId = raw.community_id || 0;
        this.channelId = raw.channel_id || 0;
        this.content = raw.content || '';
        this.replyToId = raw.reply_to_id || 0;
        this.createdAt = raw.created_at || '';
        this.attachments = raw.attachments || [];
        this.embeds = raw.embeds || [];
        const a = raw.author || {};
        this.author = {
            username: a.username || raw.sender || '',
            displayName: a.display_name || raw.display_name || raw.sender || '',
            avatarUrl: a.avatar_url || raw.avatar_url || '',
            isBot: Boolean(a.is_bot ?? raw.is_bot),
            botTag: a.bot_tag || raw.bot_tag || ''
        };
    }
    get guild() { return this.client.guilds.get(this.guildId) || null; }
    get isDM() { return Boolean(this.raw?.is_dm); }
    send(payload) {
        if (this.isDM) {
            const text = typeof payload === 'string' ? payload : String(payload?.content || '');
            return this.client.users.send(this.author.username, text);
        }
        return this.client.channels.send(this.channelId, payload);
    }
    reply(payload) {
        if (this.isDM) {
            const text = typeof payload === 'string' ? payload : String(payload?.content || '');
            return this.client.users.send(this.author.username, text);
        }
        const p = normalizeMessagePayload(payload);
        p.reply_to_id = this.id;
        return this.client.channels.send(this.channelId, p);
    }
    edit(payload) { return this.client.channels.editMessage(this.channelId, this.id, payload); }
    delete() { return this.client.channels.deleteMessage(this.channelId, this.id); }
    react(emoji) { return this.client.channels.react(this.channelId, this.id, emoji); }
}

class InteractionOptions {
    constructor(map) { this._map = map && typeof map === 'object' ? map : {}; }
    get(name) { return this._map[name]; }
    getString(name) { const v = this._map[name]; return v === undefined || v === null ? null : String(v); }
    getNumber(name) { const v = this._map[name]; return v === undefined || v === null || v === '' ? null : Number(v); }
    getInteger(name) { const v = this.getNumber(name); return v === null ? null : Math.trunc(v); }
    getBoolean(name) { const v = this._map[name]; return typeof v === 'boolean' ? v : (v === 'true' ? true : (v === 'false' ? false : null)); }
    getUser(name) { return this.getString(name); }
    getChannel(name) { return this.getInteger(name); }
    getRole(name) { return this.getInteger(name); }
    getFile(name) { return this._map[name] || null; }
    all() { return { ...this._map }; }
}

class Interaction {
    constructor(client, raw) {
        this.client = client;
        this.raw = raw;
        this.id = raw.id || raw.interaction_id;
        this.type = String(raw.type || '').toUpperCase();
        this.guildId = raw.guild_id || raw.community_public_id || '';
        this.communityId = raw.community_id || 0;
        this.channelId = raw.channel_id || 0;
        this.messageId = raw.message_id || 0;
        this.commandName = raw.command_name || raw.command || '';
        this.customId = raw.custom_id || '';
        this.options = new InteractionOptions(raw.options);
        this.values = Array.isArray(raw.values) ? raw.values : [];
        const fieldMap = (raw.values && !Array.isArray(raw.values)) ? raw.values : {};
        this.fields = {
            getTextInputValue: (id) => (fieldMap[id] !== undefined ? String(fieldMap[id]) : ''),
            all: () => ({ ...fieldMap })
        };
        const u = raw.user || {};
        this.user = {
            username: u.username || raw.username || '',
            displayName: u.display_name || u.username || raw.username || '',
            nickname: u.nickname || raw.member?.nickname || '',
            publicId: u.public_id || '',
            avatarUrl: u.avatar_url || ''
        };
        this.member = raw.member || this.user;
        this.replied = false;
        this.deferred = false;
    }
    get guild() { return this.client.guilds.get(this.guildId) || null; }
    isChatInputCommand() { return this.type === 'SLASH_COMMAND' || this.type === 'CHAT_INPUT'; }
    isButton() { return this.type === 'BUTTON'; }
    isStringSelectMenu() { return this.type === 'SELECT_MENU'; }
    isModalSubmit() { return this.type === 'MODAL_SUBMIT'; }

    async deferReply() {
        this.deferred = true;
        return this.client.rest('POST', `/interactions/${encodeURIComponent(this.id)}/reply`, { type: 'DEFER' });
    }
    async reply(payload) {
        const body = { type: 'MESSAGE', ...normalizeMessagePayload(payload) };
        this.replied = true;
        return this.client.rest('POST', `/interactions/${encodeURIComponent(this.id)}/reply`, body);
    }
    async update(payload) {
        const body = { type: 'UPDATE', ...normalizeMessagePayload(payload) };
        this.replied = true;
        return this.client.rest('POST', `/interactions/${encodeURIComponent(this.id)}/reply`, body);
    }
    async showModal(modal) {
        const m = modal && typeof modal.toJSON === 'function' ? modal.toJSON() : modal;
        this.replied = true;
        return this.client.rest('POST', `/interactions/${encodeURIComponent(this.id)}/reply`, { type: 'MODAL', modal: m });
    }
}

class GuildVoiceController {
    constructor(client, guildId) {
        this.client = client;
        this.guildId = String(guildId).toUpperCase();
        this.channelId = 0;
        this._abort = null;
    }
    getChannels() { return this.client.rest('GET', `/guilds/${encodeURIComponent(this.guildId)}/voice`); }
    async join({ channelId = 0, username = '' } = {}) {
        const res = await this.client.rest('POST', `/guilds/${encodeURIComponent(this.guildId)}/voice/join`, { channel_id: Number(channelId) || 0, username });
        if (res?.channel_id) this.channelId = res.channel_id;
        return res;
    }
    async leave() {
        this._abortActiveStream();
        const res = await this.client.rest('POST', `/guilds/${encodeURIComponent(this.guildId)}/voice/leave`, {});
        this.channelId = 0;
        return res;
    }
    async stop() {
        this._abortActiveStream();
        return this.client.rest('POST', `/guilds/${encodeURIComponent(this.guildId)}/voice/stop`, { channel_id: this.channelId });
    }
    playUrl(url, { title = 'Bot Ses Akışı', channelId = 0, username = '', durationSec = 0 } = {}) {
        this._abortActiveStream();
        return this.client.rest('POST', `/guilds/${encodeURIComponent(this.guildId)}/voice/play`, {
            mode: 'audio', url, title, duration_sec: Number(durationSec) || 0, channel_id: Number(channelId || this.channelId) || 0, username
        });
    }
    speak(text, { lang = 'tr-TR', rate = 1.0, pitch = 1.0, title = '', channelId = 0, username = '' } = {}) {
        this._abortActiveStream();
        return this.client.rest('POST', `/guilds/${encodeURIComponent(this.guildId)}/voice/play`, {
            mode: 'tts', text, lang, rate, pitch, title, channel_id: Number(channelId || this.channelId) || 0, username
        });
    }
    async playStream(readable, { title = 'Müzik Akışı', contentType = 'audio/webm', channelId = 0, username = '', durationSec = 0 } = {}) {
        this._abortActiveStream();
        const ac = new AbortController();
        this._abort = ac;
        const qs = new URLSearchParams();
        if (channelId || this.channelId) qs.set('channel_id', String(channelId || this.channelId));
        if (username) qs.set('username', username);
        if (durationSec > 0) qs.set('duration_sec', String(durationSec));
        qs.set('title', title);
        qs.set('content_type', contentType);
        const url = `${this.client.apiBase}/guilds/${encodeURIComponent(this.guildId)}/voice/stream?${qs.toString()}`;
        const body = (readable && typeof readable.pipe === 'function' && Readable.toWeb) ? Readable.toWeb(readable) : readable;
        const res = await fetch(url, {
            method: 'POST',
            headers: { 'Authorization': `Bot ${this.client.token}`, 'Content-Type': contentType },
            body,
            duplex: 'half',
            signal: ac.signal
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        if (data?.audio?.channel_id) this.channelId = data.audio.channel_id;
        return data;
    }
    moderate({ username, serverMuted, serverDeafened }) {
        return this.client.rest('POST', `/guilds/${encodeURIComponent(this.guildId)}/voice/moderate`, {
            username, server_muted: serverMuted, server_deafened: serverDeafened
        });
    }
    move({ username, targetChannelId }) {
        return this.client.rest('POST', `/guilds/${encodeURIComponent(this.guildId)}/voice/move`, {
            username, target_channel_id: Number(targetChannelId)
        });
    }
    disconnect(username) {
        return this.client.rest('POST', `/guilds/${encodeURIComponent(this.guildId)}/voice/disconnect`, { username });
    }
    _abortActiveStream() {
        if (this._abort) { try { this._abort.abort(); } catch (_) {} this._abort = null; }
    }
}

class Guild {
    constructor(client, raw) {
        this.client = client;
        this.id = raw.id || raw.public_id;
        this.numericId = raw.numeric_id || 0;
        this.name = raw.name || '';
        this.memberCount = raw.member_count || raw.members_count || 0;
        this.channels = Array.isArray(raw.channels) ? raw.channels : [];
        this.commands = {
            list: () => client.rest('GET', `/guilds/${encodeURIComponent(this.id)}/commands`),
            set: (cmds) => client.rest('PUT', `/guilds/${encodeURIComponent(this.id)}/commands`, cmds.map((c) => (typeof c.toJSON === 'function' ? c.toJSON() : c))),
            create: (cmd) => client.rest('POST', `/guilds/${encodeURIComponent(this.id)}/commands`, typeof cmd.toJSON === 'function' ? cmd.toJSON() : cmd),
            delete: (name) => client.rest('DELETE', `/guilds/${encodeURIComponent(this.id)}/commands/${encodeURIComponent(name)}`)
        };
        this.roles = {
            list: () => client.rest('GET', `/guilds/${encodeURIComponent(this.id)}/roles`),
            create: (data) => client.rest('POST', `/guilds/${encodeURIComponent(this.id)}/roles`, data),
            edit: (roleId, data) => client.rest('PATCH', `/guilds/${encodeURIComponent(this.id)}/roles/${roleId}`, data),
            delete: (roleId) => client.rest('DELETE', `/guilds/${encodeURIComponent(this.id)}/roles/${roleId}`),
            add: (username, roleId) => client.rest('PUT', `/guilds/${encodeURIComponent(this.id)}/members/${encodeURIComponent(username)}/roles/${roleId}`),
            remove: (username, roleId) => client.rest('DELETE', `/guilds/${encodeURIComponent(this.id)}/members/${encodeURIComponent(username)}/roles/${roleId}`)
        };
        this.categories = {
            list: () => client.rest('GET', `/guilds/${encodeURIComponent(this.id)}/categories`),
            create: (name) => client.rest('POST', `/guilds/${encodeURIComponent(this.id)}/categories`, { name }),
            edit: (catId, name) => client.rest('PATCH', `/guilds/${encodeURIComponent(this.id)}/categories/${catId}`, { name }),
            delete: (catId) => client.rest('DELETE', `/guilds/${encodeURIComponent(this.id)}/categories/${catId}`)
        };
        this.invites = {
            get: () => client.rest('GET', `/guilds/${encodeURIComponent(this.id)}/invites`),
            rotate: () => client.rest('POST', `/guilds/${encodeURIComponent(this.id)}/invites`, {})
        };
    }
    get voice() { return this.client.voice.get(this.id); }
    fetch() { return this.client.rest('GET', `/guilds/${encodeURIComponent(this.id)}`); }
    edit({ name, description }) { return this.client.rest('PATCH', `/guilds/${encodeURIComponent(this.id)}`, { name, description }); }
    fetchChannels() { return this.client.rest('GET', `/guilds/${encodeURIComponent(this.id)}/channels`); }
    createChannel({ name, kind = 'text', categoryId = 0 }) { return this.client.rest('POST', `/guilds/${encodeURIComponent(this.id)}/channels`, { name, kind, category_id: categoryId }); }
    deleteChannel(channelId) { return this.client.rest('DELETE', `/guilds/${encodeURIComponent(this.id)}/channels/${channelId}`); }
    fetchMembers() { return this.client.rest('GET', `/guilds/${encodeURIComponent(this.id)}/members`); }
    fetchMember(username) { return this.client.rest('GET', `/guilds/${encodeURIComponent(this.id)}/members/${encodeURIComponent(username)}`); }
    fetchMemberVoice(username) { return this.client.rest('GET', `/guilds/${encodeURIComponent(this.id)}/members/${encodeURIComponent(username)}/voice`); }
    setNickname(username, nickname) { return this.client.rest('PUT', `/guilds/${encodeURIComponent(this.id)}/members/${encodeURIComponent(username)}/nickname`, { nickname }); }
    kick(username, reason = '') { return this.client.rest('POST', `/guilds/${encodeURIComponent(this.id)}/kick`, { username, reason }); }
    ban(username, reason = '') { return this.client.rest('POST', `/guilds/${encodeURIComponent(this.id)}/ban`, { username, reason }); }
    unban(username) { return this.client.rest('DELETE', `/guilds/${encodeURIComponent(this.id)}/bans/${encodeURIComponent(username)}`); }
    fetchBans() { return this.client.rest('GET', `/guilds/${encodeURIComponent(this.id)}/bans`); }
    fetchEmojis() { return this.client.rest('GET', `/guilds/${encodeURIComponent(this.id)}/emojis`); }
    deleteEmoji(emojiId) { return this.client.rest('DELETE', `/guilds/${encodeURIComponent(this.id)}/emojis/${emojiId}`); }
    fetchAuditLogs() { return this.client.rest('GET', `/guilds/${encodeURIComponent(this.id)}/audit-logs`); }
}

/* ==================== CLIENT ==================== */

class Client extends EventEmitter {
    constructor(opts = {}) {
        super();
        this.token = String(opts.token || process.env.ZAYNORA_TOKEN || process.env.ZAYNORA_BOT_TOKEN || '').trim();
        this.baseUrl = String(opts.baseUrl || process.env.ZAYNORA_URL || 'https://zaynora.example.com').replace(/\/+$/, '');
        this.apiBase = `${this.baseUrl}/api/bot/v2`;
        this.gatewayUrl = `${this.baseUrl.replace(/^http/i, 'ws')}/api/bot/v2/gateway`;
        this.autoReconnect = opts.autoReconnect !== false;
        this.initialPresence = opts.presence || null;

        this.user = null;
        this.sessionId = '';
        this.guilds = new Map();
        this.wsPing = -1;
        this._ws = null;
        this._hbTimer = null;
        this._hbSentAt = 0;
        this._reconnectDelay = 1500;
        this._destroyed = false;
        this._voiceControllers = new Map();

        this.voice = {
            get: (guildId) => {
                const key = String(guildId || '').toUpperCase();
                if (!this._voiceControllers.has(key)) this._voiceControllers.set(key, new GuildVoiceController(this, key));
                return this._voiceControllers.get(key);
            }
        };

        this.commands = {
            list: () => this.rest('GET', '/commands'),
            set: (cmds) => this.rest('PUT', '/commands', cmds.map((c) => (typeof c.toJSON === 'function' ? c.toJSON() : c))),
            create: (cmd) => this.rest('POST', '/commands', typeof cmd.toJSON === 'function' ? cmd.toJSON() : cmd),
            delete: (name) => this.rest('DELETE', `/commands/${encodeURIComponent(name)}`)
        };

        this.channels = {
            fetch: (channelId) => this.rest('GET', `/channels/${channelId}`),
            getMessages: (channelId, { limit = 40, before = 0 } = {}) => {
                const qs = new URLSearchParams({ limit: String(limit) });
                if (before > 0) qs.set('before', String(before));
                return this.rest('GET', `/channels/${channelId}/messages?${qs.toString()}`);
            },
            send: (channelId, payload) => this.rest('POST', `/channels/${channelId}/messages`, normalizeMessagePayload(payload)),
            editMessage: (channelId, msgId, payload) => this.rest('PATCH', `/channels/${channelId}/messages/${msgId}`, normalizeMessagePayload(payload)),
            deleteMessage: (channelId, msgId) => this.rest('DELETE', `/channels/${channelId}/messages/${msgId}`),
            bulkDelete: (channelId, idsOrLimit) => this.rest('POST', `/channels/${channelId}/messages/bulk-delete`, Array.isArray(idsOrLimit) ? { message_ids: idsOrLimit } : { limit: Number(idsOrLimit) || 10 }),
            react: (channelId, msgId, emoji) => this.rest('POST', `/channels/${channelId}/messages/${msgId}/reactions`, { emoji }),
            getPermissions: (channelId) => this.rest('GET', `/channels/${channelId}/permissions`),
            setPermission: (channelId, target, { type = '', allow = 0, deny = 0 } = {}) => this.rest('PUT', `/channels/${channelId}/permissions/${encodeURIComponent(target)}`, { type, allow, deny }),
            deletePermission: (channelId, target, type = '') => this.rest('DELETE', `/channels/${channelId}/permissions/${encodeURIComponent(target)}${type ? `?type=${encodeURIComponent(type)}` : ''}`)
        };

        this.users = {
            send: (username, content) => this.rest('POST', `/users/${encodeURIComponent(username)}/messages`, { content })
        };
    }

    async rest(method, path, body) {
        const headers = { 'Authorization': `Bot ${this.token}` };
        const init = { method, headers };
        if (body !== undefined && method !== 'GET' && method !== 'HEAD') {
            headers['Content-Type'] = 'application/json';
            init.body = JSON.stringify(body);
        }
        const res = await fetch(`${this.apiBase}${path}`, init);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            const err = new Error(data.error || `ZAYNORA API ${res.status}`);
            err.status = res.status;
            err.data = data;
            throw err;
        }
        return data;
    }

    fetchMe() { return this.rest('GET', '/me'); }
    fetchGuilds() { return this.rest('GET', '/guilds'); }
    async checkUpdate() {
        try {
            const res = await fetch(`${this.baseUrl}/api/bot/v2/sdk-meta`);
            const data = await res.json();
            return { current: SDK_VERSION, latest: data.version || SDK_VERSION, updateAvailable: Boolean(data.version && data.version !== SDK_VERSION), installCmd: data.npm_install || `npm install ${this.baseUrl}/sdk/zaynora-sdk.tgz` };
        } catch (_) { return { current: SDK_VERSION, latest: SDK_VERSION, updateAvailable: false }; }
    }

    setPresence({ status = 'online', type = ActivityType.None, text = '' } = {}) {
        const payload = { op: GatewayOpcodes.PresenceUpdate, d: { status, activity_type: type, activity: text } };
        if (this._ws && this._ws.readyState === 1) {
            this._ws.send(JSON.stringify(payload));
        } else {
            return this.rest('PATCH', '/me', { status, activity_type: type, activity: text });
        }
    }

    login(token) {
        if (token) this.token = String(token).trim();
        if (!this.token) throw new Error('ZAYNORA bot token eksik! Client({ token }) veya login(token) kullanın.');
        if (!WSImpl) throw new Error('WebSocket bulunamadı. `npm install ws` kurun veya Node.js 22+ kullanın.');
        this._destroyed = false;
        this._connect();
        return this;
    }

    destroy() {
        this._destroyed = true;
        clearInterval(this._hbTimer);
        if (this._ws) { try { this._ws.close(); } catch (_) {} this._ws = null; }
    }

    _connect() {
        clearInterval(this._hbTimer);
        const ws = new WSImpl(this.gatewayUrl);
        this._ws = ws;
        const onMsg = (raw) => this._handleFrame(typeof raw === 'string' ? raw : raw.toString('utf8'));
        const onClose = () => {
            clearInterval(this._hbTimer);
            this.emit('disconnect');
            if (!this._destroyed && this.autoReconnect) {
                const wait = this._reconnectDelay;
                this._reconnectDelay = Math.min(20000, Math.round(this._reconnectDelay * 1.6));
                setTimeout(() => { if (!this._destroyed) this._connect(); }, wait);
            }
        };
        if (typeof ws.on === 'function') {
            ws.on('message', onMsg);
            ws.on('close', onClose);
            ws.on('error', (err) => this.emit('error', err));
        } else {
            ws.onmessage = (ev) => onMsg(ev.data);
            ws.onclose = onClose;
            ws.onerror = (ev) => this.emit('error', ev);
        }
    }

    _sendWS(obj) {
        if (this._ws && this._ws.readyState === 1) this._ws.send(JSON.stringify(obj));
    }

    _handleFrame(rawStr) {
        let pkt;
        try { pkt = JSON.parse(rawStr); } catch (_) { return; }
        const op = pkt.op;
        const t = pkt.t || pkt.event || '';
        const d = pkt.d !== undefined ? pkt.d : pkt.data;

        if (op === GatewayOpcodes.Hello || op === 'HELLO') {
            const iv = d?.heartbeat_interval || pkt.heartbeat_interval_ms || 25000;
            this._sendWS({
                op: GatewayOpcodes.Identify,
                d: { token: this.token, presence: this.initialPresence || undefined }
            });
            clearInterval(this._hbTimer);
            this._hbTimer = setInterval(() => {
                this._hbSentAt = Date.now();
                this._sendWS({ op: GatewayOpcodes.Heartbeat });
            }, iv);
            return;
        }
        if (op === GatewayOpcodes.HeartbeatAck || op === 'HEARTBEAT_ACK') {
            if (this._hbSentAt > 0) this.wsPing = Math.max(1, Date.now() - this._hbSentAt);
            return;
        }
        if (op === 'ERROR') {
            const err = new Error(pkt.message || 'Gateway error');
            err.code = pkt.code;
            if (pkt.code === 4004) this.autoReconnect = false;
            this.emit('error', err);
            return;
        }
        if (t === 'READY') {
            this._reconnectDelay = 1500;
            this.user = d?.user || pkt.bot || null;
            this.sessionId = d?.session_id || '';
            this.guilds.clear();
            for (const g of (d?.guilds || pkt.guilds || [])) {
                const guild = new Guild(this, g);
                this.guilds.set(guild.id, guild);
            }
            this.emit('ready', this);
            return;
        }
        if (t === 'GUILDS_SYNC' && Array.isArray(d?.guilds)) {
            this.guilds.clear();
            for (const g of d.guilds) { const guild = new Guild(this, g); this.guilds.set(guild.id, guild); }
            return;
        }
        this.emit('raw', { t, d });
        switch (t) {
            case 'MESSAGE_CREATE': this.emit('messageCreate', new Message(this, d)); break;
            case 'DM_MESSAGE_CREATE': this.emit('dmMessageCreate', new Message(this, d)); break;
            case 'MESSAGE_UPDATE': this.emit('messageUpdate', d); break;
            case 'MESSAGE_DELETE': this.emit('messageDelete', d); break;
            case 'INTERACTION_CREATE': this.emit('interactionCreate', new Interaction(this, d)); break;
            case 'VOICE_STATE_UPDATE': this.emit('voiceStateUpdate', d); break;
            case 'MEMBER_JOIN': this.emit('memberJoin', d); break;
            case 'MEMBER_LEAVE': this.emit('memberLeave', d); break;
            case 'MEMBER_UPDATE': this.emit('memberUpdate', d); break;
            case 'CHANNEL_CREATE': this.emit('channelCreate', d); break;
            case 'CHANNEL_UPDATE': this.emit('channelUpdate', d); break;
            case 'CHANNEL_DELETE': this.emit('channelDelete', d); break;
            default: if (t) this.emit(t, d);
        }
    }
}

module.exports = {
    Client,
    Guild,
    Message,
    Interaction,
    GuildVoiceController,
    SlashCommandBuilder,
    SlashOptionBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    StringSelectMenuBuilder,
    ModalBuilder,
    ButtonStyle,
    ActivityType,
    PermissionsBitField,
    GatewayOpcodes,
    SDK_VERSION
};
