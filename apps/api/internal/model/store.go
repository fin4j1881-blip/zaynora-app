package model

type StoreItem struct {
	ID            string   `json:"id"`
	Category      string   `json:"category"` // "premium" | "avatar" | "card" | "nameplate" | "boost"
	Name          string   `json:"name"`
	Subtitle      string   `json:"subtitle"`
	Description   string   `json:"description"`
	PriceTL       float64  `json:"price_tl"`
	IsActive      bool     `json:"is_active"`
	SortOrder     int      `json:"sort_order"`
	PreviewColors []string `json:"preview_colors,omitempty"`
	DurationDays  int      `json:"duration_days,omitempty"`
	PriceCredits  int      `json:"price_credits,omitempty"`
}

type BillingOrder struct {
	ID        int     `json:"id"`
	OrderCode string  `json:"order_code"`
	Username  string  `json:"username"`
	ItemType  string  `json:"item_type"`
	ItemID    string  `json:"item_id"`
	ItemName  string  `json:"item_name"`
	AmountTL  float64 `json:"amount_tl"`
	Provider  string  `json:"provider"`
	Status    string  `json:"status"`
	CreatedAt string  `json:"created_at"`
}

// EffectItem represents an Avatar Decoration ("avatar"), Card Effect ("card"), or Nameplate ("nameplate").
type EffectItem struct {
	ID            string   `json:"id"`
	Category      string   `json:"category"` // "avatar" | "card" | "nameplate"
	Name          string   `json:"name"`
	Subtitle      string   `json:"subtitle"`
	Description   string   `json:"description"`
	Price         int      `json:"price"`
	PriceTL       float64  `json:"price_tl"`
	Tier          string   `json:"tier"`
	PreviewColors []string `json:"preview_colors"`
}

var EffectCatalog = []EffectItem{
	{ID: "studio_headphones", Category: "avatar", Name: "Stüdyo Kulaklığı", Subtitle: "Avatar Çerçevesi", Description: "Profil fotoğrafının tam üzerine oturan stüdyo kulaklığı ve kulaklıktan yayılan hafif ses dalgaları.", Price: 29, PriceTL: 29.99, Tier: "Avatar Süsü", PreviewColors: []string{"#7C9BFF", "#82C9B4"}},
	{ID: "golden_crown", Category: "avatar", Name: "Altın Taç", Subtitle: "Avatar Üstü Taç", Description: "Avatar fotoğrafının tam tepesinde parlayan altın taç ve ince yıldız ışıltıları.", Price: 44, PriceTL: 44.99, Tier: "Avatar Süsü", PreviewColors: []string{"#FBBF24", "#FEF08A"}},
	{ID: "vinyl_aura", Category: "avatar", Name: "Renk Dalgası", Subtitle: "Holografik Plazma", Description: "Avatarını çevreleyen akışkan holografik gökkuşağı plazma halkası ve yıldız parıltıları.", Price: 29, PriceTL: 29.99, Tier: "Avatar Süsü", PreviewColors: []string{"#8B5CF6", "#22D3EE"}},
	{ID: "orbit_halo", Category: "avatar", Name: "Vaha & Peri Işıkları", Subtitle: "Botanik Işıklar", Description: "Profil fotoğrafını saran zarif sarmaşık yaprakları ve sıcak parlayan peri ışıkları.", Price: 34, PriceTL: 34.99, Tier: "Avatar Süsü", PreviewColors: []string{"#34D399", "#FDE047"}},
	{ID: "cat_ears_neon", Category: "avatar", Name: "Neon Kedi Kulakları", Subtitle: "Neon Avatar Kulakları", Description: "Profil fotoğrafının tepesine oturan neon pembe ve camgöbeği kedi kulakları.", Price: 34, PriceTL: 34.99, Tier: "Avatar Süsü", PreviewColors: []string{"#F472B6", "#22D3EE"}},
	{ID: "flame_ring", Category: "avatar", Name: "Alev Çemberi", Subtitle: "Korlu Ateş Halkası", Description: "Avatarını çevreleyen dönen kor halkası ve yükselen sıcak kıvılcımlar.", Price: 39, PriceTL: 39.99, Tier: "Avatar Süsü", PreviewColors: []string{"#F97316", "#EF4444"}},
	{ID: "angel_halo", Category: "avatar", Name: "Işık Halesi", Subtitle: "Süzülen Altın Hale", Description: "Profil fotoğrafının üstünde zarifçe süzülen parlak altın hale ve ince ışıltılar.", Price: 34, PriceTL: 34.99, Tier: "Avatar Süsü", PreviewColors: []string{"#FEF08A", "#FDE047"}},
	{ID: "cyber_visor", Category: "avatar", Name: "Siber Vizör", Subtitle: "Neon Holo Çerçeve", Description: "Profilini çevreleyen fütüristik neon camgöbeği tarama halkası ve hologram izi.", Price: 39, PriceTL: 39.99, Tier: "Avatar Süsü", PreviewColors: []string{"#06B6D4", "#3B82F6"}},
	{ID: "sakura_bloom", Category: "avatar", Name: "Kiraz Çelengi", Subtitle: "Çiçek Çerçevesi", Description: "Avatarının etrafında açan pembe kiraz çiçekleri ve süzülen yapraklar.", Price: 34, PriceTL: 34.99, Tier: "Avatar Süsü", PreviewColors: []string{"#F472B6", "#FBCFE8"}},
	{ID: "void_eclipse", Category: "avatar", Name: "Ay Tutulması", Subtitle: "Kozmik Taç", Description: "Karanlık uzay halkası üzerinde parlayan mor-altın güneş tutulması koronasını taşır.", Price: 44, PriceTL: 44.99, Tier: "Avatar Süsü", PreviewColors: []string{"#A855F7", "#FDE047"}},
	{ID: "solar_eclipse", Category: "card", Name: "Güneş Tutulması", Subtitle: "Kart Efekti", Description: "Profilin tepesinde parlayan hacimsel altın güneş tutulması koronası, yumuşak ışık huzmeleri ve sıcak yıldız tozu.", Price: 59, PriceTL: 59.99, Tier: "Kart Efekti", PreviewColors: []string{"#F59E0B", "#FEF08A"}},
	{ID: "moonlit_ravens", Category: "card", Name: "Dolunay & Kuzgunlar", Subtitle: "Kart Efekti", Description: "Kraterli gümüş dolunay, hacimsel gece sisi ve karttan süzülen karanlık kuzgun sürüsü.", Price: 59, PriceTL: 59.99, Tier: "Kart Efekti", PreviewColors: []string{"#94A3B8", "#38BDF8"}},
	{ID: "obsidian_gothic", Category: "card", Name: "Gotik Dantel", Subtitle: "Kart Efekti", Description: "Kartı dört yandan saran işlemeli siyah-gümüş gotik dantel çerçeve, inci parıltıları ve karanlık sis.", Price: 59, PriceTL: 59.99, Tier: "Kart Efekti", PreviewColors: []string{"#E2E8F0", "#1E293B"}},
	{ID: "astral_singularity", Category: "card", Name: "Kara Delik", Subtitle: "Kart Efekti", Description: "Kütleçekimsel ışık bükülmesi, parlayan akresyon diski ve yörüngede dönen kozmik yıldız ışığı.", Price: 64, PriceTL: 64.99, Tier: "Kart Efekti", PreviewColors: []string{"#7C3AED", "#F97316"}},
	{ID: "rain_noir", Category: "card", Name: "Gece Yağmuru", Subtitle: "Kart Efekti", Description: "Sinematik gece camında süzülen gerçekçi yağmur çizgileri, yumuşak şehir bokeh ışıkları ve serin pus.", Price: 54, PriceTL: 54.99, Tier: "Kart Efekti", PreviewColors: []string{"#60A5FA", "#1E3A8A"}},
	{ID: "crimson_velvet", Category: "card", Name: "Kızıl Kadife & Kor", Subtitle: "Kart Efekti", Description: "Kart kenarlarından zarifçe yükselen kadife duman, sıcak yakut parıltısı ve yavaşça süzülen kor taneleri.", Price: 59, PriceTL: 59.99, Tier: "Kart Efekti", PreviewColors: []string{"#E11D48", "#FB7185"}},
	{ID: "sakura_moonlight", Category: "card", Name: "Mehtap Kirazı", Subtitle: "Kart Efekti", Description: "Üst köşeden sarkan mürekkep dokulu kiraz dalı, gümüş ay ışığı ve yumuşakça uçuşan kiraz yaprakları.", Price: 59, PriceTL: 59.99, Tier: "Kart Efekti", PreviewColors: []string{"#F472B6", "#FDF2F8"}},
	{ID: "celestial_halo", Category: "card", Name: "Yıldız Yağmuru", Subtitle: "Kart Efekti", Description: "Derin gece gökyüzünde ince çizgilerle kayan meteorlar, safir-altın parıltılar ve zarif yıldız çerçevesi.", Price: 64, PriceTL: 64.99, Tier: "Kart Efekti", PreviewColors: []string{"#818CF8", "#FDE68A"}},
	{ID: "tr_flag_plate", Category: "nameplate", Name: "Ay Yıldız Plakası", Subtitle: "İsim Plakası", Description: "Al kırmızı zemin üzerinde parlayan ay yıldız ve hafif ipek dalgalanması.", Price: 34, PriceTL: 34.99, Tier: "İsim Plakası", PreviewColors: []string{"#E30A17", "#FFFFFF"}},
	{ID: "midnight_aurora", Category: "nameplate", Name: "Gece Kutup Plakası", Subtitle: "İsim Plakası", Description: "Üye ve mesaj satırlarında süzülen zümrüt ve mor kutup ışığı plakası.", Price: 29, PriceTL: 29.99, Tier: "İsim Plakası", PreviewColors: []string{"#10B981", "#7C3AED"}},
	{ID: "crimson_sakura", Category: "nameplate", Name: "Kiraz İpeği Plakası", Subtitle: "İsim Plakası", Description: "Pembe ve yakut tonlarında zarif kiraz çiçeği geçişli isim plakası.", Price: 29, PriceTL: 29.99, Tier: "İsim Plakası", PreviewColors: []string{"#EC4899", "#F43F5E"}},
	{ID: "cyber_gold", Category: "nameplate", Name: "Kraliyet Altın Plakası", Subtitle: "İsim Plakası", Description: "Sıcak altın ve kehribar parıltısıyla öne çıkan prestijli isim plakası.", Price: 39, PriceTL: 39.99, Tier: "İsim Plakası", PreviewColors: []string{"#F59E0B", "#FDE047"}},

	// WebGL Profil Efekti Paketleri + ZAYNORA Katalog (avatar süsü, kart efekti, isim plakası)
	{ID: "dark_samurai_avatar", Category: "avatar", Name: "Karanlık Samuray Miğferi", Subtitle: "Samuray Avatar Çerçevesi", Description: "Kabuto miğferi, çapraz katanalar, sakura çiçekleri ve samuray zırhlı avatar dekorasyonu.", Price: 50, PriceTL: 49.99, Tier: "Avatar Süsü", PreviewColors: []string{"#DC2626", "#F59E0B"}},
	{ID: "dark_samurai", Category: "card", Name: "Karanlık Samuray", Subtitle: "WebGL Kart Efekti", Description: "Kırmızı katana parlamaları, süzülen sakura yaprakları, koyu kırmızı duman ve altın kıvılcımlar.", Price: 70, PriceTL: 69.99, Tier: "Kart Efekti", PreviewColors: []string{"#DC2626", "#F59E0B"}},
	{ID: "dark_samurai_plate", Category: "nameplate", Name: "Karanlık Samuray Plakası", Subtitle: "Animasyonlu İsim Plakası", Description: "Sol tarafı okunaklı, sağda kızıl katana parlaması ve süzülen sakura yapraklı isim plakası.", Price: 45, PriceTL: 44.99, Tier: "İsim Plakası", PreviewColors: []string{"#DC2626", "#F9A8D4"}},
	{ID: "shadow_dragon_avatar", Category: "avatar", Name: "Gölge Ejderi Tacı", Subtitle: "Ejderha Avatar Çerçevesi", Description: "Mor gölge ejderhası ve kanat uçlarıyla sarılı parlak mor avatar halkası.", Price: 50, PriceTL: 49.99, Tier: "Avatar Süsü", PreviewColors: []string{"#7C3AED", "#C084FC"}},
	{ID: "shadow_dragon", Category: "card", Name: "Gölge Ejderi", Subtitle: "WebGL Kart Efekti", Description: "Kartı saran mor gölge ejderhası, mor alev patlaması ve yıldızlı gece sisi.", Price: 70, PriceTL: 69.99, Tier: "Kart Efekti", PreviewColors: []string{"#7C3AED", "#C084FC"}},
	{ID: "shadow_dragon_plate", Category: "nameplate", Name: "Gölge Ejderi Plakası", Subtitle: "Animasyonlu İsim Plakası", Description: "Sağda mor gölge ejderhası ve soluk mor sisli animasyonlu isim plakası.", Price: 45, PriceTL: 44.99, Tier: "İsim Plakası", PreviewColors: []string{"#7C3AED", "#C084FC"}},
	{ID: "celestial_angel_avatar", Category: "avatar", Name: "Kutsal Melek Kanatları", Subtitle: "Animasyonlu Melek Avatarı", Description: "Avatar etrafında açılan animasyonlu beyaz-altın kanatlar, altın hale ve süzülen tüyler.", Price: 50, PriceTL: 49.99, Tier: "Avatar Süsü", PreviewColors: []string{"#FDE047", "#FEF9C3"}},
	{ID: "celestial_angel", Category: "card", Name: "Kutsal Melek", Subtitle: "WebGL Kart Efekti", Description: "Parlayan altın hale, beyaz-altın melek kanatları ve süzülen kutsal tüyler.", Price: 70, PriceTL: 69.99, Tier: "Kart Efekti", PreviewColors: []string{"#FDE047", "#F59E0B"}},
	{ID: "celestial_angel_plate", Category: "nameplate", Name: "Kutsal Melek Plakası", Subtitle: "Animasyonlu İsim Plakası", Description: "Altın çerçeveli, beyaz-altın melek kanatlı ve kutsal hale parlamalı isim plakası.", Price: 45, PriceTL: 44.99, Tier: "İsim Plakası", PreviewColors: []string{"#FDE047", "#F59E0B"}},
	{ID: "sk_kabus_maskesi_avatar", Category: "avatar", Name: "Kâbus Maskesi Süsü", Subtitle: "Karabasan · Halftone", Description: "Siyah-beyaz korku mangası halftone dokusu: mürekkep saç perdesini aralayan eller ve çatlak maske.", Price: 45, PriceTL: 44.99, Tier: "Avatar Süsü", PreviewColors: []string{"#F8FAFC", "#CBD5E1"}},
	{ID: "sk_kabus_maskesi_card", Category: "card", Name: "Kâbus Maskesi Efekti", Subtitle: "Kinetik Kart & Çerçeve", Description: "Siyah-beyaz korku mangası halftone dokusu: mürekkep saç perdesini aralayan eller ve çatlak maske.", Price: 65, PriceTL: 64.99, Tier: "Kart Efekti", PreviewColors: []string{"#F8FAFC", "#CBD5E1"}},
	{ID: "sk_kabus_maskesi_plate", Category: "nameplate", Name: "Kâbus Maskesi Plakası", Subtitle: "Sol-Şeffaf İsim Plakası", Description: "Siyah-beyaz korku mangası halftone dokusu: mürekkep saç perdesini aralayan eller ve çatlak maske.", Price: 40, PriceTL: 39.99, Tier: "İsim Plakası", PreviewColors: []string{"#F8FAFC", "#CBD5E1"}},
	{ID: "sk_golge_elleri_avatar", Category: "avatar", Name: "Gölge Elleri Süsü", Subtitle: "Karabasan · Halftone", Description: "Karanlıktan buzlu cama bastıran soluk halftone elleri ve kıpırdayan parmak silüetleri.", Price: 45, PriceTL: 44.99, Tier: "Avatar Süsü", PreviewColors: []string{"#F1F5F9", "#94A3B8"}},
	{ID: "sk_golge_elleri_card", Category: "card", Name: "Gölge Elleri Efekti", Subtitle: "Kinetik Kart & Çerçeve", Description: "Karanlıktan buzlu cama bastıran soluk halftone elleri ve kıpırdayan parmak silüetleri.", Price: 65, PriceTL: 64.99, Tier: "Kart Efekti", PreviewColors: []string{"#F1F5F9", "#94A3B8"}},
	{ID: "sk_golge_elleri_plate", Category: "nameplate", Name: "Gölge Elleri Plakası", Subtitle: "Sol-Şeffaf İsim Plakası", Description: "Karanlıktan buzlu cama bastıran soluk halftone elleri ve kıpırdayan parmak silüetleri.", Price: 40, PriceTL: 39.99, Tier: "İsim Plakası", PreviewColors: []string{"#F1F5F9", "#94A3B8"}},
	{ID: "sk_kizil_kuzgunlar_avatar", Category: "avatar", Name: "Kızıl Kuzgunlar Süsü", Subtitle: "Gotik · Sis & Kuş", Description: "Hareketli kızıl sis içinden kanat çırparak süzülen kuzgun sürüsü ve dönerek düşen tüyler.", Price: 45, PriceTL: 44.99, Tier: "Avatar Süsü", PreviewColors: []string{"#B91C1C", "#EF4444"}},
	{ID: "sk_kizil_kuzgunlar_card", Category: "card", Name: "Kızıl Kuzgunlar Efekti", Subtitle: "Kinetik Kart & Çerçeve", Description: "Hareketli kızıl sis içinden kanat çırparak süzülen kuzgun sürüsü ve dönerek düşen tüyler.", Price: 65, PriceTL: 64.99, Tier: "Kart Efekti", PreviewColors: []string{"#B91C1C", "#EF4444"}},
	{ID: "sk_kizil_kuzgunlar_plate", Category: "nameplate", Name: "Kızıl Kuzgunlar Plakası", Subtitle: "Sol-Şeffaf İsim Plakası", Description: "Hareketli kızıl sis içinden kanat çırparak süzülen kuzgun sürüsü ve dönerek düşen tüyler.", Price: 40, PriceTL: 39.99, Tier: "İsim Plakası", PreviewColors: []string{"#B91C1C", "#EF4444"}},
	{ID: "sk_beyaz_kuzgunlar_avatar", Category: "avatar", Name: "Beyaz Kuzgunlar Süsü", Subtitle: "Gotik · Sis & Kuş", Description: "Gümüş-beyaz sis önünde süzülen soluk hayalet kuzgunlar ve dönen beyaz tüyler.", Price: 45, PriceTL: 44.99, Tier: "Avatar Süsü", PreviewColors: []string{"#E2E8F0", "#CBD5E1"}},
	{ID: "sk_beyaz_kuzgunlar_card", Category: "card", Name: "Beyaz Kuzgunlar Efekti", Subtitle: "Kinetik Kart & Çerçeve", Description: "Gümüş-beyaz sis önünde süzülen soluk hayalet kuzgunlar ve dönen beyaz tüyler.", Price: 65, PriceTL: 64.99, Tier: "Kart Efekti", PreviewColors: []string{"#E2E8F0", "#CBD5E1"}},
	{ID: "sk_beyaz_kuzgunlar_plate", Category: "nameplate", Name: "Beyaz Kuzgunlar Plakası", Subtitle: "Sol-Şeffaf İsim Plakası", Description: "Gümüş-beyaz sis önünde süzülen soluk hayalet kuzgunlar ve dönen beyaz tüyler.", Price: 40, PriceTL: 39.99, Tier: "İsim Plakası", PreviewColors: []string{"#E2E8F0", "#CBD5E1"}},
	{ID: "sk_phonk_glitch_avatar", Category: "avatar", Name: "Phonk Glitch Süsü", Subtitle: "Karanlık · Siber Krom", Description: "Keskin sıvı krom diken halkası, CRT tarama yırtıkları ve sol-şeffaf kızıl kesikli plaka.", Price: 45, PriceTL: 44.99, Tier: "Avatar Süsü", PreviewColors: []string{"#F8FAFC", "#EF4444"}},
	{ID: "sk_phonk_glitch_card", Category: "card", Name: "Phonk Glitch Efekti", Subtitle: "Kinetik Kart & Çerçeve", Description: "Keskin sıvı krom diken halkası, CRT tarama yırtıkları ve sol-şeffaf kızıl kesikli plaka.", Price: 65, PriceTL: 64.99, Tier: "Kart Efekti", PreviewColors: []string{"#F8FAFC", "#EF4444"}},
	{ID: "sk_phonk_glitch_plate", Category: "nameplate", Name: "Phonk Glitch Plakası", Subtitle: "Sol-Şeffaf İsim Plakası", Description: "Keskin sıvı krom diken halkası, CRT tarama yırtıkları ve sol-şeffaf kızıl kesikli plaka.", Price: 40, PriceTL: 39.99, Tier: "İsim Plakası", PreviewColors: []string{"#F8FAFC", "#EF4444"}},
	{ID: "sk_seytan_boynuzu_avatar", Category: "avatar", Name: "Şeytan Boynuzu Süsü", Subtitle: "Karanlık · Cel-Shaded", Description: "Giyilebilir kızıl boynuzlar, altta sallanan sivri kuyruk ve dans eden cel-shaded alev çerçevesi.", Price: 45, PriceTL: 44.99, Tier: "Avatar Süsü", PreviewColors: []string{"#EF4444", "#F97316"}},
	{ID: "sk_seytan_boynuzu_card", Category: "card", Name: "Şeytan Boynuzu Efekti", Subtitle: "Kinetik Kart & Çerçeve", Description: "Giyilebilir kızıl boynuzlar, altta sallanan sivri kuyruk ve dans eden cel-shaded alev çerçevesi.", Price: 65, PriceTL: 64.99, Tier: "Kart Efekti", PreviewColors: []string{"#EF4444", "#F97316"}},
	{ID: "sk_seytan_boynuzu_plate", Category: "nameplate", Name: "Şeytan Boynuzu Plakası", Subtitle: "Sol-Şeffaf İsim Plakası", Description: "Giyilebilir kızıl boynuzlar, altta sallanan sivri kuyruk ve dans eden cel-shaded alev çerçevesi.", Price: 40, PriceTL: 39.99, Tier: "İsim Plakası", PreviewColors: []string{"#EF4444", "#F97316"}},
	{ID: "sk_mochi_kedi_avatar", Category: "avatar", Name: "Mochi Kedi Süsü", Subtitle: "Sevimli · Kawaii", Description: "Kıpırdayan kedi kulakları, sallanan fiyonk, sol-şeffaf plakada el sallayan mochi kedi.", Price: 45, PriceTL: 44.99, Tier: "Avatar Süsü", PreviewColors: []string{"#F9A8D4", "#FDE68A"}},
	{ID: "sk_mochi_kedi_card", Category: "card", Name: "Mochi Kedi Efekti", Subtitle: "Kinetik Kart & Çerçeve", Description: "Kıpırdayan kedi kulakları, sallanan fiyonk, sol-şeffaf plakada el sallayan mochi kedi.", Price: 65, PriceTL: 64.99, Tier: "Kart Efekti", PreviewColors: []string{"#F9A8D4", "#FDE68A"}},
	{ID: "sk_mochi_kedi_plate", Category: "nameplate", Name: "Mochi Kedi Plakası", Subtitle: "Sol-Şeffaf İsim Plakası", Description: "Kıpırdayan kedi kulakları, sallanan fiyonk, sol-şeffaf plakada el sallayan mochi kedi.", Price: 40, PriceTL: 39.99, Tier: "İsim Plakası", PreviewColors: []string{"#F9A8D4", "#FDE68A"}},
	{ID: "sk_neon_kulak_avatar", Category: "avatar", Name: "Neon Kedi Kulakları Süsü", Subtitle: "Sevimli · Giyilebilir", Description: "Halkasız giyilebilir! Avatar üstünde seğiren neon kulaklar ve yanaklarda parlayan bıyık.", Price: 45, PriceTL: 44.99, Tier: "Avatar Süsü", PreviewColors: []string{"#4ADE80", "#86EFAC"}},
	{ID: "sk_neon_kulak_card", Category: "card", Name: "Neon Kedi Kulakları Efekti", Subtitle: "Kinetik Kart & Çerçeve", Description: "Halkasız giyilebilir! Avatar üstünde seğiren neon kulaklar ve yanaklarda parlayan bıyık.", Price: 65, PriceTL: 64.99, Tier: "Kart Efekti", PreviewColors: []string{"#4ADE80", "#86EFAC"}},
	{ID: "sk_neon_kulak_plate", Category: "nameplate", Name: "Neon Kedi Kulakları Plakası", Subtitle: "Sol-Şeffaf İsim Plakası", Description: "Halkasız giyilebilir! Avatar üstünde seğiren neon kulaklar ve yanaklarda parlayan bıyık.", Price: 40, PriceTL: 39.99, Tier: "İsim Plakası", PreviewColors: []string{"#4ADE80", "#86EFAC"}},
	{ID: "sk_elektrik_aurasi_avatar", Category: "avatar", Name: "Elektrik Aurası Süsü", Subtitle: "Akış · Plazma", Description: "Çatallı yüksek voltaj plazma halkası ve kenar elektrik sıçramaları.", Price: 45, PriceTL: 44.99, Tier: "Avatar Süsü", PreviewColors: []string{"#22D3EE", "#7C9BFF"}},
	{ID: "sk_elektrik_aurasi_card", Category: "card", Name: "Elektrik Aurası Efekti", Subtitle: "Kinetik Kart & Çerçeve", Description: "Çatallı yüksek voltaj plazma halkası ve kenar elektrik sıçramaları.", Price: 65, PriceTL: 64.99, Tier: "Kart Efekti", PreviewColors: []string{"#22D3EE", "#7C9BFF"}},
	{ID: "sk_elektrik_aurasi_plate", Category: "nameplate", Name: "Elektrik Aurası Plakası", Subtitle: "Sol-Şeffaf İsim Plakası", Description: "Çatallı yüksek voltaj plazma halkası ve kenar elektrik sıçramaları.", Price: 40, PriceTL: 39.99, Tier: "İsim Plakası", PreviewColors: []string{"#22D3EE", "#7C9BFF"}},
	{ID: "sk_mekanik_rgb_avatar", Category: "avatar", Name: "Mekanik RGB Tuş Süsü", Subtitle: "Oyuncu · Absürt", Description: "Gerçekten basılıp kalkan RGB mekanik klavye tuşu ve komik efekt.", Price: 45, PriceTL: 44.99, Tier: "Avatar Süsü", PreviewColors: []string{"#22D3EE", "#F472B6"}},
	{ID: "sk_mekanik_rgb_card", Category: "card", Name: "Mekanik RGB Tuş Efekti", Subtitle: "Kinetik Kart & Çerçeve", Description: "Gerçekten basılıp kalkan RGB mekanik klavye tuşu ve komik efekt.", Price: 65, PriceTL: 64.99, Tier: "Kart Efekti", PreviewColors: []string{"#22D3EE", "#F472B6"}},
	{ID: "sk_mekanik_rgb_plate", Category: "nameplate", Name: "Mekanik RGB Tuş Plakası", Subtitle: "Sol-Şeffaf İsim Plakası", Description: "Gerçekten basılıp kalkan RGB mekanik klavye tuşu ve komik efekt.", Price: 40, PriceTL: 39.99, Tier: "İsim Plakası", PreviewColors: []string{"#22D3EE", "#F472B6"}},
	{ID: "sk_ofke_hiz_cizgisi_avatar", Category: "avatar", Name: "Öfke Hız Çizgisi Süsü", Subtitle: "Anime · Aksiyon", Description: "Anime hız çizgileri, patlayan comic şok dalgaları ve keskin çerçeve.", Price: 45, PriceTL: 44.99, Tier: "Avatar Süsü", PreviewColors: []string{"#EF4444", "#F8FAFC"}},
	{ID: "sk_ofke_hiz_cizgisi_card", Category: "card", Name: "Öfke Hız Çizgisi Efekti", Subtitle: "Kinetik Kart & Çerçeve", Description: "Anime hız çizgileri, patlayan comic şok dalgaları ve keskin çerçeve.", Price: 65, PriceTL: 64.99, Tier: "Kart Efekti", PreviewColors: []string{"#EF4444", "#F8FAFC"}},
	{ID: "sk_ofke_hiz_cizgisi_plate", Category: "nameplate", Name: "Öfke Hız Çizgisi Plakası", Subtitle: "Sol-Şeffaf İsim Plakası", Description: "Anime hız çizgileri, patlayan comic şok dalgaları ve keskin çerçeve.", Price: 40, PriceTL: 39.99, Tier: "İsim Plakası", PreviewColors: []string{"#EF4444", "#F8FAFC"}},
	{ID: "sk_sihirli_kurdele_avatar", Category: "avatar", Name: "Sihirli Kurdele Süsü", Subtitle: "Anime · Büyülü", Description: "Uçuşan saten kurdeleler ve el çizimi anime parlama efektleri.", Price: 45, PriceTL: 44.99, Tier: "Avatar Süsü", PreviewColors: []string{"#38BDF8", "#F9A8D4"}},
	{ID: "sk_sihirli_kurdele_card", Category: "card", Name: "Sihirli Kurdele Efekti", Subtitle: "Kinetik Kart & Çerçeve", Description: "Uçuşan saten kurdeleler ve el çizimi anime parlama efektleri.", Price: 65, PriceTL: 64.99, Tier: "Kart Efekti", PreviewColors: []string{"#38BDF8", "#F9A8D4"}},
	{ID: "sk_sihirli_kurdele_plate", Category: "nameplate", Name: "Sihirli Kurdele Plakası", Subtitle: "Sol-Şeffaf İsim Plakası", Description: "Uçuşan saten kurdeleler ve el çizimi anime parlama efektleri.", Price: 40, PriceTL: 39.99, Tier: "İsim Plakası", PreviewColors: []string{"#38BDF8", "#F9A8D4"}},
	{ID: "sk_gece_mantalari_avatar", Category: "avatar", Name: "Gece Mantaları Süsü", Subtitle: "Alaca Karanlık Denizleri", Description: "Karanlık denizaltı akıntısında süzülen biyolüminesan manta vatozları.", Price: 45, PriceTL: 44.99, Tier: "Avatar Süsü", PreviewColors: []string{"#38BDF8", "#818CF8"}},
	{ID: "sk_gece_mantalari_card", Category: "card", Name: "Gece Mantaları Efekti", Subtitle: "Kinetik Kart & Çerçeve", Description: "Karanlık denizaltı akıntısında süzülen biyolüminesan manta vatozları.", Price: 65, PriceTL: 64.99, Tier: "Kart Efekti", PreviewColors: []string{"#38BDF8", "#818CF8"}},
	{ID: "sk_gece_mantalari_plate", Category: "nameplate", Name: "Gece Mantaları Plakası", Subtitle: "Sol-Şeffaf İsim Plakası", Description: "Karanlık denizaltı akıntısında süzülen biyolüminesan manta vatozları.", Price: 40, PriceTL: 39.99, Tier: "İsim Plakası", PreviewColors: []string{"#38BDF8", "#818CF8"}},
	{ID: "sk_miskin_ekmek_avatar", Category: "avatar", Name: "Miskin Ekmek Süsü", Subtitle: "Chibi Kafe", Description: "Tost ekmeği maskotu, tereyağı damlası ve eğlenceli chibi plaka.", Price: 45, PriceTL: 44.99, Tier: "Avatar Süsü", PreviewColors: []string{"#FBBF24", "#FDE68A"}},
	{ID: "sk_miskin_ekmek_card", Category: "card", Name: "Miskin Ekmek Efekti", Subtitle: "Kinetik Kart & Çerçeve", Description: "Tost ekmeği maskotu, tereyağı damlası ve eğlenceli chibi plaka.", Price: 65, PriceTL: 64.99, Tier: "Kart Efekti", PreviewColors: []string{"#FBBF24", "#FDE68A"}},
	{ID: "sk_miskin_ekmek_plate", Category: "nameplate", Name: "Miskin Ekmek Plakası", Subtitle: "Sol-Şeffaf İsim Plakası", Description: "Tost ekmeği maskotu, tereyağı damlası ve eğlenceli chibi plaka.", Price: 40, PriceTL: 39.99, Tier: "İsim Plakası", PreviewColors: []string{"#FBBF24", "#FDE68A"}},
	{ID: "sk_piksel_fiyonk_avatar", Category: "avatar", Name: "Piksel Fiyonk Süsü", Subtitle: "Arcade · 8-Bit", Description: "8-bit keskin piksel fiyonk, zıplayan piksel kalpler ve retro dantel.", Price: 45, PriceTL: 44.99, Tier: "Avatar Süsü", PreviewColors: []string{"#F472B6", "#60A5FA"}},
	{ID: "sk_piksel_fiyonk_card", Category: "card", Name: "Piksel Fiyonk Efekti", Subtitle: "Kinetik Kart & Çerçeve", Description: "8-bit keskin piksel fiyonk, zıplayan piksel kalpler ve retro dantel.", Price: 65, PriceTL: 64.99, Tier: "Kart Efekti", PreviewColors: []string{"#F472B6", "#60A5FA"}},
	{ID: "sk_piksel_fiyonk_plate", Category: "nameplate", Name: "Piksel Fiyonk Plakası", Subtitle: "Sol-Şeffaf İsim Plakası", Description: "8-bit keskin piksel fiyonk, zıplayan piksel kalpler ve retro dantel.", Price: 40, PriceTL: 39.99, Tier: "İsim Plakası", PreviewColors: []string{"#F472B6", "#60A5FA"}},
	{ID: "sk_ay_tutulmasi_avatar", Category: "avatar", Name: "Ay Tutulması Süsü", Subtitle: "Evren · Gotik", Description: "Karanlık tutulma halkası, gümüş korona alevi ve süzülen ay gölgesi.", Price: 45, PriceTL: 44.99, Tier: "Avatar Süsü", PreviewColors: []string{"#F8FAFC", "#94A3B8"}},
	{ID: "sk_ay_tutulmasi_card", Category: "card", Name: "Ay Tutulması Efekti", Subtitle: "Kinetik Kart & Çerçeve", Description: "Karanlık tutulma halkası, gümüş korona alevi ve süzülen ay gölgesi.", Price: 65, PriceTL: 64.99, Tier: "Kart Efekti", PreviewColors: []string{"#F8FAFC", "#94A3B8"}},
	{ID: "sk_ay_tutulmasi_plate", Category: "nameplate", Name: "Ay Tutulması Plakası", Subtitle: "Sol-Şeffaf İsim Plakası", Description: "Karanlık tutulma halkası, gümüş korona alevi ve süzülen ay gölgesi.", Price: 40, PriceTL: 39.99, Tier: "İsim Plakası", PreviewColors: []string{"#F8FAFC", "#94A3B8"}},
}

type PremiumInfo struct {
	Active           bool   `json:"active"`
	PlanID           string `json:"plan_id,omitempty"`
	PlanName         string `json:"plan_name,omitempty"`
	Status           string `json:"status,omitempty"`
	StartedAt        string `json:"started_at,omitempty"`
	ExpiresAt        string `json:"expires_at,omitempty"`
	DaysRemaining    int    `json:"days_remaining"`
	AvatarClaimsLeft int    `json:"avatar_claims_left"`
	CardClaimsLeft   int    `json:"card_claims_left"`
	PlateClaimsLeft  int    `json:"plate_claims_left"`
}

func FindEffect(id string) (EffectItem, bool) {
	for _, ef := range EffectCatalog {
		if ef.ID == id {
			return ef, true
		}
	}
	return EffectItem{}, false
}

type CreditLog struct {
	ID        int    `json:"id"`
	Username  string `json:"username"`
	Amount    int    `json:"amount"`
	Reason    string `json:"reason"`
	CreatedAt string `json:"created_at"`
}

type UserBoost struct {
	ID                   int    `json:"id"`
	Username             string `json:"username"`
	CommunityID          int    `json:"community_id"`
	CommunityPublicID    string `json:"community_public_id"`
	CommunityName        string `json:"community_name"`
	CommunityIconColor   string `json:"community_icon_color"`
	CommunityIconURL     string `json:"community_icon_url"`
	PurchasedAt          string `json:"purchased_at"`
	LastMovedAt          string `json:"last_moved_at"`
	CooldownRemainingSec int    `json:"cooldown_remaining_sec"`
}
