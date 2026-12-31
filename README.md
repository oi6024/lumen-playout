<p align="center"><img src="build/icon.png" width="96" alt=""></p>

<h1 align="center">Lumen Playout</h1>

<p align="center">Canlı yayınlar için sade, açık kaynak play-out programı.<br>A simple, open-source playout program for live broadcasts.</p>

<p align="center"><a href="#türkçe">Türkçe</a> · <a href="#english">English</a></p>

---

## Türkçe

Lumen Playout; videoları, fotoğrafları ve ajansların canlı yayınlarını (RTMP / SRT) bir Blackmagic DeckLink kartı üzerinden SDI ile yayına verir. Gazeteciler tarafından, gerçek haber yayınlarında kullanılmak üzere yapıldı. Ücretsizdir ve herkesin kullanımına açıktır.

### Neler yapar

- **Önizleme ve yayın ekranları:** Listede tıkladığın şey solda sessizce önizlemeye gelir; ortadaki düğmeyle ya da **Alt + Space** ile yayına verirsin. İki ekran da doğrudan yayın motorundan beslenir.
- **Klasörler:** Bütün klasörlerde arama, sürükle-bırak, sıralama, çoklu seçim, kopyala-yapıştır, geri al. İstenirse Ayarlar’dan klasör içinde klasör açılabilir.
- **Çıkışlar:** DeckLink kartı, ekran kartının HDMI çıkışı ve NDI (ağ üzerinden). Birden fazlası aynı anda açılabilir.
- **Dosyalar kopyalanmaz:** Masaüstünde, diskte ya da ağdaki bir server’da, bulundukları yerden oynatılır. Bulunamayan dosyalar işaretlenir ve yayında atlanır.
- **Video:** In/Out, Loop, sıradakine kesintisiz geçiş, Kesme ya da Yumuşak geçiş, kalan süre uyarısı.
- **Fotoğraf:** Sığdır, Doldur, yakınlaştırma, konumlandırma, bulanık kenar, yavaş yakınlaşma.
- **Canlı yayınlar:** 8 kutu. Her ajans yayınına tek bağlantı kurulur; kutu, önizleme ve yayın aynı bağlantıdan beslenir. Kopma olursa son kare ekranda tutulur, bağlantı gelince haber verilir.
- **Denetim:** Açık çıkışlar ve yayın sesi sürekli izlenir; sorun olursa yayın ekranında uyarı çıkar.
- **Güncellemeler:** Yeni sürüm olup olmadığına kendisi bakar, ama sen onaylamadan hiçbir şey indirmez ve kurmaz.

### Gereksinimler

- Windows 10 ya da 11 (64 bit)
- Çıkış için bunlardan en az biri:
  - Blackmagic DeckLink kartı ve [Blackmagic Desktop Video](https://www.blackmagicdesign.com/support/family/capture-and-playback) sürücüsü
  - HDMI için ikinci bir ekran çıkışı ve OpenGL 4.5 destekleyen ekran kartı sürücüsü (ATEM’e bağlıyorsan Windows’ta o ekranın yenileme hızını 50 Hz yap)
  - NDI için ücretsiz [NDI Runtime](https://ndi.video/tools/)
- Önerilen: 4 çekirdekli işlemci, 8 GB bellek, DirectX 11 destekli ekran kartı

### Kurulum

1. [Sürümler (Releases)](https://github.com/oi6024/lumen-playout/releases) sayfasından en son `Lumen-Playout-…-Kurulum.exe` dosyasını indir.
2. Çalıştır. Windows “Bilinmeyen yayıncı” uyarısı verirse **Ek bilgi → Yine de çalıştır**’a bas. (Kurulum dosyası henüz dijital olarak imzalanmadı.)
3. Önceki sürüm kuruluysa üzerine kurulur; klasörlerin, canlı yayın kutuların ve ayarların korunur.

### Güvenlik

- Lumen Playout internete yalnızca senin eklediğin canlı yayın adresleri ve güncelleme denetimi için bağlanır. Hiçbir kullanım bilgisi toplamaz, hiçbir yere göndermez.
- Yayın motoru (CasparCG) komutlarını bir ağ kapısından alır. Program bu kapıyı her açılışta yeniden üretilen gizli bir anahtarla kilitler; ağdaki başka bir bilgisayar yayını değiştiremez. Yine de Windows ilk açılışta motorun ağ erişimini sorarsa **izin verme**; program bundan etkilenmez.
- Güncellemeler yalnızca bu deponun GitHub sürümlerinden, HTTPS ile indirilir ve kurulmadan önce yayımlanan SHA-512 özetiyle doğrulanır.
- Bir güvenlik açığı bulursan lütfen herkese açık bir konu açma; [SECURITY.md](SECURITY.md)’deki yolu izle.

### Kaynaktan derleme

```
npm ci
npm start        # geliştirme sürümünü açar
npm run dist     # Windows kurulum dosyasını üretir (dist/ klasörüne)
```

Derlemeden önce `vendor/` klasörüne şunlar konmalıdır (depoya eklenmez):

- `vendor/casparcg/`: [CasparCG Server](https://github.com/CasparCG/server/releases) 2.5.1 Windows sürümünün içeriği (`casparcg.exe`, `ffmpeg.exe`, `ffprobe.exe` ve DLL’ler)
- `vendor/mediamtx/`: [MediaMTX](https://github.com/bluenviron/mediamtx/releases) 1.15.5 Windows sürümündeki `mediamtx.exe` ve `LICENSE`

### Katkı

Hata bildirimleri ve öneriler için [konu (issue)](https://github.com/oi6024/lumen-playout/issues) açabilir ya da **lumenplayout@gmail.com** adresine yazabilirsin. Kod katkıları, proje sahibinin incelemesi ve onayından sonra eklenir. Ayrıntılar: [CONTRIBUTING.md](CONTRIBUTING.md).

### Lisans

Lumen Playout özgür yazılımdır; [GNU Genel Kamu Lisansı sürüm 3](LICENSE) (GPLv3) ya da daha sonraki bir sürümü ile dağıtılır. Kodu kullanabilir, inceleyebilir, değiştirebilir ve paylaşabilirsin; değiştirilmiş sürümleri paylaşırsan onların kaynak kodunu da aynı lisansla açman gerekir.

“Lumen Playout” adı ve logosu bu lisansın kapsamında değildir. Değiştirilmiş sürümleri başka bir adla ve logoyla dağıtman gerekir. Ayrıntılar: [TRADEMARK.md](TRADEMARK.md).

Programla birlikte gelen üçüncü taraf yazılımlar ve lisansları: [THIRD_PARTY.md](THIRD_PARTY.md).

---

## English

Lumen Playout puts videos, photos and live agency feeds (RTMP / SRT) on air over SDI through a Blackmagic DeckLink card. It was built by journalists for use in real news broadcasts. It is free and open to everyone.

> The user interface is currently in Turkish. An English interface is planned.

### Features

- **Preview and program monitors:** Clicking an item loads it into the silent preview on the left; the big button in the middle or **Alt + Space** takes it to air. Both monitors are fed directly by the playout engine.
- **Folders:** Search across all folders, drag and drop, sorting, multi-select, copy and paste, undo. Nested folders can be turned on in Settings.
- **Outputs:** Blackmagic DeckLink, the graphics card’s HDMI output, and NDI (over the network). Several can run at once.
- **No file copying:** Media plays from where it is: the desktop, a local disk or a network server. Missing files are marked and skipped on air.
- **Video:** In/Out points, loop, seamless auto-advance, cut or mix transitions, countdown warning.
- **Photos:** Fit, fill, zoom, positioning, blurred edges, slow zoom (Ken Burns).
- **Live feeds:** 8 slots. Each agency feed is pulled once and shared locally by the slot, the preview and the program output. If a feed drops, the last frame is held and you are told when it is back.
- **Monitoring:** Enabled outputs and program audio are checked continuously, with a warning on the program monitor if something goes wrong.
- **Updates:** Lumen Playout checks for new versions, but never downloads or installs anything without your approval.

### Requirements

- Windows 10 or 11 (64-bit)
- At least one output:
  - A Blackmagic DeckLink card with the [Blackmagic Desktop Video](https://www.blackmagicdesign.com/support/family/capture-and-playback) driver
  - For HDMI, a second display output and a graphics driver with OpenGL 4.5 (set that display to 50 Hz in Windows if it feeds an ATEM)
  - For NDI, the free [NDI Runtime](https://ndi.video/tools/)
- Recommended: quad-core CPU, 8 GB RAM, DirectX 11 capable graphics

### Installation

1. Download the latest `Lumen-Playout-…-Kurulum.exe` from [Releases](https://github.com/oi6024/lumen-playout/releases).
2. Run it. If Windows shows an “Unknown publisher” warning, click **More info → Run anyway**. (The installer is not code-signed yet.)
3. Installing over a previous version keeps your folders, live feed slots and settings.

### Security

- Lumen Playout only connects to the internet for the live feed addresses you add and for update checks. It collects and sends no usage data.
- The playout engine (CasparCG) receives commands on a network port. Lumen Playout locks it with a secret key generated at every start, so other computers on the network cannot control the broadcast. If Windows asks whether to allow the engine network access, choose **don’t allow**; Lumen Playout does not need it.
- Updates are only downloaded from this repository’s GitHub releases over HTTPS and are verified against the published SHA-512 checksum before installation.
- If you find a security issue, please do not open a public issue; follow [SECURITY.md](SECURITY.md).

### Building from source

```
npm ci
npm start        # runs the development version
npm run dist     # builds the Windows installer into dist/
```

Before building, place the following in `vendor/` (not included in the repository):

- `vendor/casparcg/`: the contents of the [CasparCG Server](https://github.com/CasparCG/server/releases) 2.5.1 Windows release (`casparcg.exe`, `ffmpeg.exe`, `ffprobe.exe` and DLLs)
- `vendor/mediamtx/`: `mediamtx.exe` and `LICENSE` from the [MediaMTX](https://github.com/bluenviron/mediamtx/releases) 1.15.5 Windows release

### Contributing

Open an [issue](https://github.com/oi6024/lumen-playout/issues) for bugs and suggestions, or write to **lumenplayout@gmail.com**. Code contributions are merged after review and approval by the project owner. See [CONTRIBUTING.md](CONTRIBUTING.md).

### License

Lumen Playout is free software, distributed under the [GNU General Public License version 3](LICENSE) (GPLv3) or any later version. You may use, study, modify and share it; if you distribute a modified version, you must also release its source code under the same license.

The “Lumen Playout” name and logo are not covered by this license. Modified versions must be distributed under a different name and logo. See [TRADEMARK.md](TRADEMARK.md).

Third-party software shipped with the program and its licenses: [THIRD_PARTY.md](THIRD_PARTY.md).
