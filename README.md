# ☕ Kitchen Stock & Inventory System — Anak Panah Kopi Salatiga

Sistem manajemen inventaris dan pencatatan stok bahan baku dapur berbasis web untuk operasional harian **Outlet Anak Panah Kopi Salatiga** (Jl. Cemara II No. 12, Sidorejo, Kota Salatiga).

Aplikasi ini dirancang agar ringan diakses melalui **HP, tablet dapur, maupun laptop**, terhubung secara *real-time* ke **Supabase (PostgreSQL + Auth)**, serta dilengkapi pemindaian foto otomatis berbasis **Google Gemini Vision API**.

---

## ✨ Fitur Utama

### 1. Autentikasi & Pembagian Hak Akses Staf
* **Login Berbasis Akun & Jabatan:** Mendukung pemilihan profil staf dapur (*Admin, Head Kitchen, Kapten Kitchen, Senior Kitchen, Junior Kitchen, Cook Helper*) dengan autentikasi Supabase Auth.
* **Kontrol Akses Per Menu & Audit:** Admin dan Head Kitchen dapat menambah akun baru, mengatur halaman yang boleh diakses tiap staf, serta memberikan izin persetujuan audit & *Stock Opname*.
* **Auto-Refresh Token:** Pembaruan sesi token JWT otomatis di latar belakang agar operasional shift panjang tidak terputus.

### 2. Daftar Stok & Batch Tracking (FEFO)
* **Klasifikasi Bahan:** Pemisahan kategori bahan **Basah** dan **Kering** beserta batas minimum stok (*Aman*, *Menipis*, *Habis*).
* **Katalog Standar APK Salatiga:** Fitur isi cepat katalog bahan baku dapur dan unggah katalog otomatis via foto.
* **Edit Stok Langsung (Khusus Admin & Head Kitchen):** Penyesuaian angka stok sistem langsung dari menu Daftar Stok yang otomatis tercatat ke jurnal audit sebagai `ADJUSTMENT`.

### 3. Penerimaan Barang Masuk & Scan Surat Jalan AI
* **Otomatisasi Scan Surat Jalan (Kapital Logistik):** Unggah dan potong (*crop*) foto surat jalan menggunakan layar sentuh HP maupun mouse laptop.
* **Auto-Upscale & Peningkatan Kontras:** Resolusi gambar dari kamera HP ditingkatkan otomatis hingga `2200px` dengan penajaman kontras agar tulisan kecil terbaca akurat.
* **Dukungan Angka Desimal Indonesia & Anti-Duplikat:** Membaca akurat angka desimal berkoma (seperti `0,5 kg` menjadi `0.5 kg`), pemisah ribuan (`3.000` menjadi `3000`), serta menggabungkan otomatis item ganda menjadi satu baris.
* **Edit Jumlah Barang Masuk:** Koreksi langsung jumlah penerimaan barang setelah dikonfirmasi tanpa perlu mengetik ulang seluruh entri.

### 4. Pemakaian Bahan Akhir Shift & Scan Tally Mark
* Pencatatan pemakaian harian untuk **Shift Pagi, Shift Sore, dan Shift Malam** dengan pemotongan saldo otomatis berdasarkan urutan tanggal kedaluwarsa terdekat (**FEFO**).
* **Scan Lembar Daily Out Stock:** Membaca goresan turus (*tally mark*) maupun angka total tulisan tangan pada formulir kertas dapur.

### 5. Evaluasi Mingguan, Stock Opname Bulanan & Grafik
* **Grafik Pemakaian Bahan:** Visualisasi urutan bahan paling banyak keluar berdasarkan periode (*Hari Ini, Kemarin, Minggu Ini, Bulan Ini, atau Rentang Tanggal*) yang dapat diunduh sebagai **PNG** maupun **Excel**.
* **Evaluasi Mingguan & Stock Opname:** Pencocokan stok sistem vs stok fisik, penguncian arsip bulanan, serta ekspor laporan format **Excel (`.xls`)**.

---

## 🛠️ Teknologi yang Digunakan

* **Frontend:** React + Tailwind CSS
* **Backend & Database:** Supabase (PostgreSQL, Row Level Security, RPC Functions, Supabase Auth)
* **AI Vision OCR:** Google Gemini API (`gemini-3.8-flash`, `gemini-2.5-flash`, `gemini-3.5-flash-lite`)
* **Deployment:** Vercel

---

## 🚀 Panduan Instalasi & Konfigurasi

### 1. Clone Repository & Install Dependencies
```bash
git clone https://github.com/username-anda/kitchen-dashboard-apk.git
cd kitchen-dashboard-apk
npm install
```

### 2. Konfigurasi Database Supabase
1. Buat project baru di [Supabase](https://supabase.com).
2. Buka **SQL Editor** dan jalankan skrip pembuatan tabel (`profiles`, `inventory_items`, `inventory_stock`, `batch_balances`, `stock_transactions`, `weekly_evaluations`, `stock_opname_sessions`, `stock_opname_items`, `app_settings`) beserta fungsi RPC (`record_stock_in`, `record_shift_usage`, `record_stock_adjustment`, `reverse_stock_transaction`, `finalize_stock_opname`, `reset_kitchen_trial_data`).
3. Pada menu **Authentication → Providers → Email**, nonaktifkan opsi **Confirm email** agar akun staf yang dibuat dari dashboard dapat langsung digunakan login.

### 3. Konfigurasi Environment Variables
Buat file `.env` di folder utama (*root*) proyek dan isi dengan kredensial project Supabase Anda:
```env
VITE_SUPABASE_URL=https://project-id-anda.supabase.co
VITE_SUPABASE_ANON_KEY=anon-public-key-anda
```

### 4. Pengaturan API Key Google Gemini (Untuk Scan Foto)
* Dapatkan API Key dari [Google AI Studio](https://aistudio.google.com) (berawalan `AIzaSy...`).
* Login ke aplikasi sebagai **Admin** atau **Head Kitchen**, klik tombol **API Key Scan** di pojok kanan atas, lalu simpan kunci tersebut. Kunci akan tersinkron ke tabel `app_settings` di Supabase sehingga seluruh perangkat HP dan laptop dapur langsung dapat melakukan pemindaian foto.

### 5. Menjalankan Aplikasi Secara Lokal
```bash
npm run dev
```

---

## 📁 Struktur File Utama

```text
├── src/
│   └── App.jsx          # Kode utama aplikasi React (Auth, Dashboard, OCR Scanner, Laporan)
├── vercel.json          # Konfigurasi routing SPA untuk deployment Vercel
├── package.json         # Daftar dependensi proyek
└── README.md            # Dokumentasi proyek
```

---

## 📌 Catatan Operasional Dapur
* Gunakan fitur **Reset Data Masa Percobaan** di menu **Setting Akun** (khusus Admin & Head Kitchen) apabila ingin membersihkan transaksi uji coba sebelum mulai pencatatan stok operasional resmi.
* Selalu pastikan tanggal kedaluwarsa (*Expired Date*) diisi saat konfirmasi **Barang Masuk** agar sistem peringatan *batch* FEFO berjalan optimal.
