package server

import (
	"fmt"
	"net/http"
	"strings"
)

// handleBotDocsLLMsTxt serves a clean, complete AI-optimized specification at GET /api/docs/llms.txt
// so ChatGPT, Claude, Gemini, Cursor, etc. can generate 100% working ZAYNORA bots on the first try.
func handleBotDocsLLMsTxt(w http.ResponseWriter, r *http.Request) {
	scheme := "https"
	if strings.HasPrefix(r.Host, "127.0.0.1") || strings.HasPrefix(r.Host, "localhost") {
		scheme = "http"
	}
	if xp := strings.TrimSpace(r.Header.Get("X-Forwarded-Proto")); xp != "" {
		scheme = xp
	}
	origin := fmt.Sprintf("%s://%s", scheme, r.Host)
	wsOrigin := strings.Replace(origin, "https://", "wss://", 1)
	wsOrigin = strings.Replace(wsOrigin, "http://", "ws://", 1)

	doc := fmt.Sprintf(`# ZAYNORA Bot Platform — Complete Developer & AI Reference (API v2)

> ZAYNORA uses a Discord.js-like Bot Architecture. Any bot runs on the developer's own machine/VDS, connects outbound to ZAYNORA Gateway v2 over WebSocket, and calls REST API v2.

- **Platform Origin:** %s
- **REST API Base:** %s/api/bot/v2  (legacy alias: /api/bot/v1)
- **WebSocket Gateway:** %s/api/bot/v2/gateway
- **Official Node.js SDK (npm 1-command install/update!):** npm install %s/sdk/zaynora-sdk.tgz
- **Single-file SDK download:** %s/sdk/zaynora.js  |  Version check: GET %s/api/bot/v2/sdk-meta
- **Auth Header:** Authorization: Bot <ZAYNORA_BOT_TOKEN>

---

## 1. Quick Start with Official SDK (zaynora.js v2.4 — Recommended for Node.js 18+)

Install OR update to the latest SDK in one command (just like discord.js!):
  npm install %s/sdk/zaynora-sdk.tgz
  // Then import: const { Client, SlashCommandBuilder, EmbedBuilder, ButtonBuilder, ButtonStyle } = require('zaynora-sdk');
  // (Or download single file: curl -o zaynora.js %s/sdk/zaynora.js and require('./zaynora'))

`+"```js"+`
const {
  Client, SlashCommandBuilder, EmbedBuilder, ActionRowBuilder,
  ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, ModalBuilder, ActivityType
} = require('./zaynora');

const client = new Client({
  token: process.env.ZAYNORA_TOKEN, // SNR.BOT-XXXXXX.secret
  baseUrl: '%s',
  presence: { status: 'online', type: ActivityType.Listening, text: '/yardim' }
});

client.on('ready', async () => {
  console.log('Bot online:', client.user.display_name, '| Guilds:', client.guilds.size);

  // Register GLOBAL slash commands (atomic sync, like discord.js application.commands.set)
  await client.commands.set([
    new SlashCommandBuilder()
      .setName('ping')
      .setDescription('Bot gecikmesini gösterir'),
    new SlashCommandBuilder()
      .setName('bilgi')
      .setDescription('Kullanıcı veya sunucu bilgisi')
      .addUserOption(o => o.setName('hedef').setDescription('Üye seç').setRequired(false))
      .addStringOption(o => o.setName('mod').setDescription('Tür').addChoices(
        { name: 'Özet', value: 'short' },
        { name: 'Detaylı', value: 'full' }
      ))
  ]);

  // Optional: Register GUILD-SCOPED slash commands for a single server only:
  // const guild = client.guilds.get('CMP-XXXXXX');
  // await guild.commands.set([ new SlashCommandBuilder().setName('ozel').setDescription('Sadece bu sunucuda') ]);
});

// Prefix commands (MESSAGE_CREATE)
client.on('messageCreate', async (message) => {
  if (message.author.isBot) return;
  if (message.content === '!ping') {
    await message.reply('Pong! ' + client.wsPing + ' ms');
  }
});

// Slash commands, Buttons, Select Menus, Modals (INTERACTION_CREATE)
client.on('interactionCreate', async (interaction) => {
  if (interaction.isChatInputCommand()) {
    if (interaction.commandName === 'ping') {
      const embed = new EmbedBuilder()
        .setTitle('Pong!')
        .setDescription('Gateway Ping: **' + client.wsPing + ' ms**')
        .setColor('#22C55E');
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('refresh_ping').setLabel('Yenile').setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId('open_feedback').setLabel('Form Aç').setStyle(ButtonStyle.Secondary)
      );
      await interaction.reply({ embeds: [embed], components: [row] });
    }
    if (interaction.commandName === 'bilgi') {
      const target = interaction.options.getUser('hedef') || interaction.user.username;
      const mode = interaction.options.getString('mod') || 'short';
      await interaction.reply({ content: 'Hedef: @' + target + ' | Mod: ' + mode, ephemeral: true });
    }
  }

  if (interaction.isButton()) {
    if (interaction.customId === 'refresh_ping') {
      await interaction.update({ content: 'Güncellendi! Ping: ' + client.wsPing + ' ms' });
    }
    if (interaction.customId === 'open_feedback') {
      const modal = new ModalBuilder()
        .setCustomId('feedback_form')
        .setTitle('Geri Bildirim')
        .addField({ id: 'msg', label: 'Mesajınız', style: 'paragraph', required: true });
      await interaction.showModal(modal);
    }
  }

  if (interaction.isStringSelectMenu()) {
    await interaction.reply({ content: 'Seçimin: ' + interaction.values[0], ephemeral: true });
  }

  if (interaction.isModalSubmit() && interaction.customId === 'feedback_form') {
    const text = interaction.fields.getTextInputValue('msg');
    await interaction.reply({ content: 'Form alındı: ' + text, ephemeral: true });
  }
});

client.login();
`+"```"+`

---

## 2. Multi-Server Voice & Music Bot (zaynora.js)

Every server has an independent voice controller via client.voice.get(guildId) — one bot can play different audio in unlimited servers simultaneously!

`+"```js"+`
const { spawn } = require('child_process');

// Join the voice channel where the user currently is:
const voice = client.voice.get(guildId);
await voice.join({ username: interaction.user.username });

// Stream raw WebM/Opus or MP3 audio from local yt-dlp / ffmpeg / file directly into the voice channel:
const proc = spawn('yt-dlp', ['-f', 'bestaudio[ext=webm]/bestaudio', '-o', '-', 'ytsearch1:Duman Senden Daha Güzel']);
await voice.playStream(proc.stdout, { title: 'Duman - Senden Daha Güzel', contentType: 'audio/webm' });

// Or play direct audio URL (MP3/OGG/WebM/M4A — NOT youtube.com watch links):
await voice.playUrl('https://example.com/song.mp3', { title: 'Radyo' });

// Or Text-to-Speech (TTS):
await voice.speak('Sesli kanala hoş geldin!', { lang: 'tr-TR', rate: 1.0, pitch: 1.0 });

// Stop audio / Leave voice channel:
await voice.stop();
await voice.leave();
`+"```"+`

---

## 3. WebSocket Gateway v2 Protocol (for Python / Go / Rust / Custom Clients)

Connect to: %s/api/bot/v2/gateway

### Opcodes
- op: 10 (HELLO)         Server -> Bot: { "op": 10, "t": "HELLO", "d": { "heartbeat_interval": 25000 } }
- op: 2  (IDENTIFY)      Bot -> Server: { "op": 2, "d": { "token": "SNR.BOT-...", "presence": { "status": "online", "activity_type": "listening", "activity": "/yardim" } } }
- op: 1  (HEARTBEAT)     Bot -> Server (every 25s): { "op": 1 }
- op: 11 (HEARTBEAT_ACK) Server -> Bot: { "op": 11, "t": "HEARTBEAT_ACK", "d": { "ts": 1730000000000 } }
- op: 3  (PRESENCE)      Bot -> Server: { "op": 3, "d": { "status": "online|dnd", "activity_type": "playing|listening|watching|streaming|custom|none", "activity": "Text" } }
- op: 8  (REQUEST_GUILDS) Bot -> Server: { "op": 8 } -> Server dispatches GUILDS_SYNC
- op: 0  (DISPATCH)      Server -> Bot: { "op": 0, "t": "<EVENT_NAME>", "d": { ... } }

### Gateway Events (t)
- READY: { api_version: 2, session_id, user: { id, username, display_name, tag }, guilds: [{ id, numeric_id, name, member_count, channels }] }
- MESSAGE_CREATE: { id, guild_id, community_id, channel_id, content, reply_to_id, author: { username, display_name, is_bot, avatar_url }, attachments, embeds, components }
- MESSAGE_UPDATE: { guild_id, community_id, channel_id, id, content, embeds_json, components_json, is_edited }
- MESSAGE_DELETE: { guild_id, community_id, channel_id, id }
- INTERACTION_CREATE: { id, type: "SLASH_COMMAND|BUTTON|SELECT_MENU|MODAL_SUBMIT", guild_id, community_id, channel_id, message_id, command_name, custom_id, options, values, user, member }
- VOICE_STATE_UPDATE: { guild_id, community_id, channel_id, old_channel_id, username, display_name, is_bot, action: "join|leave" }
- MEMBER_JOIN / MEMBER_LEAVE / MEMBER_UPDATE
- CHANNEL_CREATE / CHANNEL_UPDATE / CHANNEL_DELETE

---

## 4. Complete REST API v2 Endpoints (Base: %s/api/bot/v2)

All requests require header: Authorization: Bot <TOKEN>

### Bot Profile & Guilds
- GET    /me                                -> Bot info, guilds[], stats { guilds_count, members_count, channels_count }
- PATCH  /me                                -> { display_name, short_description, long_description, status, activity_type, activity }
- GET    /guilds                            -> { stats, guilds[] }
- GET    /guilds/{guild_id}                 -> Full guild detail (channels, roles, members, voice)

### Slash Commands (Global & Guild-Scoped)
Option types: "string" | "number" | "integer" | "boolean" | "user" | "channel" | "role" | "url" | "file"
Options may include choices: [{ "name": "Label", "value": "val" }]
- GET    /commands                          -> List global slash commands
- PUT    /commands                          -> Bulk overwrite ALL global commands (body: [ ... ])
- POST   /commands                          -> Create/update single global command
- DELETE /commands/{name}                   -> Delete global command
- GET    /guilds/{guild_id}/commands        -> List guild-only slash commands
- PUT    /guilds/{guild_id}/commands        -> Bulk overwrite guild-only commands (body: [ ... ])
- POST   /guilds/{guild_id}/commands        -> Create/update single guild-only command
- DELETE /guilds/{guild_id}/commands/{name} -> Delete guild-only command

### Interactions
- POST   /interactions/{interaction_id}/reply
  Body:
  - Reply with message:   { "type": "MESSAGE", "content": "...", "embeds": [...], "components": [...], "ephemeral": false }
  - Private reply only:   { "type": "MESSAGE", "content": "...", "ephemeral": true }
  - Update clicked msg:   { "type": "UPDATE",  "content": "...", "embeds": [...], "components": [...] }
  - Open dynamic modal:   { "type": "MODAL",   "modal": { "custom_id": "...", "title": "...", "fields": [{ "id": "f1", "label": "Ad", "style": "short|paragraph", "required": true }] } }
  - Acknowledge (defer):  { "type": "DEFER" }

### Direct Channel & Message Endpoints (Discord-Style)
- GET    /channels/{channel_id}
- PATCH  /channels/{channel_id}
- DELETE /channels/{channel_id}
- GET    /channels/{channel_id}/messages?limit=40&before=0
- POST   /channels/{channel_id}/messages    -> { content, reply_to_id, embeds, components, attachment_url } (or multipart/form-data)
- PATCH  /channels/{channel_id}/messages/{msg_id} -> { content, embeds, components }
- DELETE /channels/{channel_id}/messages/{msg_id}
- POST   /channels/{channel_id}/messages/bulk-delete -> { limit: 25 } OR { message_ids: [...] } (max 100)
- POST   /channels/{channel_id}/messages/{msg_id}/reactions -> { emoji: "🔥" }
- GET    /channels/{channel_id}/permissions -> List role & member permission overwrites
- PUT    /channels/{channel_id}/permissions/{role_id_or_username} -> { type: "role|member", allow: int64, deny: int64 }
- DELETE /channels/{channel_id}/permissions/{role_id_or_username}
- POST   /users/{username}/messages         -> Send DM to a user sharing at least 1 guild with the bot ({ content })

### Guild Channels, Categories, Invites, Members, Roles & Moderation
- PATCH  /guilds/{guild_id}                 -> { name, description }
- GET    /guilds/{guild_id}/categories
- POST   /guilds/{guild_id}/categories      -> { name }
- PATCH  /guilds/{guild_id}/categories/{cat_id} -> { name }
- DELETE /guilds/{guild_id}/categories/{cat_id}
- GET    /guilds/{guild_id}/invites         -> Current invite/vanity code & URL
- POST   /guilds/{guild_id}/invites         -> Rotate invite code (MANAGE_CHANNELS)
- GET    /guilds/{guild_id}/channels
- POST   /guilds/{guild_id}/channels        -> { name, kind: "text|voice", category_id }
- GET    /guilds/{guild_id}/members
- GET    /guilds/{guild_id}/members/{username} -> Member + role_ids + nickname + voice_channel_id
- GET    /guilds/{guild_id}/members/{username}/voice -> Live voice state (channel_id, muted, deafened, screen_sharing)
- PUT    /guilds/{guild_id}/members/{username}/nickname -> { nickname }
- PUT    /guilds/{guild_id}/members/{username}/roles/{role_id}    -> Assign role
- DELETE /guilds/{guild_id}/members/{username}/roles/{role_id}    -> Remove role
- GET    /guilds/{guild_id}/roles
- POST   /guilds/{guild_id}/roles           -> { name, color, hoist, permissions }
- PATCH  /guilds/{guild_id}/roles/{role_id}
- DELETE /guilds/{guild_id}/roles/{role_id}
- POST   /guilds/{guild_id}/kick            -> { username, reason }
- POST   /guilds/{guild_id}/ban             -> { username, reason }
- GET    /guilds/{guild_id}/bans
- DELETE /guilds/{guild_id}/bans/{username}
- GET    /guilds/{guild_id}/emojis
- DELETE /guilds/{guild_id}/emojis/{emoji_id}
- GET    /guilds/{guild_id}/audit-logs
- POST   /guilds/{guild_id}/upload          -> multipart/form-data file

### Voice Endpoints (Multi-Server Concurrent & Live-Clock Synced)
IMPORTANT: ZAYNORA voice streams strictly play audio pushed by the bot (playStream / playUrl). The browser NEVER speaks text automatically unless the bot explicitly calls voice.speak() (mode: "tts"). Audio streams sync late-joining listeners to started_at_ms; TTS utterances are strictly ephemeral and NEVER replay on voice re-join.
- GET    /guilds/{guild_id}/voice           -> All voice channels, participants, bot_channel_id
- POST   /guilds/{guild_id}/voice/join      -> { channel_id } OR { username }
- POST   /guilds/{guild_id}/voice/stream?channel_id=&username=&title=&content_type=audio/webm&duration_sec=  (raw audio body!)
- POST   /guilds/{guild_id}/voice/play      -> { mode: "audio", url, title, duration_sec } OR { mode: "tts", text, lang }
- POST   /guilds/{guild_id}/voice/stop      -> { channel_id }
- POST   /guilds/{guild_id}/voice/leave     -> {}
- POST   /guilds/{guild_id}/voice/moderate  -> { username, server_muted, server_deafened }
- POST   /guilds/{guild_id}/voice/move      -> { username, target_channel_id }
- POST   /guilds/{guild_id}/voice/disconnect -> { username } (DISCONNECT_MEMBERS)

---

## 5. Rich Embeds v2 (Full Markdown, Clickable Links & Buttons INSIDE Embeds!)
Embed title, description, fields[].name, fields[].value and footer ALL render full Markdown:
- Inline code pills: `+"`/cal <parca>`"+`
- Code blocks: `+"```js ... ```"+`
- Bold / Italic / Underline / Strike: **bold**, *italic*, __underline__, ~~strike~~
- Clickable Markdown links: [Selam](https://zaynora.example.com)
- Custom server emojis (:emoji:) and @mentions
- Buttons INSIDE an embed via embed.buttons[] (or EmbedBuilder.addButtons(...)):
  Each button supports { label, custom_id, style: "primary|secondary|success|danger|link", url: "https://...", emoji: "🎵", disabled: false }.
- Message-level components[] also support style: "link" with url and emoji!

## 6. Permission Bitmask Constants (Exact Values)
- VIEW_CHANNELS      = 1
- SEND_MESSAGES      = 2
- MANAGE_CHANNELS    = 4
- MANAGE_MESSAGES    = 8
- BAN_MEMBERS        = 16
- KICK_MEMBERS       = 32
- ATTACH_FILES       = 64
- DISCONNECT_MEMBERS = 128
- MANAGE_NICKNAMES   = 256
- MUTE_MEMBERS       = 512
- DEAFEN_MEMBERS     = 1024
- ADD_REACTIONS      = 2048
- MOVE_MEMBERS       = 4096
- CONNECT            = 8192
- SPEAK              = 16384
- SCREEN_SHARE       = 32768
- MENTION_EVERYONE   = 65536
- ALL                = 131071

Note: Embeds accept BOTH ZAYNORA flat format (color: "#5865F2", image_url, thumbnail_url, footer, author_name, buttons[]) AND Discord.js format (color: 0x5865F2, image: { url }, thumbnail: { url }, footer: { text, icon_url }, author: { name, icon_url, url }, timestamp). Components accept BOTH flat arrays and Discord.js ActionRow arrays.
`, origin, origin, wsOrigin, origin, origin, origin, origin, origin, origin, wsOrigin, origin)

	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	_, _ = w.Write([]byte(doc))
}
