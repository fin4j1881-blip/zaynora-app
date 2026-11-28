# Zaynora

**Birlikte dinle, konuş ve topluluğunu kur.**

Zaynora; arkadaşlarınla aynı parçayı aynı saniyede dinleyebildiğin, dinleme odaları açıp sırayı birlikte oylayabildiğin, topluluklar kurup sohbet edebildiğin ve profilini animasyonlu efektlerle süsleyebildiğin açık kaynak bir sosyal müzik platformudur.

## Öne çıkanlar

### 🎧 Birlikte dinleme
- **Canlı dinleme:** Bir arkadaşının çaldığı parçaya tek tıkla bağlan, aynı saniyeden birlikte dinle.
- **Parti linki:** `/parti/<kullanıcı>` linkini paylaş; açan herkes doğrudan senin çaldığın yere katılır. Hesabı olmayanlar kayıt olur olmaz partiye girer.
- **Dinleme odaları:** Oda aç, YouTube veya MP4/WebM yayınla, odadakilerle sohbet et ve canlı tepki gönder.
- **Sıra oylaması:** Odadaki herkes sıradaki parçalara oy verir; en çok oy alan parça sıradaki olur.

### 💬 Topluluk
- Sunucular, kanallar, roller ve izinler, emoji ve çıkartmalar, yanıt/düzenleme, tepkiler
- Arkadaşlık, özel mesajlar ve sesli aramalar (yerleşik STUN/TURN)
- Bot API'si, Node.js SDK'sı ve OAuth2

### ✨ Profil ve kozmetik
- **Müzik vitrini:** Profilinde son 30 günün en çok dinlediğin 5 parçası ve haftalık istatistiklerin (dinleme, farklı parça, aktif gün, haftanın sanatçısı). Aktivite paylaşımını kapatırsan gizli kalır.
- **Profil efektleri:** 3 WebGL paketi (Karanlık Samuray, Gölge Ejderi, Kutsal Melek) ve 16 Zaynora Katalog paketi. Her paket bir avatar süsü, bir kart efekti ve bir isim plakası içerir.
- **Günlük efekt sandığı:** Günde bir kez sandığı aç; rastgele bir efekti 24 saat ücretsiz kullan. Süre dolunca önceki seçimin geri gelir.
- **Zaynora Premium:** Ücretsiz kozmetik hakları, sunucu takviyeleri ve özel profil seçenekleri.

## Hızlı başlangıç (Docker Compose)

```bash
cp .env.example .env   # zorunlu üç parolayı doldur
docker compose up -d --build
```

<http://localhost:8090> adresini aç. MariaDB verileri ve yüklenen dosyalar adlandırılmış volume'larda tutulur; `docker compose down -v` hepsini siler.

Linux sunucuda TURN portlarına dışarıdan erişilebilmesi için API'yi host ağında çalıştır (`ZAYNORA_PUBLIC_IP` değerini ayarla, güvenlik duvarında UDP'yi aç):

```bash
docker compose -f docker-compose.yml -f docker-compose.host.yml up -d --build
```

`yt-dlp` imaj derlenirken kurulur; güncellemek için `docker compose build --no-cache app`.

## Geliştirme

```bash
cd apps/api
go run .
```

| Değişken | Açıklama |
|---|---|
| `ZAYNORA_DSN` | MySQL/MariaDB bağlantı dizesi |
| `ZAYNORA_WEB_DIR` | `apps/web` yolu (varsayılan: otomatik bulunur) |
| `ZAYNORA_UPLOADS_DIR` | Yükleme klasörü (varsayılan: `apps/api/uploads`) |
| `ZAYNORA_PUBLIC_IP` | Yerleşik STUN/TURN sunucusunun dış IP adresi |

### Proje yapısı

```text
zaynora-app/
├── apps/
│   ├── api/                        # Go API
│   │   ├── main.go
│   │   └── internal/
│   │       ├── server/             # HTTP rotaları, özellik handler'ları, SSE, bot gateway, TURN
│   │       ├── database/           # Bağlantı havuzu, şema migration'ları, demo verisi
│   │       ├── model/              # Ortak tipler
│   │       ├── media/              # YouTube ve Klipy istemcileri
│   │       ├── uploads/            # Dosya doğrulama ve görsel boyutlandırma
│   │       ├── credentials/        # Parola hash'leme
│   │       ├── httpx/              # Sıkıştırma middleware'i
│   │       └── textutil/           # Metin yardımcıları
│   └── web/                        # Statik web istemcisi (HTML, CSS, JS, görseller, SDK)
└── docker-compose.yml
```

- Yeni HTTP rotalarını `apps/api/internal/server/routes.go` dosyasına ekle, handler'ı ilgili özellik dosyasına koy.
- Şema güncellemeleri `apps/api/internal/database/schema.go` içindeki `Migrate` ile sırayla, açılışta otomatik çalışır.
- Efekt kataloğu `apps/web/js/cosmetic-catalog.js`, efekt motoru `apps/web/js/webgl-profil-efekti.js`, mağaza kayıtları `apps/api/internal/model/store.go` içindedir.

## Kendi sunucunda yayınlarken

- `.env.example` dosyasını `.env` olarak kopyala ve güçlü parolalar belirle. `.env` dosyasını asla commit'leme.
- Boş bir veritabanında demo hesaplar (`deniz`, `melis`, `kaan`, `selin`, `emir`) `123456` parolasıyla oluşturulur. Sunucuyu herkese açmadan önce bunları sil ya da parolalarını değiştir.
- `zaynora.example.com` yer tutucu bir alan adıdır. Kendi alan adınla değiştir (TURN realm, SDK adresi, yasal sayfa).

## Sahiplik

Zaynora, [fin4j1881-blip](https://github.com/fin4j1881-blip) tarafından geliştirilir ve yönetilir. İlk kod tabanı, sahibinin izniyle Project Sonora'dan devralınmıştır.

## Lisans

- **Kod:** [MIT](LICENSE) © 2026 fin4j1881-blip. Dilediğin gibi kullanabilir, değiştirebilir ve dağıtabilirsin.
- **Görseller:** Efekt görselleri, katalog paketleri, logo, banner ve uygulama simgeleri MIT kapsamında **değildir**; tüm hakları saklıdır. Ayrıntılar ve dosya listesi için [LICENSE-ASSETS.md](LICENSE-ASSETS.md). Kodu kendi projende kullanıyorsan bu görsellerin yerine kendi görsellerini koymalısın.
