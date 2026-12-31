# Üçüncü taraf yazılımlar / Third-party software

Lumen Playout’un Windows kurulum dosyası aşağıdaki açık kaynak yazılımları içerir. Her biri kendi lisansıyla dağıtılır; lisans metinleri kurulan programın `resources` klasöründe de bulunur.

The Lumen Playout Windows installer includes the following open-source software. Each is distributed under its own license; license texts are also included in the `resources` folder of the installed program.

| Yazılım / Software | Sürüm / Version | Lisans / License | Kaynak kodu / Source code |
|---|---|---|---|
| CasparCG Server | 2.5.1 (ec38d94) | GPL-3.0-or-later | https://github.com/CasparCG/server/tree/ec38d94 |
| FFmpeg (CasparCG ile gelir / bundled with CasparCG) | 8.x | GPL-2.0-or-later / LGPL-2.1-or-later | https://ffmpeg.org/download.html |
| MediaMTX | 1.15.5 | MIT | https://github.com/bluenviron/mediamtx |
| Electron (Chromium, Node.js) | 45 | MIT (Chromium: BSD ve diğerleri / and others) | https://github.com/electron/electron |
| electron-updater | 6 | MIT | https://github.com/electron-userland/electron-builder |
| IBM Plex Sans, IBM Plex Sans Condensed | — | SIL Open Font License 1.1 | https://github.com/IBM/plex |

CasparCG ve FFmpeg GPL lisanslıdır. Kurulum dosyasındaki ikili (derlenmiş) sürümlerin kaynak koduna yukarıdaki bağlantılardan ulaşılabilir. Bağlantıya ulaşılamazsa kaynak kodunu **lumenplayout@gmail.com** adresinden isteyebilirsin; bu teklif, kurulum dosyasının dağıtıldığı tarihten itibaren üç yıl geçerlidir.

CasparCG and FFmpeg are GPL-licensed. The source code for the binaries in the installer is available at the links above. If a link becomes unavailable, you may request the source code from **lumenplayout@gmail.com**; this offer is valid for three years from the date the installer was distributed.

Lumen Playout, CasparCG ve MediaMTX’i ayrı programlar olarak çalıştırır ve onlarla yerel ağ bağlantısı üzerinden konuşur; bu programların koduna değişiklik yapılmamıştır.

Lumen Playout runs CasparCG and MediaMTX as separate programs and communicates with them over local network connections; their code has not been modified.

NDI® Vizrt NDI AB’nin tescilli markasıdır. Lumen Playout NDI kütüphanesini içermez; NDI çıkışı yalnızca kullanıcı NDI Runtime’ı (https://ndi.video) kendisi kurarsa çalışır.

NDI® is a registered trademark of Vizrt NDI AB. Lumen Playout does not bundle the NDI library; the NDI output works only if the user installs the NDI Runtime (https://ndi.video) themselves.
