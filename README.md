# Kawal Tempo

**Jaminan Aman, Nasabah Tenang.** Sebelumnya bernama *Pegadaian WA Reminder & Konverter PDF*.

Aplikasi web progresif (PWA) untuk petugas unit Pegadaian: mengubah laporan jatuh tempo (PDF/Excel/CSV) menjadi tabel nasabah, lalu membuat dan mengirim pesan pengingat jatuh tempo lewat WhatsApp, satu per satu dan dengan checklist.

**Semua data diproses 100% lokal di browser.** Tidak ada server, tidak ada database cloud, dan aplikasi tidak memuat apa pun dari internet saat berjalan.

---

## Fitur

**Data laporan**
- Ekstraksi laporan PDF Pegadaian (`RPT_rptDaftarJatuhTempo_*.pdf`) berdasarkan koordinat teks; bisa beberapa file sekaligus
- Impor file Excel/CSV dengan pemetaan kolom otomatis. Semua lembar yang berisi daftar nasabah dibaca (misalnya template 3 produk), tanggal CSV dibaca hari-bulan-tahun, dan tanggal yang salah ditandai untuk dibetulkan
- 3 jenis produk: **Gadai KCA**, **Gadai Fleksi**, **Gadai Tabungan Emas**, dikenali **otomatis** dari kode produk di No. Surat (`01` = KCA, `12` = Fleksi, `32` = Tabungan Emas) dan boleh dicampur dalam satu unggahan. Jika No. Surat tidak memuat kode produk, aplikasi memakai nama file (mis. `…Flexy…`, `…Emas…`), lalu Gadai KCA sebagai anggapan awal
- Setelah file dibaca tampil ringkasan "N surat siap dijadikan pesan" (jumlah per produk dan uang pinjaman) dengan satu tombol **Lanjut kirim pesan**
- **Tambah file** menggabungkan laporan PDF lain di hari yang sama; surat yang sama tidak dihitung dua kali
- Batas akhir pembayaran dihitung **otomatis per produk** (KCA, Fleksi, dan Tabungan Emas H-3 sebelum cut off; bila tanggal kredit tidak ada: KCA dan Tabungan Emas +3 hari, Fleksi +15 hari) dan bisa diubah per baris lewat **Tampilkan semua kolom**
- **Atur kolom** muncul otomatis saat data Excel/CSV dimuat, untuk membetulkan kolom yang salah terbaca
- Ekspor data campuran diberi nama `Data_Jatuh_Tempo_CAMPURAN_<tanggal>`
- Tabel **Isi laporan** yang bisa diubah langsung (di HP: ketuk nasabahnya), ekspor ke CSV / Excel

**Kirim pesan**
- Daftar nasabah dikelompokkan menurut tanggal jatuh tempo: merah = lewat, emas = hari ini. Yang akan cut off selalu di atas
- Ketuk nama nasabah untuk membaca pesannya: panel di kanan (komputer) atau lembar dari bawah (HP). Di sana juga ada batas akhir, pilihan nomor kedua, **Salin pesan**, dan **Nomor tidak ada WA**
- Nama unit diubah langsung di bawah judul halaman
- **Ubah template pesan** (di HP: menu titik tiga): template per produk (`{Produk}` diisi nama yang dikenal nasabah sesuai barangnya, misalnya Gadai Emas atau Gadai Elektronik, dibaca dari kolom Rubrik dan Barang Jaminan) dengan variabel: `{Sapaan}`, `{Nama}`, `{Unit}`, `{Produk}`, `{StatusJT}`, `{JatuhTempo}`, `{BatasAkhir}`, `{DaftarKredit}`
- Pengaturan **Batas Akhir Online**: *Otomatis per Produk* (bawaan), *Semua +N Hari*, atau *Tgl Tetap*; pilihan ini tetap dipertahankan saat laporan baru dimasukkan
- Penggabungan beberapa kredit milik nasabah yang sama menjadi satu pesan
- Deteksi nomor HP (format `08…`, `628…`, `+62…`), pilihan HP ke-2 (otomatis dipakai jika HP ke-1 bermasalah)
- Validasi nomor otomatis & tanda **Tidak ada WA** (lihat [Validasi nomor WhatsApp](#validasi-nomor-whatsapp))
- Tombol **Kirim WA** di setiap baris (membuka `wa.me`) dan checklist terkirim
- Filter status/produk, pencarian, urutan jatuh tempo, ekspor laporan Excel (termasuk kolom **Status Nomor** & **Catatan Nomor**)
- Impor/ekspor konfigurasi template (`.json`)
- **Perbaikan Data** (tombol di samping *Ekspor Excel*): daftar nasabah yang nomornya tidak bisa dikirimi WA (Tidak ada WA, telp rumah/kantor, nomor tidak valid, kosong), dibuat otomatis dari laporan. Satu baris per orang: nama dan nomor HP yang sama digabung walau jatuh tempo atau produknya berbeda. Saat nasabah datang ke outlet, petugas mencari nama/nomor HP (atau No. Surat) lalu **Catat nomor baru**. Bisa **dicetak untuk loket** dan **diekspor ke Excel**
  - Centang **Sudah diperbarui juga di Passion** bila nomor sudah diganti di Passion. Saat laporan berikutnya diunggah:
    - **Tidak dicentang** → nomor di laporan otomatis diganti dengan nomor yang dicatat petugas
    - **Dicentang** → nomor dari laporan baru yang dipakai (Passion sebagai sumber); bila laporan ternyata masih memuat nomor lama, nomor catatan tetap dipakai dan muncul tanda **Belum sesuai di Passion**
  - Catatan yang nomornya sudah benar di laporan berikutnya otomatis ditandai selesai
- **Penghitung pesan & pengingat jeda** (di samping judul halaman Kirim pesan), agar nomor WhatsApp unit tidak dibatasi karena mengirim terlalu banyak pesan sekaligus:
  - Menghitung setiap kali **Kirim WA**, **Kirim ulang**, atau **Kirim lewat WhatsApp** membuka WhatsApp (data contoh tidak dihitung), untuk **sesi ini** dan **hari ini** (direset otomatis pukul 00.00)
  - Penghitung berubah kuning saat hampir jeda. Setelah sejumlah pesan berturut-turut (bawaan **20 pesan**) muncul jendela **Waktunya jeda sebentar** dengan hitung mundur (bawaan **10 menit**); judul tab browser ikut menghitung mundur
  - Selama jeda, tombol kirim meredup tetapi tidak dikunci: petugas bisa memilih **Tetap kirim** atau **Ingatkan saat selesai**
  - Sesi baru dimulai otomatis setelah jeda selesai, atau bila tidak ada pesan terkirim selama lama jeda
  - Bisa diatur lewat tombol **Atur jeda**: jeda setiap 10–50 pesan, lama jeda 5–30 menit, tampilkan/sembunyikan penghitung harian, atau nonaktifkan pengingat
  - WhatsApp tidak mengumumkan batas pasti, jadi angka ini hanya saran. Balasan nasabah tidak bisa dibaca aplikasi sehingga tidak ikut dihitung

**Lainnya**
- **Tur Panduan** 8 langkah (lonceng → masukkan laporan → periksa → nama unit → kirim WhatsApp → baca pesan → nomor bermasalah → laporan) yang muncul otomatis saat pertama kali dibuka dan bisa diulang lewat tombol **Panduan** di header
- Bisa dipasang di HP/desktop sebagai aplikasi (PWA) dan berjalan offline, dengan ikon khusus Android (*maskable*) yang tetap rapi di semua bentuk ikon
- Progres tersimpan otomatis di perangkat (IndexedDB)
- Notifikasi **Versi baru tersedia**: setelah pembaruan diunggah, petugas melihat spanduk (di HP berupa kotak di bawah layar) dengan tombol **Muat ulang sekarang** dan daftar **Apa yang baru?**
- **Riwayat kirim**: laporan PDF baru dicocokkan per No. Surat. Nasabah yang sudah diingatkan di hari sebelumnya bertanda "Diingatkan" beserta tanggalnya, dan nasabah yang tidak ada lagi di laporan terbaru tidak dikirimi
- **Template akan cut off**: tanggal cut off (3 dan 18) KCA, Fleksi, dan Tabungan Emas dihitung otomatis dari tanggal kredit lewat `cutOffRule` di `assets/js/app.js`, dan template ini aktif mulai H-4. Pengunduran jadwal dari pusat ditulis di `info.json`. Bila belum tercatat di sana, petugas bisa menekan *Jadwal diubah pusat?* lalu mengisi *Tanggal cut off* dan *Jatuh tempo sampai* untuk semua produk
- Peringatan bila laporan tidak diunduh hari ini (dibaca dari penanda waktu di nama file RPT)
- Menu **Keamanan Data** di footer (lihat [Privasi & keamanan data](#privasi--keamanan-data))
- Tombol **Beri Masukan** di footer: pilih bintang & jenis masukan, lalu Google Form terbuka di tab baru dengan rating, jenis masukan, perangkat (HP Android / iPhone / Komputer/Laptop), dan versi aplikasi sudah terisi. Jawaban masuk ke Google Sheets rekap admin

---

## Validasi nomor WhatsApp

Nomor dicek otomatis saat data dimuat. Nomor yang bermasalah masuk kategori **Nomor Bermasalah** dan tidak bisa dikirim. Alasannya tampil di tabel, pratinjau, dan ekspor Excel.

| Kondisi | Contoh | Hasil |
|---|---|---|
| Telp rumah/kantor | `021-7294123` | Tidak bisa dikirim |
| Nomor bebas pulsa / layanan | `0800 1234 567` | Tidak bisa dikirim |
| Panjang tidak wajar (HP Indonesia 10–13 digit dengan awalan 0) | `08123456` | Tidak bisa dikirim |
| Nomor contoh / palsu (angka berulang atau berurutan) | `081111111111`, `081234567890` | Tidak bisa dikirim |
| Ditandai **Tidak ada WA** oleh petugas | — | Tidak bisa dikirim |
| Awalan operator tidak dikenal | `0841…` | Bisa dikirim, diberi peringatan |
| Satu nomor dipakai beberapa nasabah berbeda | — | Bisa dikirim, diberi peringatan |

**Kenapa tidak bisa otomatis mengecek nomor terdaftar di WhatsApp?** WhatsApp tidak menyediakan API resmi untuk mengecek apakah sebuah nomor terdaftar. Cara tidak resmi berisiko membuat nomor WhatsApp unit diblokir, butuh server, dan mengharuskan data nasabah dikirim ke luar perangkat. Karena itu aplikasi ini memakai tanda manual yang diingat.

**Cara memakai tanda "Tidak ada WA":**
1. Tekan **Kirim WA**. Jika WhatsApp menampilkan pesan bahwa nomor tidak terdaftar, kembali ke aplikasi.
2. Ketuk nama nasabah, lalu tekan **Nomor tidak ada WA** di bawah pratinjau pesan.
3. Nomor itu langsung dilewati. Jika nasabah punya HP ke-2 yang valid, aplikasi otomatis beralih ke nomor tersebut.
4. Tanda diingat untuk laporan berikutnya, termasuk jika nomor yang sama ditulis dengan format lain (`+62 812-…`). Tanda tetap ada walau daftar dikosongkan.
5. Jika keliru, tekan **Batalkan tanda tidak ada WA**.

> Tanda **Tidak ada WA** tersimpan per perangkat/browser. Tanda di HP tidak otomatis muncul di komputer, dan sebaliknya.

---

## Privasi & keamanan data

- File yang diunggah **tidak pernah dikirim** ke server mana pun; semua pemrosesan terjadi di browser.
- Data nasabah tersimpan di **IndexedDB browser perangkat yang dipakai**, tanpa enkripsi. Gunakan **Kosongkan daftar** (tombol titik tiga di Kirim pesan) setelah selesai, terutama di komputer/HP bersama.
- Menu **Keamanan Data** (footer) berisi:
  - **Hapus otomatis data nasabah** bila aplikasi tidak dibuka selama **7, 15, atau 30 hari** (bawaan 30 hari; bisa dinonaktifkan).
  - **Hapus nasabah yang lewat cut off**: surat yang cut off-nya sudah lewat **1, 3, atau 7 hari** dihapus otomatis saat aplikasi dibuka (bawaan 7 hari; bisa dinonaktifkan; pada pemakaian pertama belum menghapus), atau langsung lewat **Hapus** di menu Keamanan Data. Nasabah lain tetap ada. Hapus otomatis menunggu `info.json` terbaru terbaca, supaya pengunduran cut off dari pusat ikut dihitung, dan tidak berjalan saat offline.
  - **Ingatkan kosongkan data**: setelah semua pesan nasabah (selain data contoh) terkirim, muncul tawaran **Ekspor laporan & kosongkan**.
  - Tombol **Hapus data nasabah sekarang** (klik dua kali untuk konfirmasi).
  - Yang dihapus: data di Data laporan dan Kirim pesan serta checklist. Template pesan, nama unit, pengaturan, dan tanda **Tidak ada WA** tetap tersimpan.
- **Beberapa tab sekaligus**: tanda kirim dan data yang dihapus langsung sama di semua tab yang terbuka. Perubahan disimpan begitu tombol ditekan.
- **Content-Security-Policy** (tag `<meta>` di `index.html`): browser hanya menjalankan skrip dari aplikasi ini sendiri dan menolak mengirim data ke server lain. Karena itu tidak ada lagi `onclick="…"` atau `<script>` di dalam HTML; tombol memakai atribut `data-onclick` / `data-onchange` / `data-oninput` yang dibaca `assets/js/app.js` (tanpa `eval`).
- Daftar nomor bertanda **Tidak ada WA** (hanya nomor dan tanggal ditandai, tanpa nama) disimpan terpisah dan tidak ikut terhapus oleh **Kosongkan Daftar**. Hapus lewat baris **Nomor tanpa WA** di menu **Keamanan Data**.
- Pesan WhatsApp dikirim oleh pengguna sendiri lewat aplikasi WhatsApp (`wa.me`); aplikasi ini tidak mengirim pesan otomatis.
- **Catatan Perbaikan Data** disimpan di perangkat dengan data seperlunya saja: nama, No. Surat, produk, tanggal jatuh tempo, nomor lama, alasan, nomor baru, dan status Passion. Alamat, uang pinjaman/taksiran/sewa modal, barang jaminan, dan isi pesan **tidak** disimpan. Catatan terhapus otomatis **30 hari** setelah diperbarui di Passion, atau **90 hari** bila belum; bisa juga dihapus semua dari menu **Keamanan Data**. Catatan tidak ikut terhapus oleh *Hapus data nasabah sekarang*.
- **Riwayat kirim** hanya menyimpan No. Surat, tanggal jatuh tempo, waktu kirim, dan tanggal cut off, tanpa nama, nomor HP, atau isi pesan. Terhapus otomatis setelah cut off, atau 60 hari setelah jatuh tempo bila tanggal cut off belum diketahui. Tidak ikut terhapus oleh *Kosongkan Daftar*; bisa dihapus dari menu **Keamanan Data**.
- **Penghitung pesan & pengingat jeda** hanya menyimpan angka hitungan dan pengaturan jeda di perangkat (bagian `pacing` di IndexedDB), tanpa nama, nomor, atau isi pesan nasabah.
- **Beri Masukan** hanya membuka tautan Google Form; aplikasi tidak mengirim data apa pun. Form dan jendela masukan mengingatkan agar tidak menulis data nasabah.
- Pembaca PDF dijalankan dengan `isEvalSupported: false` (mitigasi CVE-2024-4367).

---

## Lonceng Pemberitahuan

- **Perlu dikerjakan hari ini** dihitung di perangkat: muat ulang laporan menjelang cut off (H-4, disusun seperti isian Passion: produk dan satu rentang jatuh tempo yang mencakup semua tenor; KCA, Fleksi, dan Tabungan Emas dicek sendiri-sendiri karena diunduh terpisah), laporan belum dimuat, nasabah akan cut off yang belum diingatkan, surat yang masih berasal dari laporan hari sebelumnya, outlet libur besok, dan nomor baru yang belum diperbarui di Passion.
- **Info** dibaca dari `info.json`. Mengubah berkas ini cukup untuk mengumumkan sesuatu ke semua perangkat, tanpa menaikkan versi:

```json
{
  "info": [{ "id": "cutoff-jan", "judul": "Jadwal cut off berubah", "isi": "18 Januari menjadi 20 Januari.", "sampai": "2027-01-20" }],
  "cutoff": [{ "dari": "2027-01-18", "ke": "2027-01-20" }]
}
```

`cutoff` mengganti tanggal cut off di semua perangkat (maksimal bergeser 31 hari). `info.json` bisa dibaca umum, jadi jangan memuat isi surat edaran atau info internal.

---

## Struktur repositori

```
index.html                  Tampilan aplikasi (HTML) + Content-Security-Policy
sw.js                       Service worker: cache offline, APP_VERSION & daftar "Apa yang baru"
manifest.json               Manifest PWA (nama, warna, ikon)
info.json                   Info & perubahan jadwal cut off untuk lonceng Pemberitahuan (lihat di bawah)
icon-192.png, icon-512.png  Ikon aplikasi & favicon tab browser (purpose "any")
icon-maskable-192.png,
icon-maskable-512.png       Ikon khusus Android, logo di zona aman 80% (purpose "maskable")
assets/
  js/app.js                 Seluruh logika aplikasi (JavaScript)
  css/app.css               CSS hasil build Tailwind (JANGAN diedit langsung)
  fonts/                    Font Plus Jakarta Sans (woff2) + lisensi
  vendor/
    pdf.min.js              PDF.js 3.11.174
    pdf.worker.min.js       Worker PDF.js 3.11.174
    xlsx.full.min.js        SheetJS 0.20.3
tailwind/input.css          Sumber CSS (font + direktif Tailwind)
tailwind.config.js          Konfigurasi Tailwind (warna pegadaian, wa, font)
package.json                Skrip build CSS (hanya untuk pengembangan)
```

---

## Menjalankan

**Online (GitHub Pages):** aktifkan di *Settings → Pages → Deploy from a branch → `main` / root*. Aplikasi tersedia di alamat GitHub Pages repositori ini.

**Lokal:** jalankan server statis dari folder repositori, lalu buka `http://localhost:8000`:

```bash
python3 -m http.server 8000
```

> Membuka `index.html` langsung (dobel klik / `file://`) tetap bisa dipakai, tetapi fitur PWA (install & offline) dan worker PDF tidak aktif.

**Pasang di HP:** buka alamat aplikasi di Chrome (Android) atau Safari (iPhone), lalu tekan **Install di HP** di pojok kanan atas dan ikuti panduannya.

---

## Cara memperbarui aplikasi

| Yang diubah | File yang diunggah ulang | Wajib juga |
|---|---|---|
| Teks / tampilan di `index.html` (tanpa kelas Tailwind baru) | `index.html` | Naikkan `APP_VERSION` di `sw.js` |
| Logika di `assets/js/app.js` | `assets/js/app.js`, `index.html` | Naikkan `?v=` pada `app.js` di `index.html` & `CORE_ASSETS`, naikkan `APP_VERSION` |
| Menambah **kelas Tailwind baru** di `index.html` atau `app.js` | file yang diubah, `assets/css/app.css` | Build ulang CSS, naikkan `?v=` di link CSS & `CORE_ASSETS`, naikkan `APP_VERSION` |
| Ikon aplikasi | `icon-192.png` / `icon-512.png` / `icon-maskable-*.png` (nama file sama persis) | Naikkan `APP_VERSION` |
| Library di `assets/vendor/` | file library yang diganti | Naikkan `APP_VERSION` |

**Teks versi di footer:** perbarui juga baris `Versi … · diperbarui …` di footer `index.html` (angka di dalam `<span id="app-version-text">` dipakai juga sebagai isian *Versi aplikasi* di Google Form masukan), samakan dengan `APP_VERSION` di `sw.js`.

**Sebelum dirilis ke publik:** hapus baris `<meta name="robots" content="noindex, nofollow" />` di `index.html` agar aplikasi bisa muncul di pencarian Google.

**Menaikkan versi:** di `sw.js`, ubah `APP_VERSION` (nama cache ikut berubah otomatis) dengan format `x.xx.xx`: angka pertama untuk perubahan besar, dua angka tengah untuk fitur baru (`2.00.00` → `2.01.00`), dua angka terakhir untuk perbaikan kecil (`2.00.00` → `2.00.01`). Versi 16 ke bawah memakai angka tunggal; setelah Versi 16 langsung `2.00.00`. Selanjutnya, samakan angka itu di `?v=` dan footer, dan isi daftar `WHATS_NEW` dengan perubahan versi tersebut. Perangkat yang sudah memakai aplikasi akan melihat spanduk **Versi baru tersedia** beserta daftar itu, lalu cukup menekan **Muat ulang sekarang**. Tanpa menaikkan `APP_VERSION`, perangkat bisa tetap memakai versi lama.

### Build ulang CSS Tailwind

CSS tidak lagi dikompilasi di browser. Kelas Tailwind yang **baru ditambahkan** di `index.html` baru berfungsi setelah CSS di-build ulang (butuh Node.js):

```bash
npm install
npm run build:css
```

Lalu di `index.html` naikkan `?v=` pada `<link rel="stylesheet" href="./assets/css/app.css?v=2.04.00">`, samakan di `CORE_ASSETS` pada `sw.js`, dan naikkan `APP_VERSION`. Tailwind memindai `index.html` dan `assets/js/app.js`.

> **Content-Security-Policy:** jangan menambah `onclick="…"`, `<script>` di dalam HTML, atau skrip/CSS dari situs lain, karena akan diblokir browser. Pakai `data-onclick="namaFungsi('teks', this.dataset.key)"` (fungsi harus berupa `function` biasa di `app.js`) atau `addEventListener`.

> Jika `index.html` disusun dengan class yang dirangkai dari potongan string (mis. `'bg-' + warna`), Tailwind tidak bisa mendeteksinya. Selalu tulis nama kelas utuh.

---

## Library pihak ketiga

| Library | Versi | Fungsi | Lisensi |
|---|---|---|---|
| [PDF.js](https://github.com/mozilla/pdf.js) | 3.11.174 | Membaca teks & koordinat PDF | Apache-2.0 (`assets/vendor/LICENSE-pdfjs.txt`) |
| [SheetJS CE](https://sheetjs.com) | 0.20.3 | Baca & tulis Excel/CSV | Apache-2.0 |
| [Tailwind CSS](https://tailwindcss.com) | 3.4.19 | Gaya tampilan (build time) | MIT |
| [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans) via Fontsource | 5.x | Font | SIL OFL 1.1 (`assets/fonts/LICENSE-PlusJakartaSans-OFL.txt`) |

Untuk memperbarui SheetJS, unduh file resminya dari `cdn.sheetjs.com` (mis. <https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js>) dan ganti `assets/vendor/xlsx.full.min.js`. Jangan memakai paket `xlsx` dari npm, karena versinya berhenti di 0.18.5 yang rentan.

---

Designed by faza_dh.
