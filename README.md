# KasirWarung Pro

Aplikasi kasir **100% offline-first** siap bungkus menjadi **Android APK** (Capacitor 9) untuk warung sembako dan toko grosir di Indonesia — dirancang dengan biaya operasional **Rp0** (tanpa server berbayar).

## Fitur Utama (5 Modul)

1. **Kasir Cepat 1 Layar**:
   - Pencarian real-time + dukungan langsung scanner barcode USB/Bluetooth (`Enter` langsung masuk keranjang).
   - Filter kategori dengan thumbnail produk, filter **Favorit**, tampilan **Grid / List**, dan toggle mode **Eceran / Grosir** (harga normal tampil tercoret di bawah harga grosir).
   - Tombol **Tahan (Hold/Antrean)** untuk menyimpan keranjang pembeli sementara dan melanjutkan dalam 1 klik.
   - Pembayaran langsung di panel keranjang: diskon cepat (`0`, `1rb`, `2rb`, `5rb`), **Tunai** (tombol cepat `Pas`/`20rb`/`50rb`/`100rb`/`200rb` + kembalian real-time), **QRIS** (preview & perbesar layar penuh), **Transfer** (info rekening + salin), dan **Kasbon** (chip isi cepat pelanggan).
2. **Scanner Barcode & QR Kamera Asli (`html5-qrcode`)**:
   - Kamera belakang (`environment`), garis laser animasi, **Aktifkan/Matikan Kamera**, **Scan dari Foto/Galeri**, toggle **Scan Beruntun** (debounce 1,5 detik), suara beep Web Audio API, input manual, tes cepat barcode, serta tombol **Daftar Sekarang** jika barcode belum terdaftar.
3. **Produk & Stok (14 Produk Warung + Kompresi Foto)**:
   - Terisi 14 produk warung Indonesia siap pakai beserta aset PNG lokal di `public/assets/products/`.
   - Filter stok menipis (`<= 10`), tombol cepat `+10 Stok`, upload foto terkompresi otomatis (maks 260px), dan **Cek Barcode** (katalog lokal + OpenFoodFacts).
4. **Buku Kasbon**:
   - Total piutang aktif, filter status `Lunas` / `Belum Lunas`, bayar cicilan sebagian atau lunas, riwayat kasbon, serta pengingat tagihan via WhatsApp.
5. **Laporan & Pengaturan**:
   - 4 KPI (`Total Omzet`, `Estimasi Laba`, `Jumlah Transaksi`, `Piutang Kasbon`), grafik batang **Omzet vs Laba per Kategori** (`Chart.js`), riwayat transaksi klik-untuk-struk & Void, ekspor CSV.
   - ID Perangkat Lisensi Offline (`KW-XXXXXX`), upload foto QRIS statis, pengaturan lebar thermal (`58mm`/`80mm`), ekspor/pulihkan cadangan JSON penuh, dan reset data demo.

## Perintah Lokal

```bash
npm install
npm run generate:assets # Membuat 14 gambar PNG produk lokal
npm test                # Menjalankan unit test logika POS & grosir
npm run typecheck       # Cek TypeScript
npm run build           # Build bundle produksi ke dist/
npm run cap:sync        # Build + sinkronisasi proyek Android Capacitor
```

## Build APK Gratis via GitHub Actions

1. Push proyek ini ke repository GitHub Anda (`main` atau `master`).
2. Buka tab **Actions** → pilih workflow **Build Android APK (KasirWarung Pro)**.
3. Setelah selesai, unduh artifact **`KasirWarung-Pro-debug-apk`** (`KasirWarung-Pro-debug.apk`) dan install di HP Android.
4. *(Opsional)* Tambahkan secrets `ANDROID_KEYSTORE`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, dan `ANDROID_KEY_PASSWORD` di GitHub Settings → Secrets untuk menghasilkan signed **`KasirWarung-Pro-release-apk`**.
