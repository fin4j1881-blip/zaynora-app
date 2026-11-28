/* ZAYNORA Developers — Bot API v2, Resmi zaynora.js SDK & WebSocket Gateway Dokümantasyonu */
window.DevDocs = (() => {
    'use strict';

    let activeLang = 'sdk';
    let docSearch = '';
    let calcPerms = 1 | 2 | 64 | 2048;

    // models.go ile %100 birebir eşleşen resmi izin bitleri
    const PERM_ROWS = [
        { bit: 1, key: 'VIEW_CHANNELS', desc: 'Kanalları görür ve Gateway üzerinden mesaj/etkinlik akışını alır.' },
        { bit: 2, key: 'SEND_MESSAGES', desc: 'Metin kanallarına mesaj, embed, buton, select menü ve yanıt gönderir.' },
        { bit: 4, key: 'MANAGE_CHANNELS', desc: 'Kanal/kategori oluşturur, düzenler, siler ve rolleri yönetebilir.' },
        { bit: 8, key: 'MANAGE_MESSAGES', desc: 'Diğer üyelerin kanal mesajlarını silebilir.' },
        { bit: 16, key: 'BAN_MEMBERS', desc: 'Üyeleri sunucudan yasaklar, yasaklı listesini görür ve yasağı kaldırır.' },
        { bit: 32, key: 'KICK_MEMBERS', desc: 'Kurucu dışındaki üyeleri sunucudan çıkarır.' },
        { bit: 64, key: 'ATTACH_FILES', desc: 'Kanallara dosya ve görsel (JPG/PNG/PDF/MP3 vb.) yükler.' },
        { bit: 128, key: 'DISCONNECT_MEMBERS', desc: 'Üyelerin sesli kanal bağlantısını kesebilir.' },
        { bit: 256, key: 'MANAGE_NICKNAMES', desc: 'Sunucu içi üye ve bot takma adlarını değiştirebilir.' },
        { bit: 512, key: 'MUTE_MEMBERS', desc: 'Sesli kanaldaki üyelerin mikrofonunu sunucuda susturup açabilir.' },
        { bit: 1024, key: 'DEAFEN_MEMBERS', desc: 'Sesli kanaldaki üyelerin hoparlörünü sunucuda kapatıp açabilir.' },
        { bit: 2048, key: 'ADD_REACTIONS', desc: 'Mesajlara emoji tepkisi ekleyip kaldırabilir.' },
        { bit: 4096, key: 'MOVE_MEMBERS', desc: 'Sesli kanaldaki üyeleri başka sesli kanallara taşıyabilir.' },
    { bit: 8192, key: 'CONNECT', desc: 'Ses kanallarına katılıp dinleyebilir.' },
    { bit: 16384, key: 'SPEAK', desc: 'Ses kanallarında konuşabilir.' },
    { bit: 32768, key: 'SCREEN_SHARE', desc: 'Ses kanallarında ekran paylaşabilir.' },
    { bit: 65536, key: 'MENTION_EVERYONE', desc: '@everyone, @here ve rolleri etiketleyebilir.' },
        { bit: 8192, key: 'CONNECT', desc: 'Ses kanallarına katılabilir ve başkalarını dinleyebilir.' },
        { bit: 16384, key: 'SPEAK', desc: 'Ses kanallarında mikrofon açıp konuşabilir.' },
        { bit: 32768, key: 'SCREEN_SHARE', desc: 'Ses kanallarında ekran veya pencere paylaşabilir.' },
        { bit: 65536, key: 'MENTION_EVERYONE', desc: '@everyone, @here ve tüm rollerden bahsedebilir.' }
    ];

    const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    function getBaseUrls() {
        const origin = location.origin;
        const wsOrigin = `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}`;
        return {
            origin,
            wsOrigin,
            apiBase: `${origin}/api/bot/v2`,
            gwUrl: `${wsOrigin}/api/bot/v2/gateway`,
            sdkUrl: `${origin}/sdk/zaynora.js`,
            npmUrl: `${origin}/sdk/zaynora-sdk.tgz`,
            llmsUrl: `${origin}/api/docs/llms.txt`
        };
    }

    function getExamples() {
        const { origin, apiBase, gwUrl, sdkUrl, npmUrl } = getBaseUrls();
        return {
            sdk: `// 1) Tek komutla npm paketi olarak kur veya güncelle (discord.js gibi!):
//    npm install ${npmUrl}
//    (Alternatif tek dosya: curl -o zaynora.js ${sdkUrl})
const {
  Client, SlashCommandBuilder, EmbedBuilder, ActionRowBuilder,
  ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, ModalBuilder, ActivityType
} = require('zaynora-sdk'); // tek dosya indirdiyseniz: require('./zaynora')

const client = new Client({
  token: process.env.ZAYNORA_TOKEN, // SNR.BOT-XXXXXX.secret
  baseUrl: '${origin}',
  presence: { status: 'online', type: ActivityType.Listening, text: '/yardim' }
});

client.on('ready', async () => {
  console.log('Bot hazır:', client.user.display_name, '| Sunucu:', client.guilds.size);

  // GLOBAL Slash Komutlarını Discord.js gibi tek seferde kaydet (tüm sunucularda anında görünür)
  await client.commands.set([
    new SlashCommandBuilder()
      .setName('ping')
      .setDescription('Bot gecikmesini ve istatistiklerini gösterir'),
    new SlashCommandBuilder()
      .setName('menu')
      .setDescription('Buton, Select Menü ve Modal örneği')
      .addUserOption((o) => o.setName('hedef').setDescription('Bir üye seç').setRequired(false))
      .addStringOption((o) => o.setName('tema').setDescription('Renk seç').addChoices(
        { name: 'Yeşil', value: '#22C55E' },
        { name: 'Mor', value: '#A855F7' }
      ))
  ]);

  // İSTERSEN SADECE TEK SUNUCUYA ÖZEL Slash Komutu:
  // const guild = client.guilds.get('CMP-XXXXXX');
  // await guild.commands.set([ new SlashCommandBuilder().setName('ozel').setDescription('Sadece bu sunucuda') ]);
});

// Prefix mesajları (!ping vb.)
client.on('messageCreate', async (message) => {
  if (message.author.isBot) return;
  if (message.content === '!ping') {
    await message.reply(\`Pong! Gateway: **\${client.wsPing} ms**\`);
  }
});

// Slash komutları, Butonlar, Select Menü ve Modallar
client.on('interactionCreate', async (interaction) => {
  if (interaction.isChatInputCommand()) {
    if (interaction.commandName === 'ping') {
      const embed = new EmbedBuilder()
        .setTitle('ZAYNORA Bot Aktif')
        .setDescription(\`Gecikme: **\${client.wsPing} ms** · Sunucu: **\${client.guilds.size}**\`)
        .setColor('#22C55E');
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('ping_refresh').setLabel('Yenile').setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId('open_form').setLabel('Form Aç').setStyle(ButtonStyle.Success)
      );
      return interaction.reply({ embeds: [embed], components: [row] });
    }
    if (interaction.commandName === 'menu') {
      const target = interaction.options.getUser('hedef') || interaction.user.username;
      const color = interaction.options.getString('tema') || '#7C9BFF';
      const select = new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId('role_pick')
          .setPlaceholder('Bir kategori seçin...')
          .addOptions(
            { label: 'Müzik', value: 'music', description: 'Sesli kanal müzik modu' },
            { label: 'Moderasyon', value: 'mod', description: 'Sunucu yönetim araçları' }
          )
      );
      return interaction.reply({
        embeds: [new EmbedBuilder().setTitle('İnteraktif Menü').setDescription(\`Hedef: @\${target}\`).setColor(color)],
        components: [select]
      });
    }
  }

  if (interaction.isButton()) {
    if (interaction.customId === 'ping_refresh') {
      return interaction.update({ content: \`Güncel gecikme: **\${client.wsPing} ms**\` });
    }
    if (interaction.customId === 'open_form') {
      const modal = new ModalBuilder()
        .setCustomId('feedback_modal')
        .setTitle('Geri Bildirim Gönder')
        .addField({ id: 'konu', label: 'Konu', style: 'short', required: true })
        .addField({ id: 'detay', label: 'Açıklama', style: 'paragraph', required: true });
      return interaction.showModal(modal);
    }
  }

  if (interaction.isStringSelectMenu() && interaction.customId === 'role_pick') {
    return interaction.reply({ content: \`Seçimin alındı: **\${interaction.values[0]}**\`, ephemeral: true });
  }

  if (interaction.isModalSubmit() && interaction.customId === 'feedback_modal') {
    const konu = interaction.fields.getTextInputValue('konu');
    const detay = interaction.fields.getTextInputValue('detay');
    return interaction.reply({ content: \`Form kaydedildi (**\${konu}**): \${detay}\`, ephemeral: true });
  }
});

client.login();`,

            python: `# pip install websockets aiohttp
import asyncio, json, os, aiohttp, websockets

TOKEN = os.environ["ZAYNORA_TOKEN"]
API = "${apiBase}"
GATEWAY = "${gwUrl}"
HEADERS = {"Authorization": f"Bot {TOKEN}", "Content-Type": "application/json"}

async def run():
    async with aiohttp.ClientSession(headers=HEADERS) as http:
        # 1) Global slash komutlarını toplu kaydet (PUT /commands)
        await http.put(f"{API}/commands", json=[
            {"name": "ping", "description": "Bot gecikmesini ölçer"},
            {"name": "selam", "description": "Selam ver", "options": [
                {"name": "hedef", "type": "user", "description": "Kime?", "required": False}
            ]}
        ])

        async with websockets.connect(GATEWAY) as ws:
            hello = json.loads(await ws.recv())
            hb_sec = hello.get("d", {}).get("heartbeat_interval", 25000) / 1000
            await ws.send(json.dumps({
                "op": 2,
                "d": {"token": TOKEN, "presence": {"status": "online", "activity_type": "playing", "activity": "Python Bot"}}
            }))

            async def heartbeat():
                while True:
                    await asyncio.sleep(hb_sec)
                    await ws.send(json.dumps({"op": 1}))

            asyncio.create_task(heartbeat())
            async for raw in ws:
                pkt = json.loads(raw)
                ev, d = pkt.get("t"), pkt.get("d") or {}
                if ev == "READY":
                    print("Hazır:", d["user"]["display_name"], "| Sunucu:", len(d["guilds"]))
                elif ev == "MESSAGE_CREATE" and not d["author"]["is_bot"]:
                    if d["content"] == "!ping":
                        await http.post(f"{API}/channels/{d['channel_id']}/messages", json={
                            "content": "Pong! (Python)", "reply_to_id": d["id"]
                        })
                elif ev == "INTERACTION_CREATE":
                    if d["type"] == "SLASH_COMMAND" and d["command_name"] == "ping":
                        await http.post(f"{API}/interactions/{d['id']}/reply", json={
                            "type": "MESSAGE", "content": "Pong!", "ephemeral": True
                        })

asyncio.run(run())`,

            go: `// go get github.com/gorilla/websocket
package main

import (
    "bytes"
    "encoding/json"
    "fmt"
    "net/http"
    "os"
    "time"
    "github.com/gorilla/websocket"
)

func main() {
    token := os.Getenv("ZAYNORA_TOKEN")
    api := "${apiBase}"
    conn, _, err := websocket.DefaultDialer.Dial("${gwUrl}", nil)
    if err != nil { panic(err) }
    defer conn.Close()

    var hello map[string]any
    _ = conn.ReadJSON(&hello)
    _ = conn.WriteJSON(map[string]any{"op": 2, "d": map[string]any{"token": token}})

    go func() {
        for range time.Tick(25 * time.Second) {
            _ = conn.WriteJSON(map[string]any{"op": 1})
        }
    }()

    for {
        var pkt struct {
            T string         ` + "`json:\"t\"`" + `
            D map[string]any ` + "`json:\"d\"`" + `
        }
        if conn.ReadJSON(&pkt) != nil { return }
        if pkt.T == "MESSAGE_CREATE" && pkt.D["content"] == "!ping" {
            chID := int(pkt.D["channel_id"].(float64))
            body, _ := json.Marshal(map[string]any{"content": "Pong! (Go)"})
            req, _ := http.NewRequest("POST", fmt.Sprintf("%s/channels/%d/messages", api, chID), bytes.NewReader(body))
            req.Header.Set("Authorization", "Bot "+token)
            req.Header.Set("Content-Type", "application/json")
            _, _ = http.DefaultClient.Do(req)
        }
    }
}`,

            curl: `# 1) Bot bilgilerini ve bulunduğu tüm sunucuları çek
curl -H "Authorization: Bot $ZAYNORA_TOKEN" ${apiBase}/me

# 2) Global Slash Komutlarını toplu senkronize et (Discord.js application.commands.set)
curl -X PUT -H "Authorization: Bot $ZAYNORA_TOKEN" -H "Content-Type: application/json" \\
  -d '[{"name":"ping","description":"Gecikme testi"}]' \\
  ${apiBase}/commands

# 3) Sadece tek bir sunucuya özel Slash Komutu ekle
curl -X PUT -H "Authorization: Bot $ZAYNORA_TOKEN" -H "Content-Type: application/json" \\
  -d '[{"name":"kurallar","description":"Sunucu kurallarını göster"}]' \\
  ${apiBase}/guilds/CMP-XXXXXX/commands

# 4) Doğrudan Kanal ID'si ile Embed + Butonlu Mesaj Gönder
curl -X POST -H "Authorization: Bot $ZAYNORA_TOKEN" -H "Content-Type: application/json" \\
  -d '{"content":"Merhaba!","embeds":[{"title":"Duyuru","description":"ZAYNORA API v2 aktif!","color":"#22C55E"}]}' \\
  ${apiBase}/channels/12/messages`
        };
    }

    function codeBlock(id, code) {
        return `<div class="doc-code-wrap"><button type="button" class="doc-copy-btn" onclick="DevDocs.copyCode('${id}')"><span class="ms-icon">content_copy</span><span>Kopyala</span></button><pre class="doc-pre" id="${id}"><code>${esc(code)}</code></pre></div>`;
    }

    function epCard(methods, path, summary, bodyEx, permNote) {
        const key = `${methods.join(' ')} ${path} ${summary}`.toLowerCase();
        if (docSearch && !key.includes(docSearch.toLowerCase())) return '';
        const badges = methods.map((m) => `<span class="doc-method is-${m.toLowerCase()}">${m}</span>`).join('');
        return `
            <div class="doc-ep-card">
                <div class="doc-ep-head">${badges}<code class="doc-ep-path">${esc(path)}</code></div>
                <p class="doc-ep-desc">${summary}</p>
                ${permNote ? `<div class="doc-ep-perm"><span class="ms-icon">shield</span><span>Gerekli İzin: <strong>${esc(permNote)}</strong></span></div>` : ''}
                ${bodyEx ? `<pre class="doc-pre compact"><code>${esc(bodyEx)}</code></pre>` : ''}
            </div>`;
    }

    function render(root) {
        if (!root) return;
        const { apiBase, gwUrl, sdkUrl, npmUrl, llmsUrl } = getBaseUrls();
        const examples = getExamples();
        const selectedPermKeys = PERM_ROWS.filter((p) => (calcPerms & p.bit) !== 0).map((p) => p.key);

        const voiceSnippet = `const { spawn } = require('child_process');

// Her sunucunun bağımsız ses kontrolcüsü vardır — 1 bot aynı anda sınırsız sunucuda farklı müzik çalabilir!
const voice = client.voice.get(guildId);

// 1) Komutu kullanan kişinin bulunduğu sesli kanala katıl:
await voice.join({ username: interaction.user.username });

// 2) Kendi makinenizdeki yt-dlp / ffmpeg / dosya akışını CANLI yayınla (port açma veya SSL gerekmez!):
const proc = spawn('yt-dlp', ['-f', 'bestaudio[ext=webm]/bestaudio', '-o', '-', 'ytsearch1:Duman Senden Daha Güzel']);
await voice.playStream(proc.stdout, { title: 'Duman - Senden Daha Güzel', contentType: 'audio/webm' });

// 3) Veya doğrudan ses dosyası / radyo URL'si çal:
await voice.playUrl('https://ornek.com/radyo.mp3', { title: 'Canlı Radyo' });

// 4) Veya Sesli Konuşma (TTS):
await voice.speak('Sunucuya hoş geldin!', { lang: 'tr-TR', rate: 1.0, pitch: 1.0 });

// 5) Durdur veya kanaldan ayrıl:
await voice.stop();
await voice.leave();`;

        const restCards = [
            epCard(['GET'], '/api/bot/v2/me', 'Bot profilini, bulunduğu tüm sunucuları ve toplam istatistikleri (<code>guilds_count</code>, <code>members_count</code>, <code>channels_count</code>) döndürür.', null, null),
            epCard(['PATCH'], '/api/bot/v2/me', 'Bot adını, açıklamasını, durumunu (<code>online</code>/<code>dnd</code>) ve etkinliğini (<code>playing</code>, <code>listening</code>, <code>watching</code>, <code>streaming</code>, <code>custom</code>, <code>none</code>) günceller.', `{"status":"online","activity_type":"watching","activity":"12 sunucuyu"}`, null),
            epCard(['GET'], '/api/bot/v2/guilds', 'Botun ekli olduğu tüm sunucuları ve özet sayıları döndürür.', null, null),
            epCard(['GET'], '/api/bot/v2/guilds/{guild_id}', 'Sunucu detayını (kanallar, roller, üyeler, aktif ses katılımcıları) döndürür.', null, null),
            epCard(['GET', 'PUT', 'POST'], '/api/bot/v2/commands', '<strong>Global Slash Komutları:</strong> <code>PUT</code> tüm listeyi atomik olarak senkronize eder (Discord <code>commands.set</code> gibi); <code>POST</code> tek komut ekler/günceller.', `[{"name":"ban","description":"Üyeyi yasakla","options":[{"name":"uye","type":"user","required":true},{"name":"sebep","type":"string"}]}]`, null),
            epCard(['DELETE'], '/api/bot/v2/commands/{name}', 'Global slash komutunu siler.', null, null),
            epCard(['GET', 'PUT', 'POST', 'DELETE'], '/api/bot/v2/guilds/{guild_id}/commands[/{name}]', '<strong>Sunucuya Özel Slash Komutları:</strong> Yalnızca belirtilen sunucuda anında görünür (global komutla aynı isimdeyse sunucu komutu öncelikli olur).', `[{"name":"ozel","description":"Sadece bu sunucuya özel komut"}]`, null),
            epCard(['POST'], '/api/bot/v2/interactions/{id}/reply', 'Slash komutu, buton, select menü veya modal etkileşimine yanıt verir. <code>ephemeral: true</code> ile sadece tıklayan kişiye gizli yanıt; <code>type: "UPDATE"</code> ile tıklanan mesajı yerinde güncelleme; <code>type: "MODAL"</code> ile form açma desteklenir.', `{"type":"MESSAGE","content":"İşlem tamam!","ephemeral":true}`, null),
            epCard(['GET', 'POST'], '/api/bot/v2/channels/{channel_id}/messages', '<strong>Doğrudan Kanal ID ile Mesaj Okuma &amp; Gönderme:</strong> <code>reply_to_id</code>, <code>embeds</code> (hem ZAYNORA hem Discord.js formatı!), <code>components</code> (düz veya ActionRow) ve <code>multipart/form-data</code> dosya yüklemeyi destekler.', `{"content":"Selam!","reply_to_id":145,"embeds":[{"title":"Başlık","color":"#5865F2"}]}`, 'VIEW_CHANNELS + SEND_MESSAGES'),
            epCard(['PATCH', 'DELETE'], '/api/bot/v2/channels/{channel_id}/messages/{msg_id}', 'Botun kendi mesajının metnini, embedlerini ve buton/select bileşenlerini düzenler veya mesajı siler.', `{"content":"Güncellendi","embeds":[{"title":"Yeni Kart","color":"#22C55E"}]}`, 'Kendi mesajı veya MANAGE_MESSAGES'),
            epCard(['POST'], '/api/bot/v2/channels/{channel_id}/messages/bulk-delete', 'Kanaldan tek istekte 100 mesaja kadar toplu temizlik (purge/clear) yapar.', `{"limit":25}`, 'MANAGE_MESSAGES'),
            epCard(['GET', 'PUT', 'DELETE'], '/api/bot/v2/channels/{channel_id}/permissions[/{target}]', 'Kanalın rol veya üye bazlı izin geçersiz kılmalarını (kanal kilitleme, gizli destek bileti vb.) okur/günceller/siler.', `{"type":"role","allow":0,"deny":2}`, 'MANAGE_CHANNELS'),
            epCard(['POST'], '/api/bot/v2/channels/{channel_id}/messages/{msg_id}/reactions', 'Mesaja emoji tepkisi ekler/kaldırır (<code>{"emoji":"🔥"}</code> veya özel sunucu emojisi).', `{"emoji":"🔥"}`, 'ADD_REACTIONS'),
            epCard(['POST'], '/api/bot/v2/users/{username}/messages', 'Bot ile ortak en az 1 sunucusu bulunan kullanıcıya DM gönderir (anti-spam hız limitli).', `{"content":"Destek talebiniz yanıtlandı!"}`, 'Ortak Sunucu'),
            epCard(['PATCH'], '/api/bot/v2/guilds/{guild_id}', 'Sunucu adını ve açıklamasını günceller.', `{"name":"Yeni Sunucu Adı","description":"Açıklama"}`, 'MANAGE_CHANNELS'),
            epCard(['GET', 'POST', 'PATCH', 'DELETE'], '/api/bot/v2/guilds/{guild_id}/categories[/{cat_id}]', 'Sunucu kategorilerini listeler, oluşturur, düzenler veya siler.', `{"name":"Destek Talepleri"}`, 'MANAGE_CHANNELS'),
            epCard(['GET', 'POST'], '/api/bot/v2/guilds/{guild_id}/invites', 'Sunucu davet kodunu/linkini okur veya yeni davet kodu üretir.', null, 'POST için MANAGE_CHANNELS'),
            epCard(['GET', 'POST'], '/api/bot/v2/guilds/{guild_id}/channels', 'Sunucudaki tüm kanalları listeler veya yeni metin/ses kanalı oluşturur.', `{"name":"bot-log","kind":"text","category_id":0}`, 'MANAGE_CHANNELS'),
            epCard(['PATCH', 'DELETE'], '/api/bot/v2/channels/{channel_id}', 'Kanal adını/sırasını günceller veya kanalı siler.', `{"name":"duyurular"}`, 'MANAGE_CHANNELS'),
            epCard(['GET'], '/api/bot/v2/guilds/{guild_id}/members[/{username}][/voice]', 'Tüm üyeleri, tek üyenin rollerini/takma adını veya canlı ses kanalı durumunu getirir.', null, null),
            epCard(['PUT'], '/api/bot/v2/guilds/{guild_id}/members/{username}/nickname', 'Üyenin veya botun sunucu takma adını anında günceller (profil, kanal sidebarı ve sesli kanal anında senkronize olur).', `{"nickname":"DJ Asistan"}`, 'MANAGE_NICKNAMES'),
            epCard(['GET', 'POST', 'PATCH', 'DELETE'], '/api/bot/v2/guilds/{guild_id}/roles[/{role_id}]', 'Sunucu rollerini listeler, oluşturur, düzenler veya siler (rol hiyerarşisi korunur).', `{"name":"VIP","color":"#F59E0B","hoist":true,"permissions":2115}`, 'MANAGE_CHANNELS'),
            epCard(['PUT', 'DELETE'], '/api/bot/v2/guilds/{guild_id}/members/{username}/roles/{role_id}', 'Üyeye rol verir (<code>PUT</code>) veya rolünü alır (<code>DELETE</code>).', null, 'MANAGE_CHANNELS'),
            epCard(['POST'], '/api/bot/v2/guilds/{guild_id}/kick', 'Üyeyi sunucudan atar.', `{"username":"hedef","reason":"Kural ihlali"}`, 'KICK_MEMBERS'),
            epCard(['POST', 'GET', 'DELETE'], '/api/bot/v2/guilds/{guild_id}/ban | /bans[/{username}]', 'Üyeyi yasaklar, yasaklı listesini okur (<code>GET /bans</code>) veya yasağını kaldırır (<code>DELETE /bans/{username}</code>).', `{"username":"hedef","reason":"Spam"}`, 'BAN_MEMBERS'),
            epCard(['GET'], '/api/bot/v2/guilds/{guild_id}/voice', 'Sunucudaki tüm sesli kanalları, katılımcıları ve botun bağlı olduğu ses kanalını listeler.', null, 'VIEW_CHANNELS'),
            epCard(['POST'], '/api/bot/v2/guilds/{guild_id}/voice/join', 'Botu belirtilen <code>channel_id</code> kanalına veya <code>username</code> kullanıcısının bulunduğu sesli kanala sokar. Çoklu sunucuda eşzamanlı çalışır.', `{"username":"kullanici_adi"}`, 'VIEW_CHANNELS'),
            epCard(['POST'], '/api/bot/v2/guilds/{guild_id}/voice/stream', 'Ham ses akışını (WebM/Opus, MP3, OGG, M4A) doğrudan HTTP body olarak iter; çıkıp giren kullanıcılar otomatik canlı saniyeden devam eder.', `?username=kullanici&title=Sarki&content_type=audio/webm`, 'VIEW_CHANNELS'),
            epCard(['POST'], '/api/bot/v2/guilds/{guild_id}/voice/play', 'Doğrudan ses URL\'si (<code>mode:"audio"</code>) veya anlık Türkçe TTS (<code>mode:"tts"</code> — çıkıp girince tekrar okumaz) başlatır.', `{"mode":"tts","text":"Hoş geldin!","lang":"tr-TR"}`, 'VIEW_CHANNELS'),
            epCard(['POST'], '/api/bot/v2/guilds/{guild_id}/voice/stop | /leave', 'Botun bu sunucudaki ses akışını durdurur veya sesli kanaldan çıkarır (diğer sunucuları etkilemez).', `{}`, 'VIEW_CHANNELS'),
            epCard(['POST'], '/api/bot/v2/guilds/{guild_id}/voice/moderate | /move | /disconnect', 'Üyeyi sunucuda susturur/sağırlaştırır, başka sesli kanala taşır veya sesten bağlantısını keser.', `{"username":"hedef","target_channel_id":14}`, 'MUTE/DEAFEN/MOVE/DISCONNECT'),
            epCard(['GET', 'DELETE'], '/api/bot/v2/guilds/{guild_id}/emojis[/{id}] | /audit-logs', 'Sunucunun özel emojilerini listeler/siler veya son denetim kaydı olaylarını getirir.', null, null),
            epCard(['POST'], '/api/bot/v2/guilds/{guild_id}/upload', '<code>multipart/form-data</code> (field: <code>file</code>) ile dosya yükleyip <code>/uploads/...</code> URL\'si alır.', null, 'ATTACH_FILES')
        ].filter(Boolean).join('');

        root.innerHTML = `
            <div class="docs-shell">
                <aside class="docs-toc">
                    <div class="docs-toc-head">ZAYNORA BOT API v2</div>
                    <a class="dev-btn dev-btn-primary small" style="width:100%;justify-content:center;margin-bottom:8px;text-decoration:none;" href="${esc(sdkUrl)}" download="zaynora.js">
                        <span class="ms-icon">download</span><span>zaynora.js SDK İndir</span>
                    </a>
                    <button type="button" class="dev-btn dev-btn-ghost small" style="width:100%;justify-content:center;margin-bottom:10px;" onclick="DevDocs.downloadPDF()">
                        <span class="ms-icon">picture_as_pdf</span><span>PDF Olarak İndir</span>
                    </button>
                    <input type="search" id="docsSearchInp" class="dev-field" style="width:100%;padding:8px 10px;border-radius:10px;border:1px solid var(--dev-border);background:var(--dev-bg);color:var(--dev-text);font-size:12.5px;margin-bottom:8px;" placeholder="Uç nokta ara..." value="${esc(docSearch)}" oninput="DevDocs.setSearch(this.value)">
                    <a class="docs-toc-link" href="#doc-sdk"><span class="ms-icon">rocket_launch</span> Hızlı Başlangıç &amp; SDK</a>
                    <a class="docs-toc-link" href="#doc-slash"><span class="ms-icon">terminal</span> Slash Komutları (Global/Sunucu)</a>
                    <a class="docs-toc-link" href="#doc-interactions"><span class="ms-icon">touch_app</span> Buton, Select, Modal &amp; Gizli Yanıt</a>
                    <a class="docs-toc-link" href="#doc-voice"><span class="ms-icon">graphic_eq</span> Sesli Kanal &amp; Müzik Botu</a>
                    <a class="docs-toc-link" href="#doc-gateway"><span class="ms-icon">sensors</span> WebSocket Gateway v2</a>
                    <a class="docs-toc-link" href="#doc-perms"><span class="ms-icon">calculate</span> İzin Bitmask Hesaplayıcı</a>
                    <a class="docs-toc-link" href="#doc-rest"><span class="ms-icon">api</span> REST API v2 Referansı</a>
                </aside>

                <div class="docs-content" id="docsPrintableArea">
                    <section id="doc-sdk" class="doc-section">
                        <div class="doc-kicker">ZAYNORA BOT PLATFORMU v2 · DISCORD.JS MİMARİSİ</div>
                        <h1>ZAYNORA Bot Geliştirici Dokümantasyonu</h1>
                        <p class="doc-lead">ZAYNORA botları tıpkı Discord'daki gibi kendi bilgisayarınızda veya VDS sunucunuzda çalışır, <strong>WebSocket Gateway v2</strong>'ye dışarıdan bağlanır ve <strong>REST API v2</strong> ile haberleşir. Resmi tek dosyalık <strong><code>zaynora.js</code> SDK</strong> sayesinde <code>Client</code>, <code>SlashCommandBuilder</code>, <code>EmbedBuilder</code>, <code>ActionRowBuilder</code>, <code>ButtonBuilder</code>, <code>StringSelectMenuBuilder</code> ve <code>client.voice</code> ile dakikalar içinde her türlü botu (müzik, moderasyon, ekonomi, kayıt) yazabilirsiniz.</p>

                        <div class="doc-info-grid">
                            <div class="doc-info-box"><span>REST API v2 Tabanı</span><code>${esc(apiBase)}</code></div>
                            <div class="doc-info-box"><span>WebSocket Gateway v2</span><code>${esc(gwUrl)}</code></div>
                            <div class="doc-info-box"><span>Tek Komutla Kur / Güncelle</span><code>npm install ${esc(npmUrl)}</code></div>
                        </div>

                        <div class="doc-callout">
                            <span class="ms-icon">auto_awesome</span>
                            <div><strong>Güncel SDK + Markdown &amp; Embed İçi Butonlar (v2.4):</strong> Botunuzun SDK'sını istediğiniz zaman <code>npm install ${esc(npmUrl)}</code> komutuyla saniyeler içinde güncelleyebilirsiniz. Embed'lerde <code>\`kod\`</code>, <code>**kalın**</code>, <code>[Tıklanabilir Link](https://...)</code> ve <code>embed.addButtons(...)</code> (embed içi buton + URL link butonu) tam desteklenir.</div>
                        </div>

                        <h2 style="margin-top:20px;">Hızlı Başlangıç Kod Şablonları</h2>
                        <div class="dev-nav-tabs" style="display:inline-flex;margin-bottom:8px;">
                            <button type="button" class="dev-nav-tab ${activeLang === 'sdk' ? 'active' : ''}" onclick="DevDocs.setLang('sdk')">zaynora.js (Önerilen)</button>
                            <button type="button" class="dev-nav-tab ${activeLang === 'python' ? 'active' : ''}" onclick="DevDocs.setLang('python')">Python</button>
                            <button type="button" class="dev-nav-tab ${activeLang === 'go' ? 'active' : ''}" onclick="DevDocs.setLang('go')">Go</button>
                            <button type="button" class="dev-nav-tab ${activeLang === 'curl' ? 'active' : ''}" onclick="DevDocs.setLang('curl')">cURL</button>
                        </div>
                        ${codeBlock('docExampleSnippet', examples[activeLang] || examples.sdk)}
                    </section>

                    <section id="doc-slash" class="doc-section">
                        <h2>Slash Komutları (Global &amp; Sunucuya Özel)</h2>
                        <p>Discord'da olduğu gibi botlar hem <strong>Global</strong> (ekli olduğu tüm sunucularda geçerli) hem de <strong>Sunucuya Özel (Guild-Scoped)</strong> slash komutları kaydedebilir. <code>PUT</code> isteği komut listenizi atomik olarak senkronize eder — kaldırdığınız eski komutlar otomatik silinir ve kullanıcılara anında yansır.</p>
                        <div class="doc-table-wrap">
                            <table class="doc-table">
                                <thead><tr><th>Parametre Tipi</th><th>Kullanıcı Arayüzü</th><th>SDK Metodu &amp; Okuma</th></tr></thead>
                                <tbody>
                                    <tr><td><code>string</code></td><td>Metin kutusu (<code>choices</code> varsa özel açılır liste)</td><td><code>.addStringOption()</code> → <code>i.options.getString('ad')</code></td></tr>
                                    <tr><td><code>number</code> / <code>integer</code></td><td>Sayısal giriş (ondalık veya tam sayı)</td><td><code>.addNumberOption()</code> / <code>.addIntegerOption()</code></td></tr>
                                    <tr><td><code>boolean</code></td><td>Evet / Hayır seçicisi</td><td><code>.addBooleanOption()</code> → <code>i.options.getBoolean('aktif')</code></td></tr>
                                    <tr><td><code>user</code></td><td>Sunucu üye seçicisi (takma adla)</td><td><code>.addUserOption()</code> → <code>i.options.getUser('hedef')</code></td></tr>
                                    <tr><td><code>channel</code></td><td>Sunucu metin/ses kanal seçicisi (ID döner)</td><td><code>.addChannelOption()</code> → <code>i.options.getChannel('kanal')</code></td></tr>
                                    <tr><td><code>role</code></td><td>Sunucu rol seçicisi (Rol ID döner)</td><td><code>.addRoleOption()</code> → <code>i.options.getRole('rol')</code></td></tr>
                                    <tr><td><code>url</code> / <code>file</code></td><td>Link doğrulama veya dosya yükleme</td><td><code>.addUrlOption()</code> / <code>.addFileOption()</code></td></tr>
                                </tbody>
                            </table>
                        </div>
                    </section>

                    <section id="doc-interactions" class="doc-section">
                        <h2>Butonlar, Select Menü, Modal &amp; Gizli (Ephemeral) Yanıt</h2>
                        <p>Bir kullanıcı slash komutu çalıştırdığında, butona tıkladığında, açılır menüden seçim yaptığında veya modal gönderdiğinde botunuza <code>INTERACTION_CREATE</code> olayı gelir. Yanıt vermek için <code>POST /api/bot/v2/interactions/{id}/reply</code> (SDK'da <code>interaction.reply(...)</code>) kullanılır:</p>
                        <div class="doc-table-wrap">
                            <table class="doc-table">
                                <thead><tr><th>Yanıt Modu</th><th>SDK Çağrısı</th><th>Açıklama</th></tr></thead>
                                <tbody>
                                    <tr><td>Normal Mesaj</td><td><code>interaction.reply({ content, embeds, components })</code></td><td>Kanala herkesin göreceği mesaj gönderir.</td></tr>
                                    <tr><td><strong>Gizli (Ephemeral)</strong></td><td><code>interaction.reply({ content: '...', ephemeral: true })</code></td><td>Yalnızca komutu kullanan / tıklayan kişiye görünür, veritabanına yazılmaz.</td></tr>
                                    <tr><td><strong>Yerinde Güncelleme</strong></td><td><code>interaction.update({ content, embeds, components })</code></td><td>Tıklanan butonun veya select menünün bulunduğu mesajı anında düzenler (sayfalama, oylama vb.).</td></tr>
                                    <tr><td><strong>Dinamik Modal</strong></td><td><code>interaction.showModal(new ModalBuilder()...)</code></td><td>Kullanıcıya anlık form penceresi açar; gönderilince <code>MODAL_SUBMIT</code> olayı düşer.</td></tr>
                                </tbody>
                            </table>
                        </div>
                        <p style="margin-top:10px;font-size:13px;color:var(--dev-muted);"><strong>Discord.js Uyumluluğu:</strong> Backend hem düz ZAYNORA bileşen/embed formatını hem de Discord.js'nin <code>ActionRow</code> (<code>type: 1</code>) dizilerini, sayısal buton stillerini (1-4) ve sayısal renk kodlarını (<code>0x5865F2</code>) otomatik tanır.</p>
                    </section>

                    <section id="doc-voice" class="doc-section">
                        <h2>Sesli Kanal &amp; Çoklu Sunucu Müzik Botu Altyapısı</h2>
                        <p>Her bot aynı anda <strong>sınırsız sayıda sunucunun sesli kanalında bağımsız olarak</strong> bulunabilir ve farklı ses akışları yayınlayabilir. Botlar kendi makinelerindeki <code>yt-dlp</code>, <code>ffmpeg</code>, radyo URL'si veya TTS motorundan ses verisini <code>POST /guilds/{id}/voice/stream</code> ucuna aktarır; ZAYNORA bunu sıfır gecikmeyle odadaki tüm dinleyicilere dağıtır.</p>
                        ${codeBlock('docVoiceSnippet', voiceSnippet)}
                    </section>

                    <section id="doc-gateway" class="doc-section">
                        <h2>WebSocket Gateway v2 Protokolü &amp; Olaylar</h2>
                        <div class="doc-table-wrap">
                            <table class="doc-table">
                                <thead><tr><th>Opcode</th><th>Yön</th><th>Payload</th><th>Açıklama</th></tr></thead>
                                <tbody>
                                    <tr><td><code>10</code> (HELLO)</td><td>Sunucu → Bot</td><td><code>{"op":10,"d":{"heartbeat_interval":25000}}</code></td><td>Bağlantı açıldığında gönderilir.</td></tr>
                                    <tr><td><code>2</code> (IDENTIFY)</td><td>Bot → Sunucu</td><td><code>{"op":2,"d":{"token":"SNR.BOT-...","presence":{...}}}</code></td><td>Kimlik doğrulama ve opsiyonel başlangıç durumu.</td></tr>
                                    <tr><td><code>1</code> / <code>11</code></td><td>Çift Yönlü</td><td><code>{"op":1}</code> ↔ <code>{"op":11,"d":{"ts":...}}</code></td><td>25 sn'de bir Heartbeat &amp; ping ölçümü (ACK).</td></tr>
                                    <tr><td><code>3</code> (PRESENCE)</td><td>Bot → Sunucu</td><td><code>{"op":3,"d":{"status":"online","activity_type":"playing","activity":"..."}}</code></td><td>Durum ve etkinlik (<code>playing</code>, <code>listening</code>, <code>watching</code>, <code>streaming</code>, <code>custom</code>, <code>none</code>).</td></tr>
                                    <tr><td><code>8</code> (GUILDS)</td><td>Bot → Sunucu</td><td><code>{"op":8}</code></td><td>Güncel sunucu &amp; kanal listesini (<code>GUILDS_SYNC</code>) ister.</td></tr>
                                    <tr><td><code>0</code> (DISPATCH)</td><td>Sunucu → Bot</td><td><code>{"op":0,"t":"EVENT_NAME","d":{...}}</code></td><td>Canlı platform olayları (aşağıda listelenmiştir).</td></tr>
                                </tbody>
                            </table>
                        </div>
                        <p style="margin-top:12px;"><strong>Gateway Olayları (<code>t</code>):</strong> <code>READY</code>, <code>MESSAGE_CREATE</code>, <code>MESSAGE_UPDATE</code>, <code>MESSAGE_DELETE</code>, <code>INTERACTION_CREATE</code>, <code>VOICE_STATE_UPDATE</code>, <code>MEMBER_JOIN</code>, <code>MEMBER_LEAVE</code>, <code>MEMBER_UPDATE</code>, <code>CHANNEL_CREATE</code>, <code>CHANNEL_UPDATE</code>, <code>CHANNEL_DELETE</code>.</p>
                    </section>

                    <section id="doc-perms" class="doc-section">
                        <h2>İnteraktif İzin Bitmask Hesaplayıcı</h2>
                        <div class="doc-perm-result">
                            <div>
                                <span style="font-size:12px;color:var(--dev-muted);display:block;">HESAPLANAN BITMASK DEĞERİ</span>
                                <strong class="mono" style="font-size:26px;color:var(--dev-primary);">${calcPerms}</strong>
                            </div>
                            <div style="font-size:12px;color:var(--dev-muted);max-width:540px;">${selectedPermKeys.length ? selectedPermKeys.map((k) => `<code>${k}</code>`).join(' | ') : 'Hiçbir izin seçili değil (0)'}</div>
                        </div>
                        <div class="dev-perm-grid" style="margin-top:12px;">
                            ${PERM_ROWS.map((p) => {
            const on = (calcPerms & p.bit) !== 0;
            return `
                                    <div class="dev-switch-row" style="margin-bottom:0;" onclick="DevDocs.toggleCalcPerm(${p.bit})">
                                        <div><strong>${p.key} (${p.bit})</strong><small>${p.desc}</small></div>
                                        <div class="dev-switch ${on ? 'is-on' : ''}"><span class="dev-switch-thumb"></span></div>
                                    </div>`;
        }).join('')}
                        </div>
                    </section>

                    <section id="doc-rest" class="doc-section">
                        <h2>REST API v2 Tam Referansı</h2>
                        <p>Tüm isteklerde <code>Authorization: Bot &lt;TOKEN&gt;</code> başlığı zorunludur. (<code>/api/bot/v1/...</code> ve <code>/communities/{id}/...</code> yolları geriye dönük tam uyumluluk için desteklenmeye devam eder.)</p>
                        ${restCards || '<p style="color:var(--dev-muted);">Aramanızla eşleşen uç nokta bulunamadı.</p>'}
                    </section>
                </div>
            </div>`;
    }

    async function copyAIReference() {
        try {
            const res = await fetch('/api/docs/llms.txt', { cache: 'no-store' });
            const txt = await res.text();
            await navigator.clipboard.writeText(txt);
            window.DevPortal?.toast?.('Tüm AI API Referansı (llms.txt) panoya kopyalandı! ChatGPT/Claude/Cursor\'a yapıştırabilirsiniz.');
        } catch (_) {
            window.open('/api/docs/llms.txt', '_blank');
        }
    }

    function downloadPDF() {
        const area = document.getElementById('docsPrintableArea');
        if (!area) return;
        const win = window.open('', '_blank', 'width=980,height=780');
        if (!win) { window.print(); return; }
        win.document.write(`<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8"><title>ZAYNORA Bot API v2 Dokümantasyonu</title>
            <style>
                body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111827;background:#fff;padding:28px 36px;line-height:1.55;font-size:13px;}
                h1{font-size:24px;margin:0 0 10px;color:#1e293b;} h2{font-size:17px;margin:22px 0 8px;border-bottom:1px solid #e2e8f0;padding-bottom:4px;color:#0f172a;}
                code{background:#f1f5f9;padding:1px 5px;border-radius:4px;font-family:Consolas,monospace;font-size:12px;}
                pre{background:#0f172a;color:#e2e8f0;padding:12px;border-radius:8px;overflow-x:auto;font-size:11.5px;white-space:pre-wrap;word-break:break-word;}
                table{width:100%;border-collapse:collapse;margin:10px 0;} th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;font-size:12px;} th{background:#f8fafc;}
                .doc-ep-card{border:1px solid #cbd5e1;border-radius:8px;padding:10px 12px;margin-bottom:8px;page-break-inside:avoid;}
                .doc-method{display:inline-block;padding:2px 6px;border-radius:4px;font-weight:700;font-size:11px;margin-right:4px;background:#e0e7ff;color:#3730a3;}
                .doc-copy-btn,.dev-nav-tabs,.ms-icon,.dev-switch{display:none!important;}
                .doc-info-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0;}
                .doc-info-box{border:1px solid #cbd5e1;border-radius:6px;padding:8px;}
                .doc-callout{border:1px solid #cbd5e1;background:#f8fafc;border-radius:8px;padding:10px;margin:10px 0;}
            </style></head><body>${area.innerHTML}</body></html>`);
        win.document.close();
        setTimeout(() => { win.focus(); win.print(); }, 300);
    }

    return {
        render,
        copyAIReference,
        downloadPDF,
        setLang: (lang) => { activeLang = lang; render(document.getElementById('devRoot')); },
        setSearch: (q) => {
            docSearch = q || '';
            render(document.getElementById('devRoot'));
            const inp = document.getElementById('docsSearchInp');
            if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
        },
        toggleCalcPerm: (bit) => { calcPerms ^= bit; render(document.getElementById('devRoot')); },
        copyCode: (id) => {
            const el = document.getElementById(id);
            if (!el) return;
            navigator.clipboard?.writeText(el.innerText).then(() => window.DevPortal?.toast?.('Kod panoya kopyalandı.'));
        }
    };
})();
