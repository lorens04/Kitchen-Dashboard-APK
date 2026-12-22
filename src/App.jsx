import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  LayoutDashboard,
  Package,
  PackagePlus,
  Utensils,
  Scale,
  ClipboardCheck,
  Search,
  Plus,
  Trash2,
  Edit3,
  X,
  Check,
  CheckCircle2,
  AlertTriangle,
  Calendar,
  Clock,
  Info,
  LogOut,
  UserCheck,
  Camera,
  Sparkles,
  FileSpreadsheet,
  Eye,
  Crop,
  ChevronDown,
  Lock,
  Coffee,
  BarChart3,
  Download,
  UserCog,
  ShieldCheck,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Database,
  History,
  Bell,
} from 'lucide-react';

// ============================================================================
// 1. KONFIGURASI SUPABASE & API KEY GEMINI (TERSIMPAN DI CLOUD & BROWSER)
// ============================================================================

const HARDCODED_SUPABASE_URL = 'https://nvispglwegtipoudgsck.supabase.co';
const HARDCODED_SUPABASE_ANON_KEY = 'sb_publishable_yRbMPRJ9dpqfdJw1TLRrtQ_vGvhmBgV';

const AI_SCAN_KEY_STORAGE = 'apk_kitchen_ai_scan_key';

let runtimeSharedApiKey = '';

const getSavedApiKey = () => {
  if (runtimeSharedApiKey && runtimeSharedApiKey.trim()) {
    return runtimeSharedApiKey.trim();
  }
  try {
    return (window.localStorage.getItem(AI_SCAN_KEY_STORAGE) || '').trim();
  } catch (_) {
    return '';
  }
};

const setSavedApiKey = (key) => {
  const cleaned = (key || '').trim();
  runtimeSharedApiKey = cleaned;
  try {
    if (cleaned) {
      window.localStorage.setItem(AI_SCAN_KEY_STORAGE, cleaned);
    } else {
      window.localStorage.removeItem(AI_SCAN_KEY_STORAGE);
    }
  } catch (_) {}
};

async function scanImageWithGemini(dataUrl, promptText) {
  const apiKey = getSavedApiKey();
  if (!apiKey) {
    throw new Error(
      'API Key Google Gemini belum diatur oleh Admin / Head Kitchen. Silakan hubungi Admin atau Head Kitchen untuk mengisi API Key Scan (AIzaSy...) sekali saja.'
    );
  }

  if (!apiKey.startsWith('AIza')) {
    throw new Error(
      'Format API Key tidak valid. Aplikasi ini hanya menggunakan API Key resmi Google Gemini (berawalan AIzaSy...).'
    );
  }

  const base64Data = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
  const mimeMatch = dataUrl.match(/^data:(image\/[a-zA-Z+]+);base64,/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';

  const geminiModels = ['gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-3.5-flash-lite'];
  let lastGeminiErr = 'Gagal memanggil Google Gemini Vision API.';

  for (const model of geminiModels) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 55000);

    const endpointUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
      apiKey
    )}`;

    try {
      const res = await fetch(endpointUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { text: promptText },
                {
                  inlineData: {
                    mimeType,
                    data: base64Data,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 8192,
            responseMimeType: 'application/json',
          },
        }),
      });

      clearTimeout(timeoutId);
      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        const parts = data?.candidates?.[0]?.content?.parts || [];
        const rawText = parts.map((p) => p?.text || '').join('\n').trim();
        const cleanedText = rawText.replace(/```json|```/gi, '').trim();

        try {
          const parsedJson = JSON.parse(cleanedText);
          if (Array.isArray(parsedJson)) {
            return { items: parsedJson };
          }
          return parsedJson;
        } catch (_) {
          const objectMatches = cleanedText.match(/\{[^{}]*"kode"[^{}]*\}/g) || [];
          if (objectMatches.length > 0) {
            const recovered = objectMatches
              .map((m) => {
                try {
                  return JSON.parse(m);
                } catch {
                  return null;
                }
              })
              .filter(Boolean);
            if (recovered.length > 0) {
              return { items: recovered };
            }
          }
          throw new Error(
            `Respons AI tidak berbentuk JSON valid (${cleanedText.slice(0, 120)}...)`
          );
        }
      }

      lastGeminiErr = data?.error?.message || `Gemini HTTP ${res.status} (${model})`;
      if (res.status === 400 || res.status === 403) break;
    } catch (err) {
      clearTimeout(timeoutId);
      lastGeminiErr =
        err?.name === 'AbortError'
          ? `Waktu tunggu habis (55 detik) pada ${model}, mencoba model cadangan...`
          : err?.message || lastGeminiErr;
    }
  }

  throw new Error(lastGeminiErr);
}

const getEnvVar = (key) => {
  try {
    if (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env[key]) {
      return String(import.meta.env[key]);
    }
  } catch (_) {}
  try {
    if (typeof process !== 'undefined' && process.env && process.env[key]) {
      return String(process.env[key]);
    }
  } catch (_) {}
  return '';
};

const SUPABASE_URL = (getEnvVar('VITE_SUPABASE_URL') || HARDCODED_SUPABASE_URL).trim();
const SUPABASE_ANON_KEY = (
  getEnvVar('VITE_SUPABASE_ANON_KEY') || HARDCODED_SUPABASE_ANON_KEY
).trim();

const IS_SUPABASE_CONFIGURED =
  SUPABASE_URL.startsWith('https://') &&
  !SUPABASE_URL.includes('GANTI-DENGAN-PROJECT-ID-ANDA') &&
  SUPABASE_ANON_KEY.length > 20 &&
  !SUPABASE_ANON_KEY.includes('GANTI-DENGAN-ANON-PUBLIC-KEY-ANDA');

function createSupabaseRestClient(baseUrl, anonKey, options = {}) {
  const cleanUrl = String(baseUrl || '').replace(/\/+$/, '');
  const persist = options?.auth?.persistSession !== false;
  const storageKey = `sb-${cleanUrl.replace(/[^a-z0-9]/gi, '')}-auth-token`;
  let memorySession = null;
  const listeners = new Set();

  const getStoredSession = () => {
    if (!persist) return memorySession;
    try {
      const raw = window.localStorage.getItem(storageKey);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return memorySession;
    }
  };

  const setStoredSession = (session, eventName = 'SIGNED_IN') => {
    memorySession = session;
    if (persist) {
      try {
        if (session) {
          window.localStorage.setItem(storageKey, JSON.stringify(session));
        } else {
          window.localStorage.removeItem(storageKey);
        }
      } catch (_) {}
    }
    listeners.forEach((cb) => {
      try {
        cb(eventName, session);
      } catch (_) {}
    });
  };

  const getHeaders = (extra = {}) => {
    const session = getStoredSession();
    const token = session?.access_token || anonKey;
    return {
      apikey: anonKey,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...extra,
    };
  };

  const auth = {
    async getSession() {
      return { data: { session: getStoredSession() }, error: null };
    },
    onAuthStateChange(callback) {
      listeners.add(callback);
      return {
        data: {
          subscription: {
            unsubscribe: () => listeners.delete(callback),
          },
        },
      };
    },
    async signInWithPassword({ email, password }) {
      const res = await fetch(`${cleanUrl}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { apikey: anonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      }).catch((networkErr) => ({
        ok: false,
        status: 0,
        json: async () => ({
          error_description:
            networkErr?.message === 'Failed to fetch'
              ? 'Tidak dapat terhubung ke server Supabase (periksa koneksi internet atau URL/Key Supabase Anda).'
              : networkErr?.message || 'Network error',
        }),
      }));
      const json = await res.json();
      if (!res.ok) {
        return {
          data: { user: null, session: null },
          error: { message: json.error_description || json.msg || 'Invalid login credentials' },
        };
      }
      const session = {
        access_token: json.access_token,
        refresh_token: json.refresh_token,
        user: json.user,
      };
      setStoredSession(session, 'SIGNED_IN');
      return { data: { user: json.user, session }, error: null };
    },
    async refreshSession() {
      const current = getStoredSession();
      if (!current?.refresh_token) {
        return { data: { user: null, session: null }, error: { message: 'No refresh token' } };
      }
      const res = await fetch(`${cleanUrl}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: { apikey: anonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: current.refresh_token }),
      }).catch(() => ({ ok: false, json: async () => ({}) }));
      const json = await res.json();
      if (!res.ok || !json?.access_token) {
        setStoredSession(null, 'SIGNED_OUT');
        return {
          data: { user: null, session: null },
          error: { message: json?.error_description || json?.msg || 'Sesi berakhir, silakan login ulang.' },
        };
      }
      const nextSession = {
        access_token: json.access_token,
        refresh_token: json.refresh_token || current.refresh_token,
        user: json.user || current.user,
      };
      setStoredSession(nextSession, 'TOKEN_REFRESHED');
      return { data: { user: nextSession.user, session: nextSession }, error: null };
    },
    async updateUser({ password }) {
      const res = await fetch(`${cleanUrl}/auth/v1/user`, {
        method: 'PUT',
        headers: getHeaders(),
        body: JSON.stringify({ password }),
      }).catch((networkErr) => ({
        ok: false,
        json: async () => ({ message: networkErr?.message || 'Network error' }),
      }));
      const json = await res.json();
      if (!res.ok) {
        return {
          data: { user: null },
          error: { message: json?.msg || json?.message || 'Gagal memperbarui password akun.' },
        };
      }
      return { data: { user: json }, error: null };
    },
    async signUp({ email, password, options: signUpOpts = {} }) {
      const res = await fetch(`${cleanUrl}/auth/v1/signup`, {
        method: 'POST',
        headers: { apikey: anonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, data: signUpOpts.data || {} }),
      });
      const json = await res.json();
      if (!res.ok) {
        return {
          data: { user: null, session: null },
          error: { message: json.msg || json.error_description || 'Gagal mendaftarkan akun' },
        };
      }
      const userObj = json.user || json;
      if (persist && json.access_token) {
        setStoredSession(
          { access_token: json.access_token, refresh_token: json.refresh_token, user: userObj },
          'SIGNED_IN'
        );
      }
      return { data: { user: userObj, session: json.access_token ? json : null }, error: null };
    },
    async signOut() {
      const session = getStoredSession();
      if (session?.access_token) {
        try {
          await fetch(`${cleanUrl}/auth/v1/logout`, {
            method: 'POST',
            headers: getHeaders(),
          });
        } catch (_) {}
      }
      setStoredSession(null, 'SIGNED_OUT');
      return { error: null };
    },
  };

  const from = (table) => {
    const state = {
      method: 'GET',
      selectCols: '*',
      filters: [],
      orderBy: null,
      limitCount: null,
      offsetCount: null,
      body: null,
      prefer: [],
      expectSingle: false,
      maybeSingle: false,
    };

    const builder = {
      select(cols = '*') {
        state.selectCols = cols.replace(/\s+/g, '');
        if (state.method !== 'GET') {
          state.prefer.push('return=representation');
        }
        return builder;
      },
      insert(rows) {
        state.method = 'POST';
        state.body = rows;
        return builder;
      },
      upsert(rows, opts = {}) {
        state.method = 'POST';
        state.body = rows;
        state.prefer.push('resolution=merge-duplicates');
        if (opts.onConflict) {
          state.filters.push(`on_conflict=${encodeURIComponent(opts.onConflict)}`);
        }
        return builder;
      },
      update(patch) {
        state.method = 'PATCH';
        state.body = patch;
        return builder;
      },
      delete() {
        state.method = 'DELETE';
        return builder;
      },
      eq(col, val) {
        state.filters.push(`${encodeURIComponent(col)}=eq.${encodeURIComponent(val)}`);
        return builder;
      },
      neq(col, val) {
        state.filters.push(`${encodeURIComponent(col)}=neq.${encodeURIComponent(val)}`);
        return builder;
      },
      in(col, vals) {
        const list = (vals || []).map((v) => `"${String(v).replace(/"/g, '\\"')}"`).join(',');
        state.filters.push(`${encodeURIComponent(col)}=in.(${encodeURIComponent(list)})`);
        return builder;
      },
      order(col, { ascending = true } = {}) {
        state.orderBy = `${encodeURIComponent(col)}.${ascending ? 'asc' : 'desc'}`;
        return builder;
      },
      limit(n) {
        state.limitCount = n;
        return builder;
      },
      range(from, to) {
        state.offsetCount = from;
        state.limitCount = to - from + 1;
        return builder;
      },
      single() {
        state.expectSingle = true;
        return builder;
      },
      maybeSingle() {
        state.maybeSingle = true;
        return builder;
      },
      async _execute() {
        const params = [];
        if (state.selectCols) params.push(`select=${state.selectCols}`);
        params.push(...state.filters);
        if (state.orderBy) params.push(`order=${state.orderBy}`);
        if (state.offsetCount !== null) params.push(`offset=${state.offsetCount}`);
        if (state.limitCount !== null) params.push(`limit=${state.limitCount}`);

        const url = `${cleanUrl}/rest/v1/${table}${params.length ? `?${params.join('&')}` : ''}`;
        const extraHeaders = {};
        if (state.prefer.length > 0) {
          extraHeaders.Prefer = state.prefer.join(',');
        }

        const runFetch = () =>
          fetch(url, {
            method: state.method,
            headers: getHeaders(extraHeaders),
            body: state.body !== null ? JSON.stringify(state.body) : undefined,
          }).catch((networkErr) => ({
            ok: false,
            status: 0,
            text: async () =>
              JSON.stringify({
                message:
                  networkErr?.message === 'Failed to fetch'
                    ? 'Gagal terhubung ke database Supabase (Failed to fetch).'
                    : networkErr?.message || 'Network error',
                code: 'NETWORK_ERROR',
              }),
          }));

        let res = await runFetch();
        let text = await res.text();
        let data = null;
        try {
          data = text ? JSON.parse(text) : null;
        } catch (_) {
          data = text;
        }

        const errMsgStr = String(data?.message || data?.error || '').toLowerCase();
        if (!res.ok && (res.status === 401 || errMsgStr.includes('jwt expired'))) {
          const refreshed = await auth.refreshSession();
          if (!refreshed.error) {
            res = await runFetch();
            text = await res.text();
            try {
              data = text ? JSON.parse(text) : null;
            } catch (_) {
              data = text;
            }
          }
        }

        if (!res.ok) {
          return {
            data: null,
            error: {
              message: data?.message || data?.error || `HTTP ${res.status}`,
              code: data?.code || String(res.status),
            },
          };
        }

        if (state.expectSingle || state.maybeSingle) {
          const item = Array.isArray(data) ? data[0] ?? null : data;
          if (state.expectSingle && !item) {
            return { data: null, error: { message: 'Row not found', code: 'PGRST116' } };
          }
          return { data: item, error: null };
        }

        return { data, error: null };
      },
      then(resolve, reject) {
        return builder._execute().then(resolve, reject);
      },
    };

    return builder;
  };

  const rpc = async (fnName, params = {}) => {
    const runRpcFetch = () =>
      fetch(`${cleanUrl}/rest/v1/rpc/${fnName}`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(params),
      }).catch((networkErr) => ({
        ok: false,
        status: 0,
        text: async () =>
          JSON.stringify({
            message:
              networkErr?.message === 'Failed to fetch'
                ? `Gagal memanggil RPC ${fnName} (koneksi ke Supabase terputus).`
                : networkErr?.message || 'Network error',
          }),
      }));

    let res = await runRpcFetch();
    let text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (_) {
      data = text;
    }

    const rpcErrStr = String(data?.message || data?.error || '').toLowerCase();
    if (!res.ok && (res.status === 401 || rpcErrStr.includes('jwt expired'))) {
      const refreshed = await auth.refreshSession();
      if (!refreshed.error) {
        res = await runRpcFetch();
        text = await res.text();
        try {
          data = text ? JSON.parse(text) : null;
        } catch (_) {
          data = text;
        }
      }
    }

    if (!res.ok) {
      return {
        data: null,
        error: { message: data?.message || data?.error || `RPC ${fnName} gagal` },
      };
    }
    return { data, error: null };
  };

  return { auth, from, rpc };
}

async function fetchAllStockTransactions(supabase) {
  const batchSize = 1000;
  let offset = 0;
  const allRows = [];

  while (true) {
    const { data, error } = await supabase
      .from('stock_transactions')
      .select('*')
      .order('created_at', { ascending: false })
      .range(offset, offset + batchSize - 1);

    if (error) {
      return { data: null, error };
    }

    const rows = Array.isArray(data) ? data : [];
    allRows.push(...rows);

    if (rows.length < batchSize) {
      break;
    }

    offset += batchSize;
  }

  return { data: allRows, error: null };
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function triggerLowStockPushNotification({ shift, staffName, date, alertItems }) {
  if (!Array.isArray(alertItems) || alertItems.length === 0) return;
  try {
    await fetch(`${SUPABASE_URL}/functions/v1/send-low-stock-push`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        apikey: SUPABASE_ANON_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        shift,
        staffName,
        date,
        alertItems,
      }),
    });
  } catch (err) {
    console.warn('Gagal mengirim push notification stok menipis:', err);
  }
}

const PRESET_STAFF_ACCOUNTS = [
  {
    id: 'preset-aurel',
    username: 'aurel',
    email: 'aurel@anakpanahkopi.co.id',
    name: 'Aurel',
    role: 'Admin',
    accessLabel: 'Akses Penuh',
    pin: '1111',
    canApproveAudit: true,
    canManageAccounts: true,
    allowedMenus: ['dashboard', 'grafik', 'stok', 'masuk', 'pemakaian', 'riwayat', 'evaluasi', 'opname'],
  },
  {
    id: 'preset-zaidan',
    username: 'zaidan',
    email: 'zaidan@anakpanahkopi.co.id',
    name: 'Zaidan',
    role: 'Head Kitchen',
    accessLabel: 'Akses Penuh',
    pin: '2222',
    canApproveAudit: true,
    canManageAccounts: true,
    allowedMenus: ['dashboard', 'grafik', 'stok', 'masuk', 'pemakaian', 'riwayat', 'evaluasi', 'opname'],
  },
  {
    id: 'preset-rico',
    username: 'rico',
    email: 'rico@anakpanahkopi.co.id',
    name: 'Rico',
    role: 'Kapten Kitchen',
    accessLabel: 'Operasional + Lihat Audit',
    pin: '3333',
    canApproveAudit: false,
    canManageAccounts: false,
    allowedMenus: ['dashboard', 'grafik', 'stok', 'masuk', 'pemakaian', 'riwayat', 'evaluasi', 'opname'],
  },
  {
    id: 'preset-loren',
    username: 'loren',
    email: 'loren@anakpanahkopi.co.id',
    name: 'Loren',
    role: 'Senior Kitchen',
    accessLabel: 'Operasional + Lihat Audit',
    pin: '4444',
    canApproveAudit: false,
    canManageAccounts: false,
    allowedMenus: ['dashboard', 'grafik', 'stok', 'masuk', 'pemakaian', 'riwayat', 'evaluasi', 'opname'],
  },
  {
    id: 'preset-danddy',
    username: 'danddy',
    email: 'danddy@anakpanahkopi.co.id',
    name: 'Danddy',
    role: 'Junior Kitchen',
    accessLabel: 'Operasional + Lihat Audit',
    pin: '5555',
    canApproveAudit: false,
    canManageAccounts: false,
    allowedMenus: ['dashboard', 'grafik', 'stok', 'masuk', 'pemakaian', 'riwayat', 'evaluasi', 'opname'],
  },
];

// ============================================================================
// 2. KONSTANTA, HAK AKSES & KATALOG REFERENSI APK SALATIGA
// ============================================================================
const CATEGORIES = ['Basah', 'Kering'];

const UNIT_OPTIONS = ['pcs', 'kg', 'g', 'L', 'ml', 'pack', 'box', 'btl', 'porsi', 'slice', 'loyang'];

const ALL_MENU_PERMISSIONS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'grafik', label: 'Grafik Pemakaian' },
  { id: 'stok', label: 'Daftar Stok' },
  { id: 'masuk', label: 'Barang Masuk' },
  { id: 'pemakaian', label: 'Pemakaian Shift' },
  { id: 'riwayat', label: 'History IN & OUT' },
  { id: 'evaluasi', label: 'Evaluasi Mingguan' },
  { id: 'opname', label: 'Stock Opname' },
];

const APK_SALATIGA_SEED_CATALOG = [
  { itemCode: 'PF-POU-GPK-001', name: 'AYAM GEPREK', category: 'Basah', unit: 'pcs', minStock: 15 },
  { itemCode: 'PF-POU-KMS-001', name: 'AYAM KREMES', category: 'Basah', unit: 'pcs', minStock: 15 },
  { itemCode: 'PF-POU-MDU-001', name: 'AYAM MADU', category: 'Basah', unit: 'pcs', minStock: 15 },
  { itemCode: 'PF-BEF-DBD-001', name: 'BEEF DABU DABU', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-BEF-MRG-001', name: 'BEEF MARANGGI', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-BEF-PTY-001', name: 'BEEF PATTY', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-BEF-PLN-100', name: 'BEEF PLAN @100g', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'BK-BRG-BUN-001', name: 'BURGER BUN', category: 'Kering', unit: 'pcs', minStock: 15 },
  { itemCode: 'PF-POU-CHP-050', name: 'CHICKEN CHOP @50G', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-POU-CHP-100', name: 'CHICKEN CHOP @100G', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-POU-CHP-150', name: 'CHICKEN CHOP @150G', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-POU-KTS-001', name: 'CHICKEN KATSU', category: 'Basah', unit: 'pcs', minStock: 15 },
  { itemCode: 'PF-POU-LEG-050', name: 'CHICKEN LEG @50G', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-POU-SHL-080', name: 'CHICKEN SHILLIN @80G', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-POU-SLT-001', name: 'CHICKEN SALTED', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-POU-WNG-001', name: 'CHICKEN WING', category: 'Basah', unit: 'pcs', minStock: 15 },
  { itemCode: 'PF-SFD-CMH-001', name: 'CUMI HITAM', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-SFD-CMP-003', name: 'CUMI PLATER @3PCS', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-BEF-SBT-001', name: 'DAGING SOTO BETAWI', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-SFD-DRI-050', name: 'DORI @50G', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-SFD-FBL-001', name: 'FISH BALL', category: 'Basah', unit: 'pcs', minStock: 15 },
  { itemCode: 'D-VGE-FFS-072', name: 'FRENCH FRIES @72G', category: 'Kering', unit: 'pcs', minStock: 15 },
  { itemCode: 'D-VGE-FFS-166', name: 'FRENCH FRIES @166G', category: 'Kering', unit: 'pcs', minStock: 15 },
  { itemCode: 'RF-DRY-MOZ-020', name: 'MOZZARELA @20G', category: 'Basah', unit: 'pcs', minStock: 15 },
  { itemCode: 'RF-DRY-KJS-001', name: 'KEJU SLICE', category: 'Basah', unit: 'pcs', minStock: 15 },
  { itemCode: 'SC-BLG-KTC-001', name: 'SAUCE BOLOGNAISE', category: 'Basah', unit: 'pcs', minStock: 10 },
];

function ApkLogoMark({ compact = false }) {
  return (
    <div className="inline-flex items-center gap-2.5 bg-[#2A201B] border border-[#4A382D] px-3 py-1.5 rounded-xl select-none">
      <span
        className={`font-black tracking-tighter text-white ${
          compact ? 'text-lg' : 'text-xl'
        }`}
      >
        APK
      </span>
      <div className="flex flex-col text-[8px] font-extrabold uppercase leading-tight text-[#D9A760]">
        <span>ANAK</span>
        <span>PANAH</span>
        <span>KOPI</span>
      </div>
    </div>
  );
}

// ============================================================================
// 3. HALAMAN LOGIN
// ============================================================================
function LoginPage({ supabaseClient, onLoginSuccess, onDemoLoginSuccess }) {
  const [staffOptions, setStaffOptions] = useState(PRESET_STAFF_ACCOUNTS);
  const [selectedStaffId, setSelectedStaffId] = useState(PRESET_STAFF_ACCOUNTS[0].id);
  const [pinOrPassword, setPinOrPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!supabaseClient) return;
    let isMounted = true;

    supabaseClient
      .from('profiles')
      .select('id, username, email, full_name, role, can_approve_audit, can_manage_accounts, allowed_menus')
      .order('created_at', { ascending: true })
      .then(({ data, error: fetchErr }) => {
        if (!isMounted || fetchErr || !Array.isArray(data) || data.length === 0) return;

        const merged = [...PRESET_STAFF_ACCOUNTS];
        data.forEach((p) => {
          const emailLower = (p.email || '').toLowerCase();
          const nameLower = (p.full_name || '').toLowerCase();
          const existingIdx = merged.findIndex(
            (m) =>
              (emailLower && m.email.toLowerCase() === emailLower) ||
              (nameLower && m.name.toLowerCase() === nameLower)
          );

          const isFullAccess =
            p.role === 'Admin' || p.role === 'Head Kitchen' || Boolean(p.can_approve_audit);
          const dynamicAcc = {
            id: p.id,
            username: p.username || (p.email || '').split('@')[0],
            email: p.email || '',
            name: p.full_name || 'Staf Dapur',
            role: p.role || 'Junior Kitchen',
            accessLabel: isFullAccess ? 'Akses Penuh' : 'Operasional + Lihat Audit',
            pin: existingIdx >= 0 ? merged[existingIdx].pin : '',
            canApproveAudit: Boolean(p.can_approve_audit),
            canManageAccounts: Boolean(p.can_manage_accounts),
            allowedMenus: Array.isArray(p.allowed_menus)
              ? p.allowed_menus
              : ['dashboard', 'grafik', 'stok', 'masuk', 'pemakaian', 'riwayat'],
          };

          if (existingIdx >= 0) {
            merged[existingIdx] = { ...merged[existingIdx], ...dynamicAcc };
          } else if (dynamicAcc.email) {
            merged.push(dynamicAcc);
          }
        });

        setStaffOptions(merged);
        setSelectedStaffId((prevId) =>
          merged.some((m) => m.id === prevId) ? prevId : merged[0].id
        );
      });

    return () => {
      isMounted = false;
    };
  }, [supabaseClient]);

  const selectedStaff =
    staffOptions.find((acc) => acc.id === selectedStaffId) || staffOptions[0];

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');

    try {
      const secret = pinOrPassword.trim();
      if (!secret) {
        throw new Error('Silakan masukkan PIN atau password akun terlebih dahulu.');
      }

      if (supabaseClient) {
        const { data, error: authError } = await supabaseClient.auth.signInWithPassword({
          email: selectedStaff.email,
          password: secret,
        });

        if (!authError && data?.user) {
          onLoginSuccess(data.user);
          return;
        }

        if (secret === selectedStaff.pin && onDemoLoginSuccess) {
          onDemoLoginSuccess(selectedStaff);
          return;
        }

        throw new Error(
          authError?.message === 'Invalid login credentials'
            ? 'Password tidak sesuai dengan akun di Supabase Auth. Silakan periksa kembali.'
            : authError?.message || 'Gagal memverifikasi akun.'
        );
      }

      if (secret !== selectedStaff.pin) {
        throw new Error('PIN akses tidak sesuai untuk akun yang dipilih.');
      }

      if (onDemoLoginSuccess) {
        onDemoLoginSuccess(selectedStaff);
      }
    } catch (err) {
      setError(err.message || 'Gagal masuk ke sistem.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#150F0C] flex items-center justify-center p-4 sm:p-6">
      <div className="max-w-4xl w-full bg-[#FAF6F0] rounded-3xl overflow-hidden shadow-2xl border border-[#3B2C23] grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-6 bg-gradient-to-br from-[#261B15] via-[#1C1512] to-[#120D0A] text-[#FAF5ED] p-7 sm:p-9 flex flex-col justify-between relative overflow-hidden">
          <div className="absolute -right-12 -bottom-12 w-56 h-56 rounded-full bg-[#C88A3B]/10 blur-2xl pointer-events-none" />
          <div className="absolute -left-10 top-1/3 w-40 h-40 rounded-full bg-[#9A6B2F]/10 blur-xl pointer-events-none" />

          <div className="space-y-5 relative z-10">
            <div className="flex flex-wrap items-center gap-3">
              <ApkLogoMark />
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#2E221B] border border-[#4A382D] text-[#D9A760] text-[11px] font-bold">
                <Coffee className="w-3.5 h-3.5" />
                <span>Kitchen & Back-Office System</span>
              </div>
            </div>
            <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight leading-[1.22] text-white">
              MANAJEMEN STOK KITCHEN
            </h1>
            <p className="text-xs text-[#CBBBA8] leading-relaxed">
              Pencatatan stok harian, penerimaan surat jalan Kapital Logistik, laporan pemakaian akhir shift, serta evaluasi & stock opname bulanan.
            </p>
          </div>

          <div className="pt-8 mt-8 border-t border-[#362820] space-y-1.5 relative z-10 text-xs">
            <p className="font-extrabold text-[#D9A760]">Outlet Anak Panah Kopi Salatiga</p>
            <p className="text-[11px] text-[#B7A694]">
              Jl. Cemara II No. 12, Sidorejo, Kota Salatiga • #anakpanahkopianaknegeri
            </p>
          </div>
        </div>

        <div className="lg:col-span-6 p-7 sm:p-9 flex flex-col justify-center space-y-5 bg-[#FAF6F0]">
          <div>
            <h2 className="text-xl font-extrabold text-[#1C1512]">Masuk ke Kitchen Stock</h2>
            <p className="text-[11px] text-[#6E5D4F] mt-0.5">
              Pilih nama dan jabatan Anda, lalu masukkan PIN / password untuk mulai bertugas.
            </p>
          </div>

          <form onSubmit={handleLoginSubmit} className="space-y-4 text-xs">
            <div>
              <label className="block font-bold text-[#4A3B31] mb-1.5">
                Pilih Akun & Jabatan
              </label>
              <div className="relative">
                <select
                  value={selectedStaffId}
                  onChange={(e) => {
                    setSelectedStaffId(e.target.value);
                    setError('');
                  }}
                  className="w-full appearance-none px-3.5 py-2.5 pr-9 bg-white text-slate-900 border-2 border-[#C88A3B] rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]/40 cursor-pointer"
                >
                  {staffOptions.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} — {acc.role} ({acc.accessLabel})
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-[#6E5D4F] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <div>
              <label className="block font-bold text-[#4A3B31] mb-1.5">
                PIN / Password Akun
              </label>
              <input
                type="password"
                required
                value={pinOrPassword}
                onChange={(e) => {
                  setPinOrPassword(e.target.value);
                  setError('');
                }}
                placeholder="Masukkan PIN atau password akun"
                className="w-full px-3.5 py-2.5 bg-white text-slate-900 border border-[#D8CBB8] rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
              />
            </div>

            {error && (
              <p className="text-rose-600 font-semibold bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-[#1C1512] hover:bg-[#2F231E] disabled:opacity-50 text-[#FAF5ED] font-extrabold shadow-sm transition-colors"
            >
              {submitting ? 'Memverifikasi Akun...' : `Masuk sebagai ${selectedStaff.name}`}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 4. KOMPONEN UTAMA APLIKASI (SUPABASE LIVE DATA & AUTH)
// ============================================================================
export default function App() {
  const supabase = useMemo(() => {
    if (!IS_SUPABASE_CONFIGURED) return null;
    return createSupabaseRestClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }, []);

  useEffect(() => {
    try {
      Object.keys(window.localStorage || {}).forEach((k) => {
        if (k.startsWith('sb-') && k.endsWith('-auth-token')) {
          window.localStorage.removeItem(k);
        }
      });
    } catch (_) {}
  }, []);

  const [authLoading, setAuthLoading] = useState(true);
  const [authUser, setAuthUser] = useState(null);
  const [isLocalDemoSession, setIsLocalDemoSession] = useState(false);
  const [currentUserProfile, setCurrentUserProfile] = useState(null);
  const [staffProfiles, setStaffProfiles] = useState([]);

  const [activeTab, setActiveTab] = useState('dashboard');
  const [items, setItems] = useState([]);
  const [batches, setBatches] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [weeklyEvaluations, setWeeklyEvaluations] = useState([]);
  const [soHistory, setSoHistory] = useState([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState('');
  const [notice, setNotice] = useState(null);
  const [cloudApiKeySynced, setCloudApiKeySynced] = useState(false);

  const showNotice = useCallback((title, message) => {
    setNotice({ title, message });
    setTimeout(() => {
      setNotice((prev) => (prev && prev.title === title ? null : prev));
    }, 5000);
  }, []);

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    let isMounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!isMounted) return;
      setAuthUser(data?.session?.user ?? null);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!isMounted) return;
      setAuthUser(session?.user ?? null);
      setAuthLoading(false);
    });

    const refreshTimer = setInterval(() => {
      supabase.auth.refreshSession().catch(() => {});
    }, 45 * 60 * 1000);

    return () => {
      isMounted = false;
      clearInterval(refreshTimer);
      subscription.unsubscribe();
    };
  }, [supabase]);

  const refreshAllData = useCallback(async () => {
    if (!supabase || !authUser || isLocalDemoSession) return;
    setDataLoading(true);
    setDataError('');

    try {
      const [
        myProfileRes,
        allProfilesRes,
        itemsRes,
        stockRes,
        batchesRes,
        trxRes,
        evalRes,
        soSessionsRes,
        soItemsRes,
        cloudKeyRes,
      ] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', authUser.id).maybeSingle(),
        supabase.from('profiles').select('*').order('created_at', { ascending: true }),
        supabase
          .from('inventory_items')
          .select('*')
          .eq('is_active', true)
          .order('name', { ascending: true }),
        supabase.from('inventory_stock').select('*'),
        supabase
          .from('batch_balances')
          .select('*')
          .order('expiry_date', { ascending: true }),
        fetchAllStockTransactions(supabase),
        supabase
          .from('weekly_evaluations')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(150),
        supabase
          .from('stock_opname_sessions')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(30),
        supabase.from('stock_opname_items').select('*'),
        supabase
          .from('app_settings')
          .select('value')
          .eq('key', 'gemini_api_key')
          .maybeSingle(),
      ]);

      if (!cloudKeyRes.error && cloudKeyRes.data?.value) {
        setSavedApiKey(cloudKeyRes.data.value);
        setCloudApiKeySynced(true);
      }

      if (itemsRes.error) throw new Error(itemsRes.error.message);

      const fallbackMeta = authUser.user_metadata || {};
      const presetMatch = PRESET_STAFF_ACCOUNTS.find(
        (p) => p.email.toLowerCase() === (authUser.email || '').toLowerCase()
      );
      const rawProfile = myProfileRes.data;

      const resolvedRole =
        rawProfile?.role || fallbackMeta.role || presetMatch?.role || 'Junior Kitchen';
      const isRolePrivileged = resolvedRole === 'Admin' || resolvedRole === 'Head Kitchen';

      const resolvedProfile = {
        id: authUser.id,
        email: authUser.email || '',
        name:
          rawProfile?.full_name ||
          fallbackMeta.full_name ||
          presetMatch?.name ||
          (authUser.email || '').split('@')[0],
        role: resolvedRole,
        canApproveAudit: Boolean(
          rawProfile?.can_approve_audit ?? fallbackMeta.can_approve_audit ?? isRolePrivileged
        ),
        canEditDailyHistory: Boolean(
          rawProfile?.can_edit_daily_history ??
            fallbackMeta.can_edit_daily_history ??
            rawProfile?.can_approve_audit ??
            fallbackMeta.can_approve_audit ??
            isRolePrivileged
        ),
        canManageAccounts: Boolean(
          rawProfile?.can_manage_accounts ?? fallbackMeta.can_manage_accounts ?? isRolePrivileged
        ),
        allowedMenus: Array.isArray(rawProfile?.allowed_menus)
          ? rawProfile.allowed_menus
          : Array.isArray(fallbackMeta.allowed_menus)
          ? fallbackMeta.allowed_menus
          : ['dashboard', 'grafik', 'stok', 'masuk', 'pemakaian', 'riwayat', 'evaluasi', 'opname'],
      };
      setCurrentUserProfile(resolvedProfile);

      if (!allProfilesRes.error && Array.isArray(allProfilesRes.data)) {
        setStaffProfiles(
          allProfilesRes.data.map((p) => ({
            id: p.id,
            email: p.email || '',
            name: p.full_name || 'Staf',
            role: p.role || 'Junior Kitchen',
            canApproveAudit: Boolean(p.can_approve_audit),
            canEditDailyHistory: Boolean(p.can_edit_daily_history ?? p.can_approve_audit),
            canManageAccounts: Boolean(p.can_manage_accounts),
            allowedMenus: Array.isArray(p.allowed_menus)
              ? p.allowed_menus
              : ['dashboard', 'grafik', 'stok', 'masuk', 'pemakaian', 'riwayat'],
          }))
        );
      }

      const stockMap = new Map();
      (stockRes.data || []).forEach((s) => {
        stockMap.set(s.item_id, Number(s.current_stock ?? 0));
      });

      const itemNameMap = new Map();
      const itemUnitMap = new Map();
      const normalizedItems = (itemsRes.data || []).map((it) => {
        itemNameMap.set(it.id, it.name);
        itemUnitMap.set(it.id, it.unit || '');
        return {
          id: it.id,
          itemCode: it.item_code,
          name: it.name,
          category: it.category || 'Basah',
          unit: it.unit || 'pcs',
          minStock: Number(it.min_stock ?? 0),
          stock: stockMap.has(it.id) ? stockMap.get(it.id) : 0,
        };
      });
      setItems(normalizedItems);

      const normalizedBatches = (batchesRes.data || []).map((b) => ({
        id: b.id,
        itemId: b.item_id,
        itemName: itemNameMap.get(b.item_id) || 'Barang',
        batchCode: b.batch_code,
        unit: b.unit || 'pcs',
        receivedDate: b.received_date,
        expiryDate: b.expiry_date,
        initialQty: Number(b.initial_qty ?? 0),
        remainingQty: Number(b.remaining_qty ?? 0),
      }));
      setBatches(normalizedBatches);

      const normalizedTrx = (trxRes.data || []).map((t) => {
        const rawType = (t.transaction_type || '').toUpperCase();
        let uiType = 'PENYESUAIAN';
        if (['IN', 'MASUK', 'STOCK_IN'].includes(rawType)) uiType = 'MASUK';
        else if (['OUT', 'PEMAKAIAN', 'USAGE', 'SHIFT_USAGE'].includes(rawType))
          uiType = 'PEMAKAIAN';
        else if (rawType === 'REVERSAL') uiType = 'REVERSAL';

        const rawQty = Number(t.quantity ?? 0);
        const signedQty =
          uiType === 'MASUK'
            ? Math.abs(rawQty)
            : uiType === 'PEMAKAIAN'
            ? -Math.abs(rawQty)
            : rawQty;

        return {
          id: t.id,
          itemId: t.item_id,
          itemName: itemNameMap.get(t.item_id) || 'Barang',
          type: uiType,
          qty: Math.abs(rawQty),
          signedQty,
          unit: t.unit || 'pcs',
          shift: t.shift || '',
          batchCode: t.batch_code || '',
          expiryDate: t.expiry_date || '',
          date: t.transaction_date || getTodayIso(),
          staff: t.performed_by_name || 'Staf Dapur',
          note: t.notes || '',
          isReversed: Boolean(t.is_reversed),
        };
      });
      setTransactions(normalizedTrx);

      setWeeklyEvaluations(
        (evalRes.data || []).map((ev) => ({
          ...ev,
          item_name: itemNameMap.get(ev.item_id) || 'Barang',
          item_unit: itemUnitMap.get(ev.item_id) || '',
        }))
      );

      const soItemsBySession = new Map();
      (soItemsRes.data || []).forEach((si) => {
        const list = soItemsBySession.get(si.session_id) || [];
        list.push({
          itemName: itemNameMap.get(si.item_id) || 'Barang',
          unit: '',
          systemStock: Number(si.system_stock ?? 0),
          physicalStock: Number(si.physical_stock ?? 0),
          diff: Number(si.variance ?? 0),
        });
        soItemsBySession.set(si.session_id, list);
      });

      const normalizedSO = (soSessionsRes.data || []).map((sess) => {
        const sessItems = soItemsBySession.get(sess.id) || [];
        return {
          id: sess.id,
          period: sess.period_label,
          date: sess.opname_date,
          staff: sess.performed_by_name || 'Admin',
          matchedCount: sessItems.filter((x) => x.diff === 0).length,
          discrepancyCount: sessItems.filter((x) => x.diff !== 0).length,
          items: sessItems,
        };
      });
      setSoHistory(normalizedSO);
    } catch (err) {
      const msg = String(err?.message || '');
      if (msg.toLowerCase().includes('jwt expired')) {
        await supabase.auth.signOut();
        setAuthUser(null);
        setCurrentUserProfile(null);
        return;
      }
      setDataError(msg || 'Gagal memuat data dari Supabase.');
    } finally {
      setDataLoading(false);
    }
  }, [supabase, authUser, isLocalDemoSession]);

  useEffect(() => {
    if (authUser && !isLocalDemoSession) {
      refreshAllData();
    } else if (!authUser && !isLocalDemoSession) {
      setCurrentUserProfile(null);
    }
  }, [authUser, isLocalDemoSession, refreshAllData]);

  const handleEnterLocalDemo = useCallback(
    (staffAcc) => {
      setIsLocalDemoSession(true);
      setAuthUser({ id: staffAcc.id, email: staffAcc.email });
      setCurrentUserProfile({
        id: staffAcc.id,
        email: staffAcc.email,
        name: staffAcc.name,
        role: staffAcc.role,
        canApproveAudit: Boolean(staffAcc.canApproveAudit),
        canEditDailyHistory: Boolean(
          staffAcc.canEditDailyHistory ?? staffAcc.canApproveAudit
        ),
        canManageAccounts: Boolean(staffAcc.canManageAccounts),
        allowedMenus: staffAcc.allowedMenus || [
          'dashboard',
          'grafik',
          'stok',
          'masuk',
          'pemakaian',
          'riwayat',
          'evaluasi',
          'opname',
        ],
      });
      setItems(
        APK_SALATIGA_SEED_CATALOG.map((it, idx) => ({
          id: `demo-${idx + 1}`,
          itemCode: it.itemCode,
          name: it.name,
          category: it.category,
          unit: it.unit,
          minStock: it.minStock,
          stock: 20,
        }))
      );
      showNotice(
        'Mode Simulasi Aktif',
        `Anda masuk sebagai ${staffAcc.name} (${staffAcc.role}) dengan data simulasi lokal.`
      );
    },
    [showNotice]
  );

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#1C1512] text-[#FAF5ED] flex items-center justify-center p-4">
        <div className="text-center space-y-3">
          <ApkLogoMark />
          <p className="text-xs text-[#C5B4A2]">Menghubungkan ke sistem inventaris dapur...</p>
        </div>
      </div>
    );
  }

  if (!authUser || !currentUserProfile) {
    return (
      <LoginPage
        supabaseClient={supabase}
        onLoginSuccess={(user) => {
          setIsLocalDemoSession(false);
          setAuthUser(user);
        }}
        onDemoLoginSuccess={handleEnterLocalDemo}
      />
    );
  }

  const canApproveAudit =
    currentUserProfile.role === 'Admin' ||
    currentUserProfile.role === 'Head Kitchen' ||
    Boolean(currentUserProfile.canApproveAudit);

  const canEditDailyHistory =
    currentUserProfile.role === 'Admin' ||
    currentUserProfile.role === 'Head Kitchen' ||
    Boolean(currentUserProfile.canEditDailyHistory) ||
    Boolean(currentUserProfile.canApproveAudit);

  const canManageAccounts =
    currentUserProfile.role === 'Admin' ||
    currentUserProfile.role === 'Head Kitchen' ||
    Boolean(currentUserProfile.canManageAccounts);

  const canEditDirectStock =
    currentUserProfile.role === 'Admin' || currentUserProfile.role === 'Head Kitchen';

  const rawAllowedMenuIds = currentUserProfile.allowedMenus || [
    'dashboard',
    'grafik',
    'stok',
    'masuk',
    'pemakaian',
    'riwayat',
    'evaluasi',
    'opname',
  ];

  const allowedMenuIds =
    currentUserProfile.role === 'Admin' || currentUserProfile.role === 'Head Kitchen'
      ? Array.from(new Set([...rawAllowedMenuIds, 'riwayat']))
      : rawAllowedMenuIds;

  const baseNavMenus = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'grafik', label: 'Grafik Pemakaian', icon: BarChart3 },
    { id: 'stok', label: 'Daftar Stok', icon: Package },
    { id: 'masuk', label: 'Barang Masuk', icon: PackagePlus },
    { id: 'pemakaian', label: 'Pemakaian Shift', icon: Utensils },
    {
      id: 'riwayat',
      label: 'History IN & OUT',
      icon: History,
      readOnlyTag: !canEditDailyHistory,
    },
    {
      id: 'evaluasi',
      label: 'Evaluasi Mingguan',
      icon: Scale,
      readOnlyTag: !canApproveAudit,
    },
    {
      id: 'opname',
      label: 'Stock Opname',
      icon: ClipboardCheck,
      readOnlyTag: !canApproveAudit,
    },
  ].filter((m) => allowedMenuIds.includes(m.id));

  const navMenus = canManageAccounts
    ? [...baseNavMenus, { id: 'akun', label: 'Setting Akun', icon: UserCog }]
    : baseNavMenus;

  const handleSaveSharedApiKey = async (newKey) => {
    const trimmed = String(newKey || '').trim();
    setSavedApiKey(trimmed);

    if (!supabase || isLocalDemoSession) {
      setCloudApiKeySynced(Boolean(trimmed));
      showNotice(
        trimmed ? 'API Key Tersimpan' : 'API Key Dihapus',
        trimmed
          ? 'API Key tersimpan di browser perangkat ini.'
          : 'API Key dihapus dari browser.'
      );
      return;
    }

    if (trimmed) {
      const { error } = await supabase.from('app_settings').upsert(
        {
          key: 'gemini_api_key',
          value: trimmed,
          updated_by: authUser?.id || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
      );
      if (error) {
        showNotice(
          'Tersimpan di Perangkat Ini',
          `Key disimpan lokal, namun gagal sinkron ke tabel app_settings: ${error.message}`
        );
        return;
      }
      setCloudApiKeySynced(true);
      showNotice(
        'API Key Tersimpan ke Cloud',
        'Seluruh HP dan laptop staf kini otomatis memakai API Key ini.'
      );
    } else {
      await supabase.from('app_settings').delete().eq('key', 'gemini_api_key');
      setCloudApiKeySynced(false);
      showNotice('API Key Dihapus', 'API Key dihapus dari cloud dan browser.');
    }
  };

  const handleAddItem = async (data) => {
    const cleanCode = String(data.itemCode || '').trim().toUpperCase();
    const existing = items.find(
      (it) => String(it.itemCode || '').trim().toUpperCase() === cleanCode
    );
    if (existing) {
      throw new Error(
        `Kode barang "${cleanCode}" sudah digunakan oleh "${existing.name}". Gunakan kode lain.`
      );
    }

    if (!supabase || isLocalDemoSession) {
      setItems((prev) => [
        {
          id: `local-${Date.now()}`,
          itemCode: cleanCode,
          name: data.name.toUpperCase(),
          category: data.category,
          unit: data.unit,
          minStock: Number(data.minStock || 0),
          stock: Number(data.stock || 0),
        },
        ...prev,
      ]);
      showNotice('Barang Ditambahkan', `${data.name} berhasil ditambahkan.`);
      return;
    }

    const { data: inserted, error } = await supabase
      .from('inventory_items')
      .insert({
        item_code: cleanCode,
        name: data.name.toUpperCase(),
        category: data.category,
        unit: data.unit,
        min_stock: Number(data.minStock || 0),
        is_active: true,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);

    if (Number(data.stock) > 0 && inserted?.id) {
      await supabase.rpc('record_stock_in', {
        p_item_id: inserted.id,
        p_quantity: Number(data.stock),
        p_unit: data.unit,
        p_batch_code: 'SALDO-AWAL',
        p_expiry_date: null,
        p_transaction_date: getTodayIso(),
        p_notes: 'Saldo awal pendaftaran barang baru',
      });
    }

    await refreshAllData();
    showNotice('Barang Ditambahkan', `${data.name.toUpperCase()} tersimpan ke Daftar Stok.`);
  };

  const handleBulkAddItems = async (list) => {
    for (const row of list) {
      await handleAddItem(row);
    }
  };

  const handleSeedApkCatalog = async () => {
    if (!supabase || isLocalDemoSession) {
      setItems(
        APK_SALATIGA_SEED_CATALOG.map((it, idx) => ({
          id: `seed-${idx + 1}`,
          itemCode: it.itemCode,
          name: it.name,
          category: it.category,
          unit: it.unit,
          minStock: it.minStock,
          stock: 0,
        }))
      );
      showNotice('Katalog APK Dimuat', 'Katalog dasar APK Salatiga berhasil dimuat.');
      return;
    }

    const existingCodes = new Set(items.map((i) => (i.itemCode || '').toUpperCase()));
    const toInsert = APK_SALATIGA_SEED_CATALOG.filter(
      (c) => !existingCodes.has(c.itemCode.toUpperCase())
    ).map((c) => ({
      item_code: c.itemCode,
      name: c.name,
      category: c.category,
      unit: c.unit,
      min_stock: c.minStock,
      is_active: true,
    }));

    if (toInsert.length === 0) {
      showNotice('Katalog Lengkap', 'Semua katalog dasar sudah tersedia.');
      return;
    }

    const { error } = await supabase.from('inventory_items').insert(toInsert);
    if (error) {
      showNotice('Gagal Mengisi Katalog', error.message);
      return;
    }
    await refreshAllData();
    showNotice('Katalog APK Salatiga Siap', `${toInsert.length} barang ditambahkan ke database.`);
  };

  const handleUpdateItem = async (updated) => {
    const cleanCode = String(updated.itemCode || '').trim().toUpperCase();
    const existing = items.find(
      (it) =>
        it.id !== updated.id &&
        String(it.itemCode || '').trim().toUpperCase() === cleanCode
    );
    if (existing) {
      throw new Error(
        `Kode barang "${cleanCode}" sudah digunakan oleh "${existing.name}".`
      );
    }

    const oldItem = items.find((i) => i.id === updated.id);
    const newStockVal = Number(updated.stock ?? oldItem?.stock ?? 0);
    const stockChanged =
      canEditDirectStock &&
      oldItem &&
      !Number.isNaN(newStockVal) &&
      newStockVal !== Number(oldItem.stock);

    if (!supabase || isLocalDemoSession) {
      setItems((prev) =>
        prev.map((it) =>
          it.id === updated.id
            ? {
                ...it,
                itemCode: cleanCode,
                name: updated.name.toUpperCase(),
                category: updated.category,
                unit: updated.unit,
                minStock: Number(updated.minStock || 0),
                stock: stockChanged ? Math.max(0, newStockVal) : it.stock,
              }
            : it
        )
      );
      showNotice('Barang Diperbarui', `${updated.name} berhasil diperbarui.`);
      return;
    }

    const { error } = await supabase
      .from('inventory_items')
      .update({
        item_code: cleanCode,
        name: updated.name.toUpperCase(),
        category: updated.category,
        unit: updated.unit,
        min_stock: Number(updated.minStock || 0),
        updated_at: new Date().toISOString(),
      })
      .eq('id', updated.id);

    if (error) throw new Error(error.message);

    if (stockChanged) {
      const { error: adjErr } = await supabase.rpc('record_stock_adjustment', {
        p_item_id: updated.id,
        p_new_physical_stock: Math.max(0, newStockVal),
        p_unit: updated.unit || oldItem.unit || 'pcs',
        p_transaction_date: getTodayIso(),
        p_reason: `Edit stok langsung (${oldItem.stock} → ${newStockVal}) oleh ${currentUserProfile.name}`,
      });
      if (adjErr) throw new Error(adjErr.message);
    }

    await refreshAllData();
    showNotice('Barang Diperbarui', `Perubahan untuk ${updated.name.toUpperCase()} tersimpan.`);
  };

  const handleDeleteItem = async (id) => {
    if (!supabase || isLocalDemoSession) {
      setItems((prev) => prev.filter((i) => i.id !== id));
      showNotice('Barang Dihapus', 'Barang dinonaktifkan dari Daftar Stok.');
      return;
    }
    const { error } = await supabase
      .from('inventory_items')
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) {
      showNotice('Gagal Menghapus', error.message);
      return;
    }
    await refreshAllData();
    showNotice('Barang Dihapus', 'Barang telah dinonaktifkan dari Daftar Stok.');
  };

  const handleBulkDeleteItems = async (ids) => {
    if (!ids || ids.length === 0) return;
    if (!supabase || isLocalDemoSession) {
      setItems((prev) => prev.filter((i) => !ids.includes(i.id)));
      showNotice('Hapus Massal Selesai', `${ids.length} barang dihapus.`);
      return;
    }
    const { error } = await supabase
      .from('inventory_items')
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .in('id', ids);
    if (error) {
      showNotice('Gagal Hapus Massal', error.message);
      return;
    }
    await refreshAllData();
    showNotice('Hapus Massal Selesai', `${ids.length} barang dinonaktifkan.`);
  };

  const handleConfirmStockIn = async ({ date, note, entries }) => {
    if (!supabase || isLocalDemoSession) {
      setItems((prev) =>
        prev.map((it) => {
          const sum = entries
            .filter((e) => e.itemId === it.id)
            .reduce((s, e) => s + Number(e.qty || 0), 0);
          return sum > 0 ? { ...it, stock: Number(it.stock || 0) + sum } : it;
        })
      );
      showNotice('Barang Masuk Tersimpan', `${entries.length} barang dicatat (Mode Demo).`);
      return;
    }

    for (const entry of entries) {
      const { error } = await supabase.rpc('record_stock_in', {
        p_item_id: entry.itemId,
        p_quantity: Number(entry.qty),
        p_unit: entry.unit || 'pcs',
        p_batch_code: entry.batchCode || 'DO-MASUK',
        p_expiry_date: entry.expiryDate || null,
        p_transaction_date: date || getTodayIso(),
        p_notes: note || 'Penerimaan Barang Masuk',
      });
      if (error) {
        throw new Error(error.message);
      }
    }

    await refreshAllData();
    showNotice(
      'Barang Masuk Tersimpan',
      `${entries.length} item barang masuk berhasil disimpan ke database.`
    );
  };

  const handleSubmitUsage = async ({ date, shift, entries }) => {
    if (!supabase || isLocalDemoSession) {
      setItems((prev) =>
        prev.map((it) => {
          const sum = entries
            .filter((e) => e.itemId === it.id)
            .reduce((s, e) => s + Number(e.qty || 0), 0);
          return sum > 0
            ? { ...it, stock: Number((Number(it.stock || 0) - sum).toFixed(3)) }
            : it;
        })
      );
      showNotice(`Pemakaian Shift ${shift} Tersimpan`, `${entries.length} item dicatat.`);
      return;
    }

    for (const entry of entries) {
      const { error } = await supabase.rpc('record_shift_usage', {
        p_item_id: entry.itemId,
        p_quantity: Number(entry.qty),
        p_unit: entry.unit || 'pcs',
        p_shift: shift,
        p_transaction_date: date || getTodayIso(),
        p_notes: entry.note || `Pemakaian Shift ${shift}`,
      });
      if (error) {
        throw new Error(error.message);
      }
    }

    await refreshAllData();

    const usedByItem = new Map();
    entries.forEach((e) => {
      usedByItem.set(e.itemId, (usedByItem.get(e.itemId) || 0) + Number(e.qty || 0));
    });
    const alertItems = [];
    usedByItem.forEach((usedQty, itemId) => {
      const item = items.find((it) => it.id === itemId);
      if (!item) return;
      const newStock = Number((Number(item.stock || 0) - usedQty).toFixed(3));
      const minStock = Number(item.minStock ?? 0);
      if (newStock <= minStock) {
        alertItems.push({
          itemId: item.id,
          itemCode: item.itemCode,
          name: item.name,
          unit: item.unit,
          newStock,
          minStock,
          usedQty,
          status: newStock <= 0 ? 'HABIS' : 'MENIPIS',
        });
      }
    });
    if (alertItems.length > 0) {
      triggerLowStockPushNotification({
        shift,
        staffName: currentUserProfile.name,
        date: date || getTodayIso(),
        alertItems,
      });
    }

    showNotice(
      `Pemakaian Shift ${shift} Tersimpan`,
      `${entries.length} pemakaian bahan berhasil dicatat ke database melalui RPC record_shift_usage.`
    );
  };

  const handleEnablePushNotifications = async () => {
    try {
      if (
        typeof window === 'undefined' ||
        !('serviceWorker' in navigator) ||
        !('PushManager' in window) ||
        !('Notification' in window)
      ) {
        showNotice(
          'Browser Tidak Mendukung',
          'Perangkat atau browser ini belum mendukung Web Push Notification.'
        );
        return;
      }

      if (!supabase || isLocalDemoSession) {
        showNotice(
          'Login Diperlukan',
          'Aktifkan notifikasi saat terhubung ke database Supabase (bukan mode demo).'
        );
        return;
      }

      const vapidKey = (import.meta.env.VITE_VAPID_PUBLIC_KEY || '').trim();
      if (!vapidKey) {
        showNotice(
          'Konfigurasi Belum Lengkap',
          'VITE_VAPID_PUBLIC_KEY belum diatur pada environment aplikasi.'
        );
        return;
      }

      const reg = await navigator.serviceWorker.register('/sw.js');
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        showNotice(
          'Izin Notifikasi Ditolak',
          'Silakan izinkan notifikasi di pengaturan browser agar peringatan stok dapat tampil.'
        );
        return;
      }

      const readyReg = reg.active ? reg : await navigator.serviceWorker.ready;
      const existingSub = await readyReg.pushManager.getSubscription();
      const sub =
        existingSub ||
        (await readyReg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey),
        }));

      const subJson = sub.toJSON();
      const endpoint = subJson?.endpoint || '';
      const p256dh = subJson?.keys?.p256dh || '';
      const auth = subJson?.keys?.auth || '';

      if (!endpoint || !p256dh || !auth) {
        showNotice(
          'Gagal Berlangganan Notifikasi',
          'Data langganan push dari browser tidak lengkap.'
        );
        return;
      }

      const { error } = await supabase
        .from('push_subscriptions')
        .upsert(
          {
            endpoint,
            p256dh,
            auth,
          },
          { onConflict: 'endpoint' }
        );

      if (error) {
        showNotice('Gagal Menyimpan Notifikasi', error.message);
        return;
      }

      showNotice(
        'Notifikasi Aktif',
        'Perangkat ini akan menerima peringatan stok menipis/habis.'
      );
    } catch (err) {
      showNotice(
        'Gagal Mengaktifkan Notifikasi',
        err?.message || 'Terjadi kesalahan saat mengaktifkan push notification.'
      );
    }
  };

  const handleCreateUserAccount = async ({
    email,
    password,
    name,
    role,
    allowedMenus,
    canApproveAudit: approveFlag,
  }) => {
    if (!supabase || isLocalDemoSession) {
      setStaffProfiles((prev) => [
        ...prev,
        {
          id: `local-user-${Date.now()}`,
          email,
          name,
          role,
          allowedMenus,
          canApproveAudit: approveFlag,
          canManageAccounts: ['Admin', 'Head Kitchen'].includes(role),
        },
      ]);
      showNotice('Akun Dibuat', `Akun ${name} ditambahkan (Mode Demo).`);
      return;
    }

    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: name,
          role,
          can_approve_audit: Boolean(approveFlag),
          can_manage_accounts: ['Admin', 'Head Kitchen'].includes(role),
          allowed_menus: allowedMenus,
        },
      },
    });

    if (error) throw new Error(error.message);
    await refreshAllData();
    showNotice('Akun Baru Terdaftar', `Akun ${name} (${role}) berhasil dibuat di Supabase Auth.`);
  };

  const handleUpdateUserProfile = async (updated) => {
    const cleanNewPassword = String(updated.newPassword || '').trim();
    if (cleanNewPassword && cleanNewPassword.length < 6) {
      throw new Error('Password baru minimal harus 6 karakter.');
    }

    if (!supabase || isLocalDemoSession) {
      setStaffProfiles((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      showNotice(
        'Hak Akses Diperbarui',
        cleanNewPassword
          ? `Perubahan & password baru untuk ${updated.name} disimpan.`
          : `Perubahan untuk ${updated.name} disimpan.`
      );
      return;
    }

    const { error } = await supabase
      .from('profiles')
      .update({
        full_name: updated.name,
        role: updated.role,
        can_approve_audit: Boolean(updated.canApproveAudit),
        can_manage_accounts: ['Admin', 'Head Kitchen'].includes(updated.role),
        allowed_menus: updated.allowedMenus,
        updated_at: new Date().toISOString(),
      })
      .eq('id', updated.id);

    if (error) throw new Error(error.message);

    if (cleanNewPassword) {
      if (updated.id === authUser?.id) {
        const { error: selfPwdErr } = await supabase.auth.updateUser({
          password: cleanNewPassword,
        });
        if (selfPwdErr) {
          throw new Error(`Profil disimpan, namun gagal mengubah password: ${selfPwdErr.message}`);
        }
      } else {
        const { error: adminPwdErr } = await supabase.rpc('admin_update_user_password', {
          p_target_user_id: updated.id,
          p_new_password: cleanNewPassword,
        });
        if (adminPwdErr) {
          throw new Error(
            `Profil disimpan, namun gagal mengubah password staf (${adminPwdErr.message}). Pastikan fungsi RPC admin_update_user_password sudah dijalankan di SQL Editor Supabase.`
          );
        }
      }
    }

    await refreshAllData();
    showNotice(
      'Akun & Hak Akses Diperbarui',
      cleanNewPassword
        ? `Hak akses dan password baru untuk ${updated.name} berhasil diperbarui.`
        : `Perubahan hak akses ${updated.name} berhasil disimpan.`
    );
  };

  const handleDeleteUserProfile = async (id) => {
    if (!supabase || isLocalDemoSession) {
      setStaffProfiles((prev) => prev.filter((p) => p.id !== id));
      showNotice('Profil Dihapus', 'Profil staf telah dihapus.');
      return;
    }
    const { error } = await supabase.from('profiles').delete().eq('id', id);
    if (error) {
      showNotice('Gagal Menghapus Profil', error.message);
      return;
    }
    await refreshAllData();
    showNotice('Profil Dihapus', 'Profil staf telah dihapus dari daftar.');
  };

  const handleResetTrialData = async ({ deleteCatalogItems }) => {
    if (!supabase || isLocalDemoSession) {
      setTransactions([]);
      setBatches([]);
      setWeeklyEvaluations([]);
      setSoHistory([]);
      if (deleteCatalogItems) setItems([]);
      else setItems((prev) => prev.map((it) => ({ ...it, stock: 0 })));
      showNotice('Data Direset', 'Seluruh data percobaan telah dibersihkan.');
      return;
    }

    const { error } = await supabase.rpc('reset_kitchen_trial_data', {
      p_delete_items: Boolean(deleteCatalogItems),
    });

    if (error) {
      const dummyId = '00000000-0000-0000-0000-000000000000';
      await supabase.from('stock_opname_items').delete().neq('id', dummyId);
      await supabase.from('stock_opname_sessions').delete().neq('id', dummyId);
      await supabase.from('weekly_evaluations').delete().neq('id', dummyId);
      await supabase.from('stock_transactions').delete().neq('id', dummyId);
      await supabase.from('batch_balances').delete().neq('id', dummyId);

      if (deleteCatalogItems) {
        await supabase.from('inventory_stock').delete().neq('item_id', dummyId);
        const { error: delItemsErr } = await supabase
          .from('inventory_items')
          .delete()
          .neq('id', dummyId);
        if (delItemsErr) throw new Error(delItemsErr.message);
      } else {
        const { error: zeroStockErr } = await supabase
          .from('inventory_stock')
          .update({ current_stock: 0, updated_at: new Date().toISOString() })
          .neq('item_id', dummyId);
        if (zeroStockErr) throw new Error(zeroStockErr.message);
      }
    }

    await refreshAllData();
    showNotice(
      'Reset Data Selesai',
      deleteCatalogItems
        ? 'Seluruh transaksi percobaan dan daftar katalog barang telah dikosongkan.'
        : 'Seluruh transaksi percobaan dibersihkan dan saldo stok direset menjadi 0.'
    );
  };

  const handleReverseTransaction = async (trx, reversalReason) => {
    if (!supabase || isLocalDemoSession) {
      setTransactions((prev) =>
        prev.map((t) => (t.id === trx.id ? { ...t, isReversed: true } : t))
      );
      setItems((prev) =>
        prev.map((it) =>
          it.id === trx.itemId
            ? { ...it, stock: Number((Number(it.stock) - Number(trx.signedQty)).toFixed(3)) }
            : it
        )
      );
      showNotice('Transaksi Dibatalkan', `Transaksi "${trx.itemName}" telah dibatalkan.`);
      return;
    }
    const { error } = await supabase.rpc('reverse_stock_transaction', {
      p_transaction_id: trx.id,
      p_reason: reversalReason || `Koreksi / Reversal oleh ${currentUserProfile.name}`,
    });

    if (error) {
      showNotice('Gagal Melakukan Reversal', error.message);
      return;
    }

    await refreshAllData();
    showNotice(
      'Transaksi Dibatalkan (Reversal)',
      `Transaksi pembalik untuk "${trx.itemName}" telah dicatat tanpa menghapus jejak audit.`
    );
  };

  const handleBulkReverseTransactions = async (trxList, reversalReason) => {
    if (!Array.isArray(trxList) || trxList.length === 0) return;

    if (!supabase || isLocalDemoSession) {
      const targetIds = new Set(trxList.map((t) => t.id));
      const deltaByItem = {};
      trxList.forEach((trx) => {
        deltaByItem[trx.itemId] =
          (deltaByItem[trx.itemId] || 0) + Number(trx.signedQty || 0);
      });

      setTransactions((prev) =>
        prev.map((t) => (targetIds.has(t.id) ? { ...t, isReversed: true } : t))
      );
      setItems((prev) =>
        prev.map((it) =>
          deltaByItem[it.id] !== undefined
            ? {
                ...it,
                stock: Number((Number(it.stock) - deltaByItem[it.id]).toFixed(3)),
              }
            : it
        )
      );
      showNotice(
        'Reversal Massal Selesai',
        `${trxList.length} transaksi pemakaian berhasil dikembalikan.`
      );
      return;
    }

    for (const trx of trxList) {
      const { error } = await supabase.rpc('reverse_stock_transaction', {
        p_transaction_id: trx.id,
        p_reason: reversalReason || `Reversal massal oleh ${currentUserProfile.name}`,
      });
      if (error) throw new Error(`Gagal reversal ${trx.itemName}: ${error.message}`);
    }

    await refreshAllData();
    showNotice(
      'Reversal Massal Selesai',
      `${trxList.length} transaksi pemakaian berhasil dikembalikan.`
    );
  };

  const handleEditStockInTransaction = async (
    trx,
    { newQty, newUnit, newBatchCode, newExpiryDate, editReason }
  ) => {
    const parsedQty = Number(newQty);
    if (Number.isNaN(parsedQty) || parsedQty <= 0) {
      throw new Error('Jumlah barang masuk yang baru harus lebih dari 0.');
    }

    if (!supabase || isLocalDemoSession) {
      const diff = parsedQty - Number(trx.qty || 0);
      setItems((prev) =>
        prev.map((it) =>
          it.id === trx.itemId
            ? { ...it, stock: Math.max(0, Number(it.stock) + diff) }
            : it
        )
      );
      setTransactions((prev) =>
        prev.map((t) =>
          t.id === trx.id
            ? {
                ...t,
                qty: parsedQty,
                signedQty: parsedQty,
                unit: newUnit || t.unit,
                batchCode: newBatchCode ?? t.batchCode,
                expiryDate: newExpiryDate || t.expiryDate,
              }
            : t
        )
      );
      showNotice(
        'Barang Masuk Diperbarui',
        `Jumlah "${trx.itemName}" diubah dari ${trx.qty} menjadi ${parsedQty} ${newUnit || trx.unit}.`
      );
      return;
    }

    const { error: revErr } = await supabase.rpc('reverse_stock_transaction', {
      p_transaction_id: trx.id,
      p_reason:
        editReason ||
        `Edit jumlah barang masuk (${trx.qty} → ${parsedQty} ${newUnit || trx.unit}) oleh ${currentUserProfile.name}`,
    });

    if (revErr) {
      throw new Error(`Gagal membatalkan entri lama: ${revErr.message}`);
    }

    const { error: inErr } = await supabase.rpc('record_stock_in', {
      p_item_id: trx.itemId,
      p_quantity: parsedQty,
      p_unit: newUnit || trx.unit,
      p_batch_code: newBatchCode || trx.batchCode || 'DO-KOREKSI',
      p_expiry_date: newExpiryDate || trx.expiryDate || null,
      p_transaction_date: trx.date || getTodayIso(),
      p_notes: `Koreksi Barang Masuk (${trx.qty} → ${parsedQty}): ${
        editReason || 'Penyesuaian jumlah'
      }`,
    });

    if (inErr) {
      throw new Error(`Gagal menyimpan jumlah baru: ${inErr.message}`);
    }

    await refreshAllData();
    showNotice(
      'Jumlah Barang Masuk Diperbarui',
      `"${trx.itemName}" disesuaikan dari ${trx.qty} menjadi ${parsedQty} ${newUnit || trx.unit}.`
    );
  };

  const handleEditUsageTransaction = async (
    trx,
    { newQty, newUnit, newShift, newNote, editReason }
  ) => {
    if (!canEditDailyHistory) {
      throw new Error('Anda tidak memiliki izin untuk mengedit riwayat pemakaian (OUT).');
    }

    const parsedQty = Number(newQty);
    if (Number.isNaN(parsedQty) || parsedQty <= 0) {
      throw new Error('Jumlah pemakaian (OUT) yang baru harus lebih dari 0.');
    }

    if (!supabase || isLocalDemoSession) {
      const diff = parsedQty - Number(trx.qty || 0);
      setItems((prev) =>
        prev.map((it) =>
          it.id === trx.itemId
            ? { ...it, stock: Math.max(0, Number((Number(it.stock || 0) - diff).toFixed(3))) }
            : it
        )
      );
      setTransactions((prev) =>
        prev.map((t) =>
          t.id === trx.id
            ? {
                ...t,
                qty: parsedQty,
                signedQty: -Math.abs(parsedQty),
                unit: newUnit || t.unit,
                shift: newShift || t.shift,
                note: newNote ?? t.note,
              }
            : t
        )
      );
      showNotice(
        'Pemakaian (OUT) Diperbarui',
        `Jumlah "${trx.itemName}" diubah dari ${trx.qty} menjadi ${parsedQty} ${newUnit || trx.unit}.`
      );
      return;
    }

    const { error: revErr } = await supabase.rpc('reverse_stock_transaction', {
      p_transaction_id: trx.id,
      p_reason:
        editReason ||
        `Edit jumlah pemakaian (${trx.qty} → ${parsedQty} ${newUnit || trx.unit}) oleh ${currentUserProfile.name}`,
    });

    if (revErr) {
      throw new Error(`Gagal membatalkan entri pemakaian lama: ${revErr.message}`);
    }

    const { error: outErr } = await supabase.rpc('record_shift_usage', {
      p_item_id: trx.itemId,
      p_quantity: parsedQty,
      p_unit: newUnit || trx.unit,
      p_shift: newShift || trx.shift || 'Sore',
      p_transaction_date: trx.date || getTodayIso(),
      p_notes: `Koreksi Pemakaian (${trx.qty} → ${parsedQty}): ${
        newNote || editReason || 'Penyesuaian jumlah'
      }`,
    });

    if (outErr) {
      throw new Error(`Gagal menyimpan jumlah pemakaian baru: ${outErr.message}`);
    }

    await refreshAllData();
    showNotice(
      'Jumlah Pemakaian (OUT) Diperbarui',
      `"${trx.itemName}" disesuaikan dari ${trx.qty} menjadi ${parsedQty} ${newUnit || trx.unit}.`
    );
  };

  const handleSaveWeeklyEvaluation = async ({
    startDate,
    evalDate,
    rows,
    applyStockAdjustment,
  }) => {
    if (!supabase || isLocalDemoSession) {
      showNotice('Evaluasi Tersimpan', 'Hasil evaluasi dicatat.');
      return;
    }

    const evalRecords = rows.map((r) => ({
      period_start: startDate,
      evaluation_date: evalDate,
      item_id: r.item.id,
      system_stock: Number(r.systemStock),
      physical_stock: Number(r.physicalStock),
      variance: Number(r.diff),
      reason: r.reason || (r.diff === 0 ? 'Sesuai' : 'Selisih evaluasi mingguan'),
      evaluated_by: authUser.id,
      evaluated_by_name: `${currentUserProfile.name} (${currentUserProfile.role})`,
      adjustment_applied: Boolean(applyStockAdjustment && r.diff !== 0),
    }));

    const { error: evalErr } = await supabase.from('weekly_evaluations').insert(evalRecords);
    if (evalErr) {
      throw new Error(`Gagal menyimpan evaluasi mingguan: ${evalErr.message}`);
    }

    const rowsWithDiff = rows.filter((r) => r.diff !== 0);
    if (applyStockAdjustment && rowsWithDiff.length > 0) {
      for (const r of rowsWithDiff) {
        const { error: adjErr } = await supabase.rpc('record_stock_adjustment', {
          p_item_id: r.item.id,
          p_new_physical_stock: Number(r.physicalStock),
          p_unit: r.item.unit,
          p_transaction_date: evalDate,
          p_reason: `Evaluasi Mingguan: ${r.reason || 'Penyesuaian hasil hitung fisik'}`,
        });

        if (adjErr) {
          throw new Error(`Gagal menyesuaikan stok ${r.item.name}: ${adjErr.message}`);
        }
      }
    }

    await refreshAllData();
    showNotice(
      'Evaluasi Mingguan Tersimpan',
      applyStockAdjustment && rowsWithDiff.length > 0
        ? `Evaluasi disimpan dan ${rowsWithDiff.length} selisih stok telah disesuaikan via RPC.`
        : 'Hasil evaluasi mingguan tersimpan ke database tanpa mengubah stok.'
    );
  };

  const handleFinalizeSO = async ({ startDate, soDate, periodLabel, adjustToSystem, rows }) => {
    if (!supabase || isLocalDemoSession) {
      showNotice(`Stock Opname ${periodLabel}`, 'Arsip SO disimpan.');
      return;
    }

    const itemsPayload = rows.map((r) => ({
      item_id: r.item.id,
      system_stock: Number(r.systemStock),
      physical_stock: Number(r.physicalStock),
      variance: Number(r.diff),
      notes: r.status,
    }));

    const { error } = await supabase.rpc('finalize_stock_opname', {
      p_period_start: startDate,
      p_opname_date: soDate,
      p_period_label: periodLabel,
      p_adjust_to_system: Boolean(adjustToSystem),
      p_items: itemsPayload,
    });

    if (error) {
      throw new Error(`Gagal finalisasi Stock Opname: ${error.message}`);
    }

    await refreshAllData();
    showNotice(
      `Stock Opname ${periodLabel} Dikunci`,
      'Laporan Stock Opname telah tersimpan permanen di Supabase.'
    );
  };

  const activeTitleMap = {
    dashboard: 'Dashboard Operasional Dapur',
    grafik: 'Grafik Barang Paling Banyak Keluar',
    stok: 'Daftar Stok Bahan Baku',
    masuk: 'Penerimaan Barang Masuk',
    pemakaian: 'Laporan Pemakaian Shift',
    riwayat: 'History Harian Barang Masuk (IN) & Keluar (OUT)',
    evaluasi: 'Evaluasi Stok Mingguan',
    opname: 'Stock Opname Bulanan',
    akun: 'Setting Akun & Hak Akses User',
  };

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#1C1512] flex flex-col lg:flex-row">
      <aside className="lg:w-64 lg:sticky lg:top-0 lg:h-screen bg-[#1C1512] text-[#FAF5ED] flex flex-col justify-between shrink-0 border-b lg:border-b-0 lg:border-r border-[#33261F] z-20">
        <div className="p-5 space-y-6 lg:flex-1 lg:overflow-y-auto">
          <div className="flex items-center justify-between lg:block">
            <ApkLogoMark compact />
            <p className="text-[11px] text-[#B8A592] mt-1.5 hidden lg:block">
              Kitchen Inventory • Salatiga
            </p>
          </div>

          <nav className="flex lg:flex-col gap-1.5 overflow-x-auto pb-1 lg:pb-0">
            {navMenus.map((menu) => {
              const Icon = menu.icon;
              const isActive = activeTab === menu.id;
              return (
                <button
                  key={menu.id}
                  type="button"
                  onClick={() => setActiveTab(menu.id)}
                  className={`flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                    isActive
                      ? 'bg-[#C88A3B] text-[#1C1512] shadow-sm'
                      : 'text-[#D6C7B7] hover:bg-[#2A201B] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{menu.label}</span>
                  </span>
                  {menu.readOnlyTag && (
                    <span
                      className={`text-[9px] px-1.5 py-0.5 rounded font-extrabold ${
                        isActive
                          ? 'bg-[#1C1512]/20 text-[#1C1512]'
                          : 'bg-[#2E231D] text-[#C88A3B]'
                      }`}
                    >
                      Lihat
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-[#33261F] bg-[#16100E] shrink-0 flex lg:flex-col items-center lg:items-stretch justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#C88A3B]/20 border border-[#C88A3B]/40 flex items-center justify-center text-[#D9A760] shrink-0">
              <UserCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-white truncate">
                {currentUserProfile.name}
              </p>
              <p className="text-[10px] text-[#B8A592] truncate">
                {currentUserProfile.role}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={async () => {
              if (supabase && !isLocalDemoSession) {
                await supabase.auth.signOut();
              }
              setIsLocalDemoSession(false);
              setAuthUser(null);
              setCurrentUserProfile(null);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#2A201B] hover:bg-rose-950/70 text-[#E5D7C4] hover:text-rose-200 border border-[#3E3028] text-[11px] font-bold transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar / Ganti Akun</span>
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 space-y-6">
        <header className="bg-white rounded-2xl border border-[#E5D7C4] px-5 py-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#9A6B2F]">
              Anak Panah Kopi Salatiga • Kitchen Stock
            </p>
            <h1 className="text-lg sm:text-xl font-extrabold text-[#1C1512]">
              {activeTitleMap[activeTab]}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {canEditDirectStock && (
              <ApiKeyInlineButton
                isSynced={cloudApiKeySynced}
                onSaveCloudKey={handleSaveSharedApiKey}
              />
            )}

            <button
              type="button"
              onClick={refreshAllData}
              disabled={dataLoading}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1C1512] bg-[#FAF5ED] hover:bg-[#F3E9DB] disabled:opacity-50 border border-[#E5D7C4] px-3 py-2 rounded-xl transition-colors"
              title="Muat ulang data terbaru dari Supabase"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#C88A3B] ${dataLoading ? 'animate-spin' : ''}`}
              />
              <span>{dataLoading ? 'Sinkronisasi...' : 'Refresh Data'}</span>
            </button>

            <button
              type="button"
              onClick={handleEnablePushNotifications}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1C1512] bg-[#FAF5ED] hover:bg-[#F3E9DB] border border-[#E5D7C4] px-3 py-2 rounded-xl transition-colors"
              title="Aktifkan notifikasi peringatan stok menipis/habis"
            >
              <Bell className="w-3.5 h-3.5 text-[#C88A3B]" />
              <span>Aktifkan Notif</span>
            </button>

            <div className="flex items-center gap-2 text-xs font-bold text-[#5C4B3E] bg-[#FAF5ED] border border-[#E5D7C4] px-3.5 py-2 rounded-xl">
              <Clock className="w-4 h-4 text-[#C88A3B]" />
              <span>{formatFullDayDateID(getTodayIso())}</span>
            </div>
          </div>
        </header>

        {dataError && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start justify-between gap-3 text-xs">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-extrabold">Gagal Memuat Data dari Supabase</p>
                <p className="mt-0.5">{dataError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={refreshAllData}
              className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold shrink-0"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {notice && (
          <div className="p-3.5 rounded-2xl bg-emerald-900 text-white shadow-lg flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
              <div>
                <p className="font-extrabold">{notice.title}</p>
                <p className="text-emerald-100 text-[11px]">{notice.message}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-emerald-200 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {activeTab === 'dashboard' && (
          <DashboardPage
            items={items}
            batches={batches}
            transactions={transactions}
            onNavigate={(tab) => setActiveTab(tab)}
          />
        )}

        {activeTab === 'grafik' && (
          <GrafikPemakaianPage
            items={items}
            transactions={transactions}
            showNotice={showNotice}
          />
        )}

        {activeTab === 'stok' && (
          <DaftarStokPage
            items={items}
            batches={batches}
            transactions={transactions}
            canEditDirectStock={canEditDirectStock}
            onAddItem={handleAddItem}
            onBulkAddItems={handleBulkAddItems}
            onSeedApkCatalog={handleSeedApkCatalog}
            onUpdateItem={handleUpdateItem}
            onDeleteItem={handleDeleteItem}
            onBulkDeleteItems={handleBulkDeleteItems}
            showNotice={showNotice}
          />
        )}

        {activeTab === 'masuk' && (
          <BarangMasukPage
            items={items}
            batches={batches}
            transactions={transactions}
            currentUser={currentUserProfile}
            canApproveAudit={canApproveAudit}
            onConfirmStockIn={handleConfirmStockIn}
            onReverseTransaction={handleReverseTransaction}
            onEditStockInTransaction={handleEditStockInTransaction}
            showNotice={showNotice}
          />
        )}

        {activeTab === 'pemakaian' && (
          <PemakaianShiftPage
            items={items}
            transactions={transactions}
            currentUser={currentUserProfile}
            canApproveAudit={canApproveAudit}
            onSubmitUsage={handleSubmitUsage}
            onReverseTransaction={handleReverseTransaction}
            onBulkReverseTransactions={handleBulkReverseTransactions}
            showNotice={showNotice}
          />
        )}

        {activeTab === 'riwayat' && (
          <RiwayatHarianPage
            items={items}
            transactions={transactions}
            canEditDailyHistory={canEditDailyHistory}
            onEditStockInTransaction={handleEditStockInTransaction}
            onEditUsageTransaction={handleEditUsageTransaction}
            onReverseTransaction={handleReverseTransaction}
          />
        )}

        {activeTab === 'evaluasi' && (
          <EvaluasiMingguanPage
            items={items}
            transactions={transactions}
            weeklyEvaluations={weeklyEvaluations}
            canApproveAudit={canApproveAudit}
            currentUser={currentUserProfile}
            onSaveWeeklyEvaluation={handleSaveWeeklyEvaluation}
            showNotice={showNotice}
          />
        )}

        {activeTab === 'opname' && (
          <StockOpnamePage
            items={items}
            transactions={transactions}
            soHistory={soHistory}
            canApproveAudit={canApproveAudit}
            currentUser={currentUserProfile}
            onFinalizeSO={handleFinalizeSO}
            showNotice={showNotice}
          />
        )}

        {activeTab === 'akun' && canManageAccounts && (
          <SettingAkunPage
            accounts={staffProfiles}
            currentUser={currentUserProfile}
            onCreateAccount={handleCreateUserAccount}
            onUpdateAccount={handleUpdateUserProfile}
            onDeleteAccount={handleDeleteUserProfile}
            onResetTrialData={handleResetTrialData}
            showNotice={showNotice}
          />
        )}
      </main>
    </div>
  );
}

// ============================================================================
// 5. HALAMAN SETTING AKUN & HAK AKSES (SUPABASE AUTH + PROFILES)
// ============================================================================

function SettingAkunPage({
  accounts,
  currentUser,
  onCreateAccount,
  onUpdateAccount,
  onDeleteAccount,
  onResetTrialData,
  showNotice,
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('Junior Kitchen');
  const [allowedMenus, setAllowedMenus] = useState([
    'dashboard',
    'grafik',
    'stok',
    'masuk',
    'pemakaian',
    'riwayat',
  ]);
  const [canApproveAudit, setCanApproveAudit] = useState(false);
  const [saving, setSaving] = useState(false);

  const [editingAccount, setEditingAccount] = useState(null);
  const [deletingAccount, setDeletingAccount] = useState(null);
  const [showResetModal, setShowResetModal] = useState(false);

  const isHeadOrAdmin =
    currentUser.role === 'Admin' ||
    currentUser.role === 'Head Kitchen' ||
    Boolean(currentUser.canManageAccounts);

  const toggleMenuSelection = (menuId, currentList, setter) => {
    if (currentList.includes(menuId)) {
      if (currentList.length === 1) {
        showNotice('Minimal 1 Menu', 'Setiap user minimal harus memiliki akses ke 1 halaman.');
        return;
      }
      setter(currentList.filter((id) => id !== menuId));
    } else {
      setter([...currentList, menuId]);
    }
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || password.length < 6) {
      showNotice(
        'Data Akun Belum Lengkap',
        'Pastikan nama, email valid, dan password minimal 6 karakter.'
      );
      return;
    }

    setSaving(true);
    try {
      await onCreateAccount({
        email: email.trim(),
        password,
        name: name.trim(),
        role: role.trim() || 'Junior Kitchen',
        allowedMenus,
        canApproveAudit,
      });

      setName('');
      setEmail('');
      setPassword('');
      setRole('Junior Kitchen');
      setAllowedMenus(['dashboard', 'grafik', 'stok', 'masuk', 'pemakaian', 'riwayat']);
      setCanApproveAudit(false);
    } catch (err) {
      showNotice('Gagal Membuat Akun', err.message || 'Periksa pengaturan Supabase Auth.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 text-xs">
      <div className="bg-gradient-to-r from-[#231914] to-[#1C1512] text-[#FAF5ED] rounded-2xl p-5 border border-[#382A22] flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[#D9A760] font-extrabold text-[11px] uppercase tracking-wider">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Kontrol Akses Supabase Auth • Khusus Admin & Head Kitchen</span>
          </div>
          <h3 className="text-sm font-extrabold text-white">
            Kelola Akun Staf & Pembagian Hak Akses Menu
          </h3>
          <p className="text-[11px] text-[#CBBBA8]">
            Daftarkan akun email & password staf baru ke Supabase Authentication, ubah password akun, atur menu yang boleh diakses, serta hak konfirmasi evaluasi & stock opname.
          </p>
        </div>
        <span className="px-3.5 py-2 rounded-xl bg-[#2E221B] border border-[#4A382D] text-[#D9A760] font-extrabold self-start sm:self-auto">
          Total {accounts.length} Akun Terdaftar
        </span>
      </div>

      <form
        onSubmit={handleCreateSubmit}
        className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-4"
      >
        <div className="border-b border-[#F1E8DC] pb-3">
          <h3 className="text-sm font-extrabold text-[#1C1512]">Buat Akun User Baru</h3>
          <p className="text-[11px] text-[#6E5D4F]">
            Akun baru akan langsung terdaftar di Supabase Auth & tabel <code>profiles</code>.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block font-bold text-slate-600 mb-1">Nama User / Staf</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Rico"
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-600 mb-1">Email Login</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="rico@anakpanahkopi.co.id"
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-600 mb-1">Password (Min. 6 Karakter)</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimal 6 karakter"
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-600 mb-1">Jabatan / Role</label>
            <select
              value={role}
              onChange={(e) => {
                const nextRole = e.target.value;
                setRole(nextRole);
                if (nextRole === 'Admin' || nextRole === 'Head Kitchen') {
                  setAllowedMenus(ALL_MENU_PERMISSIONS.map((m) => m.id));
                  setCanApproveAudit(true);
                }
              }}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
            >
              <option value="Admin">Admin</option>
              <option value="Head Kitchen">Head Kitchen</option>
              <option value="Kapten Kitchen">Kapten Kitchen</option>
              <option value="Senior Kitchen">Senior Kitchen</option>
              <option value="Junior Kitchen">Junior Kitchen</option>
              <option value="Cook Helper">Cook Helper</option>
            </select>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#FAF6F0] border border-[#E5D7C4] space-y-3">
          <p className="font-extrabold text-[#1C1512]">Pilih Menu yang Dapat Diakses User:</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            {ALL_MENU_PERMISSIONS.map((menu) => {
              const checked = allowedMenus.includes(menu.id);
              return (
                <label
                  key={menu.id}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl border cursor-pointer font-bold transition-colors ${
                    checked
                      ? 'bg-[#1C1512] text-[#FAF5ED] border-[#1C1512]'
                      : 'bg-white text-[#5C4B3E] border-[#DFD2C0] hover:bg-[#F3E9DB]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      toggleMenuSelection(menu.id, allowedMenus, setAllowedMenus)
                    }
                    className="w-3.5 h-3.5 rounded accent-[#C88A3B]"
                  />
                  <span className="truncate">{menu.label}</span>
                </label>
              );
            })}
          </div>

          <label className="inline-flex items-center gap-2 pt-1 font-bold text-[#4A3B31] cursor-pointer">
            <input
              type="checkbox"
              checked={canApproveAudit}
              onChange={(e) => setCanApproveAudit(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300"
            />
            <span>
              Izinkan user ini melakukan Konfirmasi Penyesuaian Stok (Evaluasi Mingguan), Edit History IN & OUT, Reversal Transaksi & Kunci Stock Opname
            </span>
          </label>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1C1512] hover:bg-[#2F231E] disabled:opacity-50 text-[#FAF5ED] font-extrabold shadow-2xs"
          >
            <Plus className="w-4 h-4 text-[#D9A760]" />
            <span>{saving ? 'Mendaftarkan Akun...' : 'Simpan & Buat Akun User'}</span>
          </button>
        </div>
      </form>

      <div className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-3">
        <h3 className="text-sm font-extrabold text-[#1C1512]">Daftar Akun Pengguna Aktif</h3>
        <div className="overflow-x-auto border border-[#E5D7C4] rounded-xl">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gradient-to-r from-[#F9F3EA] to-[#F3E9DB] border-b border-[#E5D7C4] text-[#4A3B31]">
                <th className="py-2.5 px-3 font-semibold">Nama & Email</th>
                <th className="py-2.5 px-3 font-semibold">Jabatan</th>
                <th className="py-2.5 px-3 font-semibold">Menu yang Diizinkan</th>
                <th className="py-2.5 px-3 font-semibold text-center">Izin Audit / SO</th>
                <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {accounts.map((acc) => {
                const isSelf = acc.id === currentUser.id;
                const userMenus = acc.allowedMenus || ALL_MENU_PERMISSIONS.map((m) => m.id);
                return (
                  <tr key={acc.id} className="hover:bg-[#FAF6F0]/60">
                    <td className="py-3 px-3">
                      <p className="font-extrabold text-[#1C1512]">
                        {acc.name}
                        {isSelf && (
                          <span className="ml-2 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                            Sedang Login
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-slate-500">{acc.email}</p>
                    </td>
                    <td className="py-3 px-3 font-semibold text-slate-700">{acc.role}</td>
                    <td className="py-3 px-3">
                      <div className="flex flex-wrap gap-1">
                        {ALL_MENU_PERMISSIONS.filter((m) => userMenus.includes(m.id)).map((m) => (
                          <span
                            key={m.id}
                            className="px-2 py-0.5 rounded-md bg-[#FAF5ED] border border-[#E5D7C4] text-[#5C4B3E] text-[10px] font-bold"
                          >
                            {m.label}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center">
                      {acc.canApproveAudit ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                          Penuh (Edit & Kunci)
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                          Lihat Saja
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingAccount(acc)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-amber-50 text-amber-800 font-bold"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Atur Akses / Password</span>
                        </button>
                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() => setDeletingAccount(acc)}
                            className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600"
                            title="Hapus Profil Akun"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {accounts.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    Belum ada profil user tambahan di tabel profiles.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editingAccount && (
        <EditAccountAccessModal
          account={editingAccount}
          onClose={() => setEditingAccount(null)}
          onSave={async (updated) => {
            await onUpdateAccount(updated);
            setEditingAccount(null);
          }}
        />
      )}

      {deletingAccount && (
        <ConfirmDialog
          title={`Hapus Profil "${deletingAccount.name}"?`}
          message={`Profil akses ${deletingAccount.name} (${deletingAccount.role}) akan dihapus dari daftar dapur. Lanjutkan?`}
          confirmText="Ya, Hapus Profil"
          danger
          onCancel={() => setDeletingAccount(null)}
          onConfirm={async () => {
            await onDeleteAccount(deletingAccount.id);
            setDeletingAccount(null);
          }}
        />
      )}

      {isHeadOrAdmin && (
        <div className="bg-rose-50/70 rounded-2xl border border-rose-200 p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-rose-700 font-extrabold text-[11px] uppercase tracking-wider">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Zona Berbahaya • Khusus Admin & Head Kitchen</span>
            </div>
            <h3 className="text-sm font-extrabold text-rose-950">
              Reset Data Masa Percobaan (Hapus Semua Transaksi / Stok)
            </h3>
            <p className="text-[11px] text-rose-800 leading-relaxed">
              Gunakan fitur ini jika masa percobaan selesai dan Anda ingin membersihkan seluruh riwayat barang masuk, pemakaian shift, evaluasi mingguan, serta arsip stock opname (akun user tetap aman).
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowResetModal(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold shadow-2xs shrink-0 transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reset Semua Data</span>
          </button>
        </div>
      )}

      {showResetModal && (
        <ResetDataModal
          onClose={() => setShowResetModal(false)}
          onConfirmReset={async (opts) => {
            await onResetTrialData(opts);
            setShowResetModal(false);
          }}
        />
      )}
    </div>
  );
}

function EditAccountAccessModal({ account, onClose, onSave }) {
  const [name, setName] = useState(account.name);
  const [role, setRole] = useState(account.role);
  const [newPassword, setNewPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [allowedMenus, setAllowedMenus] = useState(
    account.allowedMenus || ALL_MENU_PERMISSIONS.map((m) => m.id)
  );
  const [canApproveAudit, setCanApproveAudit] = useState(Boolean(account.canApproveAudit));
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const toggleMenu = (menuId) => {
    if (allowedMenus.includes(menuId)) {
      if (allowedMenus.length === 1) return;
      setAllowedMenus(allowedMenus.filter((id) => id !== menuId));
    } else {
      setAllowedMenus([...allowedMenus, menuId]);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrMsg('');
    if (!name.trim()) return;
    if (newPassword.trim() && newPassword.trim().length < 6) {
      setErrMsg('Password baru minimal harus 6 karakter.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        ...account,
        name: name.trim(),
        role: role.trim() || account.role,
        canApproveAudit,
        allowedMenus,
        newPassword: newPassword.trim(),
      });
    } catch (err) {
      setErrMsg(err.message || 'Gagal menyimpan perubahan akun.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-slate-200 space-y-4 text-xs"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              Atur Hak Akses & Password — {account.name}
            </h3>
            <p className="text-[11px] text-slate-500">{account.email}</p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-bold text-slate-600 mb-1">Nama User</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-bold"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Jabatan</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-bold"
            >
              <option value="Admin">Admin</option>
              <option value="Head Kitchen">Head Kitchen</option>
              <option value="Kapten Kitchen">Kapten Kitchen</option>
              <option value="Senior Kitchen">Senior Kitchen</option>
              <option value="Junior Kitchen">Junior Kitchen</option>
              <option value="Cook Helper">Cook Helper</option>
            </select>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1.5">
          <label className="block font-extrabold text-[#1C1512]">
            Ubah PIN / Password Baru (Opsional)
          </label>
          <div className="relative">
            <input
              type={showPwd ? 'text' : 'password'}
              value={newPassword}
              onChange={(e) => {
                setNewPassword(e.target.value);
                setErrMsg('');
              }}
              placeholder="Kosongkan jika tidak ingin mengganti password (min. 6 karakter)"
              className="w-full px-3 py-2 pr-16 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
            />
            <button
              type="button"
              onClick={() => setShowPwd((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-[#9A6B2F] hover:underline"
            >
              {showPwd ? 'Sembunyikan' : 'Lihat'}
            </button>
          </div>
          <p className="text-[10px] text-amber-900">
            *Jika diisi, password login akun <strong>{account.name}</strong> di Supabase Auth akan langsung diganti dengan password baru ini.
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-[#FAF6F0] border border-[#E5D7C4] space-y-2.5">
          <p className="font-extrabold text-[#1C1512]">Menu yang Bisa Diakses:</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {ALL_MENU_PERMISSIONS.map((menu) => {
              const checked = allowedMenus.includes(menu.id);
              return (
                <label
                  key={menu.id}
                  className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border cursor-pointer font-bold ${
                    checked
                      ? 'bg-[#1C1512] text-[#FAF5ED] border-[#1C1512]'
                      : 'bg-white text-[#5C4B3E] border-[#DFD2C0]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleMenu(menu.id)}
                    className="w-3.5 h-3.5 rounded"
                  />
                  <span>{menu.label}</span>
                </label>
              );
            })}
          </div>

          <label className="flex items-start gap-2 pt-1 font-bold text-[#4A3B31] cursor-pointer">
            <input
              type="checkbox"
              checked={canApproveAudit}
              onChange={(e) => setCanApproveAudit(e.target.checked)}
              className="w-4 h-4 mt-0.5 rounded border-slate-300"
            />
            <span>
              Izinkan Konfirmasi Penyesuaian Stok (Evaluasi Mingguan), Edit History IN & OUT, Reversal & Kunci Stock Opname
            </span>
          </label>
        </div>

        {errMsg && (
          <p className="text-rose-600 font-semibold bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
            {errMsg}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-[#1C1512] disabled:opacity-50 text-[#FAF5ED] font-extrabold"
          >
            {saving ? 'Menyimpan...' : 'Simpan Perubahan Akun'}
          </button>
        </div>
      </form>
    </div>
  );
}

function ResetDataModal({ onClose, onConfirmReset }) {
  const [deleteCatalogItems, setDeleteCatalogItems] = useState(false);
  const [confirmWord, setConfirmWord] = useState('');
  const [resetting, setResetting] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const isConfirmed = confirmWord.trim().toUpperCase() === 'RESET';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isConfirmed || resetting) return;
    setResetting(true);
    setErrMsg('');
    try {
      await onConfirmReset({ deleteCatalogItems });
    } catch (err) {
      setErrMsg(err.message || 'Gagal mereset data database.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/65 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-rose-200 space-y-4 text-xs"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                Konfirmasi Reset Data Percobaan
              </h3>
              <p className="text-[11px] text-rose-600 font-semibold">
                Tindakan ini permanen dan tidak dapat dibatalkan
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200 space-y-1.5 text-rose-950">
          <p className="font-bold">Riwayat yang selalu dihapus:</p>
          <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
            <li>Seluruh riwayat <strong>Barang Masuk</strong> & <strong>Pemakaian Shift</strong></li>
            <li>Seluruh data <strong>Batch Tracking (FEFO)</strong></li>
            <li>Seluruh riwayat <strong>Evaluasi Mingguan</strong> & arsip <strong>Stock Opname</strong></li>
          </ul>
          <p className="text-[11px] text-emerald-800 font-bold pt-1">
            *Akun login staf (Admin, Head Kitchen, dll.) TIDAK akan terhapus.
          </p>
        </div>

        <div className="space-y-2">
          <p className="font-extrabold text-slate-800">Pilih perlakuan untuk Daftar Stok Barang:</p>

          <label
            className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
              !deleteCatalogItems
                ? 'bg-[#FAF6F0] border-[#C88A3B] ring-1 ring-[#C88A3B]'
                : 'bg-white border-slate-200 hover:bg-slate-50'
            }`}
          >
            <input
              type="radio"
              name="resetCatalogMode"
              checked={!deleteCatalogItems}
              onChange={() => setDeleteCatalogItems(false)}
              className="w-4 h-4 mt-0.5 accent-[#1C1512]"
            />
            <div>
              <p className="font-extrabold text-[#1C1512]">
                Pertahankan Daftar Barang (Reset Saldo Stok ke 0)
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Nama & kode barang tetap ada di Daftar Stok, hanya jumlah stoknya yang kembali 0.
              </p>
            </div>
          </label>

          <label
            className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
              deleteCatalogItems
                ? 'bg-rose-50/70 border-rose-400 ring-1 ring-rose-400'
                : 'bg-white border-slate-200 hover:bg-slate-50'
            }`}
          >
            <input
              type="radio"
              name="resetCatalogMode"
              checked={deleteCatalogItems}
              onChange={() => setDeleteCatalogItems(true)}
              className="w-4 h-4 mt-0.5 accent-rose-600"
            />
            <div>
              <p className="font-extrabold text-rose-900">
                Hapus Sekalian Semua Daftar Stok (0 Item)
              </p>
              <p className="text-[11px] text-rose-700 mt-0.5">
                Kosongkan katalog barang sepenuhnya (cocok jika aplikasi akan dipakai untuk kitchen / outlet lain).
              </p>
            </div>
          </label>
        </div>

        <div>
          <label className="block font-bold text-slate-700 mb-1">
            Ketik <code className="text-rose-600">RESET</code> untuk mengonfirmasi:
          </label>
          <input
            type="text"
            required
            value={confirmWord}
            onChange={(e) => setConfirmWord(e.target.value)}
            placeholder="RESET"
            className="w-full px-3.5 py-2.5 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-extrabold uppercase focus:outline-none focus:ring-2 focus:ring-rose-500"
          />
        </div>

        {errMsg && (
          <p className="text-rose-600 font-semibold bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
            {errMsg}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={!isConfirmed || resetting}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white font-extrabold"
          >
            {resetting ? 'Mereset Database...' : 'Ya, Reset Semua Data'}
          </button>
        </div>
      </form>
    </div>
  );
}

// ============================================================================
// 6. HALAMAN DASHBOARD INTERAKTIF & HALAMAN GRAFIK PEMAKAIAN TERPISAH
// ============================================================================

function DashboardPage({ items, batches, transactions, onNavigate }) {
  const [selectedCard, setSelectedCard] = useState('menipis');
  const todayIso = getTodayIso();
  const endOfMonthIso = getEndOfMonthIso();
  const nearExpiryThreshold = getOffsetDateIso(3);

  const lowStockItems = items.filter(
    (it) => Number(it.stock) > 0 && Number(it.stock) <= Number(it.minStock)
  );
  const outStockItems = items.filter((it) => Number(it.stock) <= 0);
  const todayUsageTrx = transactions.filter(
    (t) => t.type === 'PEMAKAIAN' && t.date === todayIso
  );
  const expiringBatches = batches.filter(
    (b) =>
      Number(b.remainingQty) > 0 &&
      b.expiryDate &&
      b.expiryDate <= nearExpiryThreshold
  );

  const cards = [
    {
      id: 'total',
      title: 'Total Barang',
      count: items.length,
      unit: 'item',
      sub: 'Bahan aktif di database',
      accent: 'border-t-4 border-t-[#1C1512]',
      countColor: 'text-[#1C1512]',
    },
    {
      id: 'menipis',
      title: 'Stok Menipis',
      count: lowStockItems.length,
      unit: 'item',
      sub: 'Di bawah batas minimum',
      accent: 'border-t-4 border-t-amber-500',
      countColor: 'text-amber-600',
    },
    {
      id: 'habis',
      title: 'Stok Habis',
      count: outStockItems.length,
      unit: 'item',
      sub: 'Segera pesan ulang',
      accent: 'border-t-4 border-t-rose-500',
      countColor: 'text-rose-600',
    },
    {
      id: 'catatan',
      title: 'Pemakaian Hari Ini',
      count: todayUsageTrx.length,
      unit: 'catatan',
      sub: `${expiringBatches.length} batch mendekati expired`,
      accent: 'border-t-4 border-t-emerald-600',
      countColor: 'text-emerald-700',
    },
  ];

  const displayedItems =
    selectedCard === 'total'
      ? items
      : selectedCard === 'habis'
      ? outStockItems
      : lowStockItems;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((card) => {
          const isSelected = selectedCard === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setSelectedCard(card.id)}
              className={`text-left bg-white rounded-2xl p-5 border transition-all shadow-2xs ${
                card.accent
              } ${
                isSelected
                  ? 'border-[#C88A3B] ring-2 ring-[#C88A3B]/25 bg-[#FFFDF9]'
                  : 'border-[#E5D7C4] hover:border-[#C88A3B]/60'
              }`}
            >
              <p className="text-xs font-bold text-[#6E5D4F]">{card.title}</p>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span className={`text-2xl sm:text-3xl font-black ${card.countColor}`}>
                  {card.count}
                </span>
                <span className="text-xs font-semibold text-slate-400">{card.unit}</span>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">{card.sub}</p>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between border-b border-[#F1E8DC] pb-3">
            <h3 className="text-sm font-extrabold text-[#1C1512]">
              {selectedCard === 'total' && 'A. Daftar Seluruh Stok Dapur'}
              {selectedCard === 'menipis' && 'A. Daftar Stok Menipis (Di Bawah Minimum)'}
              {selectedCard === 'habis' && 'A. Daftar Stok Habis (0 Stok)'}
              {selectedCard === 'catatan' && 'A. Catatan Pemakaian Shift Hari Ini'}
            </h3>
            <button
              type="button"
              onClick={() => onNavigate(selectedCard === 'catatan' ? 'pemakaian' : 'stok')}
              className="text-xs font-bold text-[#9A6B2F] hover:underline"
            >
              {selectedCard === 'catatan' ? 'Buka Pemakaian Shift →' : 'Kelola Daftar Stok →'}
            </button>
          </div>

          {selectedCard === 'catatan' ? (
            <div className="space-y-3 text-xs">
              <div className="p-3.5 rounded-xl bg-[#FAF5ED] border border-[#E5D7C4] text-[#4A3B31] space-y-1">
                <p className="font-extrabold text-[#1C1512] flex items-center gap-1.5">
                  <Info className="w-4 h-4 text-[#C88A3B]" />
                  <span>Cara Menggunakan Catatan Pemakaian Shift:</span>
                </p>
                <p className="leading-relaxed">
                  1. Buka menu <strong>Pemakaian Shift</strong> setiap selesai Shift Pagi, Sore, atau Malam.
                  <br />
                  2. Isi angka pemakaian barang dan tulis keterangan singkat di kolom <strong>Catatan Shift</strong> agar kepala dapur mudah melacak penggunaan bahan.
                </p>
              </div>

              {todayUsageTrx.length === 0 ? (
                <p className="py-6 text-center text-slate-400">
                  Belum ada catatan pemakaian shift untuk hari ini.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {todayUsageTrx.map((trx) => (
                    <div key={trx.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-bold text-[#1C1512]">
                          {trx.itemName}{' '}
                          <span className="text-[11px] font-normal text-slate-500">
                            • Shift {trx.shift || '-'} ({trx.staff})
                          </span>
                        </p>
                        <p className="text-[11px] text-[#6E5D4F]">
                          Catatan: <strong>{trx.note || '-'}</strong>
                        </p>
                      </div>
                      <span className="font-extrabold text-rose-600">
                        -{trx.qty} {trx.unit}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 text-xs max-h-96 overflow-y-auto">
              {displayedItems.length === 0 ? (
                <p className="py-8 text-center text-slate-400">
                  Tidak ada barang pada kategori ini. Semua kondisi stok aman.
                </p>
              ) : (
                displayedItems.map((it) => {
                  const st = getStockStatus(it);
                  return (
                    <div key={it.id} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-bold text-[#1C1512]">{it.name}</p>
                        <p className="text-[11px] text-slate-500">
                          Kode: {it.itemCode} • Minimum: {it.minStock} {it.unit} • Kategori:{' '}
                          {it.category}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span className="font-extrabold text-[#1C1512]">
                          {it.stock} {it.unit}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${st.badgeClass}`}
                        >
                          {st.label}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-4">
          <h3 className="text-sm font-extrabold text-[#1C1512] flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#C88A3B]" />
            <span>C. Jadwal & Peringatan Batch</span>
          </h3>

          <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800">
              BARANG MASUK MINGGUAN
            </p>
            <p className="text-sm font-extrabold text-[#1C1512]">Setiap Hari Rabu</p>
            <p className="text-[11px] text-slate-600">
              Penerimaan barang dari Kapital Logistik Salatiga.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-[#FAF5ED] border border-[#E5D7C4] space-y-1">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#9A6B2F]">
              STOCK OPNAME BULANAN
            </p>
            <p className="text-sm font-extrabold text-[#1C1512]">
              Akhir Bulan ({formatDateID(endOfMonthIso)})
            </p>
            <p className="text-[11px] text-slate-600">
              Hitung fisik seluruh bahan Basah & Kering di dapur.
            </p>
          </div>

          {expiringBatches.length > 0 && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-1.5 text-xs">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-rose-800">
                BATCH MENDEKATI EXPIRED ({expiringBatches.length})
              </p>
              <div className="space-y-1 max-h-28 overflow-y-auto">
                {expiringBatches.slice(0, 4).map((b) => (
                  <p key={b.id} className="text-[11px] text-rose-900 font-semibold">
                    • {b.itemName} ({b.batchCode}) — Exp: {formatDateID(b.expiryDate)}
                  </p>
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => onNavigate('evaluasi')}
            className="w-full py-2.5 px-4 rounded-xl bg-[#1C1512] hover:bg-[#2F231E] text-[#FAF5ED] text-xs font-extrabold transition-colors"
          >
            Buka Evaluasi Mingguan
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-3 text-xs">
        <h3 className="text-sm font-extrabold text-[#1C1512]">B. Aktivitas Terakhir</h3>
        <div className="overflow-x-auto overflow-y-auto max-h-[360px] border border-[#E5D7C4] rounded-xl relative">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-[#FAF5ED] border-b border-[#E5D7C4] text-[#5C4B3E]">
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Tanggal</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Jenis</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Nama Barang</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Jumlah</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Petugas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transactions.slice(0, 8).map((trx) => (
                <tr key={trx.id}>
                  <td className="py-2.5 px-3 text-slate-600">{formatDateID(trx.date)}</td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        trx.type === 'MASUK'
                          ? 'bg-emerald-50 text-emerald-700'
                          : trx.type === 'PEMAKAIAN'
                          ? 'bg-rose-50 text-rose-700'
                          : trx.type === 'REVERSAL'
                          ? 'bg-slate-100 text-slate-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {trx.type === 'MASUK'
                        ? 'Barang Masuk'
                        : trx.type === 'PEMAKAIAN'
                        ? `Pemakaian (${trx.shift || '-'})`
                        : trx.type === 'REVERSAL'
                        ? 'Reversal'
                        : 'Penyesuaian'}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 font-bold text-[#1C1512]">{trx.itemName}</td>
                  <td className="py-2.5 px-3 font-extrabold">
                    {trx.signedQty > 0
                      ? `+${trx.signedQty} ${trx.unit}`
                      : `${trx.signedQty} ${trx.unit}`}
                  </td>
                  <td className="py-2.5 px-3 text-slate-500">{trx.staff}</td>
                </tr>
              ))}
              {transactions.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    Belum ada riwayat transaksi di database.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function GrafikPemakaianPage({ items, transactions, showNotice }) {
  const [periodMode, setPeriodMode] = useState('today');
  const [customStart, setCustomStart] = useState(() => getOffsetDateIso(-7));
  const [customEnd, setCustomEnd] = useState(() => getTodayIso());
  const [categoryFilter, setCategoryFilter] = useState('Semua');

  const activeRange =
    periodMode === 'custom'
      ? {
          startIso: customStart <= customEnd ? customStart : customEnd,
          endIso: customStart <= customEnd ? customEnd : customStart,
          label: `Periode Pilihan (${formatDateID(customStart)} – ${formatDateID(customEnd)})`,
        }
      : getPeriodRange(periodMode);

  const startParts = parseIsoParts(activeRange.startIso);
  const endParts = parseIsoParts(activeRange.endIso);
  const totalDaysInRange =
    startParts && endParts
      ? Math.max(
          1,
          Math.round(
            (Date.UTC(endParts.y, endParts.m - 1, endParts.d) -
              Date.UTC(startParts.y, startParts.m - 1, startParts.d)) /
              86400000
          ) + 1
        )
      : 1;

  const filteredTrx = transactions.filter(
    (t) =>
      t.type === 'PEMAKAIAN' &&
      !t.isReversed &&
      t.date >= activeRange.startIso &&
      t.date <= activeRange.endIso
  );

  const usageRanking = items
    .filter((it) => categoryFilter === 'Semua' || it.category === categoryFilter)
    .map((it) => {
      const itemTrx = filteredTrx.filter((t) => t.itemId === it.id);
      const totalOut = itemTrx.reduce((sum, t) => sum + Number(t.qty || 0), 0);
      const avgDaily = totalOut / totalDaysInRange;
      const avgWeekly = avgDaily * 7;
      const avgMonthly = avgDaily * 30;
      return {
        id: it.id,
        itemCode: it.itemCode,
        name: it.name,
        unit: it.unit,
        category: it.category,
        totalOut: Number(totalOut.toFixed(2)),
        avgDaily: Number(avgDaily.toFixed(2)),
        avgWeekly: Number(avgWeekly.toFixed(2)),
        avgMonthly: Number(avgMonthly.toFixed(2)),
        trxCount: itemTrx.length,
      };
    })
    .filter((r) => r.totalOut > 0)
    .sort((a, b) => b.totalOut - a.totalOut);

  const maxOutValue = usageRanking.length > 0 ? usageRanking[0].totalOut : 1;
  const totalFreq = usageRanking.reduce((s, r) => s + r.trxCount, 0);
  const totalAvgWeekly = Number(
    usageRanking.reduce((s, r) => s + r.avgWeekly, 0).toFixed(2)
  );
  const totalAvgMonthly = Number(
    usageRanking.reduce((s, r) => s + r.avgMonthly, 0).toFixed(2)
  );

  const periodTabs = [
    { id: 'today', label: 'Hari Ini' },
    { id: 'yesterday', label: 'Kemarin' },
    { id: 'this_week', label: 'Minggu Ini' },
    { id: 'last_week', label: 'Minggu Lalu' },
    { id: 'this_month', label: 'Bulan Ini' },
    { id: 'last_month', label: 'Bulan Lalu' },
    { id: 'custom', label: 'Pilih Tanggal Lalu' },
  ];

  return (
    <div className="space-y-6 text-xs">
      <div className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 border-b border-[#F1E8DC] pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#FAF5ED] border border-[#E5D7C4] flex items-center justify-center text-[#C88A3B] shrink-0">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-[#1C1512]">
                Urutan Barang Paling Banyak Keluar — {activeRange.label}
              </h3>
              <p className="text-[11px] text-[#6E5D4F]">
                Rentang data: <strong>{formatDateID(activeRange.startIso)}</strong> s/d{' '}
                <strong>{formatDateID(activeRange.endIso)}</strong> ({totalDaysInRange} hari)
              </p>
            </div>
          </div>

          {usageRanking.length > 0 && (
            <div className="inline-flex items-center gap-2 self-start xl:self-auto">
              <button
                type="button"
                onClick={() => {
                  downloadUsageChartImage({
                    usageRanking,
                    periodLabel: activeRange.label,
                    cutoffIso: activeRange.startIso,
                    todayIso: activeRange.endIso,
                  });
                  if (showNotice) {
                    showNotice(
                      'Gambar Grafik Diunduh',
                      `Grafik ${activeRange.label} berhasil disimpan sebagai gambar PNG.`
                    );
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D8CBB8] bg-[#FAF5ED] hover:bg-[#F3E9DB] text-[#1C1512] font-bold transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-[#C88A3B]" />
                <span>Unduh Gambar (PNG)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  downloadUsageChartExcel({
                    usageRanking,
                    periodLabel: activeRange.label,
                    cutoffIso: activeRange.startIso,
                    todayIso: activeRange.endIso,
                    totalDaysInRange,
                  });
                  if (showNotice) {
                    showNotice(
                      'Excel Grafik Diunduh',
                      `Rekap pemakaian ${activeRange.label} berhasil diunduh ke Excel.`
                    );
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-2xs transition-colors"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Unduh Excel</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-[#FAF5ED] border border-[#E5D7C4]">
            {periodTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPeriodMode(tab.id)}
                className={`px-3 py-1.5 rounded-lg font-bold transition-all ${
                  periodMode === tab.id
                    ? 'bg-[#1C1512] text-[#FAF5ED] shadow-2xs'
                    : 'text-[#6E5D4F] hover:text-[#1C1512]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {['Semua', 'Basah', 'Kering'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-xl font-bold border transition-colors ${
                  categoryFilter === cat
                    ? 'bg-[#C88A3B] text-[#1C1512] border-[#C88A3B]'
                    : 'bg-white text-[#5C4B3E] border-[#DFD2C0] hover:bg-[#FAF5ED]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {periodMode === 'custom' && (
          <div className="p-3.5 rounded-xl bg-[#FAF5ED] border border-[#E5D7C4] flex flex-wrap items-center gap-3">
            <span className="font-bold text-[#4A3B31]">Cek Riwayat Tanggal:</span>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-3 py-1.5 bg-white text-slate-900 border border-[#DFD2C0] rounded-lg font-bold"
              />
              <span className="text-slate-500 font-semibold">s/d</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-3 py-1.5 bg-white text-slate-900 border border-[#DFD2C0] rounded-lg font-bold"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="p-3.5 rounded-xl bg-[#FAF6F0] border border-[#E5D7C4]">
            <p className="text-[11px] font-bold text-[#6E5D4F]">Paling Banyak Keluar (#1)</p>
            <p className="text-sm font-extrabold text-[#1C1512] mt-1 truncate">
              {usageRanking[0]
                ? `${usageRanking[0].name} (${usageRanking[0].totalOut} ${usageRanking[0].unit})`
                : '-'}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-[#FAF6F0] border border-[#E5D7C4]">
            <p className="text-[11px] font-bold text-[#6E5D4F]">Jenis Barang Terpakai</p>
            <p className="text-sm font-extrabold text-[#1C1512] mt-1">
              {usageRanking.length} item
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-[#FAF6F0] border border-[#E5D7C4]">
            <p className="text-[11px] font-bold text-[#6E5D4F]">Total Input Pemakaian Shift</p>
            <p className="text-sm font-extrabold text-[#1C1512] mt-1">{totalFreq} kali catatan</p>
          </div>
          <div className="p-3.5 rounded-xl bg-sky-50/70 border border-sky-200">
            <p className="text-[11px] font-bold text-sky-800">Rata-rata / Minggu</p>
            <p className="text-sm font-extrabold text-sky-950 mt-1">
              {usageRanking.length > 0 ? `${totalAvgWeekly} unit/mgg` : '-'}
            </p>
            <p className="text-[10px] text-sky-700 mt-0.5 truncate">
              {usageRanking[0]
                ? `#1: ${usageRanking[0].avgWeekly} ${usageRanking[0].unit}/mgg`
                : `Basis ${totalDaysInRange} hari`}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-violet-50/70 border border-violet-200">
            <p className="text-[11px] font-bold text-violet-800">Rata-rata / Bulan</p>
            <p className="text-sm font-extrabold text-violet-950 mt-1">
              {usageRanking.length > 0 ? `${totalAvgMonthly} unit/bln` : '-'}
            </p>
            <p className="text-[10px] text-violet-700 mt-0.5 truncate">
              {usageRanking[0]
                ? `#1: ${usageRanking[0].avgMonthly} ${usageRanking[0].unit}/bln`
                : 'Estimasi 30 hari'}
            </p>
          </div>
        </div>

        {usageRanking.length === 0 ? (
          <div className="py-12 text-center text-slate-400 border border-dashed border-[#E5D7C4] rounded-2xl">
            Belum ada catatan pemakaian barang pada periode <strong>{activeRange.label}</strong> (
            {formatDateID(activeRange.startIso)} – {formatDateID(activeRange.endIso)}).
          </div>
        ) : (
          <div className="space-y-3.5 pt-2">
            {usageRanking.map((row, idx) => {
              const pct = Math.max(6, Math.round((row.totalOut / maxOutValue) * 100));
              const isTop = idx === 0;
              return (
                <div key={row.id} className="space-y-1.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-lg flex items-center justify-center text-[11px] font-extrabold shrink-0 ${
                          isTop
                            ? 'bg-[#C88A3B] text-[#1C1512]'
                            : 'bg-[#FAF5ED] text-[#5C4B3E] border border-[#E5D7C4]'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span className="font-bold text-[#1C1512] truncate">{row.name}</span>
                      <span className="text-[10px] font-mono text-slate-400 hidden sm:inline">
                        {row.itemCode}
                      </span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded font-bold shrink-0 ${
                          row.category === 'Basah'
                            ? 'bg-sky-50 text-sky-700'
                            : 'bg-orange-50 text-orange-700'
                        }`}
                      >
                        {row.category}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center sm:justify-end gap-1.5 shrink-0">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-sky-800 text-[10px] font-bold">
                        Avg/Mgg: {row.avgWeekly} {row.unit}
                      </span>
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-violet-50 border border-violet-200 text-violet-800 text-[10px] font-bold">
                        Avg/Bln: {row.avgMonthly} {row.unit}
                      </span>
                      <div className="font-extrabold text-[#1C1512] sm:ml-1">
                        {row.totalOut}{' '}
                        <span className="font-semibold text-slate-500">{row.unit}</span>
                        <span className="ml-1.5 text-[10px] font-normal text-slate-400">
                          ({row.trxCount}x keluar)
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="w-full h-3.5 bg-[#F4ECE1] rounded-full overflow-hidden">
                    <div
                      style={{ width: `${pct}%` }}
                      className={`h-full rounded-full transition-all duration-300 ${
                        isTop
                          ? 'bg-gradient-to-r from-[#C88A3B] to-[#A86D24]'
                          : 'bg-[#2E231E]'
                      }`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 7. HALAMAN DAFTAR STOK
// ============================================================================

function DaftarStokPage({
  items,
  batches,
  transactions,
  canEditDirectStock = false,
  onAddItem,
  onBulkAddItems,
  onSeedApkCatalog,
  onUpdateItem,
  onDeleteItem,
  onBulkDeleteItems,
  showNotice,
}) {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('Semua');
  const [selectedIds, setSelectedIds] = useState([]);

  const [showAddModal, setShowAddModal] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [detailItem, setDetailItem] = useState(null);
  const [deletingItem, setDeletingItem] = useState(null);
  const [showBulkDeleteConfirm, setShowBulkDeleteConfirm] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const [cropRawImage, setCropRawImage] = useState(null);
  const [isScanningPhoto, setIsScanningPhoto] = useState(false);
  const [scannedCatalogItems, setScannedCatalogItems] = useState(null);

  const filteredItems = items.filter((it) => {
    const matchSearch =
      it.name.toLowerCase().includes(search.toLowerCase()) ||
      (it.itemCode || '').toLowerCase().includes(search.toLowerCase());
    const matchCat = catFilter === 'Semua' || it.category === catFilter;
    return matchSearch && matchCat;
  });

  const allVisibleSelected =
    filteredItems.length > 0 && filteredItems.every((it) => selectedIds.includes(it.id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredItems.map((it) => it.id));
    }
  };

  const toggleSelectOne = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSelectCatalogPhoto = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    setCropRawImage(objectUrl);
    e.target.value = '';
  };

  const handleProcessCatalogPhoto = async (croppedDataUrl) => {
    setCropRawImage(null);
    setIsScanningPhoto(true);
    try {
      const prompt = `Baca daftar barang dari foto tabel ini (Surat Jalan / Daftar Stok Dapur).
Kembalikan JSON dengan format:
{ "items": [ { "itemCode": "kode barang jika ada", "name": "nama barang", "stock": 0, "unit": "pcs/kg/pack/dll", "category": "Basah atau Kering" } ] }
Aturan kategori:
- Bahan segar, daging, ayam, keju, susu, saus cair, frozen food masuk "Basah".
- Bahan kering, tepung, kentang beku/kering, kopi bubuk, sirup botol, kemasan masuk "Kering".`;

      const res = await scanImageWithGemini(croppedDataUrl, prompt);
      const parsed = Array.isArray(res?.items) ? res.items : [];
      if (parsed.length === 0) {
        showNotice('Tidak Terbaca', 'Tidak ditemukan daftar barang pada foto yang dipilih.');
      } else {
        setScannedCatalogItems(
          parsed.map((p, i) => ({
            itemCode: p.itemCode || `KTC-00${i + 1}`,
            name: p.name || 'Barang Baru',
            stock: Number(p.stock || 0),
            unit: p.unit || 'pcs',
            minStock: 10,
            category: p.category === 'Kering' ? 'Kering' : 'Basah',
          }))
        );
      }
    } catch (err) {
      showNotice('Gagal Membaca Foto', err.message || 'Pastikan foto jelas dan terang.');
    } finally {
      setIsScanningPhoto(false);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {items.length === 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Database className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-extrabold text-amber-950">
                Database Daftar Stok Masih Kosong
              </p>
              <p className="text-[11px] text-amber-800 mt-0.5">
                Anda dapat mengisi otomatis katalog dasar APK Salatiga (Ayam Geprek, Beef Dabu-Dabu, Chicken Katsu, dll.) ke tabel <code>inventory_items</code> dengan satu klik.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={async () => {
              setSeeding(true);
              try {
                await onSeedApkCatalog();
              } finally {
                setSeeding(false);
              }
            }}
            className="px-4 py-2 rounded-xl bg-[#1C1512] hover:bg-[#2F231E] text-[#FAF5ED] font-extrabold shrink-0"
          >
            {seeding ? 'Mengisi Katalog...' : 'Isi Katalog Dasar APK Salatiga'}
          </button>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-[#E5D7C4] p-4 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-[#9E8870] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kode atau nama barang..."
              className="w-full pl-9 pr-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
            />
          </div>

          <div className="flex gap-1.5">
            {['Semua', ...CATEGORIES].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCatFilter(cat)}
                className={`px-3 py-2 rounded-xl font-bold border transition-colors ${
                  catFilter === cat
                    ? 'bg-[#1C1512] text-[#FAF5ED] border-[#1C1512]'
                    : 'bg-[#FAF5ED] text-[#5C4B3E] border-[#E5D7C4] hover:bg-[#F3E9DB]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => setShowBulkDeleteConfirm(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-2xs"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Hapus Terpilih ({selectedIds.length})</span>
            </button>
          )}

          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FAF5ED] hover:bg-[#F3E9DB] text-[#1C1512] border border-[#D8CBB8] font-bold cursor-pointer">
            <Camera className="w-4 h-4 text-[#C88A3B]" />
            <span>{isScanningPhoto ? 'Membaca Foto...' : 'Upload Foto Otomatis'}</span>
            <input
              type="file"
              accept="image/*"
              onChange={handleSelectCatalogPhoto}
              disabled={isScanningPhoto}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1C1512] hover:bg-[#2F231E] text-[#FAF5ED] font-extrabold shadow-2xs"
          >
            <Plus className="w-4 h-4 text-[#D9A760]" />
            <span>Tambah Barang</span>
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#E5D7C4] overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gradient-to-r from-[#F9F3EA] to-[#F3E9DB] border-b border-[#E5D7C4] text-[#4A3B31]">
                <th className="py-3 px-3 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAll}
                    className="w-4 h-4 rounded border-slate-300"
                  />
                </th>
                <th className="py-3 px-3 font-semibold">Kode Barang</th>
                <th className="py-3 px-3 font-semibold">Nama Barang</th>
                <th className="py-3 px-3 font-semibold">Kategori</th>
                <th className="py-3 px-3 font-semibold text-right">Stok Saat Ini</th>
                <th className="py-3 px-3 font-semibold">Satuan</th>
                <th className="py-3 px-3 font-semibold text-right">Minimum Stok</th>
                <th className="py-3 px-3 font-semibold text-center">Status</th>
                <th className="py-3 px-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredItems.map((it) => {
                const st = getStockStatus(it);
                const checked = selectedIds.includes(it.id);
                return (
                  <tr
                    key={it.id}
                    className={checked ? 'bg-amber-50/50' : 'hover:bg-[#FAF6F0]/60'}
                  >
                    <td className="py-3 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelectOne(it.id)}
                        className="w-4 h-4 rounded border-slate-300"
                      />
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-slate-500">
                      {it.itemCode}
                    </td>
                    <td className="py-3 px-3 font-bold text-[#1C1512]">{it.name}</td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                          it.category === 'Basah'
                            ? 'bg-sky-50 text-sky-700'
                            : 'bg-orange-50 text-orange-700'
                        }`}
                      >
                        {it.category}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-extrabold text-[#1C1512]">
                      {it.stock}
                    </td>
                    <td className="py-3 px-3 text-slate-600 font-semibold">{it.unit}</td>
                    <td className="py-3 px-3 text-right text-slate-500">{it.minStock}</td>
                    <td className="py-3 px-3 text-center">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${st.badgeClass}`}
                      >
                        {st.label}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setDetailItem(it)}
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600"
                          title="Detail Batch & Riwayat"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingItem(it)}
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-amber-50 text-amber-700"
                          title={
                            canEditDirectStock
                              ? 'Ubah Barang & Stok Sistem (Admin / Head Kitchen)'
                              : 'Ubah Barang'
                          }
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingItem(it)}
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600"
                          title="Hapus Barang"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredItems.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    Tidak ada barang yang ditemukan.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showAddModal && (
        <ItemFormModal
          title="Tambah Barang Baru"
          items={items}
          onClose={() => setShowAddModal(false)}
          onSave={async (data) => {
            await onAddItem(data);
            setShowAddModal(false);
          }}
        />
      )}

      {editingItem && (
        <ItemFormModal
          title={`Ubah Barang — ${editingItem.name}`}
          initialData={editingItem}
          items={items}
          isEdit
          canEditDirectStock={canEditDirectStock}
          onClose={() => setEditingItem(null)}
          onSave={async (data) => {
            await onUpdateItem({ ...editingItem, ...data });
            setEditingItem(null);
          }}
        />
      )}

      {detailItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="font-mono text-[10px] text-slate-400">
                  {detailItem.itemCode}
                </span>
                <h3 className="font-extrabold text-slate-900 text-sm">{detailItem.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <p className="font-bold text-slate-700">Batch Aktif (batch_balances):</p>
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3">Batch / DO</th>
                      <th className="py-2 px-3">Expired</th>
                      <th className="py-2 px-3 text-right">Sisa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {batches
                      .filter((b) => b.itemId === detailItem.id)
                      .map((b) => (
                        <tr key={b.id}>
                          <td className="py-2 px-3 font-mono">{b.batchCode}</td>
                          <td className="py-2 px-3">{formatDateID(b.expiryDate)}</td>
                          <td className="py-2 px-3 text-right font-bold">
                            {b.remainingQty} {b.unit}
                          </td>
                        </tr>
                      ))}
                    {batches.filter((b) => b.itemId === detailItem.id).length === 0 && (
                      <tr>
                        <td colSpan={3} className="py-4 text-center text-slate-400">
                          Belum ada data batch untuk barang ini.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-2">
              <p className="font-bold text-slate-700">Riwayat Transaksi Terakhir:</p>
              <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                {transactions
                  .filter((t) => t.itemId === detailItem.id)
                  .map((t) => (
                    <div key={t.id} className="px-3 py-2 flex justify-between">
                      <span>
                        {formatDateID(t.date)} • {t.type}
                      </span>
                      <span className="font-bold">
                        {t.signedQty > 0 ? `+${t.signedQty}` : t.signedQty} {t.unit}
                      </span>
                    </div>
                  ))}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white font-semibold"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {deletingItem && (
        <ConfirmDialog
          title={`Hapus "${deletingItem.name}"?`}
          message="Barang ini akan dinonaktifkan dari Daftar Stok aktif (riwayat transaksi historis tetap terjaga di database). Lanjutkan?"
          confirmText="Ya, Hapus"
          danger
          onCancel={() => setDeletingItem(null)}
          onConfirm={async () => {
            await onDeleteItem(deletingItem.id);
            setSelectedIds((prev) => prev.filter((id) => id !== deletingItem.id));
            setDeletingItem(null);
          }}
        />
      )}

      {showBulkDeleteConfirm && (
        <ConfirmDialog
          title={`Hapus ${selectedIds.length} Barang Terpilih?`}
          message="Seluruh barang yang dicentang akan dinonaktifkan dari Daftar Stok aktif. Lanjutkan?"
          confirmText={`Ya, Hapus ${selectedIds.length} Barang`}
          danger
          onCancel={() => setShowBulkDeleteConfirm(false)}
          onConfirm={async () => {
            await onBulkDeleteItems(selectedIds);
            setSelectedIds([]);
            setShowBulkDeleteConfirm(false);
          }}
        />
      )}

      {cropRawImage && (
        <ImageCropModal
          imageSrc={cropRawImage}
          onCancel={() => {
            if (cropRawImage.startsWith('blob:')) URL.revokeObjectURL(cropRawImage);
            setCropRawImage(null);
          }}
          onConfirmCrop={(croppedDataUrl) => {
            if (cropRawImage.startsWith('blob:')) URL.revokeObjectURL(cropRawImage);
            handleProcessCatalogPhoto(croppedDataUrl);
          }}
        />
      )}

      {scannedCatalogItems && (
        <ScannedCatalogReviewModal
          scannedItems={scannedCatalogItems}
          onCancel={() => setScannedCatalogItems(null)}
          onConfirm={async (finalList) => {
            await onBulkAddItems(finalList);
            setScannedCatalogItems(null);
          }}
        />
      )}
    </div>
  );
}

function ItemFormModal({
  title,
  initialData,
  items = [],
  isEdit = false,
  canEditDirectStock = false,
  onClose,
  onSave,
}) {
  const [itemCode, setItemCode] = useState(initialData?.itemCode || 'PF-KTC-001');
  const [name, setName] = useState(initialData?.name || '');
  const [category, setCategory] = useState(initialData?.category || 'Basah');
  const [stock, setStock] = useState(initialData?.stock ?? 0);
  const [unit, setUnit] = useState(initialData?.unit || 'pcs');
  const [minStock, setMinStock] = useState(initialData?.minStock ?? 10);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const isStockLocked = isEdit && !canEditDirectStock;

  const cleanCode = String(itemCode || '').trim().toUpperCase();
  const duplicateItem = cleanCode
    ? items.find(
        (it) =>
          (!isEdit || it.id !== initialData?.id) &&
          String(it.itemCode || '').trim().toUpperCase() === cleanCode
      )
    : null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!name.trim()) return;
    if (duplicateItem) {
      setFormError(
        `Kode barang "${cleanCode}" sudah digunakan oleh "${duplicateItem.name}". Gunakan kode lain.`
      );
      return;
    }

    setSaving(true);
    try {
      await onSave({
        itemCode: cleanCode || 'KTC-001',
        name: name.trim(),
        category,
        stock: Number(stock || 0),
        unit: unit.trim() || 'pcs',
        minStock: Number(minStock || 0),
      });
    } catch (err) {
      setFormError(err?.message || 'Gagal menyimpan barang.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4 text-xs"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-sm font-extrabold text-slate-900">{title}</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-bold text-slate-600 mb-1">Kode Barang</label>
            <input
              type="text"
              required
              value={itemCode}
              onChange={(e) => {
                setItemCode(e.target.value);
                if (formError) setFormError('');
              }}
              className={`w-full px-3 py-2 bg-white text-slate-900 border rounded-xl font-mono ${
                duplicateItem
                  ? 'border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-200'
                  : 'border-[#DFD2C0]'
              }`}
            />
            {duplicateItem && (
              <p className="mt-1 text-[11px] text-rose-600 font-semibold leading-snug">
                Kode "{cleanCode}" sudah dipakai oleh "{duplicateItem.name}".
              </p>
            )}
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Kategori</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-bold"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block font-bold text-slate-600 mb-1">Nama Barang</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Contoh: Chicken Katsu"
            className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-bold"
          />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block font-bold text-slate-600 mb-1">
              {isEdit ? 'Stok Sistem' : 'Stok Awal'}
            </label>
            <input
              type="number"
              step="any"
              min="0"
              disabled={isStockLocked}
              value={stock}
              onChange={(e) => setStock(e.target.value)}
              className={`w-full px-3 py-2 rounded-xl font-extrabold ${
                isStockLocked
                  ? 'bg-slate-100 text-slate-500 border border-[#DFD2C0] cursor-not-allowed'
                  : 'bg-white text-slate-900 border-2 border-[#C88A3B]'
              }`}
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Satuan</label>
            <input
              list="modal-unit-opts"
              required
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold"
            />
            <datalist id="modal-unit-opts">
              {UNIT_OPTIONS.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Min. Stok</label>
            <input
              type="number"
              step="any"
              min="0"
              required
              value={minStock}
              onChange={(e) => setMinStock(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-bold"
            />
          </div>
        </div>

        {isEdit && canEditDirectStock && (
          <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl font-semibold">
            *Hak akses Admin / Head Kitchen: Perubahan pada <strong>Stok Sistem</strong> otomatis dicatat ke riwayat database sebagai penyesuaian stok.
          </p>
        )}

        {isEdit && !canEditDirectStock && (
          <p className="text-[11px] text-slate-500">
            *Stok Sistem hanya dapat diubah langsung oleh <strong>Admin</strong> atau <strong>Head Kitchen</strong>, atau melalui transaksi Barang Masuk / Pemakaian Shift.
          </p>
        )}

        {formError && (
          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-start gap-2 font-semibold text-[11px]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600 disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={Boolean(duplicateItem) || saving}
            className="px-4 py-2 rounded-xl bg-[#1C1512] text-[#FAF5ED] font-extrabold disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {saving ? 'Menyimpan...' : 'Simpan Barang'}
          </button>
        </div>
      </form>
    </div>
  );
}

function ScannedCatalogReviewModal({ scannedItems, onCancel, onConfirm }) {
  const [rows, setRows] = useState(scannedItems);

  const updateRow = (idx, patch) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-2xl border border-slate-200 flex flex-col max-h-[88vh] space-y-4 text-xs">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              Hasil Pembacaan Foto ({rows.length} Barang)
            </h3>
            <p className="text-[11px] text-slate-500">
              Sesuaikan Kode Barang, Nama, atau Kategori (Basah/Kering) sebelum disimpan ke Daftar Stok.
            </p>
          </div>
          <button type="button" onClick={onCancel} className="text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-auto border border-slate-200 rounded-xl">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
              <tr>
                <th className="py-2 px-3">Kode Barang</th>
                <th className="py-2 px-3">Nama Barang</th>
                <th className="py-2 px-3">Kategori</th>
                <th className="py-2 px-3 w-20">Stok</th>
                <th className="py-2 px-3 w-20">Satuan</th>
                <th className="py-2 px-3 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r, idx) => (
                <tr key={idx}>
                  <td className="py-2 px-3">
                    <input
                      type="text"
                      value={r.itemCode}
                      onChange={(e) => updateRow(idx, { itemCode: e.target.value })}
                      className="w-full px-2 py-1 bg-white text-slate-900 border border-slate-300 rounded font-mono"
                    />
                  </td>
                  <td className="py-2 px-3">
                    <input
                      type="text"
                      value={r.name}
                      onChange={(e) => updateRow(idx, { name: e.target.value })}
                      className="w-full px-2 py-1 bg-white text-slate-900 border border-slate-300 rounded font-bold"
                    />
                  </td>
                  <td className="py-2 px-3">
                    <select
                      value={r.category}
                      onChange={(e) => updateRow(idx, { category: e.target.value })}
                      className="px-2 py-1 bg-white text-slate-900 border border-slate-300 rounded font-semibold"
                    >
                      <option value="Basah">Basah</option>
                      <option value="Kering">Kering</option>
                    </select>
                  </td>
                  <td className="py-2 px-3">
                    <input
                      type="number"
                      value={r.stock}
                      onChange={(e) => updateRow(idx, { stock: Number(e.target.value) })}
                      className="w-full px-2 py-1 bg-white text-slate-900 border border-slate-300 rounded font-bold"
                    />
                  </td>
                  <td className="py-2 px-3">
                    <input
                      type="text"
                      value={r.unit}
                      onChange={(e) => updateRow(idx, { unit: e.target.value })}
                      className="w-full px-2 py-1 bg-white text-slate-900 border border-slate-300 rounded"
                    />
                  </td>
                  <td className="py-2 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-rose-600 hover:text-rose-800"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={() => onConfirm(rows)}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold"
          >
            Simpan ke Daftar Stok ({rows.length})
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 8. KOMPONEN PENCARIAN NAMA & KODE BARANG AUTOCOMPLETE
// ============================================================================

function ItemSearchSelect({ items, selectedItemId, onSelectItem }) {
  const selected = items.find((i) => i.id === selectedItemId);
  const [query, setQuery] = useState(selected ? `${selected.itemCode} — ${selected.name}` : '');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const found = items.find((i) => i.id === selectedItemId);
    if (found) {
      setQuery(`${found.itemCode} — ${found.name}`);
    } else if (!selectedItemId) {
      setQuery('');
    }
  }, [selectedItemId, items]);

  const matches = items.filter(
    (it) =>
      it.name.toLowerCase().includes(query.toLowerCase()) ||
      (it.itemCode || '').toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="relative">
      <div className="relative">
        <input
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 180)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder="Ketik kode atau nama barang..."
          className="w-full px-3 py-1.5 pr-7 bg-white text-slate-900 border border-[#DFD2C0] rounded-lg font-bold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
        />
        <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
      </div>

      {open && (
        <div className="absolute z-30 mt-1 w-full max-h-48 overflow-y-auto bg-white border border-[#DFD2C0] rounded-xl shadow-lg divide-y divide-slate-100">
          {matches.map((it) => (
            <button
              key={it.id}
              type="button"
              onMouseDown={() => {
                onSelectItem(it);
                setQuery(`${it.itemCode} — ${it.name}`);
                setOpen(false);
              }}
              className="w-full text-left px-3 py-2 hover:bg-[#FAF5ED] flex items-center justify-between"
            >
              <div>
                <p className="font-bold text-[#1C1512]">{it.name}</p>
                <p className="text-[10px] font-mono text-slate-400">{it.itemCode}</p>
              </div>
              <span className="text-[11px] font-semibold text-slate-500">
                Stok: {it.stock} {it.unit}
              </span>
            </button>
          ))}
          {matches.length === 0 && (
            <div className="px-3 py-2.5 text-slate-400">Barang tidak ditemukan di Daftar Stok.</div>
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 9. HALAMAN BARANG MASUK (SELURUH BARANG TAMPIL + DEFAULT EXP 1 BULAN)
// ============================================================================

function BarangMasukPage({
  items,
  batches,
  transactions,
  currentUser,
  canApproveAudit,
  onConfirmStockIn,
  onReverseTransaction,
  onEditStockInTransaction,
  showNotice,
}) {
  const [date, setDate] = useState(() => getTodayIso());
  const [note, setNote] = useState('Penerimaan Mingguan Rabu (Kapital Logistik)');
  const [defaultBatchCode, setDefaultBatchCode] = useState(
    () => `DO.${getTodayIso().replace(/-/g, '.')}`
  );
  const [defaultExpiryDate, setDefaultExpiryDate] = useState(() =>
    getOffsetMonthIso(getTodayIso(), 1)
  );
  const [searchItem, setSearchItem] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('Semua');
  const [onlyFilledFilter, setOnlyFilledFilter] = useState(false);
  const staff = `${currentUser.name} (${currentUser.role})`;

  const [stockInMap, setStockInMap] = useState(() => {
    const init = {};
    const initExp = getOffsetMonthIso(getTodayIso(), 1);
    const initBatch = `DO.${getTodayIso().replace(/-/g, '.')}`;
    items.forEach((it) => {
      init[it.id] = {
        qty: '',
        unit: it.unit || 'pcs',
        batchCode: initBatch,
        expiryDate: initExp,
        customExp: false,
        customBatch: false,
      };
    });
    return init;
  });

  useEffect(() => {
    setStockInMap((prev) => {
      const next = { ...prev };
      items.forEach((it) => {
        if (!next[it.id]) {
          next[it.id] = {
            qty: '',
            unit: it.unit || 'pcs',
            batchCode: defaultBatchCode,
            expiryDate: defaultExpiryDate,
            customExp: false,
            customBatch: false,
          };
        }
      });
      return next;
    });
  }, [items, defaultBatchCode, defaultExpiryDate]);

  const handleDateChange = (newDate) => {
    setDate(newDate);
    const nextDefaultExp = getOffsetMonthIso(newDate, 1);
    const nextDefaultBatch = `DO.${newDate.replace(/-/g, '.')}`;
    setDefaultExpiryDate(nextDefaultExp);
    setDefaultBatchCode(nextDefaultBatch);

    setStockInMap((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((id) => {
        next[id] = {
          ...next[id],
          expiryDate: next[id].customExp ? next[id].expiryDate : nextDefaultExp,
          batchCode: next[id].customBatch ? next[id].batchCode : nextDefaultBatch,
        };
      });
      return next;
    });
  };

  const handleGlobalExpiryChange = (newGlobalExp) => {
    setDefaultExpiryDate(newGlobalExp);
    setStockInMap((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((id) => {
        if (!next[id].customExp) {
          next[id] = { ...next[id], expiryDate: newGlobalExp };
        }
      });
      return next;
    });
  };

  const handleGlobalBatchChange = (newGlobalBatch) => {
    setDefaultBatchCode(newGlobalBatch);
    setStockInMap((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((id) => {
        if (!next[id].customBatch) {
          next[id] = { ...next[id], batchCode: newGlobalBatch };
        }
      });
      return next;
    });
  };

  const handleItemRowChange = (itemId, field, value) => {
    setSubmitError('');
    setStockInMap((prev) => {
      const current = prev[itemId] || {
        qty: '',
        unit: 'pcs',
        batchCode: defaultBatchCode,
        expiryDate: defaultExpiryDate,
        customExp: false,
        customBatch: false,
      };
      return {
        ...prev,
        [itemId]: {
          ...current,
          [field]: value,
          ...(field === 'expiryDate' ? { customExp: true } : {}),
          ...(field === 'batchCode' ? { customBatch: true } : {}),
        },
      };
    });
  };

  const [cropRawImage, setCropRawImage] = useState(null);
  const [isScanningSurat, setIsScanningSurat] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [reversingTrx, setReversingTrx] = useState(null);
  const [editingStockInTrx, setEditingStockInTrx] = useState(null);

  const handleUploadSurat = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    setCropRawImage(objectUrl);
    e.target.value = '';
  };

  const handleProcessSuratKapitalan = async (croppedDataUrl) => {
    setCropRawImage(null);
    setIsScanningSurat(true);
    try {
      const prompt = `Baca foto Surat Jalan ini dan ekstrak seluruh item barang (baik dari tabel kolom kiri maupun kolom kanan jika ada 2 kolom) ke dalam format JSON valid tanpa markdown tambahan.
Kembalikan objek JSON dengan field "items" berupa array:
{
  "items": [
    { "kode": "PF-POU-CHP-001", "nama": "Chicken Chops @150gr", "qty": 10, "satuan": "pack" }
  ]
}
Setiap item harus memiliki field:
- "kode": string (kode barang)
- "nama": string (nama barang lengkap)
- "qty": number (angka kuantitas desimal dalam format standar JSON menggunakan titik, BUKAN string. SANGAT PENTING: Di surat jalan Indonesia, tanda KOMA "," adalah pemisah DESIMAL, sedangkan tanda TITIK "." di depan 3 digit nol seperti "3.000" adalah pemisah RIBUAN. Contoh wajib: "0,5" atau "0.5" HARUS menjadi 0.5 (JANGAN 5); "1,5" HARUS menjadi 1.5; "0,25" HARUS menjadi 0.25; "3.000" menjadi 3000. Abaikan tanda centang atau coretan di samping angka)
- "satuan": string (satuan barang, misalnya Kg, pack, Botol, Kaleng, Dus, Loyang, Loaf, Butir, PCS)

Abaikan header alamat, tanggal, nomor DO, tanda tangan, dan ringkasan total di bagian bawah. Jika ada angka yang meragukan, sertakan field "catatan" singkat.`;

      const res = await scanImageWithGemini(croppedDataUrl, prompt);
      let extracted = [];
      if (Array.isArray(res)) {
        extracted = res;
      } else if (res && typeof res === 'object') {
        const candidateArray = Object.values(res).find((v) => Array.isArray(v));
        if (candidateArray) {
          extracted = candidateArray;
        }
      }
      const doNum = res?.doNumber || defaultBatchCode || `DO.${date.replace(/-/g, '.')}`;
      const expOneMonth = getOffsetMonthIso(date, 1);

      const qtyByItemId = new Map();
      const unitByItemId = new Map();
      const doubtfulNotes = [];
      const unmatchedNames = [];

      const parseIndonesianNumber = (val) => {
        if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
        const s = String(val ?? '').trim();
        if (!s) return 0;
        if (s.includes(',') && s.includes('.')) {
          return Number(s.replace(/\./g, '').replace(',', '.')) || 0;
        }
        if (s.includes(',')) {
          return Number(s.replace(',', '.')) || 0;
        }
        if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
          return Number(s.replace(/\./g, '')) || 0;
        }
        return Number(s) || 0;
      };

      extracted.forEach((m) => {
        const rawKode = m.kode || m.itemCode || m['KODE BARANG'] || '';
        const rawNama = m.nama || m.name || m['NAMA BARANG'] || '';
        const rawQty = parseIndonesianNumber(m.qty ?? m['KTS.'] ?? m.kts ?? 0);
        const rawSatuan = m.satuan || m.unit || m['SATUAN'] || '';

        const found = findBestMatchingStockItem(items, rawKode, rawNama);
        if (found) {
          if (m.catatan) {
            doubtfulNotes.push(`${found.name}: ${m.catatan}`);
          }
          const addQty = rawQty > 0 ? rawQty : 1;
          const prevSum = qtyByItemId.get(found.id) || 0;
          qtyByItemId.set(found.id, Number((prevSum + addQty).toFixed(3)));
          if (rawSatuan) {
            unitByItemId.set(found.id, rawSatuan);
          }
        } else if (rawNama || rawKode) {
          unmatchedNames.push(`${rawNama || rawKode} (${rawQty || 1})`);
        }
      });

      if (qtyByItemId.size > 0) {
        setDefaultBatchCode(doNum);
        setStockInMap((prev) => {
          const next = { ...prev };
          items.forEach((it) => {
            const matchedQty = qtyByItemId.get(it.id);
            const baseEntry = next[it.id] || {
              qty: '',
              unit: it.unit || 'pcs',
              batchCode: doNum,
              expiryDate: expOneMonth,
              customExp: false,
              customBatch: false,
            };
            next[it.id] = {
              ...baseEntry,
              qty: matchedQty !== undefined ? String(matchedQty) : '',
              unit: unitByItemId.get(it.id) || baseEntry.unit || it.unit || 'pcs',
              batchCode: doNum,
              expiryDate: baseEntry.customExp ? baseEntry.expiryDate : expOneMonth,
            };
          });
          return next;
        });

        const extraUnmatched =
          unmatchedNames.length > 0
            ? ` • ${unmatchedNames.length} item belum ada di Daftar Stok (${unmatchedNames.slice(0, 3).join(', ')})`
            : '';
        setNote(
          doubtfulNotes.length > 0
            ? `Surat Jalan (${doNum}) • Cek catatan: ${doubtfulNotes.join('; ')}`
            : `Penerimaan Surat Jalan (${doNum})`
        );
        showNotice(
          'Surat Jalan Terbaca',
          doubtfulNotes.length > 0
            ? `${qtyByItemId.size} barang unik terisi otomatis${extraUnmatched}. Perhatian angka meragukan: ${doubtfulNotes.join('; ')}`
            : `${qtyByItemId.size} barang unik yang cocok dengan Daftar Stok otomatis diisikan ke tabel di bawah${extraUnmatched}.`
        );
      } else if (extracted.length > 0) {
        showNotice(
          `${extracted.length} Barang Terbaca, Tapi Belum Ada di Daftar Stok`,
          `Item terbaca di foto: ${unmatchedNames.slice(0, 4).join(', ')}. Pastikan nama/kode barang sudah didaftarkan di menu Daftar Stok.`
        );
      } else {
        showNotice(
          'Tidak Ada Barang Terbaca',
          'Pastikan area tabel surat jalan masuk ke dalam kotak crop dan tulisan terlihat jelas.'
        );
      }
    } catch (err) {
      showNotice('Gagal Membaca Surat', err.message || 'Coba ulangi dengan foto yang lebih jelas.');
    } finally {
      setIsScanningSurat(false);
    }
  };

  const visibleItems = items.filter((it) => {
    const matchText =
      it.name.toLowerCase().includes(searchItem.toLowerCase()) ||
      (it.itemCode || '').toLowerCase().includes(searchItem.toLowerCase());
    const matchCat = categoryFilter === 'Semua' || it.category === categoryFilter;
    const entryQty = Number(stockInMap[it.id]?.qty || 0);
    const matchFilled = !onlyFilledFilter || entryQty > 0;
    return matchText && matchCat && matchFilled;
  });

  const filledEntries = items
    .map((it) => {
      const entry = stockInMap[it.id] || {
        qty: '',
        unit: it.unit || 'pcs',
        batchCode: defaultBatchCode,
        expiryDate: defaultExpiryDate,
      };
      return {
        item: it,
        qty: Number(entry.qty || 0),
        unit: entry.unit || it.unit || 'pcs',
        batchCode: entry.batchCode || defaultBatchCode,
        expiryDate: entry.expiryDate || defaultExpiryDate,
      };
    })
    .filter((e) => e.qty > 0);

  const handleResetInputs = () => {
    const expOneMonth = getOffsetMonthIso(date, 1);
    const batchDefault = `DO.${date.replace(/-/g, '.')}`;
    setDefaultExpiryDate(expOneMonth);
    setDefaultBatchCode(batchDefault);
    setOnlyFilledFilter(false);
    setSubmitError('');

    const reset = {};
    items.forEach((it) => {
      reset[it.id] = {
        qty: '',
        unit: it.unit || 'pcs',
        batchCode: batchDefault,
        expiryDate: expOneMonth,
        customExp: false,
        customBatch: false,
      };
    });
    setStockInMap(reset);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    if (filledEntries.length === 0) {
      setSubmitError('Isi minimal 1 jumlah barang masuk (> 0) pada daftar di bawah sebelum konfirmasi.');
      return;
    }

    setSubmitting(true);
    try {
      await onConfirmStockIn({
        date,
        note,
        entries: filledEntries.map((ent) => ({
          itemId: ent.item.id,
          qty: ent.qty,
          unit: ent.unit,
          batchCode: ent.batchCode,
          expiryDate: ent.expiryDate,
        })),
      });

      handleResetInputs();
    } catch (err) {
      setSubmitError(err.message || 'Gagal mencatat barang masuk ke Supabase.');
    } finally {
      setSubmitting(false);
    }
  };

  const incomingHistory = transactions.filter((t) => t.type === 'MASUK' || t.type === 'REVERSAL');
  const activeBatches = batches.filter((b) => Number(b.remainingQty) > 0);

  return (
    <div className="space-y-6 text-xs">
      <div className="bg-gradient-to-r from-[#231914] to-[#1C1512] text-[#FAF5ED] rounded-2xl p-5 border border-[#382A22] flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[#D9A760] font-extrabold text-[11px] uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Otomatisasi Surat Jalan</span>
          </div>
          <h3 className="text-sm font-extrabold text-white">
            Upload & Crop Foto Surat Kapitalan
          </h3>
          <p className="text-[11px] text-[#CBBBA8]">
            Sistem otomatis mencocokkan Kode & Nama Barang lalu mengisi kolom Jumlah pada daftar barang di bawah.
          </p>
        </div>

        <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#C88A3B] hover:bg-[#B57A2E] text-[#1C1512] font-extrabold cursor-pointer shrink-0 shadow-sm">
          <Camera className="w-4 h-4" />
          <span>{isScanningSurat ? 'Memindai Surat...' : 'Upload & Crop Foto Surat'}</span>
          <input
            type="file"
            accept="image/*"
            onChange={handleUploadSurat}
            disabled={isScanningSurat}
            className="hidden"
          />
        </label>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-extrabold text-[#1C1512]">
              Daftar Penerimaan Barang Masuk (Seluruh Bahan Tampil Otomatis)
            </h3>
            <p className="text-[11px] text-slate-500">
              Cukup isi angka <strong>Jumlah Masuk</strong> pada barang yang datang. Tanggal <strong>Expired otomatis diset 1 bulan</strong> dari tanggal terima, namun tetap bisa diubah manual per barang.
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-extrabold self-start sm:self-auto">
            {filledEntries.length} barang diisi
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pb-3 border-b border-[#F1E8DC]">
          <div>
            <label className="block font-bold text-slate-600 mb-1">Tanggal Terima</label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => handleDateChange(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">
              Default Expired (+1 Bulan)
            </label>
            <input
              type="date"
              value={defaultExpiryDate}
              onChange={(e) => handleGlobalExpiryChange(e.target.value)}
              className="w-full px-3 py-2 bg-[#FAF5ED] text-slate-900 border border-[#C88A3B] rounded-xl font-bold"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Default Batch / No. DO</label>
            <input
              type="text"
              value={defaultBatchCode}
              onChange={(e) => handleGlobalBatchChange(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-mono font-semibold"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Petugas Penerima</label>
            <input
              type="text"
              readOnly
              disabled
              value={staff}
              className="w-full px-3 py-2 bg-[#F4EFEA] text-slate-700 border border-[#DFD2C0] rounded-xl font-semibold cursor-not-allowed"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Keterangan / Sumber</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-[#9E8870] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchItem}
              onChange={(e) => setSearchItem(e.target.value)}
              placeholder="Cari kode atau nama barang..."
              className="w-full pl-8 pr-3 py-1.5 bg-white text-slate-900 border border-[#DFD2C0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {['Semua', 'Basah', 'Kering'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1 rounded-lg font-semibold border transition-colors ${
                  categoryFilter === cat
                    ? 'bg-[#1C1512] text-[#FAF5ED] border-[#1C1512]'
                    : 'bg-[#FAF5ED] text-[#5C4B3E] border-[#E5D7C4] hover:bg-[#F3E9DB]'
                }`}
              >
                {cat}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setOnlyFilledFilter((v) => !v)}
              className={`px-3 py-1 rounded-lg font-bold border transition-colors ${
                onlyFilledFilter
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-emerald-800 border-emerald-300 hover:bg-emerald-50'
              }`}
            >
              {onlyFilledFilter
                ? `Menampilkan Terisi (${filledEntries.length})`
                : `Filter Terisi (${filledEntries.length})`}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[62vh] border border-[#E5D7C4] rounded-xl">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-gradient-to-r from-[#F9F3EA] to-[#F3E9DB] border-b border-[#E5D7C4] text-[#4A3B31]">
                <th className="py-2.5 px-3 font-semibold">Kode Barang</th>
                <th className="py-2.5 px-3 font-semibold">Nama Barang</th>
                <th className="py-2.5 px-3 font-semibold text-right">Stok Saat Ini</th>
                <th className="py-2.5 px-3 font-semibold w-28">Jumlah Masuk</th>
                <th className="py-2.5 px-3 font-semibold w-24">Satuan</th>
                <th className="py-2.5 px-3 font-semibold w-40">Tanggal Expired</th>
                <th className="py-2.5 px-3 font-semibold w-36">Batch / No. DO</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleItems.map((it) => {
                const entry = stockInMap[it.id] || {
                  qty: '',
                  unit: it.unit || 'pcs',
                  batchCode: defaultBatchCode,
                  expiryDate: defaultExpiryDate,
                  customExp: false,
                };
                const numQty = Number(entry.qty || 0);
                const isFilled = numQty > 0;

                return (
                  <tr
                    key={it.id}
                    className={isFilled ? 'bg-emerald-50/55' : 'hover:bg-[#FAF6F0]/60'}
                  >
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-500">
                      {it.itemCode}
                    </td>
                    <td className="py-2 px-3">
                      <span className="font-bold text-[#1C1512]">{it.name}</span>
                      <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-[#F5EFE6] text-[#7A6858]">
                        {it.category}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right font-semibold text-slate-600">
                      {it.stock} {it.unit}
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        placeholder="0"
                        value={entry.qty}
                        onChange={(e) => handleItemRowChange(it.id, 'qty', e.target.value)}
                        className={`w-full px-2.5 py-1.5 bg-white text-slate-900 border rounded-lg font-extrabold focus:outline-none focus:ring-2 ${
                          isFilled
                            ? 'border-emerald-500 focus:ring-emerald-500 text-emerald-800'
                            : 'border-[#DFD2C0] focus:ring-[#C88A3B]'
                        }`}
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        list={`in-unit-${it.id}`}
                        value={entry.unit}
                        onChange={(e) => handleItemRowChange(it.id, 'unit', e.target.value)}
                        className="w-full px-2 py-1.5 bg-[#FAF6F0] text-slate-900 border border-[#DFD2C0] rounded-lg font-semibold focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
                      />
                      <datalist id={`in-unit-${it.id}`}>
                        {UNIT_OPTIONS.map((u) => (
                          <option key={u} value={u} />
                        ))}
                      </datalist>
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="date"
                        value={entry.expiryDate}
                        onChange={(e) => handleItemRowChange(it.id, 'expiryDate', e.target.value)}
                        className={`w-full px-2.5 py-1.5 bg-white text-slate-900 border rounded-lg font-semibold focus:outline-none focus:ring-2 focus:ring-[#C88A3B] ${
                          entry.customExp ? 'border-[#C88A3B] bg-amber-50/40' : 'border-[#DFD2C0]'
                        }`}
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="text"
                        value={entry.batchCode}
                        onChange={(e) => handleItemRowChange(it.id, 'batchCode', e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-white text-slate-900 border border-[#DFD2C0] rounded-lg font-mono text-[11px]"
                      />
                    </td>
                  </tr>
                );
              })}
              {visibleItems.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-400">
                    {onlyFilledFilter
                      ? 'Belum ada baris barang yang diisi jumlahnya.'
                      : 'Barang tidak ditemukan di daftar stok.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {submitError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{submitError}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={handleResetInputs}
            className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 font-semibold text-slate-600"
          >
            Reset Input
          </button>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-extrabold shadow-2xs"
          >
            <Check className="w-4 h-4" />
            <span>
              {submitting
                ? 'Menyimpan ke Database...'
                : `Konfirmasi & Simpan Barang Masuk (${filledEntries.length} Barang)`}
            </span>
          </button>
        </div>
      </form>

      <div className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-[#1C1512]">
            Batch Tracking Aktif (FEFO / Expired Monitoring)
          </h3>
          <span className="text-[11px] font-bold text-[#9A6B2F]">
            {activeBatches.length} batch aktif
          </span>
        </div>
        <div className="overflow-x-auto overflow-y-auto max-h-[380px] border border-[#E5D7C4] rounded-xl relative">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-[#FAF5ED] border-b border-[#E5D7C4] text-[#5C4B3E]">
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Kode Batch / DO</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Nama Barang</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Tgl Masuk</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Tanggal Expired</th>
                <th className="py-2.5 px-3 font-semibold text-right bg-[#FAF5ED]">Sisa Batch</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeBatches.map((b) => {
                const isNearExp = b.expiryDate && b.expiryDate <= getOffsetDateIso(3);
                return (
                  <tr key={b.id} className={isNearExp ? 'bg-rose-50/40' : ''}>
                    <td className="py-2.5 px-3 font-mono font-bold text-slate-700">
                      {b.batchCode}
                    </td>
                    <td className="py-2.5 px-3 font-bold text-[#1C1512]">{b.itemName}</td>
                    <td className="py-2.5 px-3 text-slate-600">{formatDateID(b.receivedDate)}</td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          isNearExp
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {formatDateID(b.expiryDate)}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-extrabold text-[#1C1512]">
                      {b.remainingQty} {b.unit}
                    </td>
                  </tr>
                );
              })}
              {activeBatches.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    Belum ada batch aktif di tabel batch_balances.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <h3 className="text-sm font-extrabold text-[#1C1512]">
            Riwayat Barang Masuk (Ledger Database)
          </h3>
          <span className="text-[11px] text-slate-500">
            *Salah jumlah setelah konfirmasi? Klik tombol <strong>Edit</strong> untuk menyesuaikan langsung tanpa ketik ulang.
          </span>
        </div>
        <div className="overflow-x-auto overflow-y-auto max-h-[420px] border border-[#E5D7C4] rounded-xl relative">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-[#FAF5ED] border-b border-[#E5D7C4] text-[#5C4B3E]">
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Tanggal</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Nama Barang</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Jumlah</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Batch / DO</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Expired</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Petugas</th>
                <th className="py-2.5 px-3 font-semibold text-right bg-[#FAF5ED]">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {incomingHistory.map((trx) => (
                <tr key={trx.id} className={trx.isReversed ? 'opacity-55 bg-slate-50' : ''}>
                  <td className="py-2.5 px-3 text-slate-600">{formatDateID(trx.date)}</td>
                  <td className="py-2.5 px-3 font-bold text-[#1C1512]">
                    {trx.itemName}
                    {trx.isReversed && (
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px]">
                        Dibatalkan
                      </span>
                    )}
                  </td>
                  <td
                    className={`py-2.5 px-3 font-extrabold ${
                      trx.signedQty >= 0 ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {trx.signedQty > 0 ? `+${trx.signedQty}` : trx.signedQty} {trx.unit}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px]">{trx.batchCode || '-'}</td>
                  <td className="py-2.5 px-3 text-slate-600">{formatDateID(trx.expiryDate)}</td>
                  <td className="py-2.5 px-3 text-slate-500">{trx.staff}</td>
                  <td className="py-2.5 px-3 text-right">
                    {!trx.isReversed && trx.type === 'MASUK' ? (
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingStockInTrx(trx)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-800 font-bold"
                          title="Sesuaikan Jumlah Barang Masuk Tanpa Ketik Ulang"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        {canApproveAudit && (
                          <button
                            type="button"
                            onClick={() => setReversingTrx(trx)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-amber-50 text-amber-800 font-bold"
                            title="Buat Transaksi Pembalik (Reversal)"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reversal</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-400">-</span>
                    )}
                  </td>
                </tr>
              ))}
              {incomingHistory.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-400">
                    Belum ada riwayat barang masuk.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {cropRawImage && (
        <ImageCropModal
          imageSrc={cropRawImage}
          onCancel={() => {
            if (cropRawImage.startsWith('blob:')) URL.revokeObjectURL(cropRawImage);
            setCropRawImage(null);
          }}
          onConfirmCrop={(croppedDataUrl) => {
            if (cropRawImage.startsWith('blob:')) URL.revokeObjectURL(cropRawImage);
            handleProcessSuratKapitalan(croppedDataUrl);
          }}
        />
      )}

      {editingStockInTrx && (
        <EditStockInDialog
          trx={editingStockInTrx}
          onCancel={() => setEditingStockInTrx(null)}
          onConfirm={async (updatedValues) => {
            await onEditStockInTransaction(editingStockInTrx, updatedValues);
            setEditingStockInTrx(null);
          }}
        />
      )}

      {reversingTrx && (
        <ReversalDialog
          trx={reversingTrx}
          onCancel={() => setReversingTrx(null)}
          onConfirm={async (reason) => {
            await onReverseTransaction(reversingTrx, reason);
            setReversingTrx(null);
          }}
        />
      )}
    </div>
  );
}

// ============================================================================
// 10. HALAMAN PEMAKAIAN SHIFT
// ============================================================================

function PemakaianShiftPage({
  items,
  transactions,
  currentUser,
  canApproveAudit,
  onSubmitUsage,
  onReverseTransaction,
  onBulkReverseTransactions,
  showNotice,
}) {
  const [date, setDate] = useState(() => getTodayIso());
  const [shift, setShift] = useState('Sore');
  const [searchItem, setSearchItem] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('Semua');
  const staff = `${currentUser.name} (${currentUser.role})`;

  const [cropRawImage, setCropRawImage] = useState(null);
  const [isScanningUsage, setIsScanningUsage] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [usageMap, setUsageMap] = useState(() => {
    const initial = {};
    items.forEach((it) => {
      initial[it.id] = {
        qty: '',
        unit: it.unit || 'pcs',
        note: '',
      };
    });
    return initial;
  });

  const [validationError, setValidationError] = useState('');
  const [reversingTrx, setReversingTrx] = useState(null);
  const [selectedRevIds, setSelectedRevIds] = useState([]);
  const [showBulkRevModal, setShowBulkRevModal] = useState(false);

  const handleUploadUsageSheet = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    setCropRawImage(objectUrl);
    e.target.value = '';
  };

  const handleProcessUsageSheet = async (croppedDataUrl) => {
    setCropRawImage(null);
    setIsScanningUsage(true);
    setValidationError('');
    try {
      const catalogListText = items
        .map((i) => `- Kode: "${i.itemCode}", Nama: "${i.name}", Satuan: "${i.unit}"`)
        .join('\n');

      const prompt = `Kamu membaca foto lembar "DAILY OUT STOCK KITCHEN" yang memiliki DUA TABEL BERDAMPINGAN (TABEL KIRI dan TABEL KANAN) dengan header kuning: NAMA ITEM | OUT | TOTAL.

ATURAN WAJIB (SANGAT PENTING):
1. BACA KEDUA TABEL (Tabel Kiri dari atas ke bawah, lalu Tabel Kanan dari atas ke bawah).
2. PRIORITAS UTAMA adalah angka tulisan tangan di kolom "TOTAL".
   - Jika kolom TOTAL berisi angka yang jelas (misalnya: 7, 4, 1, 6, 8, 12, 18, 13, 99, dll.), GUNAKAN angka TOTAL tersebut sebagai "finalQty".
   - JANGAN mengandalkan hitungan turus/tally mark jika angka TOTAL sudah jelas, karena turus sering bertumpuk atau meluber keluar garis (contoh: baris TELUR memiliki turus 3 baris ke bawah, tetapi kolom TOTAL tertulis jelas 99).
   - Jika ada coretan di kolom TOTAL (misalnya salah tulis lalu ditimpa), baca angka terakhir yang paling tebal/jelas.
   - Jika kolom OUT berisi angka langsung (bukan turus, seperti TEPUNG MIX = 5) dan kolom TOTAL juga = 5, gunakan 5.
   - Jika kolom TOTAL benar-benar kosong, barulah hitung goresan tally mark di kolom OUT (1 ikat 4 garis tegak + 1 garis miring = 5).
3. ABAIKAN baris yang kolom OUT dan TOTAL-nya sama-sama kosong.
4. JANGAN mengubah, mengarang, atau memodifikasi nama barang. Cocokkan HANYA dengan daftar barang resmi dari database berikut (gunakan exact itemCode dan name dari daftar ini):
${catalogListText}

Kembalikan JSON valid tanpa markdown tambahan:
{
  "detectedItems": [
    { "itemCode": "kode persis dari database", "name": "nama persis dari database", "tallyCount": 0, "writtenTotal": 7, "finalQty": 7, "unit": "satuan dari database" }
  ]
}`;

      const res = await scanImageWithGemini(croppedDataUrl, prompt);
      const detected = Array.isArray(res?.detectedItems) ? res.detectedItems : [];

      let matchedCount = 0;
      const unmatchedNames = [];
      const nextUsageMap = { ...usageMap };

      detected.forEach((det) => {
        const qtyVal = Number(det.finalQty || det.writtenTotal || det.tallyCount || 0);
        if (qtyVal <= 0) return;

        const found = findBestMatchingStockItem(items, det.itemCode, det.name);

        if (found) {
          matchedCount += 1;
          const tallyInfo = `Tally: ${det.tallyCount ?? qtyVal} | Total: ${
            det.writtenTotal ?? qtyVal
          }`;

          nextUsageMap[found.id] = {
            qty: String(qtyVal),
            unit: found.unit || det.unit || 'pcs',
            note: tallyInfo,
          };
        } else if (det.name) {
          unmatchedNames.push(`${det.name} (${qtyVal})`);
        }
      });

      setUsageMap(nextUsageMap);

      if (matchedCount > 0) {
        const extraInfo =
          unmatchedNames.length > 0
            ? ` (${unmatchedNames.length} item belum ada di Daftar Stok: ${unmatchedNames.join(', ')})`
            : '';
        if (showNotice) {
          showNotice(
            'Tally Mark & Total Terbaca',
            `${matchedCount} barang otomatis terisi ke kolom Pemakaian${extraInfo}. Silakan cek dan koreksi jika perlu.`
          );
        }
      } else {
        setValidationError(
          'Tidak ditemukan baris pemakaian yang cocok dengan Daftar Stok pada foto tersebut.'
        );
      }
    } catch (err) {
      setValidationError(err.message || 'Gagal membaca foto lembar pemakaian.');
    } finally {
      setIsScanningUsage(false);
    }
  };

  useEffect(() => {
    setUsageMap((prev) => {
      const next = { ...prev };
      items.forEach((it) => {
        if (!next[it.id]) {
          next[it.id] = { qty: '', unit: it.unit || 'pcs', note: '' };
        }
      });
      return next;
    });
  }, [items]);

  const handleRowChange = (itemId, field, value) => {
    setValidationError('');
    setUsageMap((prev) => ({
      ...prev,
      [itemId]: {
        ...(prev[itemId] || { qty: '', unit: 'pcs', note: '' }),
        [field]: value,
      },
    }));
  };

  const visibleItems = items.filter((it) => {
    const matchText =
      it.name.toLowerCase().includes(searchItem.toLowerCase()) ||
      (it.itemCode || '').toLowerCase().includes(searchItem.toLowerCase());
    const matchCat = categoryFilter === 'Semua' || it.category === categoryFilter;
    return matchText && matchCat;
  });

  const filledEntries = items
    .map((it) => {
      const entry = usageMap[it.id] || { qty: '', unit: it.unit || 'pcs', note: '' };
      return {
        item: it,
        qty: Number(entry.qty || 0),
        unit: entry.unit || it.unit || 'pcs',
        note: entry.note || '',
      };
    })
    .filter((e) => e.qty > 0);

  const negativeStockEntries = filledEntries.filter(
    (ent) => ent.qty > Number(ent.item.stock || 0)
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setValidationError('');

    if (filledEntries.length === 0) {
      setValidationError(
        'Isi minimal 1 jumlah pemakaian (> 0) pada daftar barang di bawah sebelum konfirmasi.'
      );
      return;
    }

    setSubmitting(true);
    try {
      await onSubmitUsage({
        date,
        shift,
        entries: filledEntries.map((ent) => ({
          itemId: ent.item.id,
          qty: ent.qty,
          unit: ent.unit,
          note:
            ent.qty > Number(ent.item.stock || 0)
              ? `${ent.note ? `${ent.note} • ` : ''}[Stok Minus: ${Number(
                  (Number(ent.item.stock || 0) - ent.qty).toFixed(3)
                )} ${ent.unit}]`
              : ent.note,
        })),
      });

      const reset = {};
      items.forEach((it) => {
        reset[it.id] = { qty: '', unit: it.unit || 'pcs', note: '' };
      });
      setUsageMap(reset);
    } catch (err) {
      setValidationError(err.message || 'Gagal mencatat pemakaian shift ke Supabase.');
    } finally {
      setSubmitting(false);
    }
  };

  const usageHistory = transactions.filter((t) => t.type === 'PEMAKAIAN');
  const activeUsageHistory = usageHistory.filter((t) => !t.isReversed);
  const selectedActiveTrx = activeUsageHistory.filter((t) =>
    selectedRevIds.includes(t.id)
  );
  const allActiveSelected =
    activeUsageHistory.length > 0 &&
    selectedActiveTrx.length === activeUsageHistory.length;

  const handleToggleSelectRev = (id) => {
    setSelectedRevIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAllRev = () => {
    if (allActiveSelected) {
      setSelectedRevIds([]);
    } else {
      setSelectedRevIds(activeUsageHistory.map((t) => t.id));
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-[#231914] to-[#1C1512] text-[#FAF5ED] rounded-2xl p-5 border border-[#382A22] flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm text-xs">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[#D9A760] font-extrabold text-[11px] uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Scan Lembar Daily Out Stock</span>
          </div>
          <h3 className="text-sm font-extrabold text-white">
            Upload & Crop Foto Pemakaian (Tally Mark / Angka Total)
          </h3>
          <p className="text-[11px] text-[#CBBBA8]">
            Sistem otomatis menghitung goresan turus (tally mark) dan angka Total di kertas lalu mengisikannya ke kolom Pemakaian agar siap dikoreksi.
          </p>
        </div>

        <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#C88A3B] hover:bg-[#B57A2E] text-[#1C1512] font-extrabold cursor-pointer shrink-0 shadow-sm">
          <Camera className="w-4 h-4" />
          <span>{isScanningUsage ? 'Membaca Tally Mark...' : 'Scan Foto Pemakaian'}</span>
          <input
            type="file"
            accept="image/*"
            onChange={handleUploadUsageSheet}
            disabled={isScanningUsage}
            className="hidden"
          />
        </label>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-sm space-y-4 text-xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Laporan Pemakaian Bahan Akhir Shift
            </h3>
            <p className="text-[11px] text-slate-500">
              Seluruh daftar stok barang sudah ditampilkan otomatis. Cukup isi angka{' '}
              <strong>Pemakaian</strong> pada bahan yang terpakai saja.
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-[#FAF5ED] border border-[#E5D7C4] text-[#9A6B2F] font-bold self-start sm:self-auto">
            {filledEntries.length} barang diisi
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Tanggal</label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Shift</label>
            <select
              value={shift}
              onChange={(e) => setShift(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
            >
              <option value="Pagi">Shift Pagi</option>
              <option value="Sore">Shift Sore</option>
              <option value="Malam">Shift Malam</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">
              Petugas Shift (Sesuai Akun)
            </label>
            <input
              type="text"
              readOnly
              disabled
              value={staff}
              className="w-full px-3 py-2 bg-[#F4EFEA] text-slate-700 border border-[#DFD2C0] rounded-xl font-semibold cursor-not-allowed"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-[#9E8870] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchItem}
              onChange={(e) => setSearchItem(e.target.value)}
              placeholder="Cari kode atau nama barang..."
              className="w-full pl-8 pr-3 py-1.5 bg-white text-slate-900 border border-[#DFD2C0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
            />
          </div>
          <div className="flex items-center gap-1.5">
            {['Semua', 'Basah', 'Kering'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1 rounded-lg font-semibold border transition-colors ${
                  categoryFilter === cat
                    ? 'bg-[#1C1512] text-[#FAF5ED] border-[#1C1512]'
                    : 'bg-[#FAF5ED] text-[#5C4B3E] border-[#E5D7C4] hover:bg-[#F3E9DB]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto max-h-[55vh] h-[440px] overflow-y-auto border border-[#E5D7C4] rounded-xl relative">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F5EDE2] border-b border-[#E5D7C4] text-[#4A3B31]">
                <th className="sticky top-0 z-20 bg-[#F5EDE2] py-2.5 px-3 font-semibold">Kode Barang</th>
                <th className="sticky top-0 z-20 bg-[#F5EDE2] py-2.5 px-3 font-semibold">Nama Barang</th>
                <th className="sticky top-0 z-20 bg-[#F5EDE2] py-2.5 px-3 font-semibold text-right">Stok Tersedia</th>
                <th className="sticky top-0 z-20 bg-[#F5EDE2] py-2.5 px-3 font-semibold w-28">Pemakaian</th>
                <th className="sticky top-0 z-20 bg-[#F5EDE2] py-2.5 px-3 font-semibold w-28">Satuan</th>
                <th className="sticky top-0 z-20 bg-[#F5EDE2] py-2.5 px-3 font-semibold min-w-[200px]">
                  Catatan Shift (Opsional)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleItems.map((it) => {
                const entry = usageMap[it.id] || {
                  qty: '',
                  unit: it.unit || 'pcs',
                  note: '',
                };
                const numQty = Number(entry.qty || 0);
                const projectedStock = Number((Number(it.stock || 0) - numQty).toFixed(3));
                const isOver = numQty > 0 && projectedStock < 0;
                const isFilled = numQty > 0;

                return (
                  <tr
                    key={it.id}
                    className={
                      isOver
                        ? 'bg-amber-50/75'
                        : isFilled
                        ? 'bg-emerald-50/40'
                        : 'hover:bg-[#FAF6F0]/60'
                    }
                  >
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-500">
                      {it.itemCode}
                    </td>
                    <td className="py-2 px-3">
                      <span className="font-bold text-[#1C1512]">{it.name}</span>
                      <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-[#F5EFE6] text-[#7A6858]">
                        {it.category}
                      </span>
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-semibold ${
                        Number(it.stock || 0) < 0 ? 'text-rose-600 font-extrabold' : 'text-slate-600'
                      }`}
                    >
                      {it.stock} {it.unit}
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        placeholder="0"
                        value={entry.qty}
                        onChange={(e) => handleRowChange(it.id, 'qty', e.target.value)}
                        className={`w-full px-2.5 py-1.5 bg-white text-slate-900 border rounded-lg font-extrabold focus:outline-none focus:ring-2 ${
                          isOver
                            ? 'border-amber-500 focus:ring-amber-500 text-amber-800'
                            : isFilled
                            ? 'border-emerald-400 focus:ring-emerald-500'
                            : 'border-[#DFD2C0] focus:ring-[#C88A3B]'
                        }`}
                      />
                      {isOver && (
                        <p className="text-[10px] font-bold text-amber-800 mt-1">
                          Sisa stok: {projectedStock} {it.unit}
                        </p>
                      )}
                    </td>
                    <td className="py-2 px-3">
                      <input
                        list={`shift-unit-${it.id}`}
                        value={entry.unit}
                        onChange={(e) => handleRowChange(it.id, 'unit', e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-[#FAF6F0] text-slate-900 border border-[#DFD2C0] rounded-lg font-semibold focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
                      />
                      <datalist id={`shift-unit-${it.id}`}>
                        {UNIT_OPTIONS.map((u) => (
                          <option key={u} value={u} />
                        ))}
                      </datalist>
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="text"
                        placeholder="Catatan shift jika ada..."
                        value={entry.note}
                        onChange={(e) => handleRowChange(it.id, 'note', e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-white text-slate-900 border border-[#DFD2C0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
                      />
                    </td>
                  </tr>
                );
              })}
              {visibleItems.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-400">
                    Barang tidak ditemukan di daftar stok.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {negativeStockEntries.length > 0 && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 flex items-start gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-extrabold">
                Catatan Stok Minus ({negativeStockEntries.length} barang melebihi stok sistem):
              </p>
              <p className="text-[11px] mt-0.5">
                Input tetap dapat disimpan agar laporan shift tidak terhambat. Saldo barang berikut akan menjadi negatif dan otomatis tertutup saat barang masuk diinput:{' '}
                <strong>
                  {negativeStockEntries
                    .map(
                      (e) =>
                        `${e.item.name} (${Number(
                          (Number(e.item.stock || 0) - e.qty).toFixed(3)
                        )} ${e.unit})`
                    )
                    .join(', ')}
                </strong>
              </p>
            </div>
          </div>
        )}

        {validationError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2 font-medium">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{validationError}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={() => {
              const reset = {};
              items.forEach((it) => {
                reset[it.id] = { qty: '', unit: it.unit || 'pcs', note: '' };
              });
              setUsageMap(reset);
              setValidationError('');
            }}
            className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 font-semibold text-slate-600"
          >
            Reset Input
          </button>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold shadow-xs transition-colors"
          >
            <Check className="w-4 h-4" />
            <span>
              {submitting
                ? 'Menyimpan Pemakaian...'
                : `Konfirmasi Pemakaian Shift (${filledEntries.length} Barang)`}
            </span>
          </button>
        </div>
      </form>

      <div className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-sm space-y-3 text-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">Riwayat Pemakaian Bahan Shift</h3>
          {canApproveAudit && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={activeUsageHistory.length === 0}
                onClick={handleToggleSelectAllRev}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#DFD2C0] bg-[#FAF5ED] hover:bg-[#F1E6D6] text-[#5C4B3E] font-bold disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {allActiveSelected ? 'Batal Pilih' : 'Pilih Semua'}
              </button>
              <button
                type="button"
                disabled={selectedActiveTrx.length === 0}
                onClick={() => setShowBulkRevModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Kembalikan Terpilih ({selectedActiveTrx.length})</span>
              </button>
            </div>
          )}
        </div>
        <div className="overflow-x-auto overflow-y-auto max-h-[420px] border border-[#E5D7C4] rounded-xl relative">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-[#FAF5ED] border-b border-[#E5D7C4] text-[#5C4B3E]">
                {canApproveAudit && (
                  <th className="py-2.5 px-3 w-10 text-center bg-[#FAF5ED]">
                    <input
                      type="checkbox"
                      checked={allActiveSelected}
                      disabled={activeUsageHistory.length === 0}
                      onChange={handleToggleSelectAllRev}
                      className="w-3.5 h-3.5 rounded border-[#CBBBA8] accent-amber-600 cursor-pointer disabled:cursor-not-allowed"
                      title="Pilih semua transaksi aktif"
                      aria-label="Pilih semua transaksi aktif"
                    />
                  </th>
                )}
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Tanggal</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Shift</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Nama Barang</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Pemakaian</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Petugas</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Catatan Shift</th>
                <th className="py-2.5 px-3 font-semibold text-right bg-[#FAF5ED]">Koreksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {usageHistory.map((trx) => {
                const isSelected = !trx.isReversed && selectedRevIds.includes(trx.id);
                return (
                <tr
                  key={trx.id}
                  className={
                    trx.isReversed
                      ? 'opacity-55 bg-slate-50'
                      : isSelected
                      ? 'bg-amber-50/50'
                      : ''
                  }
                >
                  {canApproveAudit && (
                    <td className="py-2.5 px-3 text-center">
                      {!trx.isReversed ? (
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelectRev(trx.id)}
                          className="w-3.5 h-3.5 rounded border-[#CBBBA8] accent-amber-600 cursor-pointer"
                          aria-label={`Pilih transaksi ${trx.itemName}`}
                        />
                      ) : (
                        <span className="text-[11px] text-slate-300">-</span>
                      )}
                    </td>
                  )}
                  <td className="py-2.5 px-3 text-slate-600">{formatDateID(trx.date)}</td>
                  <td className="py-2.5 px-3 font-semibold text-slate-700">{trx.shift || '-'}</td>
                  <td className="py-2.5 px-3 font-bold text-slate-900">
                    {trx.itemName}
                    {trx.isReversed && (
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px]">
                        Dibatalkan
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-bold text-rose-600">
                    -{trx.qty} {trx.unit}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">{trx.staff}</td>
                  <td className="py-2.5 px-3 text-slate-500">{trx.note || '-'}</td>
                  <td className="py-2.5 px-3 text-right">
                    {!trx.isReversed && canApproveAudit ? (
                      <button
                        type="button"
                        onClick={() => setReversingTrx(trx)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-amber-50 text-amber-800 font-bold"
                        title="Buat Transaksi Pembalik (Reversal)"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reversal</span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400">-</span>
                    )}
                  </td>
                </tr>
                );
              })}
              {usageHistory.length === 0 && (
                <tr>
                  <td colSpan={canApproveAudit ? 8 : 7} className="py-6 text-center text-slate-400">
                    Belum ada riwayat pemakaian shift.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {reversingTrx && (
        <ReversalDialog
          trx={reversingTrx}
          onCancel={() => setReversingTrx(null)}
          onConfirm={async (reason) => {
            await onReverseTransaction(reversingTrx, reason);
            setSelectedRevIds((prev) => prev.filter((id) => id !== reversingTrx.id));
            setReversingTrx(null);
          }}
        />
      )}

      {showBulkRevModal && (
        <BulkReversalDialog
          count={selectedActiveTrx.length}
          onCancel={() => setShowBulkRevModal(false)}
          onConfirm={async (reason) => {
            try {
              await onBulkReverseTransactions(selectedActiveTrx, reason);
              setSelectedRevIds([]);
              setShowBulkRevModal(false);
            } catch (err) {
              setShowBulkRevModal(false);
              showNotice(
                'Gagal Reversal Massal',
                err?.message || 'Terjadi kesalahan saat memproses reversal massal.'
              );
            }
          }}
        />
      )}

      {cropRawImage && (
        <ImageCropModal
          imageSrc={cropRawImage}
          onCancel={() => {
            if (cropRawImage.startsWith('blob:')) URL.revokeObjectURL(cropRawImage);
            setCropRawImage(null);
          }}
          onConfirmCrop={(croppedDataUrl) => {
            if (cropRawImage.startsWith('blob:')) URL.revokeObjectURL(cropRawImage);
            handleProcessUsageSheet(croppedDataUrl);
          }}
        />
      )}
    </div>
  );
}

// ============================================================================
// 10B. HALAMAN HISTORY HARIAN IN & OUT
// ============================================================================

function RiwayatHarianPage({
  items,
  transactions,
  canEditDailyHistory,
  onEditStockInTransaction,
  onEditUsageTransaction,
  onReverseTransaction,
}) {
  const [selectedDate, setSelectedDate] = useState(() => getTodayIso());
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showReversed, setShowReversed] = useState(true);
  const [editingStockInTrx, setEditingStockInTrx] = useState(null);
  const [editingUsageTrx, setEditingUsageTrx] = useState(null);
  const [reversingTrx, setReversingTrx] = useState(null);

  const todayIso = getTodayIso();
  const yesterdayIso = getOffsetDateIso(-1);

  const itemCodeMap = useMemo(() => {
    const map = new Map();
    items.forEach((it) => {
      map.set(it.id, it.itemCode || '');
    });
    return map;
  }, [items]);

  const dailyInOutTrx = useMemo(() => {
    return transactions.filter(
      (t) =>
        t.date === selectedDate && (t.type === 'MASUK' || t.type === 'PEMAKAIAN')
    );
  }, [transactions, selectedDate]);

  const activeInTrx = useMemo(
    () => dailyInOutTrx.filter((t) => t.type === 'MASUK' && !t.isReversed),
    [dailyInOutTrx]
  );

  const activeOutTrx = useMemo(
    () => dailyInOutTrx.filter((t) => t.type === 'PEMAKAIAN' && !t.isReversed),
    [dailyInOutTrx]
  );

  const totalInQty = useMemo(
    () => Number(activeInTrx.reduce((sum, t) => sum + Number(t.qty || 0), 0).toFixed(2)),
    [activeInTrx]
  );

  const totalOutQty = useMemo(
    () => Number(activeOutTrx.reduce((sum, t) => sum + Number(t.qty || 0), 0).toFixed(2)),
    [activeOutTrx]
  );

  const reversedCount = useMemo(
    () => dailyInOutTrx.filter((t) => t.isReversed).length,
    [dailyInOutTrx]
  );

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dailyInOutTrx.filter((trx) => {
      if (!showReversed && trx.isReversed) return false;
      if (typeFilter === 'IN' && trx.type !== 'MASUK') return false;
      if (typeFilter === 'OUT' && trx.type !== 'PEMAKAIAN') return false;
      if (q) {
        const code = (itemCodeMap.get(trx.itemId) || '').toLowerCase();
        const name = (trx.itemName || '').toLowerCase();
        const staff = (trx.staff || '').toLowerCase();
        const batch = (trx.batchCode || '').toLowerCase();
        const shift = (trx.shift || '').toLowerCase();
        const note = (trx.note || '').toLowerCase();
        if (
          !name.includes(q) &&
          !code.includes(q) &&
          !staff.includes(q) &&
          !batch.includes(q) &&
          !shift.includes(q) &&
          !note.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [dailyInOutTrx, showReversed, typeFilter, searchQuery, itemCodeMap]);

  const inCount = dailyInOutTrx.filter((t) => t.type === 'MASUK' && (showReversed || !t.isReversed)).length;
  const outCount = dailyInOutTrx.filter((t) => t.type === 'PEMAKAIAN' && (showReversed || !t.isReversed)).length;

  return (
    <div className="space-y-6 text-xs">
      {!canEditDailyHistory ? (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-3">
          <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-extrabold">Mode Lihat Saja (History IN & OUT)</p>
            <p className="text-[11px] text-amber-800 mt-0.5">
              Anda dapat memilih tanggal, memfilter IN / OUT, serta mencari nama barang atau petugas. Tombol <strong>Edit</strong> dan <strong>Reversal</strong> hanya aktif untuk Admin, Head Kitchen, atau staf yang diberi akses khusus.
            </p>
          </div>
        </div>
      ) : (
        <div className="p-3.5 rounded-2xl bg-emerald-50/80 border border-emerald-200 text-emerald-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <p className="font-bold">
              Akses Edit History Aktif — Anda dapat mengedit jumlah transaksi IN maupun OUT serta melakukan Reversal langsung dari halaman ini.
            </p>
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 border-b border-[#F1E8DC] pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#FAF5ED] border border-[#E5D7C4] flex items-center justify-center text-[#C88A3B] shrink-0">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-[#1C1512]">
                Riwayat Transaksi Harian — {formatFullDayDateID(selectedDate)}
              </h3>
              <p className="text-[11px] text-[#6E5D4F]">
                Pantau seluruh arus barang masuk (IN) dan pemakaian shift (OUT) per tanggal.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedDate(yesterdayIso)}
              className={`px-3 py-2 rounded-xl font-bold border transition-colors ${
                selectedDate === yesterdayIso
                  ? 'bg-[#1C1512] text-[#FAF5ED] border-[#1C1512]'
                  : 'bg-[#FAF5ED] text-[#5C4B3E] border-[#DFD2C0] hover:bg-[#F3E9DB]'
              }`}
            >
              Kemarin
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(todayIso)}
              className={`px-3 py-2 rounded-xl font-bold border transition-colors ${
                selectedDate === todayIso
                  ? 'bg-[#1C1512] text-[#FAF5ED] border-[#1C1512]'
                  : 'bg-[#FAF5ED] text-[#5C4B3E] border-[#DFD2C0] hover:bg-[#F3E9DB]'
              }`}
            >
              Hari Ini
            </button>
            <div className="inline-flex items-center gap-1.5 bg-white border border-[#DFD2C0] rounded-xl px-2.5 py-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#C88A3B]" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) setSelectedDate(e.target.value);
                }}
                className="bg-transparent text-slate-900 font-bold focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
            <p className="text-[11px] font-bold text-emerald-800">Total Barang Masuk (IN)</p>
            <p className="text-base font-extrabold text-emerald-950 mt-1">
              +{totalInQty} <span className="text-xs font-semibold text-emerald-700">unit</span>
            </p>
            <p className="text-[10px] text-emerald-700 mt-0.5">
              {activeInTrx.length} transaksi masuk aktif
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200">
            <p className="text-[11px] font-bold text-rose-800">Total Pemakaian (OUT)</p>
            <p className="text-base font-extrabold text-rose-950 mt-1">
              -{totalOutQty} <span className="text-xs font-semibold text-rose-700">unit</span>
            </p>
            <p className="text-[10px] text-rose-700 mt-0.5">
              {activeOutTrx.length} transaksi keluar aktif
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-[#FAF6F0] border border-[#E5D7C4]">
            <p className="text-[11px] font-bold text-[#6E5D4F]">Total Aktivitas Tanggal Ini</p>
            <p className="text-base font-extrabold text-[#1C1512] mt-1">
              {activeInTrx.length + activeOutTrx.length}{' '}
              <span className="text-xs font-semibold text-[#6E5D4F]">transaksi aktif</span>
            </p>
            <p className="text-[10px] text-[#6E5D4F] mt-0.5">
              {reversedCount > 0
                ? `${reversedCount} transaksi dibatalkan (Reversal)`
                : 'Tidak ada transaksi dibatalkan'}
            </p>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[#FAF5ED] border border-[#E5D7C4]">
            {[
              { id: 'ALL', label: `Semua (${inCount + outCount})` },
              { id: 'IN', label: `IN / Masuk (${inCount})` },
              { id: 'OUT', label: `OUT / Keluar (${outCount})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTypeFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg font-bold transition-all ${
                  typeFilter === tab.id
                    ? 'bg-[#1C1512] text-[#FAF5ED] shadow-2xs'
                    : 'text-[#6E5D4F] hover:text-[#1C1512]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 lg:justify-end">
            <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#5C4B3E] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showReversed}
                onChange={(e) => setShowReversed(e.target.checked)}
                className="w-3.5 h-3.5 rounded accent-[#C88A3B]"
              />
              <span>Tampilkan yang dibatalkan</span>
            </label>

            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-[#9E8870] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama barang, kode, atau petugas..."
                className="w-full pl-9 pr-8 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto border border-[#E5D7C4] rounded-xl">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gradient-to-r from-[#F9F3EA] to-[#F3E9DB] border-b border-[#E5D7C4] text-[#4A3B31]">
                <th className="py-2.5 px-3 font-semibold">Tipe</th>
                <th className="py-2.5 px-3 font-semibold">Nama Barang</th>
                <th className="py-2.5 px-3 font-semibold">Jumlah</th>
                <th className="py-2.5 px-3 font-semibold">Batch / Shift</th>
                <th className="py-2.5 px-3 font-semibold">Petugas</th>
                <th className="py-2.5 px-3 font-semibold">Catatan</th>
                <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredList.map((trx) => {
                const isIn = trx.type === 'MASUK';
                const itemCode = itemCodeMap.get(trx.itemId) || '';
                return (
                  <tr
                    key={trx.id}
                    className={
                      trx.isReversed ? 'opacity-55 bg-slate-50' : 'hover:bg-[#FAF6F0]/60'
                    }
                  >
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-extrabold border ${
                          isIn
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        {isIn ? 'IN • MASUK' : 'OUT • KELUAR'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-[#1C1512]">
                        {trx.itemName}
                        {trx.isReversed && (
                          <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px]">
                            Dibatalkan
                          </span>
                        )}
                      </div>
                      {itemCode && (
                        <div className="text-[10px] font-mono text-slate-400">{itemCode}</div>
                      )}
                    </td>
                    <td
                      className={`py-2.5 px-3 font-extrabold whitespace-nowrap ${
                        isIn ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {isIn ? `+${trx.qty}` : `-${trx.qty}`} {trx.unit}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {isIn ? (
                        <div>
                          <span className="font-mono text-[11px] font-semibold">
                            {trx.batchCode || '-'}
                          </span>
                          {trx.expiryDate && (
                            <span className="block text-[10px] text-slate-400">
                              Exp: {formatDateID(trx.expiryDate)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#FAF5ED] border border-[#E5D7C4] text-[#5C4B3E] font-bold text-[10px]">
                          Shift {trx.shift || '-'}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-700">{trx.staff}</td>
                    <td className="py-2.5 px-3 text-slate-500 max-w-xs truncate" title={trx.note}>
                      {trx.note || '-'}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      {trx.isReversed ? (
                        <span className="text-[11px] text-slate-400">-</span>
                      ) : canEditDailyHistory ? (
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (isIn) setEditingStockInTrx(trx);
                              else setEditingUsageTrx(trx);
                            }}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-bold ${
                              isIn
                                ? 'border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-800'
                                : 'border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800'
                            }`}
                            title={
                              isIn
                                ? 'Edit Jumlah Barang Masuk (IN)'
                                : 'Edit Jumlah Pemakaian (OUT)'
                            }
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setReversingTrx(trx)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-amber-50 text-amber-800 font-bold"
                            title="Buat Transaksi Pembalik (Reversal)"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reversal</span>
                          </button>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 text-slate-500 text-[10px] font-bold">
                          <Lock className="w-3 h-3" />
                          <span>Lihat Saja</span>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}

              {filteredList.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Tidak ada transaksi{' '}
                    {typeFilter === 'IN'
                      ? 'Barang Masuk (IN)'
                      : typeFilter === 'OUT'
                      ? 'Pemakaian (OUT)'
                      : 'IN / OUT'}{' '}
                    pada tanggal <strong>{formatDateID(selectedDate)}</strong>
                    {searchQuery.trim() ? ` untuk pencarian "${searchQuery.trim()}"` : ''}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editingStockInTrx && (
        <EditStockInDialog
          trx={editingStockInTrx}
          onCancel={() => setEditingStockInTrx(null)}
          onConfirm={async (updatedValues) => {
            await onEditStockInTransaction(editingStockInTrx, updatedValues);
            setEditingStockInTrx(null);
          }}
        />
      )}

      {editingUsageTrx && (
        <EditUsageDialog
          trx={editingUsageTrx}
          onCancel={() => setEditingUsageTrx(null)}
          onConfirm={async (updatedValues) => {
            await onEditUsageTransaction(editingUsageTrx, updatedValues);
            setEditingUsageTrx(null);
          }}
        />
      )}

      {reversingTrx && (
        <ReversalDialog
          trx={reversingTrx}
          onCancel={() => setReversingTrx(null)}
          onConfirm={async (reason) => {
            await onReverseTransaction(reversingTrx, reason);
            setReversingTrx(null);
          }}
        />
      )}
    </div>
  );
}

// ============================================================================
// 11. HALAMAN EVALUASI STOK MINGGUAN
// ============================================================================

function parsePhysicalStockText(rawText, items) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let detectedDate = '';
  if (lines.length > 0) {
    const dateMatch = lines[0].match(/\((\d{1,2})\/(\d{1,2})\/(\d{4})\)/);
    if (dateMatch) {
      const dd = dateMatch[1].padStart(2, '0');
      const mm = dateMatch[2].padStart(2, '0');
      const yyyy = dateMatch[3];
      detectedDate = `${yyyy}-${mm}-${dd}`;
    }
  }

  const updates = {};
  let matchedCount = 0;
  const unmatchedNames = [];

  lines.forEach((line) => {
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) return;

    const rawName = line.slice(0, colonIdx).trim();
    const rawValue = line.slice(colonIdx + 1).trim();
    if (!rawName || !rawValue) return;

    const numMatch = rawValue.match(/\d+(?:[.,]\d+)?/);
    if (!numMatch) return;

    const qty = Number(numMatch[0].replace(',', '.'));
    if (Number.isNaN(qty)) return;

    const found = findBestMatchingStockItem(items, '', rawName);
    if (found) {
      if (updates[found.id] === undefined) {
        matchedCount += 1;
      }
      updates[found.id] = String(qty);
    } else {
      unmatchedNames.push(`${rawName} (${qty})`);
    }
  });

  return { detectedDate, updates, matchedCount, unmatchedNames };
}

function EvaluasiMingguanPage({
  items,
  transactions,
  weeklyEvaluations,
  canApproveAudit,
  currentUser,
  onSaveWeeklyEvaluation,
  showNotice,
}) {
  const [startDate, setStartDate] = useState(() => getOffsetDateIso(-7));
  const [evalDate, setEvalDate] = useState(() => getTodayIso());
  const [physicalInputs, setPhysicalInputs] = useState(() => {
    const init = {};
    items.forEach((it) => {
      init[it.id] = String(it.stock);
    });
    return init;
  });
  const [reasons, setReasons] = useState({});
  const [applyAdjustmentChecked, setApplyAdjustmentChecked] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [savingEval, setSavingEval] = useState(false);
  const [evalError, setEvalError] = useState('');
  const [excelPreviewPayload, setExcelPreviewPayload] = useState(null);
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [cropRawImage, setCropRawImage] = useState(null);
  const [isScanningPhysical, setIsScanningPhysical] = useState(false);
  const [selectedHistoryWeekKey, setSelectedHistoryWeekKey] = useState('');

  const weeklyHistoryGroups = useMemo(() => {
    const groupMap = new Map();
    (weeklyEvaluations || []).forEach((ev) => {
      const periodStart = ev.period_start || ev.evaluation_date || '';
      const evaluationDate = ev.evaluation_date || ev.period_start || '';
      const key = `${periodStart}__${evaluationDate}`;
      if (!groupMap.has(key)) {
        groupMap.set(key, {
          key,
          periodStart,
          evaluationDate,
          evaluatedByName: ev.evaluated_by_name || '-',
          records: [],
        });
      }
      const group = groupMap.get(key);
      if ((!group.evaluatedByName || group.evaluatedByName === '-') && ev.evaluated_by_name) {
        group.evaluatedByName = ev.evaluated_by_name;
      }
      group.records.push(ev);
    });

    return Array.from(groupMap.values())
      .map((g) => ({
        ...g,
        records: [...g.records].sort((a, b) =>
          String(a.item_name || '').localeCompare(String(b.item_name || ''), 'id')
        ),
        matchCount: g.records.filter((r) => Number(r.variance) === 0).length,
        diffCount: g.records.filter((r) => Number(r.variance) !== 0).length,
      }))
      .sort((a, b) => {
        if (b.evaluationDate !== a.evaluationDate) {
          return String(b.evaluationDate).localeCompare(String(a.evaluationDate));
        }
        return String(b.periodStart).localeCompare(String(a.periodStart));
      });
  }, [weeklyEvaluations]);

  const activeHistoryWeek =
    weeklyHistoryGroups.find((g) => g.key === selectedHistoryWeekKey) ||
    weeklyHistoryGroups[0] ||
    null;

  useEffect(() => {
    setPhysicalInputs((prev) => {
      const next = { ...prev };
      items.forEach((it) => {
        if (next[it.id] === undefined) {
          next[it.id] = String(it.stock);
        }
      });
      return next;
    });
  }, [items]);

  const dateList = getDateRangeList(startDate, evalDate);
  const firstDateSlash = formatDateSlash(dateList[0]);
  const lastDateSlash = formatDateSlash(dateList[dateList.length - 1]);

  const evalRows = items.map((it) => {
    const dailyLedger = buildDailyLedgerForItem(it, transactions, dateList);
    const totalIn = dailyLedger.reduce((s, d) => s + d.inQty, 0);
    const totalOut = dailyLedger.reduce((s, d) => s + d.outQty, 0);
    const systemStock = Number(it.stock || 0);
    const rawVal = physicalInputs[it.id];
    const physicalStock =
      rawVal !== undefined && rawVal !== '' ? Number(rawVal) : systemStock;
    const diff = Number((physicalStock - systemStock).toFixed(2));
    return {
      item: it,
      dailyLedger,
      totalIn,
      totalOut,
      systemStock,
      physicalStock,
      diff,
      reason: reasons[it.id] || '',
    };
  });

  const rowsWithDiff = evalRows.filter((r) => r.diff !== 0);

  const handleApplyPasteText = () => {
    if (!pasteText.trim()) return;
    setEvalError('');
    const { detectedDate, updates, matchedCount, unmatchedNames } =
      parsePhysicalStockText(pasteText, items);

    if (detectedDate) {
      setEvalDate(detectedDate);
    }

    if (matchedCount > 0) {
      setPhysicalInputs((prev) => ({ ...prev, ...updates }));
    }

    const dateInfo = detectedDate
      ? ` Tanggal evaluasi otomatis diset ke ${formatDateID(detectedDate)}.`
      : '';
    const unmatchedInfo =
      unmatchedNames.length > 0
        ? ` (${unmatchedNames.length} barang tidak cocok: ${unmatchedNames.join(', ')})`
        : '';

    showNotice(
      matchedCount > 0 ? 'List Stok Fisik Diterapkan' : 'Tidak Ada Barang yang Cocok',
      matchedCount > 0
        ? `${matchedCount} barang berhasil terisi ke kolom Stok Fisik.${dateInfo}${unmatchedInfo}`
        : `Tidak ditemukan nama barang yang cocok dari teks yang ditempel.${dateInfo}${unmatchedInfo}`
    );

    if (matchedCount > 0 || detectedDate) {
      setPasteText('');
      setShowPasteModal(false);
    }
  };

  const handleUploadPhysicalSheet = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    setCropRawImage(objectUrl);
    e.target.value = '';
  };

  const handleProcessPhysicalSheet = async (croppedDataUrl) => {
    setCropRawImage(null);
    setIsScanningPhysical(true);
    setEvalError('');
    try {
      const catalogListText = items
        .map((i) => `- Kode: "${i.itemCode}", Nama: "${i.name}", Satuan: "${i.unit}"`)
        .join('\n');

      const prompt = `Kamu membaca foto lembar stok fisik dapur APK Salatiga dengan kolom: NAMA ITEM | OUT | TOTAL | UNIT.

ATURAN WAJIB:
1. Baca setiap baris dari atas ke bawah.
2. Ambil angka akhir stok fisik dari kolom TOTAL (jika TOTAL kosong, ambil angka di kolom OUT jika ada). Abaikan baris yang sama-sama kosong.
3. Ubah koma desimal menjadi titik (contoh: 4,5 menjadi 4.5).
4. Cocokkan HANYA dengan daftar barang resmi database berikut (gunakan exact itemCode dan name):
${catalogListText}

Kembalikan JSON valid tanpa markdown tambahan:
{
  "detectedItems": [
    { "itemCode": "kode persis", "name": "nama persis", "qty": 78, "unit": "satuan" }
  ]
}`;

      const res = await scanImageWithGemini(croppedDataUrl, prompt);
      const detected = Array.isArray(res?.detectedItems) ? res.detectedItems : [];

      const updates = {};
      let matchedCount = 0;
      const unmatchedNames = [];

      detected.forEach((det) => {
        const rawQty = det?.qty;
        if (rawQty === undefined || rawQty === null || String(rawQty).trim() === '') return;
        const parsedQty = Number(String(rawQty).replace(',', '.').trim());
        if (Number.isNaN(parsedQty) || parsedQty < 0) return;

        const found = findBestMatchingStockItem(items, det?.itemCode, det?.name);
        if (found) {
          if (updates[found.id] === undefined) {
            matchedCount += 1;
          }
          updates[found.id] = String(parsedQty);
        } else if (det?.name) {
          unmatchedNames.push(`${det.name} (${parsedQty})`);
        }
      });

      if (matchedCount > 0) {
        setPhysicalInputs((prev) => ({ ...prev, ...updates }));
      }

      const unmatchedInfo =
        unmatchedNames.length > 0
          ? ` (${unmatchedNames.length} barang tidak cocok: ${unmatchedNames.join(', ')})`
          : '';

      showNotice(
        matchedCount > 0 ? 'Scan Lembar Stok Fisik Selesai' : 'Tidak Ada Data Terbaca',
        matchedCount > 0
          ? `${matchedCount} barang berhasil diisi ke kolom Stok Fisik.${unmatchedInfo} Silakan periksa kembali sebelum menyimpan.`
          : `Tidak ditemukan item yang cocok dari hasil scan foto.${unmatchedInfo}`
      );
    } catch (err) {
      const msg = err?.message || 'Gagal membaca foto lembar stok fisik.';
      setEvalError(msg);
      showNotice('Scan Foto Gagal', msg);
    } finally {
      setIsScanningPhysical(false);
    }
  };

  const buildWeeklyExcelPayload = () => ({
    filename: `Evaluasi_Mingguan_APK_Salatiga_${evalDate}.xls`,
    headerTitle: 'APK SALATIGA',
    rightGroupTitle: `EVALUASI (${lastDateSlash})`,
    rightColumns: ['STOK FISIK', 'SELISIH', 'KETERANGAN'],
    dateList,
    rows: evalRows.map((r) => ({
      itemName: r.item.name,
      unit: r.item.unit,
      dailyLedger: r.dailyLedger,
      rightCells: [
        { value: r.physicalStock, bold: true },
        { value: r.diff > 0 ? `+${r.diff}` : r.diff, bold: true },
        { value: r.reason || (r.diff === 0 ? 'Sesuai' : '-'), align: 'left' },
      ],
    })),
  });

  return (
    <div className="space-y-6 text-xs">
      {!canApproveAudit && (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 flex items-center gap-2.5">
          <Lock className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Anda login sebagai <strong>{currentUser.role}</strong>. Halaman ini dalam{' '}
            <strong>Mode Lihat Saja</strong>. Evaluasi & penyesuaian stok hanya dapat dikonfirmasi oleh{' '}
            <strong>Admin</strong> atau <strong>Head Kitchen</strong>.
          </span>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[#F1E8DC] pb-4">
          <div>
            <h3 className="text-sm font-extrabold text-[#1C1512]">
              Evaluasi Mingguan — Pencocokan Stok Sistem vs Fisik
            </h3>
            <p className="text-[11px] text-[#6E5D4F]">
              Rekam hasil hitungan fisik mingguan ke database <code>weekly_evaluations</code> dan opsional sesuaikan stok sistem.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 bg-[#FAF5ED] border border-[#E5D7C4] px-2.5 py-1.5 rounded-xl">
              <span className="text-slate-500 font-semibold">Dari:</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="bg-transparent text-slate-900 font-bold focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-1.5 bg-[#FAF5ED] border border-[#E5D7C4] px-2.5 py-1.5 rounded-xl">
              <span className="text-slate-500 font-semibold">Evaluasi:</span>
              <input
                type="date"
                value={evalDate}
                onChange={(e) => setEvalDate(e.target.value)}
                className="bg-transparent text-slate-900 font-bold focus:outline-none"
              />
            </div>

            <button
              type="button"
              disabled={!canApproveAudit}
              onClick={() => setShowPasteModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#C88A3B] bg-amber-50 hover:bg-amber-100 text-[#1C1512] font-bold disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <ClipboardCheck className="w-3.5 h-3.5 text-[#C88A3B]" />
              <span>Tempel List Teks</span>
            </button>

            <label
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1C1512] hover:bg-[#2F231E] text-[#FAF5ED] font-bold ${
                !canApproveAudit || isScanningPhysical
                  ? 'opacity-50 cursor-not-allowed pointer-events-none'
                  : 'cursor-pointer'
              }`}
            >
              {isScanningPhysical ? (
                <RefreshCw className="w-3.5 h-3.5 text-[#D9A760] animate-spin" />
              ) : (
                <Camera className="w-3.5 h-3.5 text-[#D9A760]" />
              )}
              <span>
                {isScanningPhysical
                  ? 'Memindai Foto...'
                  : 'Upload Foto Lembar Fisik'}
              </span>
              <input
                type="file"
                accept="image/*"
                disabled={!canApproveAudit || isScanningPhysical}
                onChange={handleUploadPhysicalSheet}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={() => setExcelPreviewPayload(buildWeeklyExcelPayload())}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D8CBB8] bg-[#FAF5ED] hover:bg-[#F3E9DB] text-[#1C1512] font-bold"
            >
              <Eye className="w-3.5 h-3.5 text-[#C88A3B]" />
              <span>Preview Excel</span>
            </button>

            <button
              type="button"
              onClick={() => {
                downloadApkSalatigaExcel(buildWeeklyExcelPayload());
                showNotice('Excel Diunduh', 'Laporan Evaluasi Mingguan APK Salatiga berhasil diunduh.');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Unduh Excel</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[62vh] border border-[#E5D7C4] rounded-xl">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-gradient-to-r from-[#F9F3EA] to-[#F3E9DB] border-b border-[#E5D7C4] text-[#4A3B31]">
                <th className="py-2.5 px-3 font-semibold">Kode / Nama Barang</th>
                <th className="py-2.5 px-3 font-semibold text-center">In (Tgl)</th>
                <th className="py-2.5 px-3 font-semibold text-center">Out (Tgl)</th>
                <th className="py-2.5 px-3 font-semibold text-center">End Sistem (Tgl)</th>
                <th className="py-2.5 px-3 font-semibold w-28">Stok Fisik</th>
                <th className="py-2.5 px-3 font-semibold text-center">Selisih</th>
                <th className="py-2.5 px-3 font-semibold">Keterangan / Alasan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {evalRows.map((r) => (
                <tr
                  key={r.item.id}
                  className={r.diff !== 0 ? 'bg-amber-50/50' : 'hover:bg-[#FAF6F0]/60'}
                >
                  <td className="py-2.5 px-3">
                    <p className="font-bold text-[#1C1512]">{r.item.name}</p>
                    <p className="text-[10px] font-mono text-slate-400">
                      {r.item.itemCode} • {r.item.unit}
                    </p>
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className="font-bold text-emerald-700">+{r.totalIn}</span>
                    <span className="block text-[10px] text-slate-400">
                      ({firstDateSlash}-{lastDateSlash})
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className="font-bold text-rose-600">-{r.totalOut}</span>
                    <span className="block text-[10px] text-slate-400">
                      ({firstDateSlash}-{lastDateSlash})
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className="font-extrabold text-[#1C1512]">
                      {r.systemStock} {r.item.unit}
                    </span>
                    <span className="block text-[10px] text-slate-400">({lastDateSlash})</span>
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      disabled={!canApproveAudit}
                      value={physicalInputs[r.item.id] ?? r.systemStock}
                      onChange={(e) =>
                        setPhysicalInputs((prev) => ({
                          ...prev,
                          [r.item.id]: e.target.value,
                        }))
                      }
                      className="w-full px-2.5 py-1.5 bg-white text-slate-900 border border-[#DFD2C0] rounded-lg font-extrabold disabled:bg-slate-100"
                    />
                  </td>
                  <td className="py-2.5 px-3 text-center font-extrabold">
                    {r.diff === 0 ? (
                      <span className="text-emerald-700">0</span>
                    ) : r.diff < 0 ? (
                      <span className="text-rose-600">{r.diff}</span>
                    ) : (
                      <span className="text-amber-700">+{r.diff}</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      type="text"
                      disabled={!canApproveAudit}
                      value={r.reason}
                      onChange={(e) =>
                        setReasons((prev) => ({ ...prev, [r.item.id]: e.target.value }))
                      }
                      placeholder={r.diff !== 0 ? 'Wajib isi alasan selisih...' : 'Sesuai'}
                      className="w-full px-2.5 py-1.5 bg-white text-slate-900 border border-[#DFD2C0] rounded-lg disabled:bg-slate-100"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {evalError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{evalError}</span>
          </div>
        )}

        {canApproveAudit && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
            <label className="inline-flex items-center gap-2 font-bold text-[#4A3B31] cursor-pointer">
              <input
                type="checkbox"
                checked={applyAdjustmentChecked}
                onChange={(e) => setApplyAdjustmentChecked(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300"
              />
              <span>
                Juga sesuaikan stok sistem mengikuti Stok Fisik ({rowsWithDiff.length} item berselisih)
              </span>
            </label>

            <button
              type="button"
              disabled={savingEval}
              onClick={() => {
                setEvalError('');
                setShowConfirmModal(true);
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1C1512] hover:bg-[#2F231E] disabled:opacity-50 text-[#FAF5ED] font-extrabold shadow-2xs"
            >
              <Check className="w-4 h-4 text-[#D9A760]" />
              <span>
                {savingEval
                  ? 'Menyimpan Evaluasi...'
                  : 'Simpan Laporan Evaluasi Mingguan'}
              </span>
            </button>
          </div>
        )}
      </div>

      {weeklyHistoryGroups.length > 0 && activeHistoryWeek && (
        <div className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-[#1C1512]">
                Riwayat Evaluasi Mingguan Tersimpan (weekly_evaluations)
              </h3>
              <p className="text-[11px] text-[#6E5D4F]">
                Pilih minggu untuk meninjau ulang hasil pencocokan stok atau mengunduh arsip Excel.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={activeHistoryWeek.key}
                onChange={(e) => setSelectedHistoryWeekKey(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#DFD2C0] bg-[#FAF5ED] text-[#1C1512] font-bold text-xs focus:outline-none focus:ring-2 focus:ring-[#C88A3B]/35"
                aria-label="Pilih minggu evaluasi"
              >
                {weeklyHistoryGroups.map((g) => (
                  <option key={g.key} value={g.key}>
                    Minggu: {formatDateID(g.periodStart)} s/d {formatDateID(g.evaluationDate)} ({g.records.length} item)
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  downloadWeeklyEvaluationHistoryExcel(activeHistoryWeek);
                  showNotice(
                    'Excel Riwayat Diunduh',
                    `Arsip evaluasi ${formatDateID(activeHistoryWeek.periodStart)} s/d ${formatDateID(activeHistoryWeek.evaluationDate)} berhasil diunduh.`
                  );
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Unduh Excel</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="px-2.5 py-1 rounded-full bg-[#FAF5ED] border border-[#E5D7C4] text-[#5C4B3E] font-semibold">
              Tgl Evaluasi: <strong className="text-[#1C1512]">{formatDateID(activeHistoryWeek.evaluationDate)}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-full bg-[#FAF5ED] border border-[#E5D7C4] text-[#5C4B3E] font-semibold">
              Petugas: <strong className="text-[#1C1512]">{activeHistoryWeek.evaluatedByName}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold">
              Sesuai: {activeHistoryWeek.matchCount} item
            </span>
            <span className="px-2.5 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-700 font-bold">
              Selisih: {activeHistoryWeek.diffCount} item
            </span>
          </div>

          <div className="overflow-x-auto overflow-y-auto max-h-[380px] border border-[#E5D7C4] rounded-xl relative">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10">
                <tr className="bg-[#FAF5ED] border-b border-[#E5D7C4] text-[#5C4B3E]">
                  <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Nama Barang</th>
                  <th className="py-2.5 px-3 font-semibold text-center bg-[#FAF5ED]">Satuan</th>
                  <th className="py-2.5 px-3 font-semibold text-right bg-[#FAF5ED]">Stok Sistem</th>
                  <th className="py-2.5 px-3 font-semibold text-right bg-[#FAF5ED]">Stok Fisik</th>
                  <th className="py-2.5 px-3 font-semibold text-right bg-[#FAF5ED]">Selisih</th>
                  <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Keterangan</th>
                  <th className="py-2.5 px-3 font-semibold text-center bg-[#FAF5ED]">Penyesuaian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeHistoryWeek.records.map((ev) => {
                  const varianceNum = Number(ev.variance);
                  return (
                    <tr
                      key={ev.id}
                      className={varianceNum !== 0 ? 'bg-amber-50/40' : ''}
                    >
                      <td className="py-2 px-3 font-bold text-[#1C1512]">
                        {ev.item_name || 'Barang'}
                        {ev.item_unit && (
                          <span className="ml-1.5 text-[10px] font-semibold text-slate-400">
                            ({ev.item_unit})
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-center text-slate-600">
                        {ev.item_unit || '-'}
                      </td>
                      <td className="py-2 px-3 text-right font-semibold text-slate-700">
                        {ev.system_stock}
                      </td>
                      <td className="py-2 px-3 text-right font-bold text-[#1C1512]">
                        {ev.physical_stock}
                      </td>
                      <td
                        className={`py-2 px-3 text-right font-extrabold ${
                          varianceNum === 0
                            ? 'text-emerald-700'
                            : varianceNum < 0
                            ? 'text-rose-600'
                            : 'text-amber-700'
                        }`}
                      >
                        {varianceNum > 0 ? `+${ev.variance}` : ev.variance}
                      </td>
                      <td className="py-2 px-3 text-slate-600">{ev.reason || '-'}</td>
                      <td className="py-2 px-3 text-center">
                        {ev.adjustment_applied ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                            Ya
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 text-[10px] font-semibold">
                            Tidak
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showConfirmModal && (
        <ConfirmDialog
          title="Simpan Laporan Evaluasi Mingguan?"
          message={
            applyAdjustmentChecked && rowsWithDiff.length > 0
              ? `Evaluasi akan dicatat ke database DAN ${rowsWithDiff.length} barang yang berselisih akan disesuaikan otomatis mengikuti Stok Fisik melalui RPC record_stock_adjustment. Lanjutkan?`
              : 'Hasil hitung fisik evaluasi mingguan akan disimpan ke tabel weekly_evaluations tanpa mengubah stok sistem. Lanjutkan?'
          }
          confirmText="Ya, Simpan Evaluasi"
          onCancel={() => setShowConfirmModal(false)}
          onConfirm={async () => {
            setShowConfirmModal(false);
            setSavingEval(true);
            try {
              await onSaveWeeklyEvaluation({
                startDate,
                evalDate,
                rows: evalRows,
                applyStockAdjustment: applyAdjustmentChecked,
              });
            } catch (err) {
              setEvalError(err.message || 'Gagal menyimpan evaluasi mingguan.');
            } finally {
              setSavingEval(false);
            }
          }}
        />
      )}

      {excelPreviewPayload && (
        <ExcelPreviewModal
          payload={excelPreviewPayload}
          onClose={() => setExcelPreviewPayload(null)}
          onDownload={() => {
            downloadApkSalatigaExcel(excelPreviewPayload);
            setExcelPreviewPayload(null);
            showNotice('Excel Diunduh', 'File Excel Evaluasi Mingguan berhasil diunduh.');
          }}
        />
      )}

      {showPasteModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-[#E5D7C4] space-y-4 text-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-[#1C1512]">
                  Tempel List Teks Stok Fisik (WhatsApp)
                </h3>
                <p className="text-[11px] text-[#6E5D4F] mt-0.5">
                  Format: <code>NAMA BARANG : QTY SATUAN</code>. Baris pertama opsional dapat berisi tanggal <code>(dd/mm/yyyy)</code> untuk otomatis mengatur tanggal evaluasi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPasteModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
                aria-label="Tutup modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <textarea
              rows={9}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={`Stock Fisik (20/12/2026) :\n\nAYAM GEPREK : 78 pcs\nAYAM KREMES: 51 pcs\nSAUCE KARE : 4,5 kg\nGARAM NGOHIONG : 1,5 kg\nTELUR : 0 btr`}
              className="w-full p-3 rounded-xl border border-[#DFD2C0] bg-[#FAF5ED]/40 text-slate-900 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#C88A3B]/40"
            />

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowPasteModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!pasteText.trim()}
                onClick={handleApplyPasteText}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C88A3B] hover:bg-[#B57A2E] text-[#1C1512] font-extrabold disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Terapkan ke Tabel Fisik</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {cropRawImage && (
        <ImageCropModal
          imageSrc={cropRawImage}
          onCancel={() => {
            if (cropRawImage.startsWith('blob:')) URL.revokeObjectURL(cropRawImage);
            setCropRawImage(null);
          }}
          onConfirmCrop={(croppedDataUrl) => {
            if (cropRawImage.startsWith('blob:')) URL.revokeObjectURL(cropRawImage);
            handleProcessPhysicalSheet(croppedDataUrl);
          }}
        />
      )}
    </div>
  );
}

// ============================================================================
// 12. HALAMAN STOCK OPNAME BULANAN
// ============================================================================

function StockOpnamePage({
  items,
  transactions,
  soHistory,
  canApproveAudit,
  currentUser,
  onFinalizeSO,
  showNotice,
}) {
  const [startDate, setStartDate] = useState(() => getStartOfMonthIso());
  const [soDate, setSoDate] = useState(() => getTodayIso());
  const [physicalInputs, setPhysicalInputs] = useState(() => {
    const init = {};
    items.forEach((it) => {
      init[it.id] = String(it.stock);
    });
    return init;
  });
  const [adjustToSystem, setAdjustToSystem] = useState(true);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [soError, setSoError] = useState('');
  const [selectedArchive, setSelectedArchive] = useState(null);
  const [excelPreviewPayload, setExcelPreviewPayload] = useState(null);

  useEffect(() => {
    setPhysicalInputs((prev) => {
      const next = { ...prev };
      items.forEach((it) => {
        if (next[it.id] === undefined) {
          next[it.id] = String(it.stock);
        }
      });
      return next;
    });
  }, [items]);

  const dateList = getDateRangeList(startDate, soDate);
  const firstDateSlash = formatDateSlash(dateList[0]);
  const lastDateSlash = formatDateSlash(dateList[dateList.length - 1]);
  const periodLabel = formatMonthYearID(soDate);

  const soRows = items.map((it) => {
    const dailyLedger = buildDailyLedgerForItem(it, transactions, dateList);
    const totalIn = dailyLedger.reduce((s, d) => s + d.inQty, 0);
    const totalOut = dailyLedger.reduce((s, d) => s + d.outQty, 0);
    const systemStock = Number(it.stock || 0);
    const rawVal = physicalInputs[it.id];
    const physicalStock =
      rawVal !== undefined && rawVal !== '' ? Number(rawVal) : systemStock;
    const diff = Number((physicalStock - systemStock).toFixed(2));
    return {
      item: it,
      dailyLedger,
      totalIn,
      totalOut,
      systemStock,
      physicalStock,
      diff,
      status: diff === 0 ? 'Sesuai' : diff < 0 ? 'Kurang' : 'Lebih',
    };
  });

  const buildSOExcelPayload = () => ({
    filename: `Stock_Opname_APK_Salatiga_${soDate}.xls`,
    headerTitle: 'APK SALATIGA',
    rightGroupTitle: `SO (${lastDateSlash})`,
    rightColumns: ['STOK FISIK', 'SELISIH', 'STATUS'],
    dateList,
    rows: soRows.map((r) => ({
      itemName: r.item.name,
      unit: r.item.unit,
      dailyLedger: r.dailyLedger,
      rightCells: [
        { value: r.physicalStock, bold: true },
        { value: r.diff > 0 ? `+${r.diff}` : r.diff, bold: true },
        { value: r.status },
      ],
    })),
  });

  return (
    <div className="space-y-6 text-xs">
      {!canApproveAudit && (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 flex items-center gap-2.5">
          <Lock className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Anda login sebagai <strong>{currentUser.role}</strong>. Halaman ini dalam{' '}
            <strong>Mode Lihat Saja</strong>. Laporan Stock Opname hanya dapat dikunci oleh{' '}
            <strong>Admin</strong> atau <strong>Head Kitchen</strong>.
          </span>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[#F1E8DC] pb-4">
          <div>
            <h3 className="text-sm font-extrabold text-[#1C1512]">
              Stock Opname Bulanan — Periode {periodLabel}
            </h3>
            <p className="text-[11px] text-[#6E5D4F]">
              Masukkan hasil hitung fisik seluruh bahan Basah & Kering untuk dikunci permanen ke database.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 bg-[#FAF5ED] border border-[#E5D7C4] px-2.5 py-1.5 rounded-xl">
              <span className="text-slate-500 font-semibold">Mulai:</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="bg-transparent text-slate-900 font-bold focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-1.5 bg-[#FAF5ED] border border-[#E5D7C4] px-2.5 py-1.5 rounded-xl">
              <span className="text-slate-500 font-semibold">Tanggal SO:</span>
              <input
                type="date"
                value={soDate}
                onChange={(e) => setSoDate(e.target.value)}
                className="bg-transparent text-slate-900 font-bold focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => setExcelPreviewPayload(buildSOExcelPayload())}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D8CBB8] bg-[#FAF5ED] hover:bg-[#F3E9DB] text-[#1C1512] font-bold"
            >
              <Eye className="w-3.5 h-3.5 text-[#C88A3B]" />
              <span>Preview Excel</span>
            </button>

            <button
              type="button"
              onClick={() => {
                downloadApkSalatigaExcel(buildSOExcelPayload());
                showNotice('Excel Diunduh', 'Laporan Stock Opname APK Salatiga berhasil diunduh.');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Unduh Excel</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[62vh] border border-[#E5D7C4] rounded-xl">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-gradient-to-r from-[#F9F3EA] to-[#F3E9DB] border-b border-[#E5D7C4] text-[#4A3B31]">
                <th className="py-2.5 px-3 font-semibold">Kode / Nama Barang</th>
                <th className="py-2.5 px-3 font-semibold text-center">In (Tgl)</th>
                <th className="py-2.5 px-3 font-semibold text-center">Out (Tgl)</th>
                <th className="py-2.5 px-3 font-semibold text-center">End Sistem (Tgl)</th>
                <th className="py-2.5 px-3 font-semibold w-28">Stok Fisik</th>
                <th className="py-2.5 px-3 font-semibold text-center">Selisih</th>
                <th className="py-2.5 px-3 font-semibold text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {soRows.map((r) => (
                <tr
                  key={r.item.id}
                  className={r.diff !== 0 ? 'bg-amber-50/50' : 'hover:bg-[#FAF6F0]/60'}
                >
                  <td className="py-2.5 px-3">
                    <p className="font-bold text-[#1C1512]">{r.item.name}</p>
                    <p className="text-[10px] font-mono text-slate-400">
                      {r.item.itemCode} • {r.item.unit}
                    </p>
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className="font-bold text-emerald-700">+{r.totalIn}</span>
                    <span className="block text-[10px] text-slate-400">
                      ({firstDateSlash}-{lastDateSlash})
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className="font-bold text-rose-600">-{r.totalOut}</span>
                    <span className="block text-[10px] text-slate-400">
                      ({firstDateSlash}-{lastDateSlash})
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className="font-extrabold text-[#1C1512]">
                      {r.systemStock} {r.item.unit}
                    </span>
                    <span className="block text-[10px] text-slate-400">({lastDateSlash})</span>
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      disabled={!canApproveAudit}
                      value={physicalInputs[r.item.id] ?? r.systemStock}
                      onChange={(e) =>
                        setPhysicalInputs((prev) => ({
                          ...prev,
                          [r.item.id]: e.target.value,
                        }))
                      }
                      className="w-full px-2.5 py-1.5 bg-white text-slate-900 border border-[#DFD2C0] rounded-lg font-extrabold disabled:bg-slate-100"
                    />
                  </td>
                  <td className="py-2.5 px-3 text-center font-extrabold">
                    {r.diff === 0 ? (
                      <span className="text-emerald-700">0</span>
                    ) : r.diff < 0 ? (
                      <span className="text-rose-600">{r.diff}</span>
                    ) : (
                      <span className="text-amber-700">+{r.diff}</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        r.diff === 0
                          ? 'bg-emerald-50 text-emerald-700'
                          : r.diff < 0
                          ? 'bg-rose-50 text-rose-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {r.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {soError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{soError}</span>
          </div>
        )}

        {canApproveAudit && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
            <label className="inline-flex items-center gap-2 font-bold text-[#4A3B31] cursor-pointer">
              <input
                type="checkbox"
                checked={adjustToSystem}
                onChange={(e) => setAdjustToSystem(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300"
              />
              <span>Sesuaikan stok sistem mengikuti hasil Stok Fisik SO saat dikunci</span>
            </label>

            <button
              type="button"
              disabled={finalizing}
              onClick={() => {
                setSoError('');
                setShowConfirmModal(true);
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1C1512] hover:bg-[#2F231E] disabled:opacity-50 text-[#FAF5ED] font-extrabold shadow-2xs"
            >
              <ClipboardCheck className="w-4 h-4 text-[#D9A760]" />
              <span>
                {finalizing
                  ? 'Mengunci Laporan SO...'
                  : 'Selesaikan & Kunci Laporan Stock Opname'}
              </span>
            </button>
          </div>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-3">
        <h3 className="text-sm font-extrabold text-[#1C1512]">
          Arsip Stock Opname Bulanan (stock_opname_sessions)
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {soHistory.map((arch) => (
            <div
              key={arch.id}
              className="p-4 rounded-xl border border-[#E5D7C4] bg-[#FAF6F0]/70 flex items-center justify-between gap-3"
            >
              <div>
                <p className="font-extrabold text-[#1C1512]">SO {arch.period}</p>
                <p className="text-[11px] text-slate-500">
                  Tanggal: {formatDateID(arch.date)} • Oleh: {arch.staff}
                </p>
                <p className="text-[11px] mt-1 font-semibold text-slate-700">
                  Sesuai: {arch.matchedCount} item • Selisih: {arch.discrepancyCount} item
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedArchive(arch)}
                className="px-3 py-1.5 rounded-xl bg-white border border-[#D8CBB8] hover:bg-[#F3E9DB] font-bold text-[#1C1512]"
              >
                Detail SO
              </button>
            </div>
          ))}
          {soHistory.length === 0 && (
            <p className="text-slate-400 py-4">Belum ada arsip Stock Opname bulanan di database.</p>
          )}
        </div>
      </div>

      {showConfirmModal && (
        <ConfirmDialog
          title={`Kunci Stock Opname ${periodLabel}?`}
          message="Laporan Stock Opname akan disimpan ke tabel stock_opname_sessions & stock_opname_items melalui RPC finalize_stock_opname. Lanjutkan?"
          confirmText="Ya, Kunci Laporan SO"
          onCancel={() => setShowConfirmModal(false)}
          onConfirm={async () => {
            setShowConfirmModal(false);
            setFinalizing(true);
            try {
              await onFinalizeSO({
                startDate,
                soDate,
                periodLabel,
                adjustToSystem,
                rows: soRows,
              });
            } catch (err) {
              setSoError(err.message || 'Gagal mengunci laporan Stock Opname.');
            } finally {
              setFinalizing(false);
            }
          }}
        />
      )}

      {selectedArchive && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-extrabold text-slate-900 text-sm">
                  Arsip Stock Opname — {selectedArchive.period}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Tanggal: {formatDateID(selectedArchive.date)} • Petugas: {selectedArchive.staff}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedArchive(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="max-h-72 overflow-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3">Nama Barang</th>
                    <th className="py-2 px-3 text-right">Sistem</th>
                    <th className="py-2 px-3 text-right">Fisik</th>
                    <th className="py-2 px-3 text-right">Selisih</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedArchive.items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-3 font-bold">{it.itemName}</td>
                      <td className="py-2 px-3 text-right">
                        {it.systemStock} {it.unit}
                      </td>
                      <td className="py-2 px-3 text-right font-bold">
                        {it.physicalStock} {it.unit}
                      </td>
                      <td className="py-2 px-3 text-right font-bold">{it.diff}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedArchive(null)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white font-semibold"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {excelPreviewPayload && (
        <ExcelPreviewModal
          payload={excelPreviewPayload}
          onClose={() => setExcelPreviewPayload(null)}
          onDownload={() => {
            downloadApkSalatigaExcel(excelPreviewPayload);
            setExcelPreviewPayload(null);
            showNotice('Excel Diunduh', 'File Excel Stock Opname berhasil diunduh.');
          }}
        />
      )}
    </div>
  );
}

// ============================================================================
// 13. KOMPONEN MODAL PENDUKUNG (MOBILE TOUCH CROP + EDIT BARANG MASUK + CLOUD API KEY)
// ============================================================================

function ExcelPreviewModal({ payload, onClose, onDownload }) {
  const { headerTitle, rightGroupTitle, rightColumns, dateList, rows } = payload;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/65 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-6xl w-full p-5 shadow-2xl border border-slate-200 flex flex-col max-h-[90vh] space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              Preview Format Excel — {headerTitle}
            </h3>
            <p className="text-[11px] text-slate-500">
              Periode: {formatDateSlash(dateList[0])} s/d{' '}
              {formatDateSlash(dateList[dateList.length - 1])}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onDownload}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Unduh File Excel (.xls)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto border border-slate-300 rounded-xl">
          <table className="w-full text-[11px] border-collapse">
            <thead>
              <tr>
                <th className="bg-[#a6a6a6] border border-slate-600 px-2.5 py-1.5 text-left font-bold">
                  {headerTitle}
                </th>
                <th
                  colSpan={1 + dateList.length * 4 + rightColumns.length}
                  className="bg-[#f2f2f2] border border-slate-600 px-2.5 py-1.5 text-left font-bold"
                >
                  TANGGAL: {formatDateSlash(dateList[0])} s/d{' '}
                  {formatDateSlash(dateList[dateList.length - 1])}
                </th>
              </tr>
              <tr>
                <th className="bg-[#d9d9d9] border border-slate-600 px-2.5 py-1.5 text-left font-bold">
                  TANGGAL
                </th>
                <th className="bg-[#d9d9d9] border border-slate-600 px-2 py-1.5"></th>
                {dateList.map((d) => (
                  <th
                    key={d}
                    colSpan={4}
                    className="bg-[#6aa84f] border border-slate-600 px-2 py-1.5 text-center font-bold text-slate-900"
                  >
                    {formatDateSlash(d)}
                  </th>
                ))}
                <th
                  colSpan={rightColumns.length}
                  className="bg-[#6aa84f] border border-slate-600 px-2 py-1.5 text-center font-bold text-slate-900"
                >
                  {rightGroupTitle}
                </th>
              </tr>
              <tr>
                <th className="bg-[#ffff00] border border-slate-600 px-2.5 py-1.5 text-center font-bold">
                  ITEM
                </th>
                <th className="bg-[#ffff00] border border-slate-600 px-2.5 py-1.5 text-center font-bold">
                  QTY
                </th>
                {dateList.map((d) => (
                  <React.Fragment key={d}>
                    <th className="bg-[#ffff00] border border-slate-600 px-2 py-1 text-center font-bold">
                      OPEN
                    </th>
                    <th className="bg-[#ffff00] border border-slate-600 px-2 py-1 text-center font-bold">
                      IN
                    </th>
                    <th className="bg-[#ffff00] border border-slate-600 px-2 py-1 text-center font-bold">
                      OUT
                    </th>
                    <th className="bg-[#ffff00] border border-slate-600 px-2 py-1 text-center font-bold">
                      END
                    </th>
                  </React.Fragment>
                ))}
                {rightColumns.map((col) => (
                  <th
                    key={col}
                    className="bg-[#ffff00] border border-slate-600 px-2.5 py-1 text-center font-bold"
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => {
                const bgClass = idx % 2 === 0 ? 'bg-[#d9e1f2]' : 'bg-[#e2efda]';
                return (
                  <tr key={idx} className={bgClass}>
                    <td className="border border-slate-600 px-2.5 py-1 font-bold whitespace-nowrap">
                      {r.itemName.toUpperCase()}
                    </td>
                    <td className="border border-slate-600 px-2 py-1 text-center">{r.unit}</td>
                    {r.dailyLedger.map((dl) => (
                      <React.Fragment key={dl.date}>
                        <td className="border border-slate-600 px-2 py-1 text-center">{dl.open}</td>
                        <td className="border border-slate-600 px-2 py-1 text-center">
                          {dl.inQty > 0 ? dl.inQty : ''}
                        </td>
                        <td className="border border-slate-600 px-2 py-1 text-center">
                          {dl.outQty > 0 ? dl.outQty : ''}
                        </td>
                        <td className="border border-slate-600 px-2 py-1 text-center font-bold">
                          {dl.end}
                        </td>
                      </React.Fragment>
                    ))}
                    {r.rightCells.map((c, cIdx) => (
                      <td
                        key={cIdx}
                        className={`border border-slate-600 px-2.5 py-1 ${
                          c.align === 'left' ? 'text-left' : 'text-center'
                        } ${c.bold ? 'font-bold' : ''}`}
                      >
                        {c.value}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function ImageCropModal({ imageSrc, onCancel, onConfirmCrop }) {
  const imgRef = useRef(null);
  const previewBoxRef = useRef(null);
  const cropStageRef = useRef(null);
  const [rotation, setRotation] = useState(0);
  const [cropBox, setCropBox] = useState({ x: 5, y: 5, width: 90, height: 90 });
  const [dragState, setDragState] = useState(null);
  const [processingCrop, setProcessingCrop] = useState(false);
  const [imgNaturalSize, setImgNaturalSize] = useState({ w: 0, h: 0 });
  const [containerWidth, setContainerWidth] = useState(560);

  useEffect(() => {
    setRotation(0);
    setCropBox({ x: 5, y: 5, width: 90, height: 90 });
    setImgNaturalSize({ w: 0, h: 0 });
  }, [imageSrc]);

  useEffect(() => {
    const updateWidth = () => {
      if (previewBoxRef.current) {
        setContainerWidth(Math.max(240, previewBoxRef.current.clientWidth));
      }
    };
    updateWidth();
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0 && el.naturalHeight > 0) {
      setImgNaturalSize({ w: el.naturalWidth, h: el.naturalHeight });
    }
  }, [imageSrc]);

  const handleClose = () => {
    setRotation(0);
    onCancel();
  };

  const getPointerCoords = (e) => {
    if (e.touches && e.touches.length > 0) {
      return { clientX: e.touches[0].clientX, clientY: e.touches[0].clientY };
    }
    return { clientX: e.clientX, clientY: e.clientY };
  };

  const handlePointerStart = (e, mode) => {
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    const rect = (cropStageRef.current || imgRef.current)?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const { clientX, clientY } = getPointerCoords(e);
    setDragState({
      mode,
      startX: clientX,
      startY: clientY,
      rect,
      initialBox: { ...cropBox },
    });
  };

  useEffect(() => {
    if (!dragState) return;
    const handlePointerMove = (e) => {
      if (e.cancelable) e.preventDefault();
      const { clientX, clientY } = getPointerCoords(e);
      const dxPct = ((clientX - dragState.startX) / dragState.rect.width) * 100;
      const dyPct = ((clientY - dragState.startY) / dragState.rect.height) * 100;
      const init = dragState.initialBox;
      const minSize = 12;

      if (dragState.mode === 'move') {
        const nx = Math.max(0, Math.min(100 - init.width, init.x + dxPct));
        const ny = Math.max(0, Math.min(100 - init.height, init.y + dyPct));
        setCropBox({ ...init, x: nx, y: ny });
      } else if (dragState.mode === 'se') {
        const nw = Math.max(minSize, Math.min(100 - init.x, init.width + dxPct));
        const nh = Math.max(minSize, Math.min(100 - init.y, init.height + dyPct));
        setCropBox({ ...init, width: nw, height: nh });
      } else if (dragState.mode === 'sw') {
        const maxDx = init.width - minSize;
        const clampedDx = Math.max(-init.x, Math.min(maxDx, dxPct));
        const nh = Math.max(minSize, Math.min(100 - init.y, init.height + dyPct));
        setCropBox({
          ...init,
          x: init.x + clampedDx,
          width: init.width - clampedDx,
          height: nh,
        });
      } else if (dragState.mode === 'ne') {
        const nw = Math.max(minSize, Math.min(100 - init.x, init.width + dxPct));
        const maxDy = init.height - minSize;
        const clampedDy = Math.max(-init.y, Math.min(maxDy, dyPct));
        setCropBox({
          ...init,
          y: init.y + clampedDy,
          width: nw,
          height: init.height - clampedDy,
        });
      } else if (dragState.mode === 'nw') {
        const maxDx = init.width - minSize;
        const clampedDx = Math.max(-init.x, Math.min(maxDx, dxPct));
        const maxDy = init.height - minSize;
        const clampedDy = Math.max(-init.y, Math.min(maxDy, dyPct));
        setCropBox({
          x: init.x + clampedDx,
          y: init.y + clampedDy,
          width: init.width - clampedDx,
          height: init.height - clampedDy,
        });
      }
    };
    const handlePointerUp = () => setDragState(null);

    window.addEventListener('mousemove', handlePointerMove);
    window.addEventListener('mouseup', handlePointerUp);
    window.addEventListener('touchmove', handlePointerMove, { passive: false });
    window.addEventListener('touchend', handlePointerUp);
    return () => {
      window.removeEventListener('mousemove', handlePointerMove);
      window.removeEventListener('mouseup', handlePointerUp);
      window.removeEventListener('touchmove', handlePointerMove);
      window.removeEventListener('touchend', handlePointerUp);
    };
  }, [dragState]);

  const createRotatedSourceCanvas = (img, deg) => {
    const natW = img.naturalWidth || img.width || 800;
    const natH = img.naturalHeight || img.height || 600;
    const normalizedDeg = ((deg % 360) + 360) % 360;
    const isQuarter = normalizedDeg === 90 || normalizedDeg === 270;

    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = isQuarter ? natH : natW;
    tempCanvas.height = isQuarter ? natW : natH;
    const tempCtx = tempCanvas.getContext('2d');
    tempCtx.fillStyle = '#FFFFFF';
    tempCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
    tempCtx.save();
    tempCtx.translate(tempCanvas.width / 2, tempCanvas.height / 2);
    tempCtx.rotate((normalizedDeg * Math.PI) / 180);
    tempCtx.drawImage(img, -natW / 2, -natH / 2, natW, natH);
    tempCtx.restore();
    return tempCanvas;
  };

  const renderUpscaledScanCanvas = (img, sx, sy, sw, sh, deg = 0) => {
    const source = deg % 360 !== 0 ? createRotatedSourceCanvas(img, deg) : img;
    const longestSide = Math.max(sw, sh);
    const targetLongest =
      longestSide < 1800
        ? Math.min(2200, Math.max(1600, longestSide * 2))
        : Math.min(2200, longestSide);
    const scale = targetLongest / Math.max(1, longestSide);

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(sw * scale));
    canvas.height = Math.max(1, Math.round(sh * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if ('filter' in ctx) {
      ctx.filter = 'contrast(1.18) brightness(1.03)';
    }
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.92);
  };

  const executeCrop = async () => {
    const img = imgRef.current;
    if (!img || processingCrop) return;
    setProcessingCrop(true);
    try {
      if (img.decode) {
        await img.decode().catch(() => {});
      }
      const rotatedCanvas = createRotatedSourceCanvas(img, rotation);
      const srcW = rotatedCanvas.width;
      const srcH = rotatedCanvas.height;

      const sx = Math.max(0, Math.round((cropBox.x / 100) * srcW));
      const sy = Math.max(0, Math.round((cropBox.y / 100) * srcH));
      const sw = Math.max(10, Math.min(srcW - sx, Math.round((cropBox.width / 100) * srcW)));
      const sh = Math.max(10, Math.min(srcH - sy, Math.round((cropBox.height / 100) * srcH)));

      setRotation(0);
      onConfirmCrop(renderUpscaledScanCanvas(rotatedCanvas, sx, sy, sw, sh, 0));
    } finally {
      setProcessingCrop(false);
    }
  };

  const handleFullImageScan = async () => {
    const img = imgRef.current;
    if (!img || processingCrop) return;
    setProcessingCrop(true);
    try {
      if (img.decode) {
        await img.decode().catch(() => {});
      }
      const rotatedCanvas = createRotatedSourceCanvas(img, rotation);
      setRotation(0);
      onConfirmCrop(
        renderUpscaledScanCanvas(rotatedCanvas, 0, 0, rotatedCanvas.width, rotatedCanvas.height, 0)
      );
    } finally {
      setProcessingCrop(false);
    }
  };

  const isQuarterTurn = rotation === 90 || rotation === 270;
  const hasNaturalSize = imgNaturalSize.w > 0 && imgNaturalSize.h > 0;
  const rotNatW = isQuarterTurn ? imgNaturalSize.h : imgNaturalSize.w;
  const rotNatH = isQuarterTurn ? imgNaturalSize.w : imgNaturalSize.h;
  const maxStageH =
    typeof window !== 'undefined' ? Math.max(220, Math.round(window.innerHeight * 0.54)) : 420;
  const fitScale = hasNaturalSize
    ? Math.min(containerWidth / rotNatW, maxStageH / rotNatH)
    : 1;
  const stageW = hasNaturalSize ? Math.max(1, Math.round(rotNatW * fitScale)) : null;
  const stageH = hasNaturalSize ? Math.max(1, Math.round(rotNatH * fitScale)) : null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/80 flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl max-w-2xl w-full p-4 sm:p-5 shadow-2xl border border-slate-200 space-y-3">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <Crop className="w-4 h-4 text-[#C88A3B] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-slate-900">
                Potong Area Tabel pada Foto
              </h3>
              <p className="text-[11px] text-slate-500">
                Putar foto jika miring, lalu geser kotak atau tarik 4 sudut emas dengan jari / mouse
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="text-slate-400 hover:text-slate-700 p-1 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-[#FAF6F0] border border-[#E5D7C4] rounded-xl px-3 py-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={processingCrop}
              onClick={() => setRotation((r) => (r + 270) % 360)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DFD2C0] bg-white hover:bg-[#F3E9DB] disabled:opacity-50 text-[#1C1512] font-bold transition-colors"
              title="Putar Kiri (-90°)"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#C88A3B]" />
              <span>Putar Kiri (-90°)</span>
            </button>
            <button
              type="button"
              disabled={processingCrop}
              onClick={() => setRotation((r) => (r + 90) % 360)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DFD2C0] bg-white hover:bg-[#F3E9DB] disabled:opacity-50 text-[#1C1512] font-bold transition-colors"
              title="Putar Kanan (+90°)"
            >
              <RotateCw className="w-3.5 h-3.5 text-[#C88A3B]" />
              <span>Putar Kanan (+90°)</span>
            </button>
          </div>
          <span
            className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border ${
              rotation === 0
                ? 'bg-white text-[#5C4B3E] border-[#E5D7C4]'
                : 'bg-[#1C1512] text-[#D9A760] border-[#1C1512]'
            }`}
          >
            Rotasi: {rotation}°
          </span>
        </div>

        <div
          ref={previewBoxRef}
          className="relative bg-slate-950 rounded-xl overflow-hidden flex items-center justify-center max-h-[58vh] select-none touch-none"
        >
          <div
            ref={cropStageRef}
            style={hasNaturalSize ? { width: `${stageW}px`, height: `${stageH}px` } : undefined}
            className="relative inline-flex items-center justify-center overflow-hidden"
          >
            <img
              ref={imgRef}
              src={imageSrc}
              alt="Preview Crop"
              draggable={false}
              onLoad={(e) => {
                const el = e.currentTarget;
                if (el.naturalWidth && el.naturalHeight) {
                  setImgNaturalSize({ w: el.naturalWidth, h: el.naturalHeight });
                }
              }}
              style={
                hasNaturalSize
                  ? {
                      width: `${isQuarterTurn ? stageH : stageW}px`,
                      height: `${isQuarterTurn ? stageW : stageH}px`,
                      maxWidth: 'none',
                      maxHeight: 'none',
                      transform: `rotate(${rotation}deg)`,
                    }
                  : { transform: `rotate(${rotation}deg)` }
              }
              className={
                hasNaturalSize
                  ? 'block shrink-0 opacity-85 pointer-events-none select-none'
                  : 'max-h-[55vh] w-auto block opacity-85 pointer-events-none select-none'
              }
            />
            <div
              onMouseDown={(e) => handlePointerStart(e, 'move')}
              onTouchStart={(e) => handlePointerStart(e, 'move')}
              style={{
                left: `${cropBox.x}%`,
                top: `${cropBox.y}%`,
                width: `${cropBox.width}%`,
                height: `${cropBox.height}%`,
              }}
              className="absolute border-2 border-[#D9A760] bg-white/10 shadow-[0_0_0_9999px_rgba(0,0,0,0.5)] cursor-move touch-none"
            >
              <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 pointer-events-none">
                <div className="border-r border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div className="border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div className="border-b border-white/25" />
                <div className="border-r border-white/25" />
                <div className="border-r border-white/25" />
                <div />
              </div>

              <div
                onMouseDown={(e) => handlePointerStart(e, 'nw')}
                onTouchStart={(e) => handlePointerStart(e, 'nw')}
                className="w-7 h-7 -left-3.5 -top-3.5 absolute flex items-center justify-center cursor-nwse-resize touch-none"
              >
                <span className="w-4 h-4 bg-[#D9A760] border-2 border-white rounded-full shadow" />
              </div>
              <div
                onMouseDown={(e) => handlePointerStart(e, 'ne')}
                onTouchStart={(e) => handlePointerStart(e, 'ne')}
                className="w-7 h-7 -right-3.5 -top-3.5 absolute flex items-center justify-center cursor-nesw-resize touch-none"
              >
                <span className="w-4 h-4 bg-[#D9A760] border-2 border-white rounded-full shadow" />
              </div>
              <div
                onMouseDown={(e) => handlePointerStart(e, 'sw')}
                onTouchStart={(e) => handlePointerStart(e, 'sw')}
                className="w-7 h-7 -left-3.5 -bottom-3.5 absolute flex items-center justify-center cursor-nesw-resize touch-none"
              >
                <span className="w-4 h-4 bg-[#D9A760] border-2 border-white rounded-full shadow" />
              </div>
              <div
                onMouseDown={(e) => handlePointerStart(e, 'se')}
                onTouchStart={(e) => handlePointerStart(e, 'se')}
                className="w-7 h-7 -right-3.5 -bottom-3.5 absolute flex items-center justify-center cursor-nwse-resize touch-none"
              >
                <span className="w-4 h-4 bg-[#D9A760] border-2 border-white rounded-full shadow" />
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <button
            type="button"
            disabled={processingCrop}
            onClick={handleFullImageScan}
            className="px-3 py-2 rounded-xl border border-[#C88A3B] bg-[#FAF5ED] hover:bg-[#F3E9DB] font-bold text-[#1C1512]"
          >
            Langsung Scan Seluruh Foto
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="px-3.5 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={processingCrop}
              onClick={executeCrop}
              className="px-4 py-2 rounded-xl bg-[#1C1512] text-[#FAF5ED] font-extrabold"
            >
              {processingCrop ? 'Memproses...' : 'Potong & Baca Foto'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function EditStockInDialog({ trx, onCancel, onConfirm }) {
  const [newQty, setNewQty] = useState(String(trx.qty ?? ''));
  const [newUnit, setNewUnit] = useState(trx.unit || 'pcs');
  const [newBatchCode, setNewBatchCode] = useState(trx.batchCode || '');
  const [newExpiryDate, setNewExpiryDate] = useState(trx.expiryDate || '');
  const [editReason, setEditReason] = useState('Penyesuaian jumlah barang masuk');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (Number(newQty) <= 0) {
      setErrorMsg('Jumlah barang harus lebih dari 0.');
      return;
    }
    setLoading(true);
    try {
      await onConfirm({
        newQty: Number(newQty),
        newUnit,
        newBatchCode,
        newExpiryDate,
        editReason,
      });
    } catch (err) {
      setErrorMsg(err.message || 'Gagal menyimpan perubahan barang masuk.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4 text-xs"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
              <Edit3 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                Edit Jumlah Barang Masuk
              </h3>
              <p className="text-[11px] text-slate-500 font-semibold">
                {trx.itemName} (Sebelumnya: {trx.qty} {trx.unit})
              </p>
            </div>
          </div>
          <button type="button" onClick={onCancel} className="text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Jumlah Baru</label>
            <input
              type="number"
              step="any"
              min="0.01"
              required
              autoFocus
              value={newQty}
              onChange={(e) => setNewQty(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border-2 border-[#C88A3B] rounded-xl font-extrabold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]/40"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Satuan</label>
            <input
              list="edit-in-unit-list"
              value={newUnit}
              onChange={(e) => setNewUnit(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold"
            />
            <datalist id="edit-in-unit-list">
              {UNIT_OPTIONS.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Batch / No. DO</label>
            <input
              type="text"
              value={newBatchCode}
              onChange={(e) => setNewBatchCode(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-mono"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Tanggal Expired</label>
            <input
              type="date"
              value={newExpiryDate}
              onChange={(e) => setNewExpiryDate(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold"
            />
          </div>
        </div>

        <div>
          <label className="block font-bold text-slate-700 mb-1">Catatan / Alasan Edit</label>
          <input
            type="text"
            value={editReason}
            onChange={(e) => setEditReason(e.target.value)}
            className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold"
          />
        </div>

        {errorMsg && (
          <p className="text-rose-600 font-semibold bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
            {errorMsg}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2 rounded-xl bg-[#1C1512] hover:bg-[#2F231E] disabled:opacity-50 text-[#FAF5ED] font-extrabold"
          >
            {loading ? 'Menyimpan...' : 'Simpan Jumlah Baru'}
          </button>
        </div>
      </form>
    </div>
  );
}

function EditUsageDialog({ trx, onCancel, onConfirm }) {
  const [newQty, setNewQty] = useState(String(trx.qty ?? ''));
  const [newUnit, setNewUnit] = useState(trx.unit || 'pcs');
  const [newShift, setNewShift] = useState(trx.shift || 'Sore');
  const [newNote, setNewNote] = useState(trx.note || '');
  const [editReason, setEditReason] = useState('Penyesuaian jumlah pemakaian (OUT)');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (Number(newQty) <= 0) {
      setErrorMsg('Jumlah pemakaian (OUT) harus lebih dari 0.');
      return;
    }
    setLoading(true);
    try {
      await onConfirm({
        newQty: Number(newQty),
        newUnit,
        newShift,
        newNote,
        editReason,
      });
    } catch (err) {
      setErrorMsg(err.message || 'Gagal menyimpan perubahan pemakaian (OUT).');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4 text-xs"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
              <Edit3 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                Edit Jumlah Pemakaian (OUT)
              </h3>
              <p className="text-[11px] text-slate-500 font-semibold">
                {trx.itemName} (Sebelumnya: -{trx.qty} {trx.unit})
              </p>
            </div>
          </div>
          <button type="button" onClick={onCancel} className="text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Jumlah OUT Baru</label>
            <input
              type="number"
              step="any"
              min="0.01"
              required
              autoFocus
              value={newQty}
              onChange={(e) => setNewQty(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border-2 border-[#C88A3B] rounded-xl font-extrabold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]/40"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Satuan</label>
            <input
              list="edit-out-unit-list"
              value={newUnit}
              onChange={(e) => setNewUnit(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold"
            />
            <datalist id="edit-out-unit-list">
              {UNIT_OPTIONS.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Shift</label>
            <select
              value={newShift}
              onChange={(e) => setNewShift(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-bold"
            >
              <option value="Pagi">Shift Pagi</option>
              <option value="Sore">Shift Sore</option>
              <option value="Malam">Shift Malam</option>
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Catatan Shift</label>
            <input
              type="text"
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              placeholder="Contoh: Koreksi tally mark"
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold"
            />
          </div>
        </div>

        <div>
          <label className="block font-bold text-slate-700 mb-1">Alasan Koreksi / Edit</label>
          <input
            type="text"
            value={editReason}
            onChange={(e) => setEditReason(e.target.value)}
            className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold"
          />
        </div>

        {errorMsg && (
          <p className="text-rose-600 font-semibold bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
            {errorMsg}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2 rounded-xl bg-[#1C1512] hover:bg-[#2F231E] disabled:opacity-50 text-[#FAF5ED] font-extrabold"
          >
            {loading ? 'Menyimpan...' : 'Simpan Jumlah Baru'}
          </button>
        </div>
      </form>
    </div>
  );
}

function ReversalDialog({ trx, onCancel, onConfirm }) {
  const [reason, setReason] = useState('Salah input jumlah / item');
  const [loading, setLoading] = useState(false);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4 text-xs">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <RotateCcw className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              Buat Transaksi Pembalik (Reversal)?
            </h3>
            <p className="text-slate-600 mt-1 leading-relaxed">
              Transaksi <strong>{trx.itemName}</strong> ({trx.qty} {trx.unit}) akan dibatalkan dengan membuat entri <code>REVERSAL</code> baru di database agar jejak audit tetap utuh.
            </p>
          </div>
        </div>

        <div>
          <label className="block font-bold text-slate-600 mb-1">Alasan Pembatalan / Koreksi</label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={async () => {
              setLoading(true);
              try {
                await onConfirm(reason);
              } finally {
                setLoading(false);
              }
            }}
            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold"
          >
            {loading ? 'Memproses Reversal...' : 'Ya, Catat Reversal'}
          </button>
        </div>
      </div>
    </div>
  );
}

function BulkReversalDialog({ count, onCancel, onConfirm }) {
  const [reason, setReason] = useState('Salah input pemakaian shift (batch)');
  const [loading, setLoading] = useState(false);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4 text-xs">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <RotateCcw className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              Konfirmasi Reversal Massal?
            </h3>
            <p className="text-slate-600 mt-1 leading-relaxed">
              Sebanyak <strong>{count}</strong> transaksi pemakaian shift yang dipilih akan dibatalkan sekaligus dan saldo stok akan dikembalikan. Entri <code>REVERSAL</code> akan dicatat agar jejak audit tetap utuh.
            </p>
          </div>
        </div>

        <div>
          <label className="block font-bold text-slate-600 mb-1">
            Alasan Pembatalan Massal
          </label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            disabled={loading}
            className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold disabled:bg-slate-50"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600 disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={loading || count === 0}
            onClick={async () => {
              setLoading(true);
              try {
                await onConfirm(reason);
              } finally {
                setLoading(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold disabled:opacity-60"
          >
            {loading && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
            <span>{loading ? 'Mengembalikan Semua...' : 'Ya, Kembalikan Semua'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function ConfirmDialog({
  title,
  message,
  confirmText = 'Konfirmasi',
  danger = false,
  onCancel,
  onConfirm,
}) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4">
        <div className="flex items-start gap-3">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              danger ? 'bg-rose-50 text-rose-600' : 'bg-amber-50 text-amber-700'
            }`}
          >
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">{title}</h3>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">{message}</p>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2 text-xs">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600 hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-2 rounded-xl text-white font-bold ${
              danger
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-[#1C1512] hover:bg-[#2F231E]'
            }`}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}

function ApiKeyInlineButton({ isSynced, onSaveCloudKey }) {
  const [open, setOpen] = useState(false);
  const [hasKey, setHasKey] = useState(() => Boolean(getSavedApiKey()) || Boolean(isSynced));
  const [inputKey, setInputKey] = useState(() => getSavedApiKey());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setHasKey(Boolean(getSavedApiKey()) || Boolean(isSynced));
  }, [isSynced]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveCloudKey(inputKey);
      const exists = Boolean(inputKey.trim());
      setHasKey(exists);
      setOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setInputKey(getSavedApiKey());
          setOpen(true);
        }}
        className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl border transition-colors ${
          hasKey
            ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
            : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
        }`}
      >
        <Sparkles className="w-3.5 h-3.5" />
        <span>{hasKey ? 'API Key: Tersimpan (Cloud)' : 'Isi API Key Scan'}</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-extrabold text-slate-900">
                Pengaturan API Key Scan Foto (Khusus Admin & Head Kitchen)
              </h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-slate-600 leading-relaxed">
              Masukkan API Key <strong>Google Gemini</strong> (<code>AIzaSy...</code>) dari Google AI Studio. Setelah disimpan, key otomatis tersinkron ke cloud Supabase sehingga langsung aktif di semua HP dan laptop staf tanpa perlu diisi ulang.
            </p>

            <div>
              <label className="block font-bold text-slate-700 mb-1">API Key Google Gemini:</label>
              <input
                type="password"
                value={inputKey}
                onChange={(e) => setInputKey(e.target.value)}
                placeholder="AIzaSy..."
                className="w-full px-3.5 py-2.5 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-mono"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-[#1C1512] disabled:opacity-50 text-[#FAF5ED] font-extrabold"
              >
                {saving ? 'Menyimpan ke Cloud...' : 'Simpan ke Semua Perangkat'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

const BULAN_PENDEK = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const BULAN_PANJANG = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const HARI_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

function parseIsoParts(iso) {
  if (!iso) return null;
  const clean = String(iso).slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return { y: parts[0], m: parts[1], d: parts[2] };
}

function toIsoString(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateID(iso) {
  const p = parseIsoParts(iso);
  if (!p) return '-';
  return `${String(p.d).padStart(2, '0')} ${BULAN_PENDEK[p.m - 1] || ''} ${p.y}`;
}

function formatDateSlash(iso) {
  const p = parseIsoParts(iso);
  if (!p) return '-';
  return `${String(p.d).padStart(2, '0')}/${String(p.m).padStart(2, '0')}`;
}

function formatFullDayDateID(iso) {
  const p = parseIsoParts(iso);
  if (!p) return '-';
  const dt = new Date(p.y, p.m - 1, p.d);
  const dayName = HARI_ID[dt.getDay()] || '';
  return `${dayName}, ${String(p.d).padStart(2, '0')} ${BULAN_PANJANG[p.m - 1] || ''} ${p.y}`;
}

function formatMonthYearID(iso) {
  const p = parseIsoParts(iso);
  if (!p) return '-';
  return `${BULAN_PANJANG[p.m - 1] || ''} ${p.y}`;
}

function getTodayIso() {
  return toIsoString(new Date());
}

function getOffsetDateIso(offsetDays) {
  const dt = new Date();
  dt.setDate(dt.getDate() + offsetDays);
  return toIsoString(dt);
}

function getOffsetMonthIso(baseIso, offsetMonths = 1) {
  const p = parseIsoParts(baseIso) || parseIsoParts(getTodayIso());
  const targetYear = p.y;
  const targetMonthIndex = p.m - 1 + offsetMonths;
  const lastDayOfTargetMonth = new Date(targetYear, targetMonthIndex + 1, 0).getDate();
  const clampedDay = Math.min(p.d, lastDayOfTargetMonth);
  return toIsoString(new Date(targetYear, targetMonthIndex, clampedDay));
}

function getStartOfMonthIso() {
  const dt = new Date();
  return toIsoString(new Date(dt.getFullYear(), dt.getMonth(), 1));
}

function getEndOfMonthIso() {
  const dt = new Date();
  return toIsoString(new Date(dt.getFullYear(), dt.getMonth() + 1, 0));
}

function getDateRangeList(startIso, endIso) {
  const s = parseIsoParts(startIso);
  const e = parseIsoParts(endIso);
  if (!s || !e) return [getTodayIso()];

  let cur = new Date(s.y, s.m - 1, s.d);
  const end = new Date(e.y, e.m - 1, e.d);
  if (cur > end) {
    return [toIsoString(end)];
  }

  const list = [];
  let guard = 0;
  while (cur <= end && guard < 62) {
    list.push(toIsoString(cur));
    cur.setDate(cur.getDate() + 1);
    guard += 1;
  }
  return list.length > 0 ? list : [getTodayIso()];
}

function getPeriodRange(mode) {
  const now = new Date();
  const todayIso = toIsoString(now);

  if (mode === 'yesterday') {
    const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const yestIso = toIsoString(yest);
    return { startIso: yestIso, endIso: yestIso, label: 'Kemarin' };
  }

  if (mode === 'this_week') {
    const dayOfWeek = (now.getDay() + 6) % 7;
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOfWeek);
    return { startIso: toIsoString(monday), endIso: todayIso, label: 'Minggu Ini' };
  }

  if (mode === 'last_week') {
    const dayOfWeek = (now.getDay() + 6) % 7;
    const thisMonday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOfWeek);
    const lastMonday = new Date(
      thisMonday.getFullYear(),
      thisMonday.getMonth(),
      thisMonday.getDate() - 7
    );
    const lastSunday = new Date(
      thisMonday.getFullYear(),
      thisMonday.getMonth(),
      thisMonday.getDate() - 1
    );
    return {
      startIso: toIsoString(lastMonday),
      endIso: toIsoString(lastSunday),
      label: 'Minggu Lalu',
    };
  }

  if (mode === 'this_month') {
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    return { startIso: toIsoString(first), endIso: todayIso, label: 'Bulan Ini' };
  }

  if (mode === 'last_month') {
    const firstLast = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const endLast = new Date(now.getFullYear(), now.getMonth(), 0);
    return {
      startIso: toIsoString(firstLast),
      endIso: toIsoString(endLast),
      label: 'Bulan Lalu',
    };
  }

  return { startIso: todayIso, endIso: todayIso, label: 'Hari Ini' };
}

function getStockStatus(item) {
  const stock = Number(item.stock || 0);
  const min = Number(item.minStock || 0);
  if (stock < 0) {
    return {
      label: 'Minus',
      badgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
    };
  }
  if (stock === 0) {
    return {
      label: 'Habis',
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    };
  }
  if (stock <= min) {
    return {
      label: 'Menipis',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  return {
    label: 'Aman',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  };
}

function findBestMatchingStockItem(items, scannedCode, scannedName) {
  const cleanCode = String(scannedCode || '')
    .trim()
    .toUpperCase();
  if (cleanCode) {
    const exactCode = items.find(
      (it) => String(it.itemCode || '').trim().toUpperCase() === cleanCode
    );
    if (exactCode) return exactCode;
  }

  const normalize = (str) =>
    String(str || '')
      .toUpperCase()
      .replace(/[^A-Z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const target = normalize(scannedName);
  if (!target) return null;

  const exactName = items.find((it) => normalize(it.name) === target);
  if (exactName) return exactName;

  const partialName = items.find((it) => {
    const candidate = normalize(it.name);
    return candidate.includes(target) || target.includes(candidate);
  });
  if (partialName) return partialName;

  const targetTokens = target.split(' ').filter((w) => w.length > 2);
  if (targetTokens.length === 0) return null;

  let bestItem = null;
  let bestScore = 0;
  items.forEach((it) => {
    const candTokens = normalize(it.name).split(' ');
    const overlap = targetTokens.filter((tok) => candTokens.includes(tok)).length;
    const score = overlap / Math.max(targetTokens.length, candTokens.length);
    if (score > bestScore && score >= 0.5) {
      bestScore = score;
      bestItem = it;
    }
  });

  return bestItem;
}

function buildDailyLedgerForItem(item, transactions, dateList) {
  const firstDate = dateList[0] || getTodayIso();
  const activeTrx = transactions.filter((t) => t.itemId === item.id && !t.isReversed);

  const deltaFromStart = activeTrx
    .filter(
      (t) =>
        t.date >= firstDate &&
        (t.type === 'MASUK' || t.type === 'PEMAKAIAN')
    )
    .reduce((sum, t) => sum + Number(t.signedQty || 0), 0);

  let runningStock = Number((Number(item.stock || 0) - deltaFromStart).toFixed(2));

  return dateList.map((d) => {
    const dayTrx = activeTrx.filter((t) => t.date === d);
    const inQty = Number(
      dayTrx
        .filter((t) => t.type === 'MASUK')
        .reduce((s, t) => s + Number(t.qty || 0), 0)
        .toFixed(2)
    );
    const outQty = Number(
      dayTrx
        .filter((t) => t.type === 'PEMAKAIAN')
        .reduce((s, t) => s + Number(t.qty || 0), 0)
        .toFixed(2)
    );
    const adjQty = Number(
      dayTrx
        .filter((t) => t.type !== 'MASUK' && t.type !== 'PEMAKAIAN')
        .reduce((s, t) => s + Number(t.signedQty || 0), 0)
        .toFixed(2)
    );

    const open = runningStock;
    const end = Number((open + inQty - outQty + adjQty).toFixed(2));
    runningStock = end;

    return { date: d, open, inQty, outQty, end };
  });
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadApkSalatigaExcel({
  filename,
  headerTitle,
  rightGroupTitle,
  rightColumns,
  dateList,
  rows,
}) {
  const totalCols = 2 + dateList.length * 4 + rightColumns.length;
  const dateHeaders = dateList
    .map(
      (d) =>
        `<th colspan="4" style="background:#6aa84f;border:1px solid #444;padding:4px;">${formatDateSlash(
          d
        )}</th>`
    )
    .join('');

  const subHeaders = dateList
    .map(
      () => `
      <th style="background:#ffff00;border:1px solid #444;padding:4px;">OPEN</th>
      <th style="background:#ffff00;border:1px solid #444;padding:4px;">IN</th>
      <th style="background:#ffff00;border:1px solid #444;padding:4px;">OUT</th>
      <th style="background:#ffff00;border:1px solid #444;padding:4px;">END</th>`
    )
    .join('');

  const rightSubHeaders = rightColumns
    .map(
      (c) =>
        `<th style="background:#ffff00;border:1px solid #444;padding:4px;">${c}</th>`
    )
    .join('');

  const bodyRows = rows
    .map((r, idx) => {
      const bg = idx % 2 === 0 ? '#d9e1f2' : '#e2efda';
      const ledgerCells = r.dailyLedger
        .map(
          (dl) => `
          <td style="border:1px solid #444;padding:4px;text-align:center;">${dl.open}</td>
          <td style="border:1px solid #444;padding:4px;text-align:center;">${
            dl.inQty > 0 ? dl.inQty : ''
          }</td>
          <td style="border:1px solid #444;padding:4px;text-align:center;">${
            dl.outQty > 0 ? dl.outQty : ''
          }</td>
          <td style="border:1px solid #444;padding:4px;text-align:center;font-weight:bold;">${
            dl.end
          }</td>`
        )
        .join('');

      const rightCellsHtml = r.rightCells
        .map(
          (c) =>
            `<td style="border:1px solid #444;padding:4px;text-align:${
              c.align || 'center'
            };${c.bold ? 'font-weight:bold;' : ''}">${c.value}</td>`
        )
        .join('');

      return `
        <tr style="background:${bg};">
          <td style="border:1px solid #444;padding:4px;font-weight:bold;">${String(
            r.itemName || ''
          ).toUpperCase()}</td>
          <td style="border:1px solid #444;padding:4px;text-align:center;">${r.unit}</td>
          ${ledgerCells}
          ${rightCellsHtml}
        </tr>`;
    })
    .join('');

  const html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
      <head><meta charset="UTF-8" /></head>
      <body>
        <table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:11px;">
          <tr>
            <th style="background:#a6a6a6;border:1px solid #444;padding:5px;text-align:left;">${headerTitle}</th>
            <th colspan="${
              totalCols - 1
            }" style="background:#f2f2f2;border:1px solid #444;padding:5px;text-align:left;">
              TANGGAL: ${formatDateSlash(dateList[0])} s/d ${formatDateSlash(
    dateList[dateList.length - 1]
  )}
            </th>
          </tr>
          <tr>
            <th style="background:#d9d9d9;border:1px solid #444;padding:4px;text-align:left;">TANGGAL</th>
            <th style="background:#d9d9d9;border:1px solid #444;padding:4px;"></th>
            ${dateHeaders}
            <th colspan="${
              rightColumns.length
            }" style="background:#6aa84f;border:1px solid #444;padding:4px;">${rightGroupTitle}</th>
          </tr>
          <tr>
            <th style="background:#ffff00;border:1px solid #444;padding:4px;">ITEM</th>
            <th style="background:#ffff00;border:1px solid #444;padding:4px;">QTY</th>
            ${subHeaders}
            ${rightSubHeaders}
          </tr>
          ${bodyRows}
        </table>
      </body>
    </html>`;

  const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  triggerBlobDownload(blob, filename || 'Laporan_APK_Salatiga.xls');
}

function downloadWeeklyEvaluationHistoryExcel(group) {
  const esc = (v) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const bodyRows = (group.records || [])
    .map((ev, idx) => {
      const bg = idx % 2 === 0 ? '#ffffff' : '#f9f3ea';
      const varianceNum = Number(ev.variance);
      const varianceDisplay = varianceNum > 0 ? `+${ev.variance}` : ev.variance;
      const varianceColor =
        varianceNum === 0 ? '#047857' : varianceNum < 0 ? '#e11d48' : '#b45309';

      return `
        <tr style="background:${bg};">
          <td style="border:1px solid #444;padding:4px;text-align:center;">${idx + 1}</td>
          <td style="border:1px solid #444;padding:4px;font-weight:bold;">${esc(
            String(ev.item_name || 'Barang').toUpperCase()
          )}</td>
          <td style="border:1px solid #444;padding:4px;text-align:center;">${esc(
            ev.item_unit || '-'
          )}</td>
          <td style="border:1px solid #444;padding:4px;text-align:right;">${esc(
            ev.system_stock
          )}</td>
          <td style="border:1px solid #444;padding:4px;text-align:right;font-weight:bold;">${esc(
            ev.physical_stock
          )}</td>
          <td style="border:1px solid #444;padding:4px;text-align:right;font-weight:bold;color:${varianceColor};">${esc(
            varianceDisplay
          )}</td>
          <td style="border:1px solid #444;padding:4px;">${esc(ev.reason || '-')}</td>
          <td style="border:1px solid #444;padding:4px;text-align:center;">${
            ev.adjustment_applied ? 'Ya' : 'Tidak'
          }</td>
        </tr>`;
    })
    .join('');

  const html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
      <head><meta charset="UTF-8" /></head>
      <body>
        <table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:11px;">
          <tr>
            <th colspan="8" style="background:#1c1512;color:#faf5ed;border:1px solid #444;padding:8px;text-align:left;font-size:13px;">
              RIWAYAT EVALUASI MINGGUAN — APK SALATIGA
            </th>
          </tr>
          <tr>
            <td colspan="8" style="background:#f3e9db;border:1px solid #444;padding:5px;text-align:left;">
              <strong>Periode:</strong> ${esc(formatDateID(group.periodStart))} s/d ${esc(
                formatDateID(group.evaluationDate)
              )} &nbsp;|&nbsp; <strong>Petugas:</strong> ${esc(
                group.evaluatedByName || '-'
              )} &nbsp;|&nbsp; <strong>Sesuai:</strong> ${
                group.matchCount
              } item &nbsp;|&nbsp; <strong>Selisih:</strong> ${group.diffCount} item
            </td>
          </tr>
          <tr style="background:#ffff00;">
            <th style="border:1px solid #444;padding:5px;">No</th>
            <th style="border:1px solid #444;padding:5px;">Nama Barang</th>
            <th style="border:1px solid #444;padding:5px;">Satuan</th>
            <th style="border:1px solid #444;padding:5px;">Stok Sistem</th>
            <th style="border:1px solid #444;padding:5px;">Stok Fisik</th>
            <th style="border:1px solid #444;padding:5px;">Selisih</th>
            <th style="border:1px solid #444;padding:5px;">Keterangan</th>
            <th style="border:1px solid #444;padding:5px;">Disesuaikan ke Sistem</th>
          </tr>
          ${bodyRows}
        </table>
      </body>
    </html>`;

  const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  triggerBlobDownload(
    blob,
    `Riwayat_Evaluasi_${group.periodStart}_sd_${group.evaluationDate}.xls`
  );
}

function downloadUsageChartExcel({
  usageRanking,
  periodLabel,
  cutoffIso,
  todayIso,
  totalDaysInRange,
}) {
  const sParts = parseIsoParts(cutoffIso);
  const eParts = parseIsoParts(todayIso);
  const daysBasis =
    Number(totalDaysInRange) > 0
      ? Number(totalDaysInRange)
      : sParts && eParts
      ? Math.max(
          1,
          Math.round(
            (Date.UTC(eParts.y, eParts.m - 1, eParts.d) -
              Date.UTC(sParts.y, sParts.m - 1, sParts.d)) /
              86400000
          ) + 1
        )
      : 1;

  const rowsHtml = usageRanking
    .map((r, idx) => {
      const avgDaily =
        typeof r.avgDaily === 'number'
          ? r.avgDaily
          : Number((Number(r.totalOut || 0) / daysBasis).toFixed(2));
      const avgWeekly =
        typeof r.avgWeekly === 'number' ? r.avgWeekly : Number((avgDaily * 7).toFixed(2));
      const avgMonthly =
        typeof r.avgMonthly === 'number' ? r.avgMonthly : Number((avgDaily * 30).toFixed(2));
      return `
      <tr>
        <td style="border:1px solid #444;padding:4px;text-align:center;">${idx + 1}</td>
        <td style="border:1px solid #444;padding:4px;">${r.itemCode}</td>
        <td style="border:1px solid #444;padding:4px;font-weight:bold;">${r.name}</td>
        <td style="border:1px solid #444;padding:4px;text-align:center;">${r.category}</td>
        <td style="border:1px solid #444;padding:4px;text-align:right;font-weight:bold;">${
          r.totalOut
        }</td>
        <td style="border:1px solid #444;padding:4px;text-align:center;">${r.unit}</td>
        <td style="border:1px solid #444;padding:4px;text-align:right;">${avgDaily}</td>
        <td style="border:1px solid #444;padding:4px;text-align:right;font-weight:bold;background:#f0f9ff;">${avgWeekly}</td>
        <td style="border:1px solid #444;padding:4px;text-align:right;font-weight:bold;background:#f5f3ff;">${avgMonthly}</td>
        <td style="border:1px solid #444;padding:4px;text-align:center;">${r.trxCount}x</td>
      </tr>`;
    })
    .join('');

  const html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
      <head><meta charset="UTF-8" /></head>
      <body>
        <table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:11px;">
          <tr>
            <th colspan="10" style="background:#1C1512;color:#FAF5ED;padding:6px;text-align:left;">
              GRAFIK PEMAKAIAN BAHAN DAPUR — APK SALATIGA (${periodLabel})
            </th>
          </tr>
          <tr>
            <td colspan="10" style="padding:4px;">Periode: ${formatDateID(
              cutoffIso
            )} s/d ${formatDateID(todayIso)} (${daysBasis} hari)</td>
          </tr>
          <tr style="background:#ffff00;">
            <th style="border:1px solid #444;padding:4px;">No</th>
            <th style="border:1px solid #444;padding:4px;">Kode</th>
            <th style="border:1px solid #444;padding:4px;">Nama Barang</th>
            <th style="border:1px solid #444;padding:4px;">Kategori</th>
            <th style="border:1px solid #444;padding:4px;">Total Keluar</th>
            <th style="border:1px solid #444;padding:4px;">Satuan</th>
            <th style="border:1px solid #444;padding:4px;">Rata-rata / Hari</th>
            <th style="border:1px solid #444;padding:4px;">Rata-rata / Minggu</th>
            <th style="border:1px solid #444;padding:4px;">Rata-rata / Bulan</th>
            <th style="border:1px solid #444;padding:4px;">Frekuensi</th>
          </tr>
          ${rowsHtml}
        </table>
      </body>
    </html>`;

  const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  triggerBlobDownload(blob, `Grafik_Pemakaian_APK_Salatiga_${todayIso}.xls`);
}

function downloadUsageChartImage({ usageRanking, periodLabel, cutoffIso, todayIso }) {
  const topList = usageRanking.slice(0, 15);
  const width = 900;
  const height = 140 + topList.length * 42;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#FAF6F0';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#1C1512';
  ctx.fillRect(0, 0, width, 84);

  ctx.fillStyle = '#D9A760';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('ANAK PANAH KOPI SALATIGA • KITCHEN INVENTORY', 28, 30);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(`Grafik Barang Paling Banyak Keluar — ${periodLabel}`, 28, 56);

  ctx.fillStyle = '#CBBBA8';
  ctx.font = '12px sans-serif';
  ctx.fillText(`${formatDateID(cutoffIso)} s/d ${formatDateID(todayIso)}`, 28, 74);

  const maxVal = topList[0]?.totalOut || 1;
  topList.forEach((item, idx) => {
    const y = 114 + idx * 42;
    ctx.fillStyle = '#1C1512';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(`${idx + 1}. ${item.name}`, 28, y);

    const barMaxW = 460;
    const barW = Math.max(12, Math.round((item.totalOut / maxVal) * barMaxW));
    ctx.fillStyle = idx === 0 ? '#C88A3B' : '#2E231E';
    ctx.fillRect(300, y - 13, barW, 18);

    ctx.fillStyle = '#1C1512';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(`${item.totalOut} ${item.unit}`, 300 + barW + 12, y);
  });

  canvas.toBlob((blob) => {
    if (blob) {
      triggerBlobDownload(blob, `Grafik_Pemakaian_APK_Salatiga_${todayIso}.png`);
    }
  }, 'image/png');
                }
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  LayoutDashboard,
  Package,
  PackagePlus,
  Utensils,
  Scale,
  ClipboardCheck,
  Search,
  Plus,
  Trash2,
  Edit3,
  X,
  Check,
  CheckCircle2,
  AlertTriangle,
  Calendar,
  Clock,
  Info,
  LogOut,
  UserCheck,
  Camera,
  Sparkles,
  FileSpreadsheet,
  Eye,
  Crop,
  ChevronDown,
  Lock,
  Coffee,
  BarChart3,
  Download,
  UserCog,
  ShieldCheck,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Database,
  History,
  Bell,
} from 'lucide-react';

// ============================================================================
// 1. KONFIGURASI SUPABASE & API KEY GEMINI (TERSIMPAN DI CLOUD & BROWSER)
// ============================================================================

const HARDCODED_SUPABASE_URL = 'https://nvispglwegtipoudgsck.supabase.co';
const HARDCODED_SUPABASE_ANON_KEY = 'sb_publishable_yRbMPRJ9dpqfdJw1TLRrtQ_vGvhmBgV';

const AI_SCAN_KEY_STORAGE = 'apk_kitchen_ai_scan_key';

let runtimeSharedApiKey = '';

const getSavedApiKey = () => {
  if (runtimeSharedApiKey && runtimeSharedApiKey.trim()) {
    return runtimeSharedApiKey.trim();
  }
  try {
    return (window.localStorage.getItem(AI_SCAN_KEY_STORAGE) || '').trim();
  } catch (_) {
    return '';
  }
};

const setSavedApiKey = (key) => {
  const cleaned = (key || '').trim();
  runtimeSharedApiKey = cleaned;
  try {
    if (cleaned) {
      window.localStorage.setItem(AI_SCAN_KEY_STORAGE, cleaned);
    } else {
      window.localStorage.removeItem(AI_SCAN_KEY_STORAGE);
    }
  } catch (_) {}
};

async function scanImageWithGemini(dataUrl, promptText) {
  const apiKey = getSavedApiKey();
  if (!apiKey) {
    throw new Error(
      'API Key Google Gemini belum diatur oleh Admin / Head Kitchen. Silakan hubungi Admin atau Head Kitchen untuk mengisi API Key Scan (AIzaSy...) sekali saja.'
    );
  }

  if (!apiKey.startsWith('AIza')) {
    throw new Error(
      'Format API Key tidak valid. Aplikasi ini hanya menggunakan API Key resmi Google Gemini (berawalan AIzaSy...).'
    );
  }

  const base64Data = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
  const mimeMatch = dataUrl.match(/^data:(image\/[a-zA-Z+]+);base64,/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';

  const geminiModels = ['gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-3.5-flash-lite'];
  let lastGeminiErr = 'Gagal memanggil Google Gemini Vision API.';

  for (const model of geminiModels) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 55000);

    const endpointUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
      apiKey
    )}`;

    try {
      const res = await fetch(endpointUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { text: promptText },
                {
                  inlineData: {
                    mimeType,
                    data: base64Data,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 8192,
            responseMimeType: 'application/json',
          },
        }),
      });

      clearTimeout(timeoutId);
      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        const parts = data?.candidates?.[0]?.content?.parts || [];
        const rawText = parts.map((p) => p?.text || '').join('\n').trim();
        const cleanedText = rawText.replace(/```json|```/gi, '').trim();

        try {
          const parsedJson = JSON.parse(cleanedText);
          if (Array.isArray(parsedJson)) {
            return { items: parsedJson };
          }
          return parsedJson;
        } catch (_) {
          const objectMatches = cleanedText.match(/\{[^{}]*"kode"[^{}]*\}/g) || [];
          if (objectMatches.length > 0) {
            const recovered = objectMatches
              .map((m) => {
                try {
                  return JSON.parse(m);
                } catch {
                  return null;
                }
              })
              .filter(Boolean);
            if (recovered.length > 0) {
              return { items: recovered };
            }
          }
          throw new Error(
            `Respons AI tidak berbentuk JSON valid (${cleanedText.slice(0, 120)}...)`
          );
        }
      }

      lastGeminiErr = data?.error?.message || `Gemini HTTP ${res.status} (${model})`;
      if (res.status === 400 || res.status === 403) break;
    } catch (err) {
      clearTimeout(timeoutId);
      lastGeminiErr =
        err?.name === 'AbortError'
          ? `Waktu tunggu habis (55 detik) pada ${model}, mencoba model cadangan...`
          : err?.message || lastGeminiErr;
    }
  }

  throw new Error(lastGeminiErr);
}

const getEnvVar = (key) => {
  try {
    if (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env[key]) {
      return String(import.meta.env[key]);
    }
  } catch (_) {}
  try {
    if (typeof process !== 'undefined' && process.env && process.env[key]) {
      return String(process.env[key]);
    }
  } catch (_) {}
  return '';
};

const SUPABASE_URL = (getEnvVar('VITE_SUPABASE_URL') || HARDCODED_SUPABASE_URL).trim();
const SUPABASE_ANON_KEY = (
  getEnvVar('VITE_SUPABASE_ANON_KEY') || HARDCODED_SUPABASE_ANON_KEY
).trim();

const IS_SUPABASE_CONFIGURED =
  SUPABASE_URL.startsWith('https://') &&
  !SUPABASE_URL.includes('GANTI-DENGAN-PROJECT-ID-ANDA') &&
  SUPABASE_ANON_KEY.length > 20 &&
  !SUPABASE_ANON_KEY.includes('GANTI-DENGAN-ANON-PUBLIC-KEY-ANDA');

function createSupabaseRestClient(baseUrl, anonKey, options = {}) {
  const cleanUrl = String(baseUrl || '').replace(/\/+$/, '');
  const persist = options?.auth?.persistSession !== false;
  const storageKey = `sb-${cleanUrl.replace(/[^a-z0-9]/gi, '')}-auth-token`;
  let memorySession = null;
  const listeners = new Set();

  const getStoredSession = () => {
    if (!persist) return memorySession;
    try {
      const raw = window.localStorage.getItem(storageKey);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return memorySession;
    }
  };

  const setStoredSession = (session, eventName = 'SIGNED_IN') => {
    memorySession = session;
    if (persist) {
      try {
        if (session) {
          window.localStorage.setItem(storageKey, JSON.stringify(session));
        } else {
          window.localStorage.removeItem(storageKey);
        }
      } catch (_) {}
    }
    listeners.forEach((cb) => {
      try {
        cb(eventName, session);
      } catch (_) {}
    });
  };

  const getHeaders = (extra = {}) => {
    const session = getStoredSession();
    const token = session?.access_token || anonKey;
    return {
      apikey: anonKey,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...extra,
    };
  };

  const auth = {
    async getSession() {
      return { data: { session: getStoredSession() }, error: null };
    },
    onAuthStateChange(callback) {
      listeners.add(callback);
      return {
        data: {
          subscription: {
            unsubscribe: () => listeners.delete(callback),
          },
        },
      };
    },
    async signInWithPassword({ email, password }) {
      const res = await fetch(`${cleanUrl}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { apikey: anonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      }).catch((networkErr) => ({
        ok: false,
        status: 0,
        json: async () => ({
          error_description:
            networkErr?.message === 'Failed to fetch'
              ? 'Tidak dapat terhubung ke server Supabase (periksa koneksi internet atau URL/Key Supabase Anda).'
              : networkErr?.message || 'Network error',
        }),
      }));
      const json = await res.json();
      if (!res.ok) {
        return {
          data: { user: null, session: null },
          error: { message: json.error_description || json.msg || 'Invalid login credentials' },
        };
      }
      const session = {
        access_token: json.access_token,
        refresh_token: json.refresh_token,
        user: json.user,
      };
      setStoredSession(session, 'SIGNED_IN');
      return { data: { user: json.user, session }, error: null };
    },
    async refreshSession() {
      const current = getStoredSession();
      if (!current?.refresh_token) {
        return { data: { user: null, session: null }, error: { message: 'No refresh token' } };
      }
      const res = await fetch(`${cleanUrl}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: { apikey: anonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: current.refresh_token }),
      }).catch(() => ({ ok: false, json: async () => ({}) }));
      const json = await res.json();
      if (!res.ok || !json?.access_token) {
        setStoredSession(null, 'SIGNED_OUT');
        return {
          data: { user: null, session: null },
          error: { message: json?.error_description || json?.msg || 'Sesi berakhir, silakan login ulang.' },
        };
      }
      const nextSession = {
        access_token: json.access_token,
        refresh_token: json.refresh_token || current.refresh_token,
        user: json.user || current.user,
      };
      setStoredSession(nextSession, 'TOKEN_REFRESHED');
      return { data: { user: nextSession.user, session: nextSession }, error: null };
    },
    async updateUser({ password }) {
      const res = await fetch(`${cleanUrl}/auth/v1/user`, {
        method: 'PUT',
        headers: getHeaders(),
        body: JSON.stringify({ password }),
      }).catch((networkErr) => ({
        ok: false,
        json: async () => ({ message: networkErr?.message || 'Network error' }),
      }));
      const json = await res.json();
      if (!res.ok) {
        return {
          data: { user: null },
          error: { message: json?.msg || json?.message || 'Gagal memperbarui password akun.' },
        };
      }
      return { data: { user: json }, error: null };
    },
    async signUp({ email, password, options: signUpOpts = {} }) {
      const res = await fetch(`${cleanUrl}/auth/v1/signup`, {
        method: 'POST',
        headers: { apikey: anonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, data: signUpOpts.data || {} }),
      });
      const json = await res.json();
      if (!res.ok) {
        return {
          data: { user: null, session: null },
          error: { message: json.msg || json.error_description || 'Gagal mendaftarkan akun' },
        };
      }
      const userObj = json.user || json;
      if (persist && json.access_token) {
        setStoredSession(
          { access_token: json.access_token, refresh_token: json.refresh_token, user: userObj },
          'SIGNED_IN'
        );
      }
      return { data: { user: userObj, session: json.access_token ? json : null }, error: null };
    },
    async signOut() {
      const session = getStoredSession();
      if (session?.access_token) {
        try {
          await fetch(`${cleanUrl}/auth/v1/logout`, {
            method: 'POST',
            headers: getHeaders(),
          });
        } catch (_) {}
      }
      setStoredSession(null, 'SIGNED_OUT');
      return { error: null };
    },
  };

  const from = (table) => {
    const state = {
      method: 'GET',
      selectCols: '*',
      filters: [],
      orderBy: null,
      limitCount: null,
      offsetCount: null,
      body: null,
      prefer: [],
      expectSingle: false,
      maybeSingle: false,
    };

    const builder = {
      select(cols = '*') {
        state.selectCols = cols.replace(/\s+/g, '');
        if (state.method !== 'GET') {
          state.prefer.push('return=representation');
        }
        return builder;
      },
      insert(rows) {
        state.method = 'POST';
        state.body = rows;
        return builder;
      },
      upsert(rows, opts = {}) {
        state.method = 'POST';
        state.body = rows;
        state.prefer.push('resolution=merge-duplicates');
        if (opts.onConflict) {
          state.filters.push(`on_conflict=${encodeURIComponent(opts.onConflict)}`);
        }
        return builder;
      },
      update(patch) {
        state.method = 'PATCH';
        state.body = patch;
        return builder;
      },
      delete() {
        state.method = 'DELETE';
        return builder;
      },
      eq(col, val) {
        state.filters.push(`${encodeURIComponent(col)}=eq.${encodeURIComponent(val)}`);
        return builder;
      },
      neq(col, val) {
        state.filters.push(`${encodeURIComponent(col)}=neq.${encodeURIComponent(val)}`);
        return builder;
      },
      in(col, vals) {
        const list = (vals || []).map((v) => `"${String(v).replace(/"/g, '\\"')}"`).join(',');
        state.filters.push(`${encodeURIComponent(col)}=in.(${encodeURIComponent(list)})`);
        return builder;
      },
      order(col, { ascending = true } = {}) {
        state.orderBy = `${encodeURIComponent(col)}.${ascending ? 'asc' : 'desc'}`;
        return builder;
      },
      limit(n) {
        state.limitCount = n;
        return builder;
      },
      range(from, to) {
        state.offsetCount = from;
        state.limitCount = to - from + 1;
        return builder;
      },
      single() {
        state.expectSingle = true;
        return builder;
      },
      maybeSingle() {
        state.maybeSingle = true;
        return builder;
      },
      async _execute() {
        const params = [];
        if (state.selectCols) params.push(`select=${state.selectCols}`);
        params.push(...state.filters);
        if (state.orderBy) params.push(`order=${state.orderBy}`);
        if (state.offsetCount !== null) params.push(`offset=${state.offsetCount}`);
        if (state.limitCount !== null) params.push(`limit=${state.limitCount}`);

        const url = `${cleanUrl}/rest/v1/${table}${params.length ? `?${params.join('&')}` : ''}`;
        const extraHeaders = {};
        if (state.prefer.length > 0) {
          extraHeaders.Prefer = state.prefer.join(',');
        }

        const runFetch = () =>
          fetch(url, {
            method: state.method,
            headers: getHeaders(extraHeaders),
            body: state.body !== null ? JSON.stringify(state.body) : undefined,
          }).catch((networkErr) => ({
            ok: false,
            status: 0,
            text: async () =>
              JSON.stringify({
                message:
                  networkErr?.message === 'Failed to fetch'
                    ? 'Gagal terhubung ke database Supabase (Failed to fetch).'
                    : networkErr?.message || 'Network error',
                code: 'NETWORK_ERROR',
              }),
          }));

        let res = await runFetch();
        let text = await res.text();
        let data = null;
        try {
          data = text ? JSON.parse(text) : null;
        } catch (_) {
          data = text;
        }

        const errMsgStr = String(data?.message || data?.error || '').toLowerCase();
        if (!res.ok && (res.status === 401 || errMsgStr.includes('jwt expired'))) {
          const refreshed = await auth.refreshSession();
          if (!refreshed.error) {
            res = await runFetch();
            text = await res.text();
            try {
              data = text ? JSON.parse(text) : null;
            } catch (_) {
              data = text;
            }
          }
        }

        if (!res.ok) {
          return {
            data: null,
            error: {
              message: data?.message || data?.error || `HTTP ${res.status}`,
              code: data?.code || String(res.status),
            },
          };
        }

        if (state.expectSingle || state.maybeSingle) {
          const item = Array.isArray(data) ? data[0] ?? null : data;
          if (state.expectSingle && !item) {
            return { data: null, error: { message: 'Row not found', code: 'PGRST116' } };
          }
          return { data: item, error: null };
        }

        return { data, error: null };
      },
      then(resolve, reject) {
        return builder._execute().then(resolve, reject);
      },
    };

    return builder;
  };

  const rpc = async (fnName, params = {}) => {
    const runRpcFetch = () =>
      fetch(`${cleanUrl}/rest/v1/rpc/${fnName}`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(params),
      }).catch((networkErr) => ({
        ok: false,
        status: 0,
        text: async () =>
          JSON.stringify({
            message:
              networkErr?.message === 'Failed to fetch'
                ? `Gagal memanggil RPC ${fnName} (koneksi ke Supabase terputus).`
                : networkErr?.message || 'Network error',
          }),
      }));

    let res = await runRpcFetch();
    let text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (_) {
      data = text;
    }

    const rpcErrStr = String(data?.message || data?.error || '').toLowerCase();
    if (!res.ok && (res.status === 401 || rpcErrStr.includes('jwt expired'))) {
      const refreshed = await auth.refreshSession();
      if (!refreshed.error) {
        res = await runRpcFetch();
        text = await res.text();
        try {
          data = text ? JSON.parse(text) : null;
        } catch (_) {
          data = text;
        }
      }
    }

    if (!res.ok) {
      return {
        data: null,
        error: { message: data?.message || data?.error || `RPC ${fnName} gagal` },
      };
    }
    return { data, error: null };
  };

  return { auth, from, rpc };
}

async function fetchAllStockTransactions(supabase) {
  const batchSize = 1000;
  let offset = 0;
  const allRows = [];

  while (true) {
    const { data, error } = await supabase
      .from('stock_transactions')
      .select('*')
      .order('created_at', { ascending: false })
      .range(offset, offset + batchSize - 1);

    if (error) {
      return { data: null, error };
    }

    const rows = Array.isArray(data) ? data : [];
    allRows.push(...rows);

    if (rows.length < batchSize) {
      break;
    }

    offset += batchSize;
  }

  return { data: allRows, error: null };
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function triggerLowStockPushNotification({ shift, staffName, date, alertItems }) {
  if (!Array.isArray(alertItems) || alertItems.length === 0) return;
  try {
    await fetch(`${SUPABASE_URL}/functions/v1/send-low-stock-push`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        apikey: SUPABASE_ANON_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        shift,
        staffName,
        date,
        alertItems,
      }),
    });
  } catch (err) {
    console.warn('Gagal mengirim push notification stok menipis:', err);
  }
}

const PRESET_STAFF_ACCOUNTS = [
  {
    id: 'preset-aurel',
    username: 'aurel',
    email: 'aurel@anakpanahkopi.co.id',
    name: 'Aurel',
    role: 'Admin',
    accessLabel: 'Akses Penuh',
    pin: '1111',
    canApproveAudit: true,
    canManageAccounts: true,
    allowedMenus: ['dashboard', 'grafik', 'stok', 'masuk', 'pemakaian', 'riwayat', 'evaluasi', 'opname'],
  },
  {
    id: 'preset-zaidan',
    username: 'zaidan',
    email: 'zaidan@anakpanahkopi.co.id',
    name: 'Zaidan',
    role: 'Head Kitchen',
    accessLabel: 'Akses Penuh',
    pin: '2222',
    canApproveAudit: true,
    canManageAccounts: true,
    allowedMenus: ['dashboard', 'grafik', 'stok', 'masuk', 'pemakaian', 'riwayat', 'evaluasi', 'opname'],
  },
  {
    id: 'preset-rico',
    username: 'rico',
    email: 'rico@anakpanahkopi.co.id',
    name: 'Rico',
    role: 'Kapten Kitchen',
    accessLabel: 'Operasional + Lihat Audit',
    pin: '3333',
    canApproveAudit: false,
    canManageAccounts: false,
    allowedMenus: ['dashboard', 'grafik', 'stok', 'masuk', 'pemakaian', 'riwayat', 'evaluasi', 'opname'],
  },
  {
    id: 'preset-loren',
    username: 'loren',
    email: 'loren@anakpanahkopi.co.id',
    name: 'Loren',
    role: 'Senior Kitchen',
    accessLabel: 'Operasional + Lihat Audit',
    pin: '4444',
    canApproveAudit: false,
    canManageAccounts: false,
    allowedMenus: ['dashboard', 'grafik', 'stok', 'masuk', 'pemakaian', 'riwayat', 'evaluasi', 'opname'],
  },
  {
    id: 'preset-danddy',
    username: 'danddy',
    email: 'danddy@anakpanahkopi.co.id',
    name: 'Danddy',
    role: 'Junior Kitchen',
    accessLabel: 'Operasional + Lihat Audit',
    pin: '5555',
    canApproveAudit: false,
    canManageAccounts: false,
    allowedMenus: ['dashboard', 'grafik', 'stok', 'masuk', 'pemakaian', 'riwayat', 'evaluasi', 'opname'],
  },
];

// ============================================================================
// 2. KONSTANTA, HAK AKSES & KATALOG REFERENSI APK SALATIGA
// ============================================================================
const CATEGORIES = ['Basah', 'Kering'];

const UNIT_OPTIONS = ['pcs', 'kg', 'g', 'L', 'ml', 'pack', 'box', 'btl', 'porsi', 'slice', 'loyang'];

const ALL_MENU_PERMISSIONS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'grafik', label: 'Grafik Pemakaian' },
  { id: 'stok', label: 'Daftar Stok' },
  { id: 'masuk', label: 'Barang Masuk' },
  { id: 'pemakaian', label: 'Pemakaian Shift' },
  { id: 'riwayat', label: 'History IN & OUT' },
  { id: 'evaluasi', label: 'Evaluasi Mingguan' },
  { id: 'opname', label: 'Stock Opname' },
];

const APK_SALATIGA_SEED_CATALOG = [
  { itemCode: 'PF-POU-GPK-001', name: 'AYAM GEPREK', category: 'Basah', unit: 'pcs', minStock: 15 },
  { itemCode: 'PF-POU-KMS-001', name: 'AYAM KREMES', category: 'Basah', unit: 'pcs', minStock: 15 },
  { itemCode: 'PF-POU-MDU-001', name: 'AYAM MADU', category: 'Basah', unit: 'pcs', minStock: 15 },
  { itemCode: 'PF-BEF-DBD-001', name: 'BEEF DABU DABU', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-BEF-MRG-001', name: 'BEEF MARANGGI', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-BEF-PTY-001', name: 'BEEF PATTY', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-BEF-PLN-100', name: 'BEEF PLAN @100g', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'BK-BRG-BUN-001', name: 'BURGER BUN', category: 'Kering', unit: 'pcs', minStock: 15 },
  { itemCode: 'PF-POU-CHP-050', name: 'CHICKEN CHOP @50G', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-POU-CHP-100', name: 'CHICKEN CHOP @100G', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-POU-CHP-150', name: 'CHICKEN CHOP @150G', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-POU-KTS-001', name: 'CHICKEN KATSU', category: 'Basah', unit: 'pcs', minStock: 15 },
  { itemCode: 'PF-POU-LEG-050', name: 'CHICKEN LEG @50G', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-POU-SHL-080', name: 'CHICKEN SHILLIN @80G', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-POU-SLT-001', name: 'CHICKEN SALTED', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-POU-WNG-001', name: 'CHICKEN WING', category: 'Basah', unit: 'pcs', minStock: 15 },
  { itemCode: 'PF-SFD-CMH-001', name: 'CUMI HITAM', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-SFD-CMP-003', name: 'CUMI PLATER @3PCS', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-BEF-SBT-001', name: 'DAGING SOTO BETAWI', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-SFD-DRI-050', name: 'DORI @50G', category: 'Basah', unit: 'pcs', minStock: 10 },
  { itemCode: 'PF-SFD-FBL-001', name: 'FISH BALL', category: 'Basah', unit: 'pcs', minStock: 15 },
  { itemCode: 'D-VGE-FFS-072', name: 'FRENCH FRIES @72G', category: 'Kering', unit: 'pcs', minStock: 15 },
  { itemCode: 'D-VGE-FFS-166', name: 'FRENCH FRIES @166G', category: 'Kering', unit: 'pcs', minStock: 15 },
  { itemCode: 'RF-DRY-MOZ-020', name: 'MOZZARELA @20G', category: 'Basah', unit: 'pcs', minStock: 15 },
  { itemCode: 'RF-DRY-KJS-001', name: 'KEJU SLICE', category: 'Basah', unit: 'pcs', minStock: 15 },
  { itemCode: 'SC-BLG-KTC-001', name: 'SAUCE BOLOGNAISE', category: 'Basah', unit: 'pcs', minStock: 10 },
];

function ApkLogoMark({ compact = false }) {
  return (
    <div className="inline-flex items-center gap-2.5 bg-[#2A201B] border border-[#4A382D] px-3 py-1.5 rounded-xl select-none">
      <span
        className={`font-black tracking-tighter text-white ${
          compact ? 'text-lg' : 'text-xl'
        }`}
      >
        APK
      </span>
      <div className="flex flex-col text-[8px] font-extrabold uppercase leading-tight text-[#D9A760]">
        <span>ANAK</span>
        <span>PANAH</span>
        <span>KOPI</span>
      </div>
    </div>
  );
}

// ============================================================================
// 3. HALAMAN LOGIN
// ============================================================================
function LoginPage({ supabaseClient, onLoginSuccess, onDemoLoginSuccess }) {
  const [staffOptions, setStaffOptions] = useState(PRESET_STAFF_ACCOUNTS);
  const [selectedStaffId, setSelectedStaffId] = useState(PRESET_STAFF_ACCOUNTS[0].id);
  const [pinOrPassword, setPinOrPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!supabaseClient) return;
    let isMounted = true;

    supabaseClient
      .from('profiles')
      .select('id, username, email, full_name, role, can_approve_audit, can_manage_accounts, allowed_menus')
      .order('created_at', { ascending: true })
      .then(({ data, error: fetchErr }) => {
        if (!isMounted || fetchErr || !Array.isArray(data) || data.length === 0) return;

        const merged = [...PRESET_STAFF_ACCOUNTS];
        data.forEach((p) => {
          const emailLower = (p.email || '').toLowerCase();
          const nameLower = (p.full_name || '').toLowerCase();
          const existingIdx = merged.findIndex(
            (m) =>
              (emailLower && m.email.toLowerCase() === emailLower) ||
              (nameLower && m.name.toLowerCase() === nameLower)
          );

          const isFullAccess =
            p.role === 'Admin' || p.role === 'Head Kitchen' || Boolean(p.can_approve_audit);
          const dynamicAcc = {
            id: p.id,
            username: p.username || (p.email || '').split('@')[0],
            email: p.email || '',
            name: p.full_name || 'Staf Dapur',
            role: p.role || 'Junior Kitchen',
            accessLabel: isFullAccess ? 'Akses Penuh' : 'Operasional + Lihat Audit',
            pin: existingIdx >= 0 ? merged[existingIdx].pin : '',
            canApproveAudit: Boolean(p.can_approve_audit),
            canManageAccounts: Boolean(p.can_manage_accounts),
            allowedMenus: Array.isArray(p.allowed_menus)
              ? p.allowed_menus
              : ['dashboard', 'grafik', 'stok', 'masuk', 'pemakaian', 'riwayat'],
          };

          if (existingIdx >= 0) {
            merged[existingIdx] = { ...merged[existingIdx], ...dynamicAcc };
          } else if (dynamicAcc.email) {
            merged.push(dynamicAcc);
          }
        });

        setStaffOptions(merged);
        setSelectedStaffId((prevId) =>
          merged.some((m) => m.id === prevId) ? prevId : merged[0].id
        );
      });

    return () => {
      isMounted = false;
    };
  }, [supabaseClient]);

  const selectedStaff =
    staffOptions.find((acc) => acc.id === selectedStaffId) || staffOptions[0];

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');

    try {
      const secret = pinOrPassword.trim();
      if (!secret) {
        throw new Error('Silakan masukkan PIN atau password akun terlebih dahulu.');
      }

      if (supabaseClient) {
        const { data, error: authError } = await supabaseClient.auth.signInWithPassword({
          email: selectedStaff.email,
          password: secret,
        });

        if (!authError && data?.user) {
          onLoginSuccess(data.user);
          return;
        }

        if (secret === selectedStaff.pin && onDemoLoginSuccess) {
          onDemoLoginSuccess(selectedStaff);
          return;
        }

        throw new Error(
          authError?.message === 'Invalid login credentials'
            ? 'Password tidak sesuai dengan akun di Supabase Auth. Silakan periksa kembali.'
            : authError?.message || 'Gagal memverifikasi akun.'
        );
      }

      if (secret !== selectedStaff.pin) {
        throw new Error('PIN akses tidak sesuai untuk akun yang dipilih.');
      }

      if (onDemoLoginSuccess) {
        onDemoLoginSuccess(selectedStaff);
      }
    } catch (err) {
      setError(err.message || 'Gagal masuk ke sistem.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#150F0C] flex items-center justify-center p-4 sm:p-6">
      <div className="max-w-4xl w-full bg-[#FAF6F0] rounded-3xl overflow-hidden shadow-2xl border border-[#3B2C23] grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-6 bg-gradient-to-br from-[#261B15] via-[#1C1512] to-[#120D0A] text-[#FAF5ED] p-7 sm:p-9 flex flex-col justify-between relative overflow-hidden">
          <div className="absolute -right-12 -bottom-12 w-56 h-56 rounded-full bg-[#C88A3B]/10 blur-2xl pointer-events-none" />
          <div className="absolute -left-10 top-1/3 w-40 h-40 rounded-full bg-[#9A6B2F]/10 blur-xl pointer-events-none" />

          <div className="space-y-5 relative z-10">
            <div className="flex flex-wrap items-center gap-3">
              <ApkLogoMark />
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#2E221B] border border-[#4A382D] text-[#D9A760] text-[11px] font-bold">
                <Coffee className="w-3.5 h-3.5" />
                <span>Kitchen & Back-Office System</span>
              </div>
            </div>
            <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight leading-[1.22] text-white">
              MANAJEMEN STOK KITCHEN
            </h1>
            <p className="text-xs text-[#CBBBA8] leading-relaxed">
              Pencatatan stok harian, penerimaan surat jalan Kapital Logistik, laporan pemakaian akhir shift, serta evaluasi & stock opname bulanan.
            </p>
          </div>

          <div className="pt-8 mt-8 border-t border-[#362820] space-y-1.5 relative z-10 text-xs">
            <p className="font-extrabold text-[#D9A760]">Outlet Anak Panah Kopi Salatiga</p>
            <p className="text-[11px] text-[#B7A694]">
              Jl. Cemara II No. 12, Sidorejo, Kota Salatiga • #anakpanahkopianaknegeri
            </p>
          </div>
        </div>

        <div className="lg:col-span-6 p-7 sm:p-9 flex flex-col justify-center space-y-5 bg-[#FAF6F0]">
          <div>
            <h2 className="text-xl font-extrabold text-[#1C1512]">Masuk ke Kitchen Stock</h2>
            <p className="text-[11px] text-[#6E5D4F] mt-0.5">
              Pilih nama dan jabatan Anda, lalu masukkan PIN / password untuk mulai bertugas.
            </p>
          </div>

          <form onSubmit={handleLoginSubmit} className="space-y-4 text-xs">
            <div>
              <label className="block font-bold text-[#4A3B31] mb-1.5">
                Pilih Akun & Jabatan
              </label>
              <div className="relative">
                <select
                  value={selectedStaffId}
                  onChange={(e) => {
                    setSelectedStaffId(e.target.value);
                    setError('');
                  }}
                  className="w-full appearance-none px-3.5 py-2.5 pr-9 bg-white text-slate-900 border-2 border-[#C88A3B] rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]/40 cursor-pointer"
                >
                  {staffOptions.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} — {acc.role} ({acc.accessLabel})
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-[#6E5D4F] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <div>
              <label className="block font-bold text-[#4A3B31] mb-1.5">
                PIN / Password Akun
              </label>
              <input
                type="password"
                required
                value={pinOrPassword}
                onChange={(e) => {
                  setPinOrPassword(e.target.value);
                  setError('');
                }}
                placeholder="Masukkan PIN atau password akun"
                className="w-full px-3.5 py-2.5 bg-white text-slate-900 border border-[#D8CBB8] rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
              />
            </div>

            {error && (
              <p className="text-rose-600 font-semibold bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-[#1C1512] hover:bg-[#2F231E] disabled:opacity-50 text-[#FAF5ED] font-extrabold shadow-sm transition-colors"
            >
              {submitting ? 'Memverifikasi Akun...' : `Masuk sebagai ${selectedStaff.name}`}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 4. KOMPONEN UTAMA APLIKASI (SUPABASE LIVE DATA & AUTH)
// ============================================================================
export default function App() {
  const supabase = useMemo(() => {
    if (!IS_SUPABASE_CONFIGURED) return null;
    return createSupabaseRestClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }, []);

  useEffect(() => {
    try {
      Object.keys(window.localStorage || {}).forEach((k) => {
        if (k.startsWith('sb-') && k.endsWith('-auth-token')) {
          window.localStorage.removeItem(k);
        }
      });
    } catch (_) {}
  }, []);

  const [authLoading, setAuthLoading] = useState(true);
  const [authUser, setAuthUser] = useState(null);
  const [isLocalDemoSession, setIsLocalDemoSession] = useState(false);
  const [currentUserProfile, setCurrentUserProfile] = useState(null);
  const [staffProfiles, setStaffProfiles] = useState([]);

  const [activeTab, setActiveTab] = useState('dashboard');
  const [items, setItems] = useState([]);
  const [batches, setBatches] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [weeklyEvaluations, setWeeklyEvaluations] = useState([]);
  const [soHistory, setSoHistory] = useState([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState('');
  const [notice, setNotice] = useState(null);
  const [cloudApiKeySynced, setCloudApiKeySynced] = useState(false);

  const showNotice = useCallback((title, message) => {
    setNotice({ title, message });
    setTimeout(() => {
      setNotice((prev) => (prev && prev.title === title ? null : prev));
    }, 5000);
  }, []);

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    let isMounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!isMounted) return;
      setAuthUser(data?.session?.user ?? null);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!isMounted) return;
      setAuthUser(session?.user ?? null);
      setAuthLoading(false);
    });

    const refreshTimer = setInterval(() => {
      supabase.auth.refreshSession().catch(() => {});
    }, 45 * 60 * 1000);

    return () => {
      isMounted = false;
      clearInterval(refreshTimer);
      subscription.unsubscribe();
    };
  }, [supabase]);

  const refreshAllData = useCallback(async () => {
    if (!supabase || !authUser || isLocalDemoSession) return;
    setDataLoading(true);
    setDataError('');

    try {
      const [
        myProfileRes,
        allProfilesRes,
        itemsRes,
        stockRes,
        batchesRes,
        trxRes,
        evalRes,
        soSessionsRes,
        soItemsRes,
        cloudKeyRes,
      ] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', authUser.id).maybeSingle(),
        supabase.from('profiles').select('*').order('created_at', { ascending: true }),
        supabase
          .from('inventory_items')
          .select('*')
          .eq('is_active', true)
          .order('name', { ascending: true }),
        supabase.from('inventory_stock').select('*'),
        supabase
          .from('batch_balances')
          .select('*')
          .order('expiry_date', { ascending: true }),
        fetchAllStockTransactions(supabase),
        supabase
          .from('weekly_evaluations')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(150),
        supabase
          .from('stock_opname_sessions')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(30),
        supabase.from('stock_opname_items').select('*'),
        supabase
          .from('app_settings')
          .select('value')
          .eq('key', 'gemini_api_key')
          .maybeSingle(),
      ]);

      if (!cloudKeyRes.error && cloudKeyRes.data?.value) {
        setSavedApiKey(cloudKeyRes.data.value);
        setCloudApiKeySynced(true);
      }

      if (itemsRes.error) throw new Error(itemsRes.error.message);

      const fallbackMeta = authUser.user_metadata || {};
      const presetMatch = PRESET_STAFF_ACCOUNTS.find(
        (p) => p.email.toLowerCase() === (authUser.email || '').toLowerCase()
      );
      const rawProfile = myProfileRes.data;

      const resolvedRole =
        rawProfile?.role || fallbackMeta.role || presetMatch?.role || 'Junior Kitchen';
      const isRolePrivileged = resolvedRole === 'Admin' || resolvedRole === 'Head Kitchen';

      const resolvedProfile = {
        id: authUser.id,
        email: authUser.email || '',
        name:
          rawProfile?.full_name ||
          fallbackMeta.full_name ||
          presetMatch?.name ||
          (authUser.email || '').split('@')[0],
        role: resolvedRole,
        canApproveAudit: Boolean(
          rawProfile?.can_approve_audit ?? fallbackMeta.can_approve_audit ?? isRolePrivileged
        ),
        canEditDailyHistory: Boolean(
          rawProfile?.can_edit_daily_history ??
            fallbackMeta.can_edit_daily_history ??
            rawProfile?.can_approve_audit ??
            fallbackMeta.can_approve_audit ??
            isRolePrivileged
        ),
        canManageAccounts: Boolean(
          rawProfile?.can_manage_accounts ?? fallbackMeta.can_manage_accounts ?? isRolePrivileged
        ),
        allowedMenus: Array.isArray(rawProfile?.allowed_menus)
          ? rawProfile.allowed_menus
          : Array.isArray(fallbackMeta.allowed_menus)
          ? fallbackMeta.allowed_menus
          : ['dashboard', 'grafik', 'stok', 'masuk', 'pemakaian', 'riwayat', 'evaluasi', 'opname'],
      };
      setCurrentUserProfile(resolvedProfile);

      if (!allProfilesRes.error && Array.isArray(allProfilesRes.data)) {
        setStaffProfiles(
          allProfilesRes.data.map((p) => ({
            id: p.id,
            email: p.email || '',
            name: p.full_name || 'Staf',
            role: p.role || 'Junior Kitchen',
            canApproveAudit: Boolean(p.can_approve_audit),
            canEditDailyHistory: Boolean(p.can_edit_daily_history ?? p.can_approve_audit),
            canManageAccounts: Boolean(p.can_manage_accounts),
            allowedMenus: Array.isArray(p.allowed_menus)
              ? p.allowed_menus
              : ['dashboard', 'grafik', 'stok', 'masuk', 'pemakaian', 'riwayat'],
          }))
        );
      }

      const stockMap = new Map();
      (stockRes.data || []).forEach((s) => {
        stockMap.set(s.item_id, Number(s.current_stock ?? 0));
      });

      const itemNameMap = new Map();
      const itemUnitMap = new Map();
      const normalizedItems = (itemsRes.data || []).map((it) => {
        itemNameMap.set(it.id, it.name);
        itemUnitMap.set(it.id, it.unit || '');
        return {
          id: it.id,
          itemCode: it.item_code,
          name: it.name,
          category: it.category || 'Basah',
          unit: it.unit || 'pcs',
          minStock: Number(it.min_stock ?? 0),
          stock: stockMap.has(it.id) ? stockMap.get(it.id) : 0,
        };
      });
      setItems(normalizedItems);

      const normalizedBatches = (batchesRes.data || []).map((b) => ({
        id: b.id,
        itemId: b.item_id,
        itemName: itemNameMap.get(b.item_id) || 'Barang',
        batchCode: b.batch_code,
        unit: b.unit || 'pcs',
        receivedDate: b.received_date,
        expiryDate: b.expiry_date,
        initialQty: Number(b.initial_qty ?? 0),
        remainingQty: Number(b.remaining_qty ?? 0),
      }));
      setBatches(normalizedBatches);

      const normalizedTrx = (trxRes.data || []).map((t) => {
        const rawType = (t.transaction_type || '').toUpperCase();
        let uiType = 'PENYESUAIAN';
        if (['IN', 'MASUK', 'STOCK_IN'].includes(rawType)) uiType = 'MASUK';
        else if (['OUT', 'PEMAKAIAN', 'USAGE', 'SHIFT_USAGE'].includes(rawType))
          uiType = 'PEMAKAIAN';
        else if (rawType === 'REVERSAL') uiType = 'REVERSAL';

        const rawQty = Number(t.quantity ?? 0);
        const signedQty =
          uiType === 'MASUK'
            ? Math.abs(rawQty)
            : uiType === 'PEMAKAIAN'
            ? -Math.abs(rawQty)
            : rawQty;

        return {
          id: t.id,
          itemId: t.item_id,
          itemName: itemNameMap.get(t.item_id) || 'Barang',
          type: uiType,
          qty: Math.abs(rawQty),
          signedQty,
          unit: t.unit || 'pcs',
          shift: t.shift || '',
          batchCode: t.batch_code || '',
          expiryDate: t.expiry_date || '',
          date: t.transaction_date || getTodayIso(),
          staff: t.performed_by_name || 'Staf Dapur',
          note: t.notes || '',
          isReversed: Boolean(t.is_reversed),
        };
      });
      setTransactions(normalizedTrx);

      setWeeklyEvaluations(
        (evalRes.data || []).map((ev) => ({
          ...ev,
          item_name: itemNameMap.get(ev.item_id) || 'Barang',
          item_unit: itemUnitMap.get(ev.item_id) || '',
        }))
      );

      const soItemsBySession = new Map();
      (soItemsRes.data || []).forEach((si) => {
        const list = soItemsBySession.get(si.session_id) || [];
        list.push({
          itemName: itemNameMap.get(si.item_id) || 'Barang',
          unit: '',
          systemStock: Number(si.system_stock ?? 0),
          physicalStock: Number(si.physical_stock ?? 0),
          diff: Number(si.variance ?? 0),
        });
        soItemsBySession.set(si.session_id, list);
      });

      const normalizedSO = (soSessionsRes.data || []).map((sess) => {
        const sessItems = soItemsBySession.get(sess.id) || [];
        return {
          id: sess.id,
          period: sess.period_label,
          date: sess.opname_date,
          staff: sess.performed_by_name || 'Admin',
          matchedCount: sessItems.filter((x) => x.diff === 0).length,
          discrepancyCount: sessItems.filter((x) => x.diff !== 0).length,
          items: sessItems,
        };
      });
      setSoHistory(normalizedSO);
    } catch (err) {
      const msg = String(err?.message || '');
      if (msg.toLowerCase().includes('jwt expired')) {
        await supabase.auth.signOut();
        setAuthUser(null);
        setCurrentUserProfile(null);
        return;
      }
      setDataError(msg || 'Gagal memuat data dari Supabase.');
    } finally {
      setDataLoading(false);
    }
  }, [supabase, authUser, isLocalDemoSession]);

  useEffect(() => {
    if (authUser && !isLocalDemoSession) {
      refreshAllData();
    } else if (!authUser && !isLocalDemoSession) {
      setCurrentUserProfile(null);
    }
  }, [authUser, isLocalDemoSession, refreshAllData]);

  const handleEnterLocalDemo = useCallback(
    (staffAcc) => {
      setIsLocalDemoSession(true);
      setAuthUser({ id: staffAcc.id, email: staffAcc.email });
      setCurrentUserProfile({
        id: staffAcc.id,
        email: staffAcc.email,
        name: staffAcc.name,
        role: staffAcc.role,
        canApproveAudit: Boolean(staffAcc.canApproveAudit),
        canEditDailyHistory: Boolean(
          staffAcc.canEditDailyHistory ?? staffAcc.canApproveAudit
        ),
        canManageAccounts: Boolean(staffAcc.canManageAccounts),
        allowedMenus: staffAcc.allowedMenus || [
          'dashboard',
          'grafik',
          'stok',
          'masuk',
          'pemakaian',
          'riwayat',
          'evaluasi',
          'opname',
        ],
      });
      setItems(
        APK_SALATIGA_SEED_CATALOG.map((it, idx) => ({
          id: `demo-${idx + 1}`,
          itemCode: it.itemCode,
          name: it.name,
          category: it.category,
          unit: it.unit,
          minStock: it.minStock,
          stock: 20,
        }))
      );
      showNotice(
        'Mode Simulasi Aktif',
        `Anda masuk sebagai ${staffAcc.name} (${staffAcc.role}) dengan data simulasi lokal.`
      );
    },
    [showNotice]
  );

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#1C1512] text-[#FAF5ED] flex items-center justify-center p-4">
        <div className="text-center space-y-3">
          <ApkLogoMark />
          <p className="text-xs text-[#C5B4A2]">Menghubungkan ke sistem inventaris dapur...</p>
        </div>
      </div>
    );
  }

  if (!authUser || !currentUserProfile) {
    return (
      <LoginPage
        supabaseClient={supabase}
        onLoginSuccess={(user) => {
          setIsLocalDemoSession(false);
          setAuthUser(user);
        }}
        onDemoLoginSuccess={handleEnterLocalDemo}
      />
    );
  }

  const canApproveAudit =
    currentUserProfile.role === 'Admin' ||
    currentUserProfile.role === 'Head Kitchen' ||
    Boolean(currentUserProfile.canApproveAudit);

  const canEditDailyHistory =
    currentUserProfile.role === 'Admin' ||
    currentUserProfile.role === 'Head Kitchen' ||
    Boolean(currentUserProfile.canEditDailyHistory) ||
    Boolean(currentUserProfile.canApproveAudit);

  const canManageAccounts =
    currentUserProfile.role === 'Admin' ||
    currentUserProfile.role === 'Head Kitchen' ||
    Boolean(currentUserProfile.canManageAccounts);

  const canEditDirectStock =
    currentUserProfile.role === 'Admin' || currentUserProfile.role === 'Head Kitchen';

  const rawAllowedMenuIds = currentUserProfile.allowedMenus || [
    'dashboard',
    'grafik',
    'stok',
    'masuk',
    'pemakaian',
    'riwayat',
    'evaluasi',
    'opname',
  ];

  const allowedMenuIds =
    currentUserProfile.role === 'Admin' || currentUserProfile.role === 'Head Kitchen'
      ? Array.from(new Set([...rawAllowedMenuIds, 'riwayat']))
      : rawAllowedMenuIds;

  const baseNavMenus = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'grafik', label: 'Grafik Pemakaian', icon: BarChart3 },
    { id: 'stok', label: 'Daftar Stok', icon: Package },
    { id: 'masuk', label: 'Barang Masuk', icon: PackagePlus },
    { id: 'pemakaian', label: 'Pemakaian Shift', icon: Utensils },
    {
      id: 'riwayat',
      label: 'History IN & OUT',
      icon: History,
      readOnlyTag: !canEditDailyHistory,
    },
    {
      id: 'evaluasi',
      label: 'Evaluasi Mingguan',
      icon: Scale,
      readOnlyTag: !canApproveAudit,
    },
    {
      id: 'opname',
      label: 'Stock Opname',
      icon: ClipboardCheck,
      readOnlyTag: !canApproveAudit,
    },
  ].filter((m) => allowedMenuIds.includes(m.id));

  const navMenus = canManageAccounts
    ? [...baseNavMenus, { id: 'akun', label: 'Setting Akun', icon: UserCog }]
    : baseNavMenus;

  const handleSaveSharedApiKey = async (newKey) => {
    const trimmed = String(newKey || '').trim();
    setSavedApiKey(trimmed);

    if (!supabase || isLocalDemoSession) {
      setCloudApiKeySynced(Boolean(trimmed));
      showNotice(
        trimmed ? 'API Key Tersimpan' : 'API Key Dihapus',
        trimmed
          ? 'API Key tersimpan di browser perangkat ini.'
          : 'API Key dihapus dari browser.'
      );
      return;
    }

    if (trimmed) {
      const { error } = await supabase.from('app_settings').upsert(
        {
          key: 'gemini_api_key',
          value: trimmed,
          updated_by: authUser?.id || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
      );
      if (error) {
        showNotice(
          'Tersimpan di Perangkat Ini',
          `Key disimpan lokal, namun gagal sinkron ke tabel app_settings: ${error.message}`
        );
        return;
      }
      setCloudApiKeySynced(true);
      showNotice(
        'API Key Tersimpan ke Cloud',
        'Seluruh HP dan laptop staf kini otomatis memakai API Key ini.'
      );
    } else {
      await supabase.from('app_settings').delete().eq('key', 'gemini_api_key');
      setCloudApiKeySynced(false);
      showNotice('API Key Dihapus', 'API Key dihapus dari cloud dan browser.');
    }
  };

  const handleAddItem = async (data) => {
    const cleanCode = String(data.itemCode || '').trim().toUpperCase();
    const existing = items.find(
      (it) => String(it.itemCode || '').trim().toUpperCase() === cleanCode
    );
    if (existing) {
      throw new Error(
        `Kode barang "${cleanCode}" sudah digunakan oleh "${existing.name}". Gunakan kode lain.`
      );
    }

    if (!supabase || isLocalDemoSession) {
      setItems((prev) => [
        {
          id: `local-${Date.now()}`,
          itemCode: cleanCode,
          name: data.name.toUpperCase(),
          category: data.category,
          unit: data.unit,
          minStock: Number(data.minStock || 0),
          stock: Number(data.stock || 0),
        },
        ...prev,
      ]);
      showNotice('Barang Ditambahkan', `${data.name} berhasil ditambahkan.`);
      return;
    }

    const { data: inserted, error } = await supabase
      .from('inventory_items')
      .insert({
        item_code: cleanCode,
        name: data.name.toUpperCase(),
        category: data.category,
        unit: data.unit,
        min_stock: Number(data.minStock || 0),
        is_active: true,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);

    if (Number(data.stock) > 0 && inserted?.id) {
      await supabase.rpc('record_stock_in', {
        p_item_id: inserted.id,
        p_quantity: Number(data.stock),
        p_unit: data.unit,
        p_batch_code: 'SALDO-AWAL',
        p_expiry_date: null,
        p_transaction_date: getTodayIso(),
        p_notes: 'Saldo awal pendaftaran barang baru',
      });
    }

    await refreshAllData();
    showNotice('Barang Ditambahkan', `${data.name.toUpperCase()} tersimpan ke Daftar Stok.`);
  };

  const handleBulkAddItems = async (list) => {
    for (const row of list) {
      await handleAddItem(row);
    }
  };

  const handleSeedApkCatalog = async () => {
    if (!supabase || isLocalDemoSession) {
      setItems(
        APK_SALATIGA_SEED_CATALOG.map((it, idx) => ({
          id: `seed-${idx + 1}`,
          itemCode: it.itemCode,
          name: it.name,
          category: it.category,
          unit: it.unit,
          minStock: it.minStock,
          stock: 0,
        }))
      );
      showNotice('Katalog APK Dimuat', 'Katalog dasar APK Salatiga berhasil dimuat.');
      return;
    }

    const existingCodes = new Set(items.map((i) => (i.itemCode || '').toUpperCase()));
    const toInsert = APK_SALATIGA_SEED_CATALOG.filter(
      (c) => !existingCodes.has(c.itemCode.toUpperCase())
    ).map((c) => ({
      item_code: c.itemCode,
      name: c.name,
      category: c.category,
      unit: c.unit,
      min_stock: c.minStock,
      is_active: true,
    }));

    if (toInsert.length === 0) {
      showNotice('Katalog Lengkap', 'Semua katalog dasar sudah tersedia.');
      return;
    }

    const { error } = await supabase.from('inventory_items').insert(toInsert);
    if (error) {
      showNotice('Gagal Mengisi Katalog', error.message);
      return;
    }
    await refreshAllData();
    showNotice('Katalog APK Salatiga Siap', `${toInsert.length} barang ditambahkan ke database.`);
  };

  const handleUpdateItem = async (updated) => {
    const cleanCode = String(updated.itemCode || '').trim().toUpperCase();
    const existing = items.find(
      (it) =>
        it.id !== updated.id &&
        String(it.itemCode || '').trim().toUpperCase() === cleanCode
    );
    if (existing) {
      throw new Error(
        `Kode barang "${cleanCode}" sudah digunakan oleh "${existing.name}".`
      );
    }

    const oldItem = items.find((i) => i.id === updated.id);
    const newStockVal = Number(updated.stock ?? oldItem?.stock ?? 0);
    const stockChanged =
      canEditDirectStock &&
      oldItem &&
      !Number.isNaN(newStockVal) &&
      newStockVal !== Number(oldItem.stock);

    if (!supabase || isLocalDemoSession) {
      setItems((prev) =>
        prev.map((it) =>
          it.id === updated.id
            ? {
                ...it,
                itemCode: cleanCode,
                name: updated.name.toUpperCase(),
                category: updated.category,
                unit: updated.unit,
                minStock: Number(updated.minStock || 0),
                stock: stockChanged ? Math.max(0, newStockVal) : it.stock,
              }
            : it
        )
      );
      showNotice('Barang Diperbarui', `${updated.name} berhasil diperbarui.`);
      return;
    }

    const { error } = await supabase
      .from('inventory_items')
      .update({
        item_code: cleanCode,
        name: updated.name.toUpperCase(),
        category: updated.category,
        unit: updated.unit,
        min_stock: Number(updated.minStock || 0),
        updated_at: new Date().toISOString(),
      })
      .eq('id', updated.id);

    if (error) throw new Error(error.message);

    if (stockChanged) {
      const { error: adjErr } = await supabase.rpc('record_stock_adjustment', {
        p_item_id: updated.id,
        p_new_physical_stock: Math.max(0, newStockVal),
        p_unit: updated.unit || oldItem.unit || 'pcs',
        p_transaction_date: getTodayIso(),
        p_reason: `Edit stok langsung (${oldItem.stock} → ${newStockVal}) oleh ${currentUserProfile.name}`,
      });
      if (adjErr) throw new Error(adjErr.message);
    }

    await refreshAllData();
    showNotice('Barang Diperbarui', `Perubahan untuk ${updated.name.toUpperCase()} tersimpan.`);
  };

  const handleDeleteItem = async (id) => {
    if (!supabase || isLocalDemoSession) {
      setItems((prev) => prev.filter((i) => i.id !== id));
      showNotice('Barang Dihapus', 'Barang dinonaktifkan dari Daftar Stok.');
      return;
    }
    const { error } = await supabase
      .from('inventory_items')
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) {
      showNotice('Gagal Menghapus', error.message);
      return;
    }
    await refreshAllData();
    showNotice('Barang Dihapus', 'Barang telah dinonaktifkan dari Daftar Stok.');
  };

  const handleBulkDeleteItems = async (ids) => {
    if (!ids || ids.length === 0) return;
    if (!supabase || isLocalDemoSession) {
      setItems((prev) => prev.filter((i) => !ids.includes(i.id)));
      showNotice('Hapus Massal Selesai', `${ids.length} barang dihapus.`);
      return;
    }
    const { error } = await supabase
      .from('inventory_items')
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .in('id', ids);
    if (error) {
      showNotice('Gagal Hapus Massal', error.message);
      return;
    }
    await refreshAllData();
    showNotice('Hapus Massal Selesai', `${ids.length} barang dinonaktifkan.`);
  };

  const handleConfirmStockIn = async ({ date, note, entries }) => {
    if (!supabase || isLocalDemoSession) {
      setItems((prev) =>
        prev.map((it) => {
          const sum = entries
            .filter((e) => e.itemId === it.id)
            .reduce((s, e) => s + Number(e.qty || 0), 0);
          return sum > 0 ? { ...it, stock: Number(it.stock || 0) + sum } : it;
        })
      );
      showNotice('Barang Masuk Tersimpan', `${entries.length} barang dicatat (Mode Demo).`);
      return;
    }

    for (const entry of entries) {
      const { error } = await supabase.rpc('record_stock_in', {
        p_item_id: entry.itemId,
        p_quantity: Number(entry.qty),
        p_unit: entry.unit || 'pcs',
        p_batch_code: entry.batchCode || 'DO-MASUK',
        p_expiry_date: entry.expiryDate || null,
        p_transaction_date: date || getTodayIso(),
        p_notes: note || 'Penerimaan Barang Masuk',
      });
      if (error) {
        throw new Error(error.message);
      }
    }

    await refreshAllData();
    showNotice(
      'Barang Masuk Tersimpan',
      `${entries.length} item barang masuk berhasil disimpan ke database.`
    );
  };

  const handleSubmitUsage = async ({ date, shift, entries }) => {
    if (!supabase || isLocalDemoSession) {
      setItems((prev) =>
        prev.map((it) => {
          const sum = entries
            .filter((e) => e.itemId === it.id)
            .reduce((s, e) => s + Number(e.qty || 0), 0);
          return sum > 0
            ? { ...it, stock: Number((Number(it.stock || 0) - sum).toFixed(3)) }
            : it;
        })
      );
      showNotice(`Pemakaian Shift ${shift} Tersimpan`, `${entries.length} item dicatat.`);
      return;
    }

    for (const entry of entries) {
      const { error } = await supabase.rpc('record_shift_usage', {
        p_item_id: entry.itemId,
        p_quantity: Number(entry.qty),
        p_unit: entry.unit || 'pcs',
        p_shift: shift,
        p_transaction_date: date || getTodayIso(),
        p_notes: entry.note || `Pemakaian Shift ${shift}`,
      });
      if (error) {
        throw new Error(error.message);
      }
    }

    await refreshAllData();

    const usedByItem = new Map();
    entries.forEach((e) => {
      usedByItem.set(e.itemId, (usedByItem.get(e.itemId) || 0) + Number(e.qty || 0));
    });
    const alertItems = [];
    usedByItem.forEach((usedQty, itemId) => {
      const item = items.find((it) => it.id === itemId);
      if (!item) return;
      const newStock = Number((Number(item.stock || 0) - usedQty).toFixed(3));
      const minStock = Number(item.minStock ?? 0);
      if (newStock <= minStock) {
        alertItems.push({
          itemId: item.id,
          itemCode: item.itemCode,
          name: item.name,
          unit: item.unit,
          newStock,
          minStock,
          usedQty,
          status: newStock <= 0 ? 'HABIS' : 'MENIPIS',
        });
      }
    });
    if (alertItems.length > 0) {
      triggerLowStockPushNotification({
        shift,
        staffName: currentUserProfile.name,
        date: date || getTodayIso(),
        alertItems,
      });
    }

    showNotice(
      `Pemakaian Shift ${shift} Tersimpan`,
      `${entries.length} pemakaian bahan berhasil dicatat ke database melalui RPC record_shift_usage.`
    );
  };

  const handleEnablePushNotifications = async () => {
    try {
      if (
        typeof window === 'undefined' ||
        !('serviceWorker' in navigator) ||
        !('PushManager' in window) ||
        !('Notification' in window)
      ) {
        showNotice(
          'Browser Tidak Mendukung',
          'Perangkat atau browser ini belum mendukung Web Push Notification.'
        );
        return;
      }

      if (!supabase || isLocalDemoSession) {
        showNotice(
          'Login Diperlukan',
          'Aktifkan notifikasi saat terhubung ke database Supabase (bukan mode demo).'
        );
        return;
      }

      const vapidKey = (import.meta.env.VITE_VAPID_PUBLIC_KEY || '').trim();
      if (!vapidKey) {
        showNotice(
          'Konfigurasi Belum Lengkap',
          'VITE_VAPID_PUBLIC_KEY belum diatur pada environment aplikasi.'
        );
        return;
      }

      const reg = await navigator.serviceWorker.register('/sw.js');
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        showNotice(
          'Izin Notifikasi Ditolak',
          'Silakan izinkan notifikasi di pengaturan browser agar peringatan stok dapat tampil.'
        );
        return;
      }

      const readyReg = reg.active ? reg : await navigator.serviceWorker.ready;
      const existingSub = await readyReg.pushManager.getSubscription();
      const sub =
        existingSub ||
        (await readyReg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey),
        }));

      const subJson = sub.toJSON();
      const endpoint = subJson?.endpoint || '';
      const p256dh = subJson?.keys?.p256dh || '';
      const auth = subJson?.keys?.auth || '';

      if (!endpoint || !p256dh || !auth) {
        showNotice(
          'Gagal Berlangganan Notifikasi',
          'Data langganan push dari browser tidak lengkap.'
        );
        return;
      }

      const { error } = await supabase
        .from('push_subscriptions')
        .upsert(
          {
            endpoint,
            p256dh,
            auth,
          },
          { onConflict: 'endpoint' }
        );

      if (error) {
        showNotice('Gagal Menyimpan Notifikasi', error.message);
        return;
      }

      showNotice(
        'Notifikasi Aktif',
        'Perangkat ini akan menerima peringatan stok menipis/habis.'
      );
    } catch (err) {
      showNotice(
        'Gagal Mengaktifkan Notifikasi',
        err?.message || 'Terjadi kesalahan saat mengaktifkan push notification.'
      );
    }
  };

  const handleCreateUserAccount = async ({
    email,
    password,
    name,
    role,
    allowedMenus,
    canApproveAudit: approveFlag,
  }) => {
    if (!supabase || isLocalDemoSession) {
      setStaffProfiles((prev) => [
        ...prev,
        {
          id: `local-user-${Date.now()}`,
          email,
          name,
          role,
          allowedMenus,
          canApproveAudit: approveFlag,
          canManageAccounts: ['Admin', 'Head Kitchen'].includes(role),
        },
      ]);
      showNotice('Akun Dibuat', `Akun ${name} ditambahkan (Mode Demo).`);
      return;
    }

    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: name,
          role,
          can_approve_audit: Boolean(approveFlag),
          can_manage_accounts: ['Admin', 'Head Kitchen'].includes(role),
          allowed_menus: allowedMenus,
        },
      },
    });

    if (error) throw new Error(error.message);
    await refreshAllData();
    showNotice('Akun Baru Terdaftar', `Akun ${name} (${role}) berhasil dibuat di Supabase Auth.`);
  };

  const handleUpdateUserProfile = async (updated) => {
    const cleanNewPassword = String(updated.newPassword || '').trim();
    if (cleanNewPassword && cleanNewPassword.length < 6) {
      throw new Error('Password baru minimal harus 6 karakter.');
    }

    if (!supabase || isLocalDemoSession) {
      setStaffProfiles((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      showNotice(
        'Hak Akses Diperbarui',
        cleanNewPassword
          ? `Perubahan & password baru untuk ${updated.name} disimpan.`
          : `Perubahan untuk ${updated.name} disimpan.`
      );
      return;
    }

    const { error } = await supabase
      .from('profiles')
      .update({
        full_name: updated.name,
        role: updated.role,
        can_approve_audit: Boolean(updated.canApproveAudit),
        can_manage_accounts: ['Admin', 'Head Kitchen'].includes(updated.role),
        allowed_menus: updated.allowedMenus,
        updated_at: new Date().toISOString(),
      })
      .eq('id', updated.id);

    if (error) throw new Error(error.message);

    if (cleanNewPassword) {
      if (updated.id === authUser?.id) {
        const { error: selfPwdErr } = await supabase.auth.updateUser({
          password: cleanNewPassword,
        });
        if (selfPwdErr) {
          throw new Error(`Profil disimpan, namun gagal mengubah password: ${selfPwdErr.message}`);
        }
      } else {
        const { error: adminPwdErr } = await supabase.rpc('admin_update_user_password', {
          p_target_user_id: updated.id,
          p_new_password: cleanNewPassword,
        });
        if (adminPwdErr) {
          throw new Error(
            `Profil disimpan, namun gagal mengubah password staf (${adminPwdErr.message}). Pastikan fungsi RPC admin_update_user_password sudah dijalankan di SQL Editor Supabase.`
          );
        }
      }
    }

    await refreshAllData();
    showNotice(
      'Akun & Hak Akses Diperbarui',
      cleanNewPassword
        ? `Hak akses dan password baru untuk ${updated.name} berhasil diperbarui.`
        : `Perubahan hak akses ${updated.name} berhasil disimpan.`
    );
  };

  const handleDeleteUserProfile = async (id) => {
    if (!supabase || isLocalDemoSession) {
      setStaffProfiles((prev) => prev.filter((p) => p.id !== id));
      showNotice('Profil Dihapus', 'Profil staf telah dihapus.');
      return;
    }
    const { error } = await supabase.from('profiles').delete().eq('id', id);
    if (error) {
      showNotice('Gagal Menghapus Profil', error.message);
      return;
    }
    await refreshAllData();
    showNotice('Profil Dihapus', 'Profil staf telah dihapus dari daftar.');
  };

  const handleResetTrialData = async ({ deleteCatalogItems }) => {
    if (!supabase || isLocalDemoSession) {
      setTransactions([]);
      setBatches([]);
      setWeeklyEvaluations([]);
      setSoHistory([]);
      if (deleteCatalogItems) setItems([]);
      else setItems((prev) => prev.map((it) => ({ ...it, stock: 0 })));
      showNotice('Data Direset', 'Seluruh data percobaan telah dibersihkan.');
      return;
    }

    const { error } = await supabase.rpc('reset_kitchen_trial_data', {
      p_delete_items: Boolean(deleteCatalogItems),
    });

    if (error) {
      const dummyId = '00000000-0000-0000-0000-000000000000';
      await supabase.from('stock_opname_items').delete().neq('id', dummyId);
      await supabase.from('stock_opname_sessions').delete().neq('id', dummyId);
      await supabase.from('weekly_evaluations').delete().neq('id', dummyId);
      await supabase.from('stock_transactions').delete().neq('id', dummyId);
      await supabase.from('batch_balances').delete().neq('id', dummyId);

      if (deleteCatalogItems) {
        await supabase.from('inventory_stock').delete().neq('item_id', dummyId);
        const { error: delItemsErr } = await supabase
          .from('inventory_items')
          .delete()
          .neq('id', dummyId);
        if (delItemsErr) throw new Error(delItemsErr.message);
      } else {
        const { error: zeroStockErr } = await supabase
          .from('inventory_stock')
          .update({ current_stock: 0, updated_at: new Date().toISOString() })
          .neq('item_id', dummyId);
        if (zeroStockErr) throw new Error(zeroStockErr.message);
      }
    }

    await refreshAllData();
    showNotice(
      'Reset Data Selesai',
      deleteCatalogItems
        ? 'Seluruh transaksi percobaan dan daftar katalog barang telah dikosongkan.'
        : 'Seluruh transaksi percobaan dibersihkan dan saldo stok direset menjadi 0.'
    );
  };

  const handleReverseTransaction = async (trx, reversalReason) => {
    if (!supabase || isLocalDemoSession) {
      setTransactions((prev) =>
        prev.map((t) => (t.id === trx.id ? { ...t, isReversed: true } : t))
      );
      setItems((prev) =>
        prev.map((it) =>
          it.id === trx.itemId
            ? { ...it, stock: Number((Number(it.stock) - Number(trx.signedQty)).toFixed(3)) }
            : it
        )
      );
      showNotice('Transaksi Dibatalkan', `Transaksi "${trx.itemName}" telah dibatalkan.`);
      return;
    }
    const { error } = await supabase.rpc('reverse_stock_transaction', {
      p_transaction_id: trx.id,
      p_reason: reversalReason || `Koreksi / Reversal oleh ${currentUserProfile.name}`,
    });

    if (error) {
      showNotice('Gagal Melakukan Reversal', error.message);
      return;
    }

    await refreshAllData();
    showNotice(
      'Transaksi Dibatalkan (Reversal)',
      `Transaksi pembalik untuk "${trx.itemName}" telah dicatat tanpa menghapus jejak audit.`
    );
  };

  const handleBulkReverseTransactions = async (trxList, reversalReason) => {
    if (!Array.isArray(trxList) || trxList.length === 0) return;

    if (!supabase || isLocalDemoSession) {
      const targetIds = new Set(trxList.map((t) => t.id));
      const deltaByItem = {};
      trxList.forEach((trx) => {
        deltaByItem[trx.itemId] =
          (deltaByItem[trx.itemId] || 0) + Number(trx.signedQty || 0);
      });

      setTransactions((prev) =>
        prev.map((t) => (targetIds.has(t.id) ? { ...t, isReversed: true } : t))
      );
      setItems((prev) =>
        prev.map((it) =>
          deltaByItem[it.id] !== undefined
            ? {
                ...it,
                stock: Number((Number(it.stock) - deltaByItem[it.id]).toFixed(3)),
              }
            : it
        )
      );
      showNotice(
        'Reversal Massal Selesai',
        `${trxList.length} transaksi pemakaian berhasil dikembalikan.`
      );
      return;
    }

    for (const trx of trxList) {
      const { error } = await supabase.rpc('reverse_stock_transaction', {
        p_transaction_id: trx.id,
        p_reason: reversalReason || `Reversal massal oleh ${currentUserProfile.name}`,
      });
      if (error) throw new Error(`Gagal reversal ${trx.itemName}: ${error.message}`);
    }

    await refreshAllData();
    showNotice(
      'Reversal Massal Selesai',
      `${trxList.length} transaksi pemakaian berhasil dikembalikan.`
    );
  };

  const handleEditStockInTransaction = async (
    trx,
    { newQty, newUnit, newBatchCode, newExpiryDate, editReason }
  ) => {
    const parsedQty = Number(newQty);
    if (Number.isNaN(parsedQty) || parsedQty <= 0) {
      throw new Error('Jumlah barang masuk yang baru harus lebih dari 0.');
    }

    if (!supabase || isLocalDemoSession) {
      const diff = parsedQty - Number(trx.qty || 0);
      setItems((prev) =>
        prev.map((it) =>
          it.id === trx.itemId
            ? { ...it, stock: Math.max(0, Number(it.stock) + diff) }
            : it
        )
      );
      setTransactions((prev) =>
        prev.map((t) =>
          t.id === trx.id
            ? {
                ...t,
                qty: parsedQty,
                signedQty: parsedQty,
                unit: newUnit || t.unit,
                batchCode: newBatchCode ?? t.batchCode,
                expiryDate: newExpiryDate || t.expiryDate,
              }
            : t
        )
      );
      showNotice(
        'Barang Masuk Diperbarui',
        `Jumlah "${trx.itemName}" diubah dari ${trx.qty} menjadi ${parsedQty} ${newUnit || trx.unit}.`
      );
      return;
    }

    const { error: revErr } = await supabase.rpc('reverse_stock_transaction', {
      p_transaction_id: trx.id,
      p_reason:
        editReason ||
        `Edit jumlah barang masuk (${trx.qty} → ${parsedQty} ${newUnit || trx.unit}) oleh ${currentUserProfile.name}`,
    });

    if (revErr) {
      throw new Error(`Gagal membatalkan entri lama: ${revErr.message}`);
    }

    const { error: inErr } = await supabase.rpc('record_stock_in', {
      p_item_id: trx.itemId,
      p_quantity: parsedQty,
      p_unit: newUnit || trx.unit,
      p_batch_code: newBatchCode || trx.batchCode || 'DO-KOREKSI',
      p_expiry_date: newExpiryDate || trx.expiryDate || null,
      p_transaction_date: trx.date || getTodayIso(),
      p_notes: `Koreksi Barang Masuk (${trx.qty} → ${parsedQty}): ${
        editReason || 'Penyesuaian jumlah'
      }`,
    });

    if (inErr) {
      throw new Error(`Gagal menyimpan jumlah baru: ${inErr.message}`);
    }

    await refreshAllData();
    showNotice(
      'Jumlah Barang Masuk Diperbarui',
      `"${trx.itemName}" disesuaikan dari ${trx.qty} menjadi ${parsedQty} ${newUnit || trx.unit}.`
    );
  };

  const handleEditUsageTransaction = async (
    trx,
    { newQty, newUnit, newShift, newNote, editReason }
  ) => {
    if (!canEditDailyHistory) {
      throw new Error('Anda tidak memiliki izin untuk mengedit riwayat pemakaian (OUT).');
    }

    const parsedQty = Number(newQty);
    if (Number.isNaN(parsedQty) || parsedQty <= 0) {
      throw new Error('Jumlah pemakaian (OUT) yang baru harus lebih dari 0.');
    }

    if (!supabase || isLocalDemoSession) {
      const diff = parsedQty - Number(trx.qty || 0);
      setItems((prev) =>
        prev.map((it) =>
          it.id === trx.itemId
            ? { ...it, stock: Math.max(0, Number((Number(it.stock || 0) - diff).toFixed(3))) }
            : it
        )
      );
      setTransactions((prev) =>
        prev.map((t) =>
          t.id === trx.id
            ? {
                ...t,
                qty: parsedQty,
                signedQty: -Math.abs(parsedQty),
                unit: newUnit || t.unit,
                shift: newShift || t.shift,
                note: newNote ?? t.note,
              }
            : t
        )
      );
      showNotice(
        'Pemakaian (OUT) Diperbarui',
        `Jumlah "${trx.itemName}" diubah dari ${trx.qty} menjadi ${parsedQty} ${newUnit || trx.unit}.`
      );
      return;
    }

    const { error: revErr } = await supabase.rpc('reverse_stock_transaction', {
      p_transaction_id: trx.id,
      p_reason:
        editReason ||
        `Edit jumlah pemakaian (${trx.qty} → ${parsedQty} ${newUnit || trx.unit}) oleh ${currentUserProfile.name}`,
    });

    if (revErr) {
      throw new Error(`Gagal membatalkan entri pemakaian lama: ${revErr.message}`);
    }

    const { error: outErr } = await supabase.rpc('record_shift_usage', {
      p_item_id: trx.itemId,
      p_quantity: parsedQty,
      p_unit: newUnit || trx.unit,
      p_shift: newShift || trx.shift || 'Sore',
      p_transaction_date: trx.date || getTodayIso(),
      p_notes: `Koreksi Pemakaian (${trx.qty} → ${parsedQty}): ${
        newNote || editReason || 'Penyesuaian jumlah'
      }`,
    });

    if (outErr) {
      throw new Error(`Gagal menyimpan jumlah pemakaian baru: ${outErr.message}`);
    }

    await refreshAllData();
    showNotice(
      'Jumlah Pemakaian (OUT) Diperbarui',
      `"${trx.itemName}" disesuaikan dari ${trx.qty} menjadi ${parsedQty} ${newUnit || trx.unit}.`
    );
  };

  const handleSaveWeeklyEvaluation = async ({
    startDate,
    evalDate,
    rows,
    applyStockAdjustment,
  }) => {
    if (!supabase || isLocalDemoSession) {
      showNotice('Evaluasi Tersimpan', 'Hasil evaluasi dicatat.');
      return;
    }

    const evalRecords = rows.map((r) => ({
      period_start: startDate,
      evaluation_date: evalDate,
      item_id: r.item.id,
      system_stock: Number(r.systemStock),
      physical_stock: Number(r.physicalStock),
      variance: Number(r.diff),
      reason: r.reason || (r.diff === 0 ? 'Sesuai' : 'Selisih evaluasi mingguan'),
      evaluated_by: authUser.id,
      evaluated_by_name: `${currentUserProfile.name} (${currentUserProfile.role})`,
      adjustment_applied: Boolean(applyStockAdjustment && r.diff !== 0),
    }));

    const { error: evalErr } = await supabase.from('weekly_evaluations').insert(evalRecords);
    if (evalErr) {
      throw new Error(`Gagal menyimpan evaluasi mingguan: ${evalErr.message}`);
    }

    const rowsWithDiff = rows.filter((r) => r.diff !== 0);
    if (applyStockAdjustment && rowsWithDiff.length > 0) {
      for (const r of rowsWithDiff) {
        const { error: adjErr } = await supabase.rpc('record_stock_adjustment', {
          p_item_id: r.item.id,
          p_new_physical_stock: Number(r.physicalStock),
          p_unit: r.item.unit,
          p_transaction_date: evalDate,
          p_reason: `Evaluasi Mingguan: ${r.reason || 'Penyesuaian hasil hitung fisik'}`,
        });

        if (adjErr) {
          throw new Error(`Gagal menyesuaikan stok ${r.item.name}: ${adjErr.message}`);
        }
      }
    }

    await refreshAllData();
    showNotice(
      'Evaluasi Mingguan Tersimpan',
      applyStockAdjustment && rowsWithDiff.length > 0
        ? `Evaluasi disimpan dan ${rowsWithDiff.length} selisih stok telah disesuaikan via RPC.`
        : 'Hasil evaluasi mingguan tersimpan ke database tanpa mengubah stok.'
    );
  };

  const handleFinalizeSO = async ({ startDate, soDate, periodLabel, adjustToSystem, rows }) => {
    if (!supabase || isLocalDemoSession) {
      showNotice(`Stock Opname ${periodLabel}`, 'Arsip SO disimpan.');
      return;
    }

    const itemsPayload = rows.map((r) => ({
      item_id: r.item.id,
      system_stock: Number(r.systemStock),
      physical_stock: Number(r.physicalStock),
      variance: Number(r.diff),
      notes: r.status,
    }));

    const { error } = await supabase.rpc('finalize_stock_opname', {
      p_period_start: startDate,
      p_opname_date: soDate,
      p_period_label: periodLabel,
      p_adjust_to_system: Boolean(adjustToSystem),
      p_items: itemsPayload,
    });

    if (error) {
      throw new Error(`Gagal finalisasi Stock Opname: ${error.message}`);
    }

    await refreshAllData();
    showNotice(
      `Stock Opname ${periodLabel} Dikunci`,
      'Laporan Stock Opname telah tersimpan permanen di Supabase.'
    );
  };

  const activeTitleMap = {
    dashboard: 'Dashboard Operasional Dapur',
    grafik: 'Grafik Barang Paling Banyak Keluar',
    stok: 'Daftar Stok Bahan Baku',
    masuk: 'Penerimaan Barang Masuk',
    pemakaian: 'Laporan Pemakaian Shift',
    riwayat: 'History Harian Barang Masuk (IN) & Keluar (OUT)',
    evaluasi: 'Evaluasi Stok Mingguan',
    opname: 'Stock Opname Bulanan',
    akun: 'Setting Akun & Hak Akses User',
  };

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#1C1512] flex flex-col lg:flex-row">
      <aside className="lg:w-64 lg:sticky lg:top-0 lg:h-screen bg-[#1C1512] text-[#FAF5ED] flex flex-col justify-between shrink-0 border-b lg:border-b-0 lg:border-r border-[#33261F] z-20">
        <div className="p-5 space-y-6 lg:flex-1 lg:overflow-y-auto">
          <div className="flex items-center justify-between lg:block">
            <ApkLogoMark compact />
            <p className="text-[11px] text-[#B8A592] mt-1.5 hidden lg:block">
              Kitchen Inventory • Salatiga
            </p>
          </div>

          <nav className="flex lg:flex-col gap-1.5 overflow-x-auto pb-1 lg:pb-0">
            {navMenus.map((menu) => {
              const Icon = menu.icon;
              const isActive = activeTab === menu.id;
              return (
                <button
                  key={menu.id}
                  type="button"
                  onClick={() => setActiveTab(menu.id)}
                  className={`flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                    isActive
                      ? 'bg-[#C88A3B] text-[#1C1512] shadow-sm'
                      : 'text-[#D6C7B7] hover:bg-[#2A201B] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{menu.label}</span>
                  </span>
                  {menu.readOnlyTag && (
                    <span
                      className={`text-[9px] px-1.5 py-0.5 rounded font-extrabold ${
                        isActive
                          ? 'bg-[#1C1512]/20 text-[#1C1512]'
                          : 'bg-[#2E231D] text-[#C88A3B]'
                      }`}
                    >
                      Lihat
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-[#33261F] bg-[#16100E] shrink-0 flex lg:flex-col items-center lg:items-stretch justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#C88A3B]/20 border border-[#C88A3B]/40 flex items-center justify-center text-[#D9A760] shrink-0">
              <UserCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-white truncate">
                {currentUserProfile.name}
              </p>
              <p className="text-[10px] text-[#B8A592] truncate">
                {currentUserProfile.role}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={async () => {
              if (supabase && !isLocalDemoSession) {
                await supabase.auth.signOut();
              }
              setIsLocalDemoSession(false);
              setAuthUser(null);
              setCurrentUserProfile(null);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#2A201B] hover:bg-rose-950/70 text-[#E5D7C4] hover:text-rose-200 border border-[#3E3028] text-[11px] font-bold transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar / Ganti Akun</span>
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 space-y-6">
        <header className="bg-white rounded-2xl border border-[#E5D7C4] px-5 py-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#9A6B2F]">
              Anak Panah Kopi Salatiga • Kitchen Stock
            </p>
            <h1 className="text-lg sm:text-xl font-extrabold text-[#1C1512]">
              {activeTitleMap[activeTab]}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {canEditDirectStock && (
              <ApiKeyInlineButton
                isSynced={cloudApiKeySynced}
                onSaveCloudKey={handleSaveSharedApiKey}
              />
            )}

            <button
              type="button"
              onClick={refreshAllData}
              disabled={dataLoading}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1C1512] bg-[#FAF5ED] hover:bg-[#F3E9DB] disabled:opacity-50 border border-[#E5D7C4] px-3 py-2 rounded-xl transition-colors"
              title="Muat ulang data terbaru dari Supabase"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#C88A3B] ${dataLoading ? 'animate-spin' : ''}`}
              />
              <span>{dataLoading ? 'Sinkronisasi...' : 'Refresh Data'}</span>
            </button>

            <button
              type="button"
              onClick={handleEnablePushNotifications}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1C1512] bg-[#FAF5ED] hover:bg-[#F3E9DB] border border-[#E5D7C4] px-3 py-2 rounded-xl transition-colors"
              title="Aktifkan notifikasi peringatan stok menipis/habis"
            >
              <Bell className="w-3.5 h-3.5 text-[#C88A3B]" />
              <span>Aktifkan Notif</span>
            </button>

            <div className="flex items-center gap-2 text-xs font-bold text-[#5C4B3E] bg-[#FAF5ED] border border-[#E5D7C4] px-3.5 py-2 rounded-xl">
              <Clock className="w-4 h-4 text-[#C88A3B]" />
              <span>{formatFullDayDateID(getTodayIso())}</span>
            </div>
          </div>
        </header>

        {dataError && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start justify-between gap-3 text-xs">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-extrabold">Gagal Memuat Data dari Supabase</p>
                <p className="mt-0.5">{dataError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={refreshAllData}
              className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold shrink-0"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {notice && (
          <div className="p-3.5 rounded-2xl bg-emerald-900 text-white shadow-lg flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
              <div>
                <p className="font-extrabold">{notice.title}</p>
                <p className="text-emerald-100 text-[11px]">{notice.message}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-emerald-200 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {activeTab === 'dashboard' && (
          <DashboardPage
            items={items}
            batches={batches}
            transactions={transactions}
            onNavigate={(tab) => setActiveTab(tab)}
          />
        )}

        {activeTab === 'grafik' && (
          <GrafikPemakaianPage
            items={items}
            transactions={transactions}
            showNotice={showNotice}
          />
        )}

        {activeTab === 'stok' && (
          <DaftarStokPage
            items={items}
            batches={batches}
            transactions={transactions}
            canEditDirectStock={canEditDirectStock}
            onAddItem={handleAddItem}
            onBulkAddItems={handleBulkAddItems}
            onSeedApkCatalog={handleSeedApkCatalog}
            onUpdateItem={handleUpdateItem}
            onDeleteItem={handleDeleteItem}
            onBulkDeleteItems={handleBulkDeleteItems}
            showNotice={showNotice}
          />
        )}

        {activeTab === 'masuk' && (
          <BarangMasukPage
            items={items}
            batches={batches}
            transactions={transactions}
            currentUser={currentUserProfile}
            canApproveAudit={canApproveAudit}
            onConfirmStockIn={handleConfirmStockIn}
            onReverseTransaction={handleReverseTransaction}
            onEditStockInTransaction={handleEditStockInTransaction}
            showNotice={showNotice}
          />
        )}

        {activeTab === 'pemakaian' && (
          <PemakaianShiftPage
            items={items}
            transactions={transactions}
            currentUser={currentUserProfile}
            canApproveAudit={canApproveAudit}
            onSubmitUsage={handleSubmitUsage}
            onReverseTransaction={handleReverseTransaction}
            onBulkReverseTransactions={handleBulkReverseTransactions}
            showNotice={showNotice}
          />
        )}

        {activeTab === 'riwayat' && (
          <RiwayatHarianPage
            items={items}
            transactions={transactions}
            canEditDailyHistory={canEditDailyHistory}
            onEditStockInTransaction={handleEditStockInTransaction}
            onEditUsageTransaction={handleEditUsageTransaction}
            onReverseTransaction={handleReverseTransaction}
          />
        )}

        {activeTab === 'evaluasi' && (
          <EvaluasiMingguanPage
            items={items}
            transactions={transactions}
            weeklyEvaluations={weeklyEvaluations}
            canApproveAudit={canApproveAudit}
            currentUser={currentUserProfile}
            onSaveWeeklyEvaluation={handleSaveWeeklyEvaluation}
            showNotice={showNotice}
          />
        )}

        {activeTab === 'opname' && (
          <StockOpnamePage
            items={items}
            transactions={transactions}
            soHistory={soHistory}
            canApproveAudit={canApproveAudit}
            currentUser={currentUserProfile}
            onFinalizeSO={handleFinalizeSO}
            showNotice={showNotice}
          />
        )}

        {activeTab === 'akun' && canManageAccounts && (
          <SettingAkunPage
            accounts={staffProfiles}
            currentUser={currentUserProfile}
            onCreateAccount={handleCreateUserAccount}
            onUpdateAccount={handleUpdateUserProfile}
            onDeleteAccount={handleDeleteUserProfile}
            onResetTrialData={handleResetTrialData}
            showNotice={showNotice}
          />
        )}
      </main>
    </div>
  );
}

// ============================================================================
// 5. HALAMAN SETTING AKUN & HAK AKSES (SUPABASE AUTH + PROFILES)
// ============================================================================

function SettingAkunPage({
  accounts,
  currentUser,
  onCreateAccount,
  onUpdateAccount,
  onDeleteAccount,
  onResetTrialData,
  showNotice,
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('Junior Kitchen');
  const [allowedMenus, setAllowedMenus] = useState([
    'dashboard',
    'grafik',
    'stok',
    'masuk',
    'pemakaian',
    'riwayat',
  ]);
  const [canApproveAudit, setCanApproveAudit] = useState(false);
  const [saving, setSaving] = useState(false);

  const [editingAccount, setEditingAccount] = useState(null);
  const [deletingAccount, setDeletingAccount] = useState(null);
  const [showResetModal, setShowResetModal] = useState(false);

  const isHeadOrAdmin =
    currentUser.role === 'Admin' ||
    currentUser.role === 'Head Kitchen' ||
    Boolean(currentUser.canManageAccounts);

  const toggleMenuSelection = (menuId, currentList, setter) => {
    if (currentList.includes(menuId)) {
      if (currentList.length === 1) {
        showNotice('Minimal 1 Menu', 'Setiap user minimal harus memiliki akses ke 1 halaman.');
        return;
      }
      setter(currentList.filter((id) => id !== menuId));
    } else {
      setter([...currentList, menuId]);
    }
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || password.length < 6) {
      showNotice(
        'Data Akun Belum Lengkap',
        'Pastikan nama, email valid, dan password minimal 6 karakter.'
      );
      return;
    }

    setSaving(true);
    try {
      await onCreateAccount({
        email: email.trim(),
        password,
        name: name.trim(),
        role: role.trim() || 'Junior Kitchen',
        allowedMenus,
        canApproveAudit,
      });

      setName('');
      setEmail('');
      setPassword('');
      setRole('Junior Kitchen');
      setAllowedMenus(['dashboard', 'grafik', 'stok', 'masuk', 'pemakaian', 'riwayat']);
      setCanApproveAudit(false);
    } catch (err) {
      showNotice('Gagal Membuat Akun', err.message || 'Periksa pengaturan Supabase Auth.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 text-xs">
      <div className="bg-gradient-to-r from-[#231914] to-[#1C1512] text-[#FAF5ED] rounded-2xl p-5 border border-[#382A22] flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[#D9A760] font-extrabold text-[11px] uppercase tracking-wider">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Kontrol Akses Supabase Auth • Khusus Admin & Head Kitchen</span>
          </div>
          <h3 className="text-sm font-extrabold text-white">
            Kelola Akun Staf & Pembagian Hak Akses Menu
          </h3>
          <p className="text-[11px] text-[#CBBBA8]">
            Daftarkan akun email & password staf baru ke Supabase Authentication, ubah password akun, atur menu yang boleh diakses, serta hak konfirmasi evaluasi & stock opname.
          </p>
        </div>
        <span className="px-3.5 py-2 rounded-xl bg-[#2E221B] border border-[#4A382D] text-[#D9A760] font-extrabold self-start sm:self-auto">
          Total {accounts.length} Akun Terdaftar
        </span>
      </div>

      <form
        onSubmit={handleCreateSubmit}
        className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-4"
      >
        <div className="border-b border-[#F1E8DC] pb-3">
          <h3 className="text-sm font-extrabold text-[#1C1512]">Buat Akun User Baru</h3>
          <p className="text-[11px] text-[#6E5D4F]">
            Akun baru akan langsung terdaftar di Supabase Auth & tabel <code>profiles</code>.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block font-bold text-slate-600 mb-1">Nama User / Staf</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Rico"
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-600 mb-1">Email Login</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="rico@anakpanahkopi.co.id"
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-600 mb-1">Password (Min. 6 Karakter)</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimal 6 karakter"
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-600 mb-1">Jabatan / Role</label>
            <select
              value={role}
              onChange={(e) => {
                const nextRole = e.target.value;
                setRole(nextRole);
                if (nextRole === 'Admin' || nextRole === 'Head Kitchen') {
                  setAllowedMenus(ALL_MENU_PERMISSIONS.map((m) => m.id));
                  setCanApproveAudit(true);
                }
              }}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
            >
              <option value="Admin">Admin</option>
              <option value="Head Kitchen">Head Kitchen</option>
              <option value="Kapten Kitchen">Kapten Kitchen</option>
              <option value="Senior Kitchen">Senior Kitchen</option>
              <option value="Junior Kitchen">Junior Kitchen</option>
              <option value="Cook Helper">Cook Helper</option>
            </select>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#FAF6F0] border border-[#E5D7C4] space-y-3">
          <p className="font-extrabold text-[#1C1512]">Pilih Menu yang Dapat Diakses User:</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            {ALL_MENU_PERMISSIONS.map((menu) => {
              const checked = allowedMenus.includes(menu.id);
              return (
                <label
                  key={menu.id}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl border cursor-pointer font-bold transition-colors ${
                    checked
                      ? 'bg-[#1C1512] text-[#FAF5ED] border-[#1C1512]'
                      : 'bg-white text-[#5C4B3E] border-[#DFD2C0] hover:bg-[#F3E9DB]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      toggleMenuSelection(menu.id, allowedMenus, setAllowedMenus)
                    }
                    className="w-3.5 h-3.5 rounded accent-[#C88A3B]"
                  />
                  <span className="truncate">{menu.label}</span>
                </label>
              );
            })}
          </div>

          <label className="inline-flex items-center gap-2 pt-1 font-bold text-[#4A3B31] cursor-pointer">
            <input
              type="checkbox"
              checked={canApproveAudit}
              onChange={(e) => setCanApproveAudit(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300"
            />
            <span>
              Izinkan user ini melakukan Konfirmasi Penyesuaian Stok (Evaluasi Mingguan), Edit History IN & OUT, Reversal Transaksi & Kunci Stock Opname
            </span>
          </label>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1C1512] hover:bg-[#2F231E] disabled:opacity-50 text-[#FAF5ED] font-extrabold shadow-2xs"
          >
            <Plus className="w-4 h-4 text-[#D9A760]" />
            <span>{saving ? 'Mendaftarkan Akun...' : 'Simpan & Buat Akun User'}</span>
          </button>
        </div>
      </form>

      <div className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-3">
        <h3 className="text-sm font-extrabold text-[#1C1512]">Daftar Akun Pengguna Aktif</h3>
        <div className="overflow-x-auto border border-[#E5D7C4] rounded-xl">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gradient-to-r from-[#F9F3EA] to-[#F3E9DB] border-b border-[#E5D7C4] text-[#4A3B31]">
                <th className="py-2.5 px-3 font-semibold">Nama & Email</th>
                <th className="py-2.5 px-3 font-semibold">Jabatan</th>
                <th className="py-2.5 px-3 font-semibold">Menu yang Diizinkan</th>
                <th className="py-2.5 px-3 font-semibold text-center">Izin Audit / SO</th>
                <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {accounts.map((acc) => {
                const isSelf = acc.id === currentUser.id;
                const userMenus = acc.allowedMenus || ALL_MENU_PERMISSIONS.map((m) => m.id);
                return (
                  <tr key={acc.id} className="hover:bg-[#FAF6F0]/60">
                    <td className="py-3 px-3">
                      <p className="font-extrabold text-[#1C1512]">
                        {acc.name}
                        {isSelf && (
                          <span className="ml-2 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                            Sedang Login
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-slate-500">{acc.email}</p>
                    </td>
                    <td className="py-3 px-3 font-semibold text-slate-700">{acc.role}</td>
                    <td className="py-3 px-3">
                      <div className="flex flex-wrap gap-1">
                        {ALL_MENU_PERMISSIONS.filter((m) => userMenus.includes(m.id)).map((m) => (
                          <span
                            key={m.id}
                            className="px-2 py-0.5 rounded-md bg-[#FAF5ED] border border-[#E5D7C4] text-[#5C4B3E] text-[10px] font-bold"
                          >
                            {m.label}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center">
                      {acc.canApproveAudit ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                          Penuh (Edit & Kunci)
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                          Lihat Saja
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingAccount(acc)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-amber-50 text-amber-800 font-bold"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Atur Akses / Password</span>
                        </button>
                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() => setDeletingAccount(acc)}
                            className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600"
                            title="Hapus Profil Akun"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {accounts.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    Belum ada profil user tambahan di tabel profiles.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editingAccount && (
        <EditAccountAccessModal
          account={editingAccount}
          onClose={() => setEditingAccount(null)}
          onSave={async (updated) => {
            await onUpdateAccount(updated);
            setEditingAccount(null);
          }}
        />
      )}

      {deletingAccount && (
        <ConfirmDialog
          title={`Hapus Profil "${deletingAccount.name}"?`}
          message={`Profil akses ${deletingAccount.name} (${deletingAccount.role}) akan dihapus dari daftar dapur. Lanjutkan?`}
          confirmText="Ya, Hapus Profil"
          danger
          onCancel={() => setDeletingAccount(null)}
          onConfirm={async () => {
            await onDeleteAccount(deletingAccount.id);
            setDeletingAccount(null);
          }}
        />
      )}

      {isHeadOrAdmin && (
        <div className="bg-rose-50/70 rounded-2xl border border-rose-200 p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-rose-700 font-extrabold text-[11px] uppercase tracking-wider">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Zona Berbahaya • Khusus Admin & Head Kitchen</span>
            </div>
            <h3 className="text-sm font-extrabold text-rose-950">
              Reset Data Masa Percobaan (Hapus Semua Transaksi / Stok)
            </h3>
            <p className="text-[11px] text-rose-800 leading-relaxed">
              Gunakan fitur ini jika masa percobaan selesai dan Anda ingin membersihkan seluruh riwayat barang masuk, pemakaian shift, evaluasi mingguan, serta arsip stock opname (akun user tetap aman).
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowResetModal(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold shadow-2xs shrink-0 transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reset Semua Data</span>
          </button>
        </div>
      )}

      {showResetModal && (
        <ResetDataModal
          onClose={() => setShowResetModal(false)}
          onConfirmReset={async (opts) => {
            await onResetTrialData(opts);
            setShowResetModal(false);
          }}
        />
      )}
    </div>
  );
}

function EditAccountAccessModal({ account, onClose, onSave }) {
  const [name, setName] = useState(account.name);
  const [role, setRole] = useState(account.role);
  const [newPassword, setNewPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [allowedMenus, setAllowedMenus] = useState(
    account.allowedMenus || ALL_MENU_PERMISSIONS.map((m) => m.id)
  );
  const [canApproveAudit, setCanApproveAudit] = useState(Boolean(account.canApproveAudit));
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const toggleMenu = (menuId) => {
    if (allowedMenus.includes(menuId)) {
      if (allowedMenus.length === 1) return;
      setAllowedMenus(allowedMenus.filter((id) => id !== menuId));
    } else {
      setAllowedMenus([...allowedMenus, menuId]);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrMsg('');
    if (!name.trim()) return;
    if (newPassword.trim() && newPassword.trim().length < 6) {
      setErrMsg('Password baru minimal harus 6 karakter.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        ...account,
        name: name.trim(),
        role: role.trim() || account.role,
        canApproveAudit,
        allowedMenus,
        newPassword: newPassword.trim(),
      });
    } catch (err) {
      setErrMsg(err.message || 'Gagal menyimpan perubahan akun.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-slate-200 space-y-4 text-xs"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              Atur Hak Akses & Password — {account.name}
            </h3>
            <p className="text-[11px] text-slate-500">{account.email}</p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-bold text-slate-600 mb-1">Nama User</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-bold"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Jabatan</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-bold"
            >
              <option value="Admin">Admin</option>
              <option value="Head Kitchen">Head Kitchen</option>
              <option value="Kapten Kitchen">Kapten Kitchen</option>
              <option value="Senior Kitchen">Senior Kitchen</option>
              <option value="Junior Kitchen">Junior Kitchen</option>
              <option value="Cook Helper">Cook Helper</option>
            </select>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1.5">
          <label className="block font-extrabold text-[#1C1512]">
            Ubah PIN / Password Baru (Opsional)
          </label>
          <div className="relative">
            <input
              type={showPwd ? 'text' : 'password'}
              value={newPassword}
              onChange={(e) => {
                setNewPassword(e.target.value);
                setErrMsg('');
              }}
              placeholder="Kosongkan jika tidak ingin mengganti password (min. 6 karakter)"
              className="w-full px-3 py-2 pr-16 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
            />
            <button
              type="button"
              onClick={() => setShowPwd((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-[#9A6B2F] hover:underline"
            >
              {showPwd ? 'Sembunyikan' : 'Lihat'}
            </button>
          </div>
          <p className="text-[10px] text-amber-900">
            *Jika diisi, password login akun <strong>{account.name}</strong> di Supabase Auth akan langsung diganti dengan password baru ini.
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-[#FAF6F0] border border-[#E5D7C4] space-y-2.5">
          <p className="font-extrabold text-[#1C1512]">Menu yang Bisa Diakses:</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {ALL_MENU_PERMISSIONS.map((menu) => {
              const checked = allowedMenus.includes(menu.id);
              return (
                <label
                  key={menu.id}
                  className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border cursor-pointer font-bold ${
                    checked
                      ? 'bg-[#1C1512] text-[#FAF5ED] border-[#1C1512]'
                      : 'bg-white text-[#5C4B3E] border-[#DFD2C0]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleMenu(menu.id)}
                    className="w-3.5 h-3.5 rounded"
                  />
                  <span>{menu.label}</span>
                </label>
              );
            })}
          </div>

          <label className="flex items-start gap-2 pt-1 font-bold text-[#4A3B31] cursor-pointer">
            <input
              type="checkbox"
              checked={canApproveAudit}
              onChange={(e) => setCanApproveAudit(e.target.checked)}
              className="w-4 h-4 mt-0.5 rounded border-slate-300"
            />
            <span>
              Izinkan Konfirmasi Penyesuaian Stok (Evaluasi Mingguan), Edit History IN & OUT, Reversal & Kunci Stock Opname
            </span>
          </label>
        </div>

        {errMsg && (
          <p className="text-rose-600 font-semibold bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
            {errMsg}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-[#1C1512] disabled:opacity-50 text-[#FAF5ED] font-extrabold"
          >
            {saving ? 'Menyimpan...' : 'Simpan Perubahan Akun'}
          </button>
        </div>
      </form>
    </div>
  );
}

function ResetDataModal({ onClose, onConfirmReset }) {
  const [deleteCatalogItems, setDeleteCatalogItems] = useState(false);
  const [confirmWord, setConfirmWord] = useState('');
  const [resetting, setResetting] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const isConfirmed = confirmWord.trim().toUpperCase() === 'RESET';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isConfirmed || resetting) return;
    setResetting(true);
    setErrMsg('');
    try {
      await onConfirmReset({ deleteCatalogItems });
    } catch (err) {
      setErrMsg(err.message || 'Gagal mereset data database.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/65 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-rose-200 space-y-4 text-xs"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                Konfirmasi Reset Data Percobaan
              </h3>
              <p className="text-[11px] text-rose-600 font-semibold">
                Tindakan ini permanen dan tidak dapat dibatalkan
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200 space-y-1.5 text-rose-950">
          <p className="font-bold">Riwayat yang selalu dihapus:</p>
          <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
            <li>Seluruh riwayat <strong>Barang Masuk</strong> & <strong>Pemakaian Shift</strong></li>
            <li>Seluruh data <strong>Batch Tracking (FEFO)</strong></li>
            <li>Seluruh riwayat <strong>Evaluasi Mingguan</strong> & arsip <strong>Stock Opname</strong></li>
          </ul>
          <p className="text-[11px] text-emerald-800 font-bold pt-1">
            *Akun login staf (Admin, Head Kitchen, dll.) TIDAK akan terhapus.
          </p>
        </div>

        <div className="space-y-2">
          <p className="font-extrabold text-slate-800">Pilih perlakuan untuk Daftar Stok Barang:</p>

          <label
            className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
              !deleteCatalogItems
                ? 'bg-[#FAF6F0] border-[#C88A3B] ring-1 ring-[#C88A3B]'
                : 'bg-white border-slate-200 hover:bg-slate-50'
            }`}
          >
            <input
              type="radio"
              name="resetCatalogMode"
              checked={!deleteCatalogItems}
              onChange={() => setDeleteCatalogItems(false)}
              className="w-4 h-4 mt-0.5 accent-[#1C1512]"
            />
            <div>
              <p className="font-extrabold text-[#1C1512]">
                Pertahankan Daftar Barang (Reset Saldo Stok ke 0)
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Nama & kode barang tetap ada di Daftar Stok, hanya jumlah stoknya yang kembali 0.
              </p>
            </div>
          </label>

          <label
            className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
              deleteCatalogItems
                ? 'bg-rose-50/70 border-rose-400 ring-1 ring-rose-400'
                : 'bg-white border-slate-200 hover:bg-slate-50'
            }`}
          >
            <input
              type="radio"
              name="resetCatalogMode"
              checked={deleteCatalogItems}
              onChange={() => setDeleteCatalogItems(true)}
              className="w-4 h-4 mt-0.5 accent-rose-600"
            />
            <div>
              <p className="font-extrabold text-rose-900">
                Hapus Sekalian Semua Daftar Stok (0 Item)
              </p>
              <p className="text-[11px] text-rose-700 mt-0.5">
                Kosongkan katalog barang sepenuhnya (cocok jika aplikasi akan dipakai untuk kitchen / outlet lain).
              </p>
            </div>
          </label>
        </div>

        <div>
          <label className="block font-bold text-slate-700 mb-1">
            Ketik <code className="text-rose-600">RESET</code> untuk mengonfirmasi:
          </label>
          <input
            type="text"
            required
            value={confirmWord}
            onChange={(e) => setConfirmWord(e.target.value)}
            placeholder="RESET"
            className="w-full px-3.5 py-2.5 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-extrabold uppercase focus:outline-none focus:ring-2 focus:ring-rose-500"
          />
        </div>

        {errMsg && (
          <p className="text-rose-600 font-semibold bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
            {errMsg}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={!isConfirmed || resetting}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white font-extrabold"
          >
            {resetting ? 'Mereset Database...' : 'Ya, Reset Semua Data'}
          </button>
        </div>
      </form>
    </div>
  );
}

// ============================================================================
// 6. HALAMAN DASHBOARD INTERAKTIF & HALAMAN GRAFIK PEMAKAIAN TERPISAH
// ============================================================================

function DashboardPage({ items, batches, transactions, onNavigate }) {
  const [selectedCard, setSelectedCard] = useState('menipis');
  const todayIso = getTodayIso();
  const endOfMonthIso = getEndOfMonthIso();
  const nearExpiryThreshold = getOffsetDateIso(3);

  const lowStockItems = items.filter(
    (it) => Number(it.stock) > 0 && Number(it.stock) <= Number(it.minStock)
  );
  const outStockItems = items.filter((it) => Number(it.stock) <= 0);
  const todayUsageTrx = transactions.filter(
    (t) => t.type === 'PEMAKAIAN' && t.date === todayIso
  );
  const expiringBatches = batches.filter(
    (b) =>
      Number(b.remainingQty) > 0 &&
      b.expiryDate &&
      b.expiryDate <= nearExpiryThreshold
  );

  const cards = [
    {
      id: 'total',
      title: 'Total Barang',
      count: items.length,
      unit: 'item',
      sub: 'Bahan aktif di database',
      accent: 'border-t-4 border-t-[#1C1512]',
      countColor: 'text-[#1C1512]',
    },
    {
      id: 'menipis',
      title: 'Stok Menipis',
      count: lowStockItems.length,
      unit: 'item',
      sub: 'Di bawah batas minimum',
      accent: 'border-t-4 border-t-amber-500',
      countColor: 'text-amber-600',
    },
    {
      id: 'habis',
      title: 'Stok Habis',
      count: outStockItems.length,
      unit: 'item',
      sub: 'Segera pesan ulang',
      accent: 'border-t-4 border-t-rose-500',
      countColor: 'text-rose-600',
    },
    {
      id: 'catatan',
      title: 'Pemakaian Hari Ini',
      count: todayUsageTrx.length,
      unit: 'catatan',
      sub: `${expiringBatches.length} batch mendekati expired`,
      accent: 'border-t-4 border-t-emerald-600',
      countColor: 'text-emerald-700',
    },
  ];

  const displayedItems =
    selectedCard === 'total'
      ? items
      : selectedCard === 'habis'
      ? outStockItems
      : lowStockItems;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((card) => {
          const isSelected = selectedCard === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setSelectedCard(card.id)}
              className={`text-left bg-white rounded-2xl p-5 border transition-all shadow-2xs ${
                card.accent
              } ${
                isSelected
                  ? 'border-[#C88A3B] ring-2 ring-[#C88A3B]/25 bg-[#FFFDF9]'
                  : 'border-[#E5D7C4] hover:border-[#C88A3B]/60'
              }`}
            >
              <p className="text-xs font-bold text-[#6E5D4F]">{card.title}</p>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span className={`text-2xl sm:text-3xl font-black ${card.countColor}`}>
                  {card.count}
                </span>
                <span className="text-xs font-semibold text-slate-400">{card.unit}</span>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">{card.sub}</p>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between border-b border-[#F1E8DC] pb-3">
            <h3 className="text-sm font-extrabold text-[#1C1512]">
              {selectedCard === 'total' && 'A. Daftar Seluruh Stok Dapur'}
              {selectedCard === 'menipis' && 'A. Daftar Stok Menipis (Di Bawah Minimum)'}
              {selectedCard === 'habis' && 'A. Daftar Stok Habis (0 Stok)'}
              {selectedCard === 'catatan' && 'A. Catatan Pemakaian Shift Hari Ini'}
            </h3>
            <button
              type="button"
              onClick={() => onNavigate(selectedCard === 'catatan' ? 'pemakaian' : 'stok')}
              className="text-xs font-bold text-[#9A6B2F] hover:underline"
            >
              {selectedCard === 'catatan' ? 'Buka Pemakaian Shift →' : 'Kelola Daftar Stok →'}
            </button>
          </div>

          {selectedCard === 'catatan' ? (
            <div className="space-y-3 text-xs">
              <div className="p-3.5 rounded-xl bg-[#FAF5ED] border border-[#E5D7C4] text-[#4A3B31] space-y-1">
                <p className="font-extrabold text-[#1C1512] flex items-center gap-1.5">
                  <Info className="w-4 h-4 text-[#C88A3B]" />
                  <span>Cara Menggunakan Catatan Pemakaian Shift:</span>
                </p>
                <p className="leading-relaxed">
                  1. Buka menu <strong>Pemakaian Shift</strong> setiap selesai Shift Pagi, Sore, atau Malam.
                  <br />
                  2. Isi angka pemakaian barang dan tulis keterangan singkat di kolom <strong>Catatan Shift</strong> agar kepala dapur mudah melacak penggunaan bahan.
                </p>
              </div>

              {todayUsageTrx.length === 0 ? (
                <p className="py-6 text-center text-slate-400">
                  Belum ada catatan pemakaian shift untuk hari ini.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {todayUsageTrx.map((trx) => (
                    <div key={trx.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-bold text-[#1C1512]">
                          {trx.itemName}{' '}
                          <span className="text-[11px] font-normal text-slate-500">
                            • Shift {trx.shift || '-'} ({trx.staff})
                          </span>
                        </p>
                        <p className="text-[11px] text-[#6E5D4F]">
                          Catatan: <strong>{trx.note || '-'}</strong>
                        </p>
                      </div>
                      <span className="font-extrabold text-rose-600">
                        -{trx.qty} {trx.unit}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 text-xs max-h-96 overflow-y-auto">
              {displayedItems.length === 0 ? (
                <p className="py-8 text-center text-slate-400">
                  Tidak ada barang pada kategori ini. Semua kondisi stok aman.
                </p>
              ) : (
                displayedItems.map((it) => {
                  const st = getStockStatus(it);
                  return (
                    <div key={it.id} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-bold text-[#1C1512]">{it.name}</p>
                        <p className="text-[11px] text-slate-500">
                          Kode: {it.itemCode} • Minimum: {it.minStock} {it.unit} • Kategori:{' '}
                          {it.category}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span className="font-extrabold text-[#1C1512]">
                          {it.stock} {it.unit}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${st.badgeClass}`}
                        >
                          {st.label}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-4">
          <h3 className="text-sm font-extrabold text-[#1C1512] flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#C88A3B]" />
            <span>C. Jadwal & Peringatan Batch</span>
          </h3>

          <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800">
              BARANG MASUK MINGGUAN
            </p>
            <p className="text-sm font-extrabold text-[#1C1512]">Setiap Hari Rabu</p>
            <p className="text-[11px] text-slate-600">
              Penerimaan barang dari Kapital Logistik Salatiga.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-[#FAF5ED] border border-[#E5D7C4] space-y-1">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#9A6B2F]">
              STOCK OPNAME BULANAN
            </p>
            <p className="text-sm font-extrabold text-[#1C1512]">
              Akhir Bulan ({formatDateID(endOfMonthIso)})
            </p>
            <p className="text-[11px] text-slate-600">
              Hitung fisik seluruh bahan Basah & Kering di dapur.
            </p>
          </div>

          {expiringBatches.length > 0 && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-1.5 text-xs">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-rose-800">
                BATCH MENDEKATI EXPIRED ({expiringBatches.length})
              </p>
              <div className="space-y-1 max-h-28 overflow-y-auto">
                {expiringBatches.slice(0, 4).map((b) => (
                  <p key={b.id} className="text-[11px] text-rose-900 font-semibold">
                    • {b.itemName} ({b.batchCode}) — Exp: {formatDateID(b.expiryDate)}
                  </p>
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => onNavigate('evaluasi')}
            className="w-full py-2.5 px-4 rounded-xl bg-[#1C1512] hover:bg-[#2F231E] text-[#FAF5ED] text-xs font-extrabold transition-colors"
          >
            Buka Evaluasi Mingguan
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-3 text-xs">
        <h3 className="text-sm font-extrabold text-[#1C1512]">B. Aktivitas Terakhir</h3>
        <div className="overflow-x-auto overflow-y-auto max-h-[360px] border border-[#E5D7C4] rounded-xl relative">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-[#FAF5ED] border-b border-[#E5D7C4] text-[#5C4B3E]">
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Tanggal</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Jenis</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Nama Barang</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Jumlah</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Petugas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transactions.slice(0, 8).map((trx) => (
                <tr key={trx.id}>
                  <td className="py-2.5 px-3 text-slate-600">{formatDateID(trx.date)}</td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        trx.type === 'MASUK'
                          ? 'bg-emerald-50 text-emerald-700'
                          : trx.type === 'PEMAKAIAN'
                          ? 'bg-rose-50 text-rose-700'
                          : trx.type === 'REVERSAL'
                          ? 'bg-slate-100 text-slate-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {trx.type === 'MASUK'
                        ? 'Barang Masuk'
                        : trx.type === 'PEMAKAIAN'
                        ? `Pemakaian (${trx.shift || '-'})`
                        : trx.type === 'REVERSAL'
                        ? 'Reversal'
                        : 'Penyesuaian'}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 font-bold text-[#1C1512]">{trx.itemName}</td>
                  <td className="py-2.5 px-3 font-extrabold">
                    {trx.signedQty > 0
                      ? `+${trx.signedQty} ${trx.unit}`
                      : `${trx.signedQty} ${trx.unit}`}
                  </td>
                  <td className="py-2.5 px-3 text-slate-500">{trx.staff}</td>
                </tr>
              ))}
              {transactions.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    Belum ada riwayat transaksi di database.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function GrafikPemakaianPage({ items, transactions, showNotice }) {
  const [periodMode, setPeriodMode] = useState('today');
  const [customStart, setCustomStart] = useState(() => getOffsetDateIso(-7));
  const [customEnd, setCustomEnd] = useState(() => getTodayIso());
  const [categoryFilter, setCategoryFilter] = useState('Semua');

  const activeRange =
    periodMode === 'custom'
      ? {
          startIso: customStart <= customEnd ? customStart : customEnd,
          endIso: customStart <= customEnd ? customEnd : customStart,
          label: `Periode Pilihan (${formatDateID(customStart)} – ${formatDateID(customEnd)})`,
        }
      : getPeriodRange(periodMode);

  const startParts = parseIsoParts(activeRange.startIso);
  const endParts = parseIsoParts(activeRange.endIso);
  const totalDaysInRange =
    startParts && endParts
      ? Math.max(
          1,
          Math.round(
            (Date.UTC(endParts.y, endParts.m - 1, endParts.d) -
              Date.UTC(startParts.y, startParts.m - 1, startParts.d)) /
              86400000
          ) + 1
        )
      : 1;

  const filteredTrx = transactions.filter(
    (t) =>
      t.type === 'PEMAKAIAN' &&
      !t.isReversed &&
      t.date >= activeRange.startIso &&
      t.date <= activeRange.endIso
  );

  const usageRanking = items
    .filter((it) => categoryFilter === 'Semua' || it.category === categoryFilter)
    .map((it) => {
      const itemTrx = filteredTrx.filter((t) => t.itemId === it.id);
      const totalOut = itemTrx.reduce((sum, t) => sum + Number(t.qty || 0), 0);
      const avgDaily = totalOut / totalDaysInRange;
      const avgWeekly = avgDaily * 7;
      const avgMonthly = avgDaily * 30;
      return {
        id: it.id,
        itemCode: it.itemCode,
        name: it.name,
        unit: it.unit,
        category: it.category,
        totalOut: Number(totalOut.toFixed(2)),
        avgDaily: Number(avgDaily.toFixed(2)),
        avgWeekly: Number(avgWeekly.toFixed(2)),
        avgMonthly: Number(avgMonthly.toFixed(2)),
        trxCount: itemTrx.length,
      };
    })
    .filter((r) => r.totalOut > 0)
    .sort((a, b) => b.totalOut - a.totalOut);

  const maxOutValue = usageRanking.length > 0 ? usageRanking[0].totalOut : 1;
  const totalFreq = usageRanking.reduce((s, r) => s + r.trxCount, 0);
  const totalAvgWeekly = Number(
    usageRanking.reduce((s, r) => s + r.avgWeekly, 0).toFixed(2)
  );
  const totalAvgMonthly = Number(
    usageRanking.reduce((s, r) => s + r.avgMonthly, 0).toFixed(2)
  );

  const periodTabs = [
    { id: 'today', label: 'Hari Ini' },
    { id: 'yesterday', label: 'Kemarin' },
    { id: 'this_week', label: 'Minggu Ini' },
    { id: 'last_week', label: 'Minggu Lalu' },
    { id: 'this_month', label: 'Bulan Ini' },
    { id: 'last_month', label: 'Bulan Lalu' },
    { id: 'custom', label: 'Pilih Tanggal Lalu' },
  ];

  return (
    <div className="space-y-6 text-xs">
      <div className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 border-b border-[#F1E8DC] pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#FAF5ED] border border-[#E5D7C4] flex items-center justify-center text-[#C88A3B] shrink-0">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-[#1C1512]">
                Urutan Barang Paling Banyak Keluar — {activeRange.label}
              </h3>
              <p className="text-[11px] text-[#6E5D4F]">
                Rentang data: <strong>{formatDateID(activeRange.startIso)}</strong> s/d{' '}
                <strong>{formatDateID(activeRange.endIso)}</strong> ({totalDaysInRange} hari)
              </p>
            </div>
          </div>

          {usageRanking.length > 0 && (
            <div className="inline-flex items-center gap-2 self-start xl:self-auto">
              <button
                type="button"
                onClick={() => {
                  downloadUsageChartImage({
                    usageRanking,
                    periodLabel: activeRange.label,
                    cutoffIso: activeRange.startIso,
                    todayIso: activeRange.endIso,
                  });
                  if (showNotice) {
                    showNotice(
                      'Gambar Grafik Diunduh',
                      `Grafik ${activeRange.label} berhasil disimpan sebagai gambar PNG.`
                    );
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D8CBB8] bg-[#FAF5ED] hover:bg-[#F3E9DB] text-[#1C1512] font-bold transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-[#C88A3B]" />
                <span>Unduh Gambar (PNG)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  downloadUsageChartExcel({
                    usageRanking,
                    periodLabel: activeRange.label,
                    cutoffIso: activeRange.startIso,
                    todayIso: activeRange.endIso,
                    totalDaysInRange,
                  });
                  if (showNotice) {
                    showNotice(
                      'Excel Grafik Diunduh',
                      `Rekap pemakaian ${activeRange.label} berhasil diunduh ke Excel.`
                    );
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-2xs transition-colors"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Unduh Excel</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-[#FAF5ED] border border-[#E5D7C4]">
            {periodTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPeriodMode(tab.id)}
                className={`px-3 py-1.5 rounded-lg font-bold transition-all ${
                  periodMode === tab.id
                    ? 'bg-[#1C1512] text-[#FAF5ED] shadow-2xs'
                    : 'text-[#6E5D4F] hover:text-[#1C1512]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {['Semua', 'Basah', 'Kering'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-xl font-bold border transition-colors ${
                  categoryFilter === cat
                    ? 'bg-[#C88A3B] text-[#1C1512] border-[#C88A3B]'
                    : 'bg-white text-[#5C4B3E] border-[#DFD2C0] hover:bg-[#FAF5ED]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {periodMode === 'custom' && (
          <div className="p-3.5 rounded-xl bg-[#FAF5ED] border border-[#E5D7C4] flex flex-wrap items-center gap-3">
            <span className="font-bold text-[#4A3B31]">Cek Riwayat Tanggal:</span>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-3 py-1.5 bg-white text-slate-900 border border-[#DFD2C0] rounded-lg font-bold"
              />
              <span className="text-slate-500 font-semibold">s/d</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-3 py-1.5 bg-white text-slate-900 border border-[#DFD2C0] rounded-lg font-bold"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="p-3.5 rounded-xl bg-[#FAF6F0] border border-[#E5D7C4]">
            <p className="text-[11px] font-bold text-[#6E5D4F]">Paling Banyak Keluar (#1)</p>
            <p className="text-sm font-extrabold text-[#1C1512] mt-1 truncate">
              {usageRanking[0]
                ? `${usageRanking[0].name} (${usageRanking[0].totalOut} ${usageRanking[0].unit})`
                : '-'}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-[#FAF6F0] border border-[#E5D7C4]">
            <p className="text-[11px] font-bold text-[#6E5D4F]">Jenis Barang Terpakai</p>
            <p className="text-sm font-extrabold text-[#1C1512] mt-1">
              {usageRanking.length} item
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-[#FAF6F0] border border-[#E5D7C4]">
            <p className="text-[11px] font-bold text-[#6E5D4F]">Total Input Pemakaian Shift</p>
            <p className="text-sm font-extrabold text-[#1C1512] mt-1">{totalFreq} kali catatan</p>
          </div>
          <div className="p-3.5 rounded-xl bg-sky-50/70 border border-sky-200">
            <p className="text-[11px] font-bold text-sky-800">Rata-rata / Minggu</p>
            <p className="text-sm font-extrabold text-sky-950 mt-1">
              {usageRanking.length > 0 ? `${totalAvgWeekly} unit/mgg` : '-'}
            </p>
            <p className="text-[10px] text-sky-700 mt-0.5 truncate">
              {usageRanking[0]
                ? `#1: ${usageRanking[0].avgWeekly} ${usageRanking[0].unit}/mgg`
                : `Basis ${totalDaysInRange} hari`}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-violet-50/70 border border-violet-200">
            <p className="text-[11px] font-bold text-violet-800">Rata-rata / Bulan</p>
            <p className="text-sm font-extrabold text-violet-950 mt-1">
              {usageRanking.length > 0 ? `${totalAvgMonthly} unit/bln` : '-'}
            </p>
            <p className="text-[10px] text-violet-700 mt-0.5 truncate">
              {usageRanking[0]
                ? `#1: ${usageRanking[0].avgMonthly} ${usageRanking[0].unit}/bln`
                : 'Estimasi 30 hari'}
            </p>
          </div>
        </div>

        {usageRanking.length === 0 ? (
          <div className="py-12 text-center text-slate-400 border border-dashed border-[#E5D7C4] rounded-2xl">
            Belum ada catatan pemakaian barang pada periode <strong>{activeRange.label}</strong> (
            {formatDateID(activeRange.startIso)} – {formatDateID(activeRange.endIso)}).
          </div>
        ) : (
          <div className="space-y-3.5 pt-2">
            {usageRanking.map((row, idx) => {
              const pct = Math.max(6, Math.round((row.totalOut / maxOutValue) * 100));
              const isTop = idx === 0;
              return (
                <div key={row.id} className="space-y-1.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-lg flex items-center justify-center text-[11px] font-extrabold shrink-0 ${
                          isTop
                            ? 'bg-[#C88A3B] text-[#1C1512]'
                            : 'bg-[#FAF5ED] text-[#5C4B3E] border border-[#E5D7C4]'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span className="font-bold text-[#1C1512] truncate">{row.name}</span>
                      <span className="text-[10px] font-mono text-slate-400 hidden sm:inline">
                        {row.itemCode}
                      </span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded font-bold shrink-0 ${
                          row.category === 'Basah'
                            ? 'bg-sky-50 text-sky-700'
                            : 'bg-orange-50 text-orange-700'
                        }`}
                      >
                        {row.category}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center sm:justify-end gap-1.5 shrink-0">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-sky-800 text-[10px] font-bold">
                        Avg/Mgg: {row.avgWeekly} {row.unit}
                      </span>
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-violet-50 border border-violet-200 text-violet-800 text-[10px] font-bold">
                        Avg/Bln: {row.avgMonthly} {row.unit}
                      </span>
                      <div className="font-extrabold text-[#1C1512] sm:ml-1">
                        {row.totalOut}{' '}
                        <span className="font-semibold text-slate-500">{row.unit}</span>
                        <span className="ml-1.5 text-[10px] font-normal text-slate-400">
                          ({row.trxCount}x keluar)
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="w-full h-3.5 bg-[#F4ECE1] rounded-full overflow-hidden">
                    <div
                      style={{ width: `${pct}%` }}
                      className={`h-full rounded-full transition-all duration-300 ${
                        isTop
                          ? 'bg-gradient-to-r from-[#C88A3B] to-[#A86D24]'
                          : 'bg-[#2E231E]'
                      }`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 7. HALAMAN DAFTAR STOK
// ============================================================================

function DaftarStokPage({
  items,
  batches,
  transactions,
  canEditDirectStock = false,
  onAddItem,
  onBulkAddItems,
  onSeedApkCatalog,
  onUpdateItem,
  onDeleteItem,
  onBulkDeleteItems,
  showNotice,
}) {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('Semua');
  const [selectedIds, setSelectedIds] = useState([]);

  const [showAddModal, setShowAddModal] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [detailItem, setDetailItem] = useState(null);
  const [deletingItem, setDeletingItem] = useState(null);
  const [showBulkDeleteConfirm, setShowBulkDeleteConfirm] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const [cropRawImage, setCropRawImage] = useState(null);
  const [isScanningPhoto, setIsScanningPhoto] = useState(false);
  const [scannedCatalogItems, setScannedCatalogItems] = useState(null);

  const filteredItems = items.filter((it) => {
    const matchSearch =
      it.name.toLowerCase().includes(search.toLowerCase()) ||
      (it.itemCode || '').toLowerCase().includes(search.toLowerCase());
    const matchCat = catFilter === 'Semua' || it.category === catFilter;
    return matchSearch && matchCat;
  });

  const allVisibleSelected =
    filteredItems.length > 0 && filteredItems.every((it) => selectedIds.includes(it.id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredItems.map((it) => it.id));
    }
  };

  const toggleSelectOne = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSelectCatalogPhoto = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    setCropRawImage(objectUrl);
    e.target.value = '';
  };

  const handleProcessCatalogPhoto = async (croppedDataUrl) => {
    setCropRawImage(null);
    setIsScanningPhoto(true);
    try {
      const prompt = `Baca daftar barang dari foto tabel ini (Surat Jalan / Daftar Stok Dapur).
Kembalikan JSON dengan format:
{ "items": [ { "itemCode": "kode barang jika ada", "name": "nama barang", "stock": 0, "unit": "pcs/kg/pack/dll", "category": "Basah atau Kering" } ] }
Aturan kategori:
- Bahan segar, daging, ayam, keju, susu, saus cair, frozen food masuk "Basah".
- Bahan kering, tepung, kentang beku/kering, kopi bubuk, sirup botol, kemasan masuk "Kering".`;

      const res = await scanImageWithGemini(croppedDataUrl, prompt);
      const parsed = Array.isArray(res?.items) ? res.items : [];
      if (parsed.length === 0) {
        showNotice('Tidak Terbaca', 'Tidak ditemukan daftar barang pada foto yang dipilih.');
      } else {
        setScannedCatalogItems(
          parsed.map((p, i) => ({
            itemCode: p.itemCode || `KTC-00${i + 1}`,
            name: p.name || 'Barang Baru',
            stock: Number(p.stock || 0),
            unit: p.unit || 'pcs',
            minStock: 10,
            category: p.category === 'Kering' ? 'Kering' : 'Basah',
          }))
        );
      }
    } catch (err) {
      showNotice('Gagal Membaca Foto', err.message || 'Pastikan foto jelas dan terang.');
    } finally {
      setIsScanningPhoto(false);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {items.length === 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Database className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-extrabold text-amber-950">
                Database Daftar Stok Masih Kosong
              </p>
              <p className="text-[11px] text-amber-800 mt-0.5">
                Anda dapat mengisi otomatis katalog dasar APK Salatiga (Ayam Geprek, Beef Dabu-Dabu, Chicken Katsu, dll.) ke tabel <code>inventory_items</code> dengan satu klik.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={async () => {
              setSeeding(true);
              try {
                await onSeedApkCatalog();
              } finally {
                setSeeding(false);
              }
            }}
            className="px-4 py-2 rounded-xl bg-[#1C1512] hover:bg-[#2F231E] text-[#FAF5ED] font-extrabold shrink-0"
          >
            {seeding ? 'Mengisi Katalog...' : 'Isi Katalog Dasar APK Salatiga'}
          </button>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-[#E5D7C4] p-4 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-[#9E8870] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kode atau nama barang..."
              className="w-full pl-9 pr-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
            />
          </div>

          <div className="flex gap-1.5">
            {['Semua', ...CATEGORIES].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCatFilter(cat)}
                className={`px-3 py-2 rounded-xl font-bold border transition-colors ${
                  catFilter === cat
                    ? 'bg-[#1C1512] text-[#FAF5ED] border-[#1C1512]'
                    : 'bg-[#FAF5ED] text-[#5C4B3E] border-[#E5D7C4] hover:bg-[#F3E9DB]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => setShowBulkDeleteConfirm(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-2xs"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Hapus Terpilih ({selectedIds.length})</span>
            </button>
          )}

          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FAF5ED] hover:bg-[#F3E9DB] text-[#1C1512] border border-[#D8CBB8] font-bold cursor-pointer">
            <Camera className="w-4 h-4 text-[#C88A3B]" />
            <span>{isScanningPhoto ? 'Membaca Foto...' : 'Upload Foto Otomatis'}</span>
            <input
              type="file"
              accept="image/*"
              onChange={handleSelectCatalogPhoto}
              disabled={isScanningPhoto}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1C1512] hover:bg-[#2F231E] text-[#FAF5ED] font-extrabold shadow-2xs"
          >
            <Plus className="w-4 h-4 text-[#D9A760]" />
            <span>Tambah Barang</span>
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#E5D7C4] overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gradient-to-r from-[#F9F3EA] to-[#F3E9DB] border-b border-[#E5D7C4] text-[#4A3B31]">
                <th className="py-3 px-3 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAll}
                    className="w-4 h-4 rounded border-slate-300"
                  />
                </th>
                <th className="py-3 px-3 font-semibold">Kode Barang</th>
                <th className="py-3 px-3 font-semibold">Nama Barang</th>
                <th className="py-3 px-3 font-semibold">Kategori</th>
                <th className="py-3 px-3 font-semibold text-right">Stok Saat Ini</th>
                <th className="py-3 px-3 font-semibold">Satuan</th>
                <th className="py-3 px-3 font-semibold text-right">Minimum Stok</th>
                <th className="py-3 px-3 font-semibold text-center">Status</th>
                <th className="py-3 px-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredItems.map((it) => {
                const st = getStockStatus(it);
                const checked = selectedIds.includes(it.id);
                return (
                  <tr
                    key={it.id}
                    className={checked ? 'bg-amber-50/50' : 'hover:bg-[#FAF6F0]/60'}
                  >
                    <td className="py-3 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelectOne(it.id)}
                        className="w-4 h-4 rounded border-slate-300"
                      />
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-slate-500">
                      {it.itemCode}
                    </td>
                    <td className="py-3 px-3 font-bold text-[#1C1512]">{it.name}</td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                          it.category === 'Basah'
                            ? 'bg-sky-50 text-sky-700'
                            : 'bg-orange-50 text-orange-700'
                        }`}
                      >
                        {it.category}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-extrabold text-[#1C1512]">
                      {it.stock}
                    </td>
                    <td className="py-3 px-3 text-slate-600 font-semibold">{it.unit}</td>
                    <td className="py-3 px-3 text-right text-slate-500">{it.minStock}</td>
                    <td className="py-3 px-3 text-center">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${st.badgeClass}`}
                      >
                        {st.label}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setDetailItem(it)}
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600"
                          title="Detail Batch & Riwayat"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingItem(it)}
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-amber-50 text-amber-700"
                          title={
                            canEditDirectStock
                              ? 'Ubah Barang & Stok Sistem (Admin / Head Kitchen)'
                              : 'Ubah Barang'
                          }
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingItem(it)}
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600"
                          title="Hapus Barang"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredItems.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    Tidak ada barang yang ditemukan.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showAddModal && (
        <ItemFormModal
          title="Tambah Barang Baru"
          items={items}
          onClose={() => setShowAddModal(false)}
          onSave={async (data) => {
            await onAddItem(data);
            setShowAddModal(false);
          }}
        />
      )}

      {editingItem && (
        <ItemFormModal
          title={`Ubah Barang — ${editingItem.name}`}
          initialData={editingItem}
          items={items}
          isEdit
          canEditDirectStock={canEditDirectStock}
          onClose={() => setEditingItem(null)}
          onSave={async (data) => {
            await onUpdateItem({ ...editingItem, ...data });
            setEditingItem(null);
          }}
        />
      )}

      {detailItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="font-mono text-[10px] text-slate-400">
                  {detailItem.itemCode}
                </span>
                <h3 className="font-extrabold text-slate-900 text-sm">{detailItem.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <p className="font-bold text-slate-700">Batch Aktif (batch_balances):</p>
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3">Batch / DO</th>
                      <th className="py-2 px-3">Expired</th>
                      <th className="py-2 px-3 text-right">Sisa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {batches
                      .filter((b) => b.itemId === detailItem.id)
                      .map((b) => (
                        <tr key={b.id}>
                          <td className="py-2 px-3 font-mono">{b.batchCode}</td>
                          <td className="py-2 px-3">{formatDateID(b.expiryDate)}</td>
                          <td className="py-2 px-3 text-right font-bold">
                            {b.remainingQty} {b.unit}
                          </td>
                        </tr>
                      ))}
                    {batches.filter((b) => b.itemId === detailItem.id).length === 0 && (
                      <tr>
                        <td colSpan={3} className="py-4 text-center text-slate-400">
                          Belum ada data batch untuk barang ini.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-2">
              <p className="font-bold text-slate-700">Riwayat Transaksi Terakhir:</p>
              <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                {transactions
                  .filter((t) => t.itemId === detailItem.id)
                  .map((t) => (
                    <div key={t.id} className="px-3 py-2 flex justify-between">
                      <span>
                        {formatDateID(t.date)} • {t.type}
                      </span>
                      <span className="font-bold">
                        {t.signedQty > 0 ? `+${t.signedQty}` : t.signedQty} {t.unit}
                      </span>
                    </div>
                  ))}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white font-semibold"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {deletingItem && (
        <ConfirmDialog
          title={`Hapus "${deletingItem.name}"?`}
          message="Barang ini akan dinonaktifkan dari Daftar Stok aktif (riwayat transaksi historis tetap terjaga di database). Lanjutkan?"
          confirmText="Ya, Hapus"
          danger
          onCancel={() => setDeletingItem(null)}
          onConfirm={async () => {
            await onDeleteItem(deletingItem.id);
            setSelectedIds((prev) => prev.filter((id) => id !== deletingItem.id));
            setDeletingItem(null);
          }}
        />
      )}

      {showBulkDeleteConfirm && (
        <ConfirmDialog
          title={`Hapus ${selectedIds.length} Barang Terpilih?`}
          message="Seluruh barang yang dicentang akan dinonaktifkan dari Daftar Stok aktif. Lanjutkan?"
          confirmText={`Ya, Hapus ${selectedIds.length} Barang`}
          danger
          onCancel={() => setShowBulkDeleteConfirm(false)}
          onConfirm={async () => {
            await onBulkDeleteItems(selectedIds);
            setSelectedIds([]);
            setShowBulkDeleteConfirm(false);
          }}
        />
      )}

      {cropRawImage && (
        <ImageCropModal
          imageSrc={cropRawImage}
          onCancel={() => {
            if (cropRawImage.startsWith('blob:')) URL.revokeObjectURL(cropRawImage);
            setCropRawImage(null);
          }}
          onConfirmCrop={(croppedDataUrl) => {
            if (cropRawImage.startsWith('blob:')) URL.revokeObjectURL(cropRawImage);
            handleProcessCatalogPhoto(croppedDataUrl);
          }}
        />
      )}

      {scannedCatalogItems && (
        <ScannedCatalogReviewModal
          scannedItems={scannedCatalogItems}
          onCancel={() => setScannedCatalogItems(null)}
          onConfirm={async (finalList) => {
            await onBulkAddItems(finalList);
            setScannedCatalogItems(null);
          }}
        />
      )}
    </div>
  );
}

function ItemFormModal({
  title,
  initialData,
  items = [],
  isEdit = false,
  canEditDirectStock = false,
  onClose,
  onSave,
}) {
  const [itemCode, setItemCode] = useState(initialData?.itemCode || 'PF-KTC-001');
  const [name, setName] = useState(initialData?.name || '');
  const [category, setCategory] = useState(initialData?.category || 'Basah');
  const [stock, setStock] = useState(initialData?.stock ?? 0);
  const [unit, setUnit] = useState(initialData?.unit || 'pcs');
  const [minStock, setMinStock] = useState(initialData?.minStock ?? 10);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const isStockLocked = isEdit && !canEditDirectStock;

  const cleanCode = String(itemCode || '').trim().toUpperCase();
  const duplicateItem = cleanCode
    ? items.find(
        (it) =>
          (!isEdit || it.id !== initialData?.id) &&
          String(it.itemCode || '').trim().toUpperCase() === cleanCode
      )
    : null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!name.trim()) return;
    if (duplicateItem) {
      setFormError(
        `Kode barang "${cleanCode}" sudah digunakan oleh "${duplicateItem.name}". Gunakan kode lain.`
      );
      return;
    }

    setSaving(true);
    try {
      await onSave({
        itemCode: cleanCode || 'KTC-001',
        name: name.trim(),
        category,
        stock: Number(stock || 0),
        unit: unit.trim() || 'pcs',
        minStock: Number(minStock || 0),
      });
    } catch (err) {
      setFormError(err?.message || 'Gagal menyimpan barang.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4 text-xs"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-sm font-extrabold text-slate-900">{title}</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-bold text-slate-600 mb-1">Kode Barang</label>
            <input
              type="text"
              required
              value={itemCode}
              onChange={(e) => {
                setItemCode(e.target.value);
                if (formError) setFormError('');
              }}
              className={`w-full px-3 py-2 bg-white text-slate-900 border rounded-xl font-mono ${
                duplicateItem
                  ? 'border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-200'
                  : 'border-[#DFD2C0]'
              }`}
            />
            {duplicateItem && (
              <p className="mt-1 text-[11px] text-rose-600 font-semibold leading-snug">
                Kode "{cleanCode}" sudah dipakai oleh "{duplicateItem.name}".
              </p>
            )}
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Kategori</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-bold"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block font-bold text-slate-600 mb-1">Nama Barang</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Contoh: Chicken Katsu"
            className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-bold"
          />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block font-bold text-slate-600 mb-1">
              {isEdit ? 'Stok Sistem' : 'Stok Awal'}
            </label>
            <input
              type="number"
              step="any"
              min="0"
              disabled={isStockLocked}
              value={stock}
              onChange={(e) => setStock(e.target.value)}
              className={`w-full px-3 py-2 rounded-xl font-extrabold ${
                isStockLocked
                  ? 'bg-slate-100 text-slate-500 border border-[#DFD2C0] cursor-not-allowed'
                  : 'bg-white text-slate-900 border-2 border-[#C88A3B]'
              }`}
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Satuan</label>
            <input
              list="modal-unit-opts"
              required
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold"
            />
            <datalist id="modal-unit-opts">
              {UNIT_OPTIONS.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Min. Stok</label>
            <input
              type="number"
              step="any"
              min="0"
              required
              value={minStock}
              onChange={(e) => setMinStock(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-bold"
            />
          </div>
        </div>

        {isEdit && canEditDirectStock && (
          <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl font-semibold">
            *Hak akses Admin / Head Kitchen: Perubahan pada <strong>Stok Sistem</strong> otomatis dicatat ke riwayat database sebagai penyesuaian stok.
          </p>
        )}

        {isEdit && !canEditDirectStock && (
          <p className="text-[11px] text-slate-500">
            *Stok Sistem hanya dapat diubah langsung oleh <strong>Admin</strong> atau <strong>Head Kitchen</strong>, atau melalui transaksi Barang Masuk / Pemakaian Shift.
          </p>
        )}

        {formError && (
          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-start gap-2 font-semibold text-[11px]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600 disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={Boolean(duplicateItem) || saving}
            className="px-4 py-2 rounded-xl bg-[#1C1512] text-[#FAF5ED] font-extrabold disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {saving ? 'Menyimpan...' : 'Simpan Barang'}
          </button>
        </div>
      </form>
    </div>
  );
}

function ScannedCatalogReviewModal({ scannedItems, onCancel, onConfirm }) {
  const [rows, setRows] = useState(scannedItems);

  const updateRow = (idx, patch) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-2xl border border-slate-200 flex flex-col max-h-[88vh] space-y-4 text-xs">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              Hasil Pembacaan Foto ({rows.length} Barang)
            </h3>
            <p className="text-[11px] text-slate-500">
              Sesuaikan Kode Barang, Nama, atau Kategori (Basah/Kering) sebelum disimpan ke Daftar Stok.
            </p>
          </div>
          <button type="button" onClick={onCancel} className="text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-auto border border-slate-200 rounded-xl">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
              <tr>
                <th className="py-2 px-3">Kode Barang</th>
                <th className="py-2 px-3">Nama Barang</th>
                <th className="py-2 px-3">Kategori</th>
                <th className="py-2 px-3 w-20">Stok</th>
                <th className="py-2 px-3 w-20">Satuan</th>
                <th className="py-2 px-3 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r, idx) => (
                <tr key={idx}>
                  <td className="py-2 px-3">
                    <input
                      type="text"
                      value={r.itemCode}
                      onChange={(e) => updateRow(idx, { itemCode: e.target.value })}
                      className="w-full px-2 py-1 bg-white text-slate-900 border border-slate-300 rounded font-mono"
                    />
                  </td>
                  <td className="py-2 px-3">
                    <input
                      type="text"
                      value={r.name}
                      onChange={(e) => updateRow(idx, { name: e.target.value })}
                      className="w-full px-2 py-1 bg-white text-slate-900 border border-slate-300 rounded font-bold"
                    />
                  </td>
                  <td className="py-2 px-3">
                    <select
                      value={r.category}
                      onChange={(e) => updateRow(idx, { category: e.target.value })}
                      className="px-2 py-1 bg-white text-slate-900 border border-slate-300 rounded font-semibold"
                    >
                      <option value="Basah">Basah</option>
                      <option value="Kering">Kering</option>
                    </select>
                  </td>
                  <td className="py-2 px-3">
                    <input
                      type="number"
                      value={r.stock}
                      onChange={(e) => updateRow(idx, { stock: Number(e.target.value) })}
                      className="w-full px-2 py-1 bg-white text-slate-900 border border-slate-300 rounded font-bold"
                    />
                  </td>
                  <td className="py-2 px-3">
                    <input
                      type="text"
                      value={r.unit}
                      onChange={(e) => updateRow(idx, { unit: e.target.value })}
                      className="w-full px-2 py-1 bg-white text-slate-900 border border-slate-300 rounded"
                    />
                  </td>
                  <td className="py-2 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-rose-600 hover:text-rose-800"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={() => onConfirm(rows)}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold"
          >
            Simpan ke Daftar Stok ({rows.length})
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 8. KOMPONEN PENCARIAN NAMA & KODE BARANG AUTOCOMPLETE
// ============================================================================

function ItemSearchSelect({ items, selectedItemId, onSelectItem }) {
  const selected = items.find((i) => i.id === selectedItemId);
  const [query, setQuery] = useState(selected ? `${selected.itemCode} — ${selected.name}` : '');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const found = items.find((i) => i.id === selectedItemId);
    if (found) {
      setQuery(`${found.itemCode} — ${found.name}`);
    } else if (!selectedItemId) {
      setQuery('');
    }
  }, [selectedItemId, items]);

  const matches = items.filter(
    (it) =>
      it.name.toLowerCase().includes(query.toLowerCase()) ||
      (it.itemCode || '').toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="relative">
      <div className="relative">
        <input
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 180)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder="Ketik kode atau nama barang..."
          className="w-full px-3 py-1.5 pr-7 bg-white text-slate-900 border border-[#DFD2C0] rounded-lg font-bold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
        />
        <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
      </div>

      {open && (
        <div className="absolute z-30 mt-1 w-full max-h-48 overflow-y-auto bg-white border border-[#DFD2C0] rounded-xl shadow-lg divide-y divide-slate-100">
          {matches.map((it) => (
            <button
              key={it.id}
              type="button"
              onMouseDown={() => {
                onSelectItem(it);
                setQuery(`${it.itemCode} — ${it.name}`);
                setOpen(false);
              }}
              className="w-full text-left px-3 py-2 hover:bg-[#FAF5ED] flex items-center justify-between"
            >
              <div>
                <p className="font-bold text-[#1C1512]">{it.name}</p>
                <p className="text-[10px] font-mono text-slate-400">{it.itemCode}</p>
              </div>
              <span className="text-[11px] font-semibold text-slate-500">
                Stok: {it.stock} {it.unit}
              </span>
            </button>
          ))}
          {matches.length === 0 && (
            <div className="px-3 py-2.5 text-slate-400">Barang tidak ditemukan di Daftar Stok.</div>
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 9. HALAMAN BARANG MASUK (SELURUH BARANG TAMPIL + DEFAULT EXP 1 BULAN)
// ============================================================================

function BarangMasukPage({
  items,
  batches,
  transactions,
  currentUser,
  canApproveAudit,
  onConfirmStockIn,
  onReverseTransaction,
  onEditStockInTransaction,
  showNotice,
}) {
  const [date, setDate] = useState(() => getTodayIso());
  const [note, setNote] = useState('Penerimaan Mingguan Rabu (Kapital Logistik)');
  const [defaultBatchCode, setDefaultBatchCode] = useState(
    () => `DO.${getTodayIso().replace(/-/g, '.')}`
  );
  const [defaultExpiryDate, setDefaultExpiryDate] = useState(() =>
    getOffsetMonthIso(getTodayIso(), 1)
  );
  const [searchItem, setSearchItem] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('Semua');
  const [onlyFilledFilter, setOnlyFilledFilter] = useState(false);
  const staff = `${currentUser.name} (${currentUser.role})`;

  const [stockInMap, setStockInMap] = useState(() => {
    const init = {};
    const initExp = getOffsetMonthIso(getTodayIso(), 1);
    const initBatch = `DO.${getTodayIso().replace(/-/g, '.')}`;
    items.forEach((it) => {
      init[it.id] = {
        qty: '',
        unit: it.unit || 'pcs',
        batchCode: initBatch,
        expiryDate: initExp,
        customExp: false,
        customBatch: false,
      };
    });
    return init;
  });

  useEffect(() => {
    setStockInMap((prev) => {
      const next = { ...prev };
      items.forEach((it) => {
        if (!next[it.id]) {
          next[it.id] = {
            qty: '',
            unit: it.unit || 'pcs',
            batchCode: defaultBatchCode,
            expiryDate: defaultExpiryDate,
            customExp: false,
            customBatch: false,
          };
        }
      });
      return next;
    });
  }, [items, defaultBatchCode, defaultExpiryDate]);

  const handleDateChange = (newDate) => {
    setDate(newDate);
    const nextDefaultExp = getOffsetMonthIso(newDate, 1);
    const nextDefaultBatch = `DO.${newDate.replace(/-/g, '.')}`;
    setDefaultExpiryDate(nextDefaultExp);
    setDefaultBatchCode(nextDefaultBatch);

    setStockInMap((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((id) => {
        next[id] = {
          ...next[id],
          expiryDate: next[id].customExp ? next[id].expiryDate : nextDefaultExp,
          batchCode: next[id].customBatch ? next[id].batchCode : nextDefaultBatch,
        };
      });
      return next;
    });
  };

  const handleGlobalExpiryChange = (newGlobalExp) => {
    setDefaultExpiryDate(newGlobalExp);
    setStockInMap((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((id) => {
        if (!next[id].customExp) {
          next[id] = { ...next[id], expiryDate: newGlobalExp };
        }
      });
      return next;
    });
  };

  const handleGlobalBatchChange = (newGlobalBatch) => {
    setDefaultBatchCode(newGlobalBatch);
    setStockInMap((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((id) => {
        if (!next[id].customBatch) {
          next[id] = { ...next[id], batchCode: newGlobalBatch };
        }
      });
      return next;
    });
  };

  const handleItemRowChange = (itemId, field, value) => {
    setSubmitError('');
    setStockInMap((prev) => {
      const current = prev[itemId] || {
        qty: '',
        unit: 'pcs',
        batchCode: defaultBatchCode,
        expiryDate: defaultExpiryDate,
        customExp: false,
        customBatch: false,
      };
      return {
        ...prev,
        [itemId]: {
          ...current,
          [field]: value,
          ...(field === 'expiryDate' ? { customExp: true } : {}),
          ...(field === 'batchCode' ? { customBatch: true } : {}),
        },
      };
    });
  };

  const [cropRawImage, setCropRawImage] = useState(null);
  const [isScanningSurat, setIsScanningSurat] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [reversingTrx, setReversingTrx] = useState(null);
  const [editingStockInTrx, setEditingStockInTrx] = useState(null);

  const handleUploadSurat = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    setCropRawImage(objectUrl);
    e.target.value = '';
  };

  const handleProcessSuratKapitalan = async (croppedDataUrl) => {
    setCropRawImage(null);
    setIsScanningSurat(true);
    try {
      const prompt = `Baca foto Surat Jalan ini dan ekstrak seluruh item barang (baik dari tabel kolom kiri maupun kolom kanan jika ada 2 kolom) ke dalam format JSON valid tanpa markdown tambahan.
Kembalikan objek JSON dengan field "items" berupa array:
{
  "items": [
    { "kode": "PF-POU-CHP-001", "nama": "Chicken Chops @150gr", "qty": 10, "satuan": "pack" }
  ]
}
Setiap item harus memiliki field:
- "kode": string (kode barang)
- "nama": string (nama barang lengkap)
- "qty": number (angka kuantitas desimal dalam format standar JSON menggunakan titik, BUKAN string. SANGAT PENTING: Di surat jalan Indonesia, tanda KOMA "," adalah pemisah DESIMAL, sedangkan tanda TITIK "." di depan 3 digit nol seperti "3.000" adalah pemisah RIBUAN. Contoh wajib: "0,5" atau "0.5" HARUS menjadi 0.5 (JANGAN 5); "1,5" HARUS menjadi 1.5; "0,25" HARUS menjadi 0.25; "3.000" menjadi 3000. Abaikan tanda centang atau coretan di samping angka)
- "satuan": string (satuan barang, misalnya Kg, pack, Botol, Kaleng, Dus, Loyang, Loaf, Butir, PCS)

Abaikan header alamat, tanggal, nomor DO, tanda tangan, dan ringkasan total di bagian bawah. Jika ada angka yang meragukan, sertakan field "catatan" singkat.`;

      const res = await scanImageWithGemini(croppedDataUrl, prompt);
      let extracted = [];
      if (Array.isArray(res)) {
        extracted = res;
      } else if (res && typeof res === 'object') {
        const candidateArray = Object.values(res).find((v) => Array.isArray(v));
        if (candidateArray) {
          extracted = candidateArray;
        }
      }
      const doNum = res?.doNumber || defaultBatchCode || `DO.${date.replace(/-/g, '.')}`;
      const expOneMonth = getOffsetMonthIso(date, 1);

      const qtyByItemId = new Map();
      const unitByItemId = new Map();
      const doubtfulNotes = [];
      const unmatchedNames = [];

      const parseIndonesianNumber = (val) => {
        if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
        const s = String(val ?? '').trim();
        if (!s) return 0;
        if (s.includes(',') && s.includes('.')) {
          return Number(s.replace(/\./g, '').replace(',', '.')) || 0;
        }
        if (s.includes(',')) {
          return Number(s.replace(',', '.')) || 0;
        }
        if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
          return Number(s.replace(/\./g, '')) || 0;
        }
        return Number(s) || 0;
      };

      extracted.forEach((m) => {
        const rawKode = m.kode || m.itemCode || m['KODE BARANG'] || '';
        const rawNama = m.nama || m.name || m['NAMA BARANG'] || '';
        const rawQty = parseIndonesianNumber(m.qty ?? m['KTS.'] ?? m.kts ?? 0);
        const rawSatuan = m.satuan || m.unit || m['SATUAN'] || '';

        const found = findBestMatchingStockItem(items, rawKode, rawNama);
        if (found) {
          if (m.catatan) {
            doubtfulNotes.push(`${found.name}: ${m.catatan}`);
          }
          const addQty = rawQty > 0 ? rawQty : 1;
          const prevSum = qtyByItemId.get(found.id) || 0;
          qtyByItemId.set(found.id, Number((prevSum + addQty).toFixed(3)));
          if (rawSatuan) {
            unitByItemId.set(found.id, rawSatuan);
          }
        } else if (rawNama || rawKode) {
          unmatchedNames.push(`${rawNama || rawKode} (${rawQty || 1})`);
        }
      });

      if (qtyByItemId.size > 0) {
        setDefaultBatchCode(doNum);
        setStockInMap((prev) => {
          const next = { ...prev };
          items.forEach((it) => {
            const matchedQty = qtyByItemId.get(it.id);
            const baseEntry = next[it.id] || {
              qty: '',
              unit: it.unit || 'pcs',
              batchCode: doNum,
              expiryDate: expOneMonth,
              customExp: false,
              customBatch: false,
            };
            next[it.id] = {
              ...baseEntry,
              qty: matchedQty !== undefined ? String(matchedQty) : '',
              unit: unitByItemId.get(it.id) || baseEntry.unit || it.unit || 'pcs',
              batchCode: doNum,
              expiryDate: baseEntry.customExp ? baseEntry.expiryDate : expOneMonth,
            };
          });
          return next;
        });

        const extraUnmatched =
          unmatchedNames.length > 0
            ? ` • ${unmatchedNames.length} item belum ada di Daftar Stok (${unmatchedNames.slice(0, 3).join(', ')})`
            : '';
        setNote(
          doubtfulNotes.length > 0
            ? `Surat Jalan (${doNum}) • Cek catatan: ${doubtfulNotes.join('; ')}`
            : `Penerimaan Surat Jalan (${doNum})`
        );
        showNotice(
          'Surat Jalan Terbaca',
          doubtfulNotes.length > 0
            ? `${qtyByItemId.size} barang unik terisi otomatis${extraUnmatched}. Perhatian angka meragukan: ${doubtfulNotes.join('; ')}`
            : `${qtyByItemId.size} barang unik yang cocok dengan Daftar Stok otomatis diisikan ke tabel di bawah${extraUnmatched}.`
        );
      } else if (extracted.length > 0) {
        showNotice(
          `${extracted.length} Barang Terbaca, Tapi Belum Ada di Daftar Stok`,
          `Item terbaca di foto: ${unmatchedNames.slice(0, 4).join(', ')}. Pastikan nama/kode barang sudah didaftarkan di menu Daftar Stok.`
        );
      } else {
        showNotice(
          'Tidak Ada Barang Terbaca',
          'Pastikan area tabel surat jalan masuk ke dalam kotak crop dan tulisan terlihat jelas.'
        );
      }
    } catch (err) {
      showNotice('Gagal Membaca Surat', err.message || 'Coba ulangi dengan foto yang lebih jelas.');
    } finally {
      setIsScanningSurat(false);
    }
  };

  const visibleItems = items.filter((it) => {
    const matchText =
      it.name.toLowerCase().includes(searchItem.toLowerCase()) ||
      (it.itemCode || '').toLowerCase().includes(searchItem.toLowerCase());
    const matchCat = categoryFilter === 'Semua' || it.category === categoryFilter;
    const entryQty = Number(stockInMap[it.id]?.qty || 0);
    const matchFilled = !onlyFilledFilter || entryQty > 0;
    return matchText && matchCat && matchFilled;
  });

  const filledEntries = items
    .map((it) => {
      const entry = stockInMap[it.id] || {
        qty: '',
        unit: it.unit || 'pcs',
        batchCode: defaultBatchCode,
        expiryDate: defaultExpiryDate,
      };
      return {
        item: it,
        qty: Number(entry.qty || 0),
        unit: entry.unit || it.unit || 'pcs',
        batchCode: entry.batchCode || defaultBatchCode,
        expiryDate: entry.expiryDate || defaultExpiryDate,
      };
    })
    .filter((e) => e.qty > 0);

  const handleResetInputs = () => {
    const expOneMonth = getOffsetMonthIso(date, 1);
    const batchDefault = `DO.${date.replace(/-/g, '.')}`;
    setDefaultExpiryDate(expOneMonth);
    setDefaultBatchCode(batchDefault);
    setOnlyFilledFilter(false);
    setSubmitError('');

    const reset = {};
    items.forEach((it) => {
      reset[it.id] = {
        qty: '',
        unit: it.unit || 'pcs',
        batchCode: batchDefault,
        expiryDate: expOneMonth,
        customExp: false,
        customBatch: false,
      };
    });
    setStockInMap(reset);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    if (filledEntries.length === 0) {
      setSubmitError('Isi minimal 1 jumlah barang masuk (> 0) pada daftar di bawah sebelum konfirmasi.');
      return;
    }

    setSubmitting(true);
    try {
      await onConfirmStockIn({
        date,
        note,
        entries: filledEntries.map((ent) => ({
          itemId: ent.item.id,
          qty: ent.qty,
          unit: ent.unit,
          batchCode: ent.batchCode,
          expiryDate: ent.expiryDate,
        })),
      });

      handleResetInputs();
    } catch (err) {
      setSubmitError(err.message || 'Gagal mencatat barang masuk ke Supabase.');
    } finally {
      setSubmitting(false);
    }
  };

  const incomingHistory = transactions.filter((t) => t.type === 'MASUK' || t.type === 'REVERSAL');
  const activeBatches = batches.filter((b) => Number(b.remainingQty) > 0);

  return (
    <div className="space-y-6 text-xs">
      <div className="bg-gradient-to-r from-[#231914] to-[#1C1512] text-[#FAF5ED] rounded-2xl p-5 border border-[#382A22] flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[#D9A760] font-extrabold text-[11px] uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Otomatisasi Surat Jalan</span>
          </div>
          <h3 className="text-sm font-extrabold text-white">
            Upload & Crop Foto Surat Kapitalan
          </h3>
          <p className="text-[11px] text-[#CBBBA8]">
            Sistem otomatis mencocokkan Kode & Nama Barang lalu mengisi kolom Jumlah pada daftar barang di bawah.
          </p>
        </div>

        <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#C88A3B] hover:bg-[#B57A2E] text-[#1C1512] font-extrabold cursor-pointer shrink-0 shadow-sm">
          <Camera className="w-4 h-4" />
          <span>{isScanningSurat ? 'Memindai Surat...' : 'Upload & Crop Foto Surat'}</span>
          <input
            type="file"
            accept="image/*"
            onChange={handleUploadSurat}
            disabled={isScanningSurat}
            className="hidden"
          />
        </label>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-extrabold text-[#1C1512]">
              Daftar Penerimaan Barang Masuk (Seluruh Bahan Tampil Otomatis)
            </h3>
            <p className="text-[11px] text-slate-500">
              Cukup isi angka <strong>Jumlah Masuk</strong> pada barang yang datang. Tanggal <strong>Expired otomatis diset 1 bulan</strong> dari tanggal terima, namun tetap bisa diubah manual per barang.
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-extrabold self-start sm:self-auto">
            {filledEntries.length} barang diisi
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pb-3 border-b border-[#F1E8DC]">
          <div>
            <label className="block font-bold text-slate-600 mb-1">Tanggal Terima</label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => handleDateChange(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">
              Default Expired (+1 Bulan)
            </label>
            <input
              type="date"
              value={defaultExpiryDate}
              onChange={(e) => handleGlobalExpiryChange(e.target.value)}
              className="w-full px-3 py-2 bg-[#FAF5ED] text-slate-900 border border-[#C88A3B] rounded-xl font-bold"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Default Batch / No. DO</label>
            <input
              type="text"
              value={defaultBatchCode}
              onChange={(e) => handleGlobalBatchChange(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-mono font-semibold"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Petugas Penerima</label>
            <input
              type="text"
              readOnly
              disabled
              value={staff}
              className="w-full px-3 py-2 bg-[#F4EFEA] text-slate-700 border border-[#DFD2C0] rounded-xl font-semibold cursor-not-allowed"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Keterangan / Sumber</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-[#9E8870] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchItem}
              onChange={(e) => setSearchItem(e.target.value)}
              placeholder="Cari kode atau nama barang..."
              className="w-full pl-8 pr-3 py-1.5 bg-white text-slate-900 border border-[#DFD2C0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {['Semua', 'Basah', 'Kering'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1 rounded-lg font-semibold border transition-colors ${
                  categoryFilter === cat
                    ? 'bg-[#1C1512] text-[#FAF5ED] border-[#1C1512]'
                    : 'bg-[#FAF5ED] text-[#5C4B3E] border-[#E5D7C4] hover:bg-[#F3E9DB]'
                }`}
              >
                {cat}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setOnlyFilledFilter((v) => !v)}
              className={`px-3 py-1 rounded-lg font-bold border transition-colors ${
                onlyFilledFilter
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-emerald-800 border-emerald-300 hover:bg-emerald-50'
              }`}
            >
              {onlyFilledFilter
                ? `Menampilkan Terisi (${filledEntries.length})`
                : `Filter Terisi (${filledEntries.length})`}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[62vh] border border-[#E5D7C4] rounded-xl">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-gradient-to-r from-[#F9F3EA] to-[#F3E9DB] border-b border-[#E5D7C4] text-[#4A3B31]">
                <th className="py-2.5 px-3 font-semibold">Kode Barang</th>
                <th className="py-2.5 px-3 font-semibold">Nama Barang</th>
                <th className="py-2.5 px-3 font-semibold text-right">Stok Saat Ini</th>
                <th className="py-2.5 px-3 font-semibold w-28">Jumlah Masuk</th>
                <th className="py-2.5 px-3 font-semibold w-24">Satuan</th>
                <th className="py-2.5 px-3 font-semibold w-40">Tanggal Expired</th>
                <th className="py-2.5 px-3 font-semibold w-36">Batch / No. DO</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleItems.map((it) => {
                const entry = stockInMap[it.id] || {
                  qty: '',
                  unit: it.unit || 'pcs',
                  batchCode: defaultBatchCode,
                  expiryDate: defaultExpiryDate,
                  customExp: false,
                };
                const numQty = Number(entry.qty || 0);
                const isFilled = numQty > 0;

                return (
                  <tr
                    key={it.id}
                    className={isFilled ? 'bg-emerald-50/55' : 'hover:bg-[#FAF6F0]/60'}
                  >
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-500">
                      {it.itemCode}
                    </td>
                    <td className="py-2 px-3">
                      <span className="font-bold text-[#1C1512]">{it.name}</span>
                      <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-[#F5EFE6] text-[#7A6858]">
                        {it.category}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right font-semibold text-slate-600">
                      {it.stock} {it.unit}
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        placeholder="0"
                        value={entry.qty}
                        onChange={(e) => handleItemRowChange(it.id, 'qty', e.target.value)}
                        className={`w-full px-2.5 py-1.5 bg-white text-slate-900 border rounded-lg font-extrabold focus:outline-none focus:ring-2 ${
                          isFilled
                            ? 'border-emerald-500 focus:ring-emerald-500 text-emerald-800'
                            : 'border-[#DFD2C0] focus:ring-[#C88A3B]'
                        }`}
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        list={`in-unit-${it.id}`}
                        value={entry.unit}
                        onChange={(e) => handleItemRowChange(it.id, 'unit', e.target.value)}
                        className="w-full px-2 py-1.5 bg-[#FAF6F0] text-slate-900 border border-[#DFD2C0] rounded-lg font-semibold focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
                      />
                      <datalist id={`in-unit-${it.id}`}>
                        {UNIT_OPTIONS.map((u) => (
                          <option key={u} value={u} />
                        ))}
                      </datalist>
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="date"
                        value={entry.expiryDate}
                        onChange={(e) => handleItemRowChange(it.id, 'expiryDate', e.target.value)}
                        className={`w-full px-2.5 py-1.5 bg-white text-slate-900 border rounded-lg font-semibold focus:outline-none focus:ring-2 focus:ring-[#C88A3B] ${
                          entry.customExp ? 'border-[#C88A3B] bg-amber-50/40' : 'border-[#DFD2C0]'
                        }`}
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="text"
                        value={entry.batchCode}
                        onChange={(e) => handleItemRowChange(it.id, 'batchCode', e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-white text-slate-900 border border-[#DFD2C0] rounded-lg font-mono text-[11px]"
                      />
                    </td>
                  </tr>
                );
              })}
              {visibleItems.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-400">
                    {onlyFilledFilter
                      ? 'Belum ada baris barang yang diisi jumlahnya.'
                      : 'Barang tidak ditemukan di daftar stok.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {submitError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{submitError}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={handleResetInputs}
            className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 font-semibold text-slate-600"
          >
            Reset Input
          </button>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-extrabold shadow-2xs"
          >
            <Check className="w-4 h-4" />
            <span>
              {submitting
                ? 'Menyimpan ke Database...'
                : `Konfirmasi & Simpan Barang Masuk (${filledEntries.length} Barang)`}
            </span>
          </button>
        </div>
      </form>

      <div className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-[#1C1512]">
            Batch Tracking Aktif (FEFO / Expired Monitoring)
          </h3>
          <span className="text-[11px] font-bold text-[#9A6B2F]">
            {activeBatches.length} batch aktif
          </span>
        </div>
        <div className="overflow-x-auto overflow-y-auto max-h-[380px] border border-[#E5D7C4] rounded-xl relative">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-[#FAF5ED] border-b border-[#E5D7C4] text-[#5C4B3E]">
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Kode Batch / DO</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Nama Barang</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Tgl Masuk</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Tanggal Expired</th>
                <th className="py-2.5 px-3 font-semibold text-right bg-[#FAF5ED]">Sisa Batch</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeBatches.map((b) => {
                const isNearExp = b.expiryDate && b.expiryDate <= getOffsetDateIso(3);
                return (
                  <tr key={b.id} className={isNearExp ? 'bg-rose-50/40' : ''}>
                    <td className="py-2.5 px-3 font-mono font-bold text-slate-700">
                      {b.batchCode}
                    </td>
                    <td className="py-2.5 px-3 font-bold text-[#1C1512]">{b.itemName}</td>
                    <td className="py-2.5 px-3 text-slate-600">{formatDateID(b.receivedDate)}</td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          isNearExp
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {formatDateID(b.expiryDate)}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-extrabold text-[#1C1512]">
                      {b.remainingQty} {b.unit}
                    </td>
                  </tr>
                );
              })}
              {activeBatches.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    Belum ada batch aktif di tabel batch_balances.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <h3 className="text-sm font-extrabold text-[#1C1512]">
            Riwayat Barang Masuk (Ledger Database)
          </h3>
          <span className="text-[11px] text-slate-500">
            *Salah jumlah setelah konfirmasi? Klik tombol <strong>Edit</strong> untuk menyesuaikan langsung tanpa ketik ulang.
          </span>
        </div>
        <div className="overflow-x-auto overflow-y-auto max-h-[420px] border border-[#E5D7C4] rounded-xl relative">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-[#FAF5ED] border-b border-[#E5D7C4] text-[#5C4B3E]">
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Tanggal</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Nama Barang</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Jumlah</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Batch / DO</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Expired</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Petugas</th>
                <th className="py-2.5 px-3 font-semibold text-right bg-[#FAF5ED]">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {incomingHistory.map((trx) => (
                <tr key={trx.id} className={trx.isReversed ? 'opacity-55 bg-slate-50' : ''}>
                  <td className="py-2.5 px-3 text-slate-600">{formatDateID(trx.date)}</td>
                  <td className="py-2.5 px-3 font-bold text-[#1C1512]">
                    {trx.itemName}
                    {trx.isReversed && (
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px]">
                        Dibatalkan
                      </span>
                    )}
                  </td>
                  <td
                    className={`py-2.5 px-3 font-extrabold ${
                      trx.signedQty >= 0 ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {trx.signedQty > 0 ? `+${trx.signedQty}` : trx.signedQty} {trx.unit}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px]">{trx.batchCode || '-'}</td>
                  <td className="py-2.5 px-3 text-slate-600">{formatDateID(trx.expiryDate)}</td>
                  <td className="py-2.5 px-3 text-slate-500">{trx.staff}</td>
                  <td className="py-2.5 px-3 text-right">
                    {!trx.isReversed && trx.type === 'MASUK' ? (
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingStockInTrx(trx)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-800 font-bold"
                          title="Sesuaikan Jumlah Barang Masuk Tanpa Ketik Ulang"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        {canApproveAudit && (
                          <button
                            type="button"
                            onClick={() => setReversingTrx(trx)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-amber-50 text-amber-800 font-bold"
                            title="Buat Transaksi Pembalik (Reversal)"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reversal</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-400">-</span>
                    )}
                  </td>
                </tr>
              ))}
              {incomingHistory.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-400">
                    Belum ada riwayat barang masuk.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {cropRawImage && (
        <ImageCropModal
          imageSrc={cropRawImage}
          onCancel={() => {
            if (cropRawImage.startsWith('blob:')) URL.revokeObjectURL(cropRawImage);
            setCropRawImage(null);
          }}
          onConfirmCrop={(croppedDataUrl) => {
            if (cropRawImage.startsWith('blob:')) URL.revokeObjectURL(cropRawImage);
            handleProcessSuratKapitalan(croppedDataUrl);
          }}
        />
      )}

      {editingStockInTrx && (
        <EditStockInDialog
          trx={editingStockInTrx}
          onCancel={() => setEditingStockInTrx(null)}
          onConfirm={async (updatedValues) => {
            await onEditStockInTransaction(editingStockInTrx, updatedValues);
            setEditingStockInTrx(null);
          }}
        />
      )}

      {reversingTrx && (
        <ReversalDialog
          trx={reversingTrx}
          onCancel={() => setReversingTrx(null)}
          onConfirm={async (reason) => {
            await onReverseTransaction(reversingTrx, reason);
            setReversingTrx(null);
          }}
        />
      )}
    </div>
  );
}

// ============================================================================
// 10. HALAMAN PEMAKAIAN SHIFT
// ============================================================================

function PemakaianShiftPage({
  items,
  transactions,
  currentUser,
  canApproveAudit,
  onSubmitUsage,
  onReverseTransaction,
  onBulkReverseTransactions,
  showNotice,
}) {
  const [date, setDate] = useState(() => getTodayIso());
  const [shift, setShift] = useState('Sore');
  const [searchItem, setSearchItem] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('Semua');
  const staff = `${currentUser.name} (${currentUser.role})`;

  const [cropRawImage, setCropRawImage] = useState(null);
  const [isScanningUsage, setIsScanningUsage] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [usageMap, setUsageMap] = useState(() => {
    const initial = {};
    items.forEach((it) => {
      initial[it.id] = {
        qty: '',
        unit: it.unit || 'pcs',
        note: '',
      };
    });
    return initial;
  });

  const [validationError, setValidationError] = useState('');
  const [reversingTrx, setReversingTrx] = useState(null);
  const [selectedRevIds, setSelectedRevIds] = useState([]);
  const [showBulkRevModal, setShowBulkRevModal] = useState(false);

  const handleUploadUsageSheet = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    setCropRawImage(objectUrl);
    e.target.value = '';
  };

  const handleProcessUsageSheet = async (croppedDataUrl) => {
    setCropRawImage(null);
    setIsScanningUsage(true);
    setValidationError('');
    try {
      const catalogListText = items
        .map((i) => `- Kode: "${i.itemCode}", Nama: "${i.name}", Satuan: "${i.unit}"`)
        .join('\n');

      const prompt = `Kamu membaca foto lembar "DAILY OUT STOCK KITCHEN" yang memiliki DUA TABEL BERDAMPINGAN (TABEL KIRI dan TABEL KANAN) dengan header kuning: NAMA ITEM | OUT | TOTAL.

ATURAN WAJIB (SANGAT PENTING):
1. BACA KEDUA TABEL (Tabel Kiri dari atas ke bawah, lalu Tabel Kanan dari atas ke bawah).
2. PRIORITAS UTAMA adalah angka tulisan tangan di kolom "TOTAL".
   - Jika kolom TOTAL berisi angka yang jelas (misalnya: 7, 4, 1, 6, 8, 12, 18, 13, 99, dll.), GUNAKAN angka TOTAL tersebut sebagai "finalQty".
   - JANGAN mengandalkan hitungan turus/tally mark jika angka TOTAL sudah jelas, karena turus sering bertumpuk atau meluber keluar garis (contoh: baris TELUR memiliki turus 3 baris ke bawah, tetapi kolom TOTAL tertulis jelas 99).
   - Jika ada coretan di kolom TOTAL (misalnya salah tulis lalu ditimpa), baca angka terakhir yang paling tebal/jelas.
   - Jika kolom OUT berisi angka langsung (bukan turus, seperti TEPUNG MIX = 5) dan kolom TOTAL juga = 5, gunakan 5.
   - Jika kolom TOTAL benar-benar kosong, barulah hitung goresan tally mark di kolom OUT (1 ikat 4 garis tegak + 1 garis miring = 5).
3. ABAIKAN baris yang kolom OUT dan TOTAL-nya sama-sama kosong.
4. JANGAN mengubah, mengarang, atau memodifikasi nama barang. Cocokkan HANYA dengan daftar barang resmi dari database berikut (gunakan exact itemCode dan name dari daftar ini):
${catalogListText}

Kembalikan JSON valid tanpa markdown tambahan:
{
  "detectedItems": [
    { "itemCode": "kode persis dari database", "name": "nama persis dari database", "tallyCount": 0, "writtenTotal": 7, "finalQty": 7, "unit": "satuan dari database" }
  ]
}`;

      const res = await scanImageWithGemini(croppedDataUrl, prompt);
      const detected = Array.isArray(res?.detectedItems) ? res.detectedItems : [];

      let matchedCount = 0;
      const unmatchedNames = [];
      const nextUsageMap = { ...usageMap };

      detected.forEach((det) => {
        const qtyVal = Number(det.finalQty || det.writtenTotal || det.tallyCount || 0);
        if (qtyVal <= 0) return;

        const found = findBestMatchingStockItem(items, det.itemCode, det.name);

        if (found) {
          matchedCount += 1;
          const tallyInfo = `Tally: ${det.tallyCount ?? qtyVal} | Total: ${
            det.writtenTotal ?? qtyVal
          }`;

          nextUsageMap[found.id] = {
            qty: String(qtyVal),
            unit: found.unit || det.unit || 'pcs',
            note: tallyInfo,
          };
        } else if (det.name) {
          unmatchedNames.push(`${det.name} (${qtyVal})`);
        }
      });

      setUsageMap(nextUsageMap);

      if (matchedCount > 0) {
        const extraInfo =
          unmatchedNames.length > 0
            ? ` (${unmatchedNames.length} item belum ada di Daftar Stok: ${unmatchedNames.join(', ')})`
            : '';
        if (showNotice) {
          showNotice(
            'Tally Mark & Total Terbaca',
            `${matchedCount} barang otomatis terisi ke kolom Pemakaian${extraInfo}. Silakan cek dan koreksi jika perlu.`
          );
        }
      } else {
        setValidationError(
          'Tidak ditemukan baris pemakaian yang cocok dengan Daftar Stok pada foto tersebut.'
        );
      }
    } catch (err) {
      setValidationError(err.message || 'Gagal membaca foto lembar pemakaian.');
    } finally {
      setIsScanningUsage(false);
    }
  };

  useEffect(() => {
    setUsageMap((prev) => {
      const next = { ...prev };
      items.forEach((it) => {
        if (!next[it.id]) {
          next[it.id] = { qty: '', unit: it.unit || 'pcs', note: '' };
        }
      });
      return next;
    });
  }, [items]);

  const handleRowChange = (itemId, field, value) => {
    setValidationError('');
    setUsageMap((prev) => ({
      ...prev,
      [itemId]: {
        ...(prev[itemId] || { qty: '', unit: 'pcs', note: '' }),
        [field]: value,
      },
    }));
  };

  const visibleItems = items.filter((it) => {
    const matchText =
      it.name.toLowerCase().includes(searchItem.toLowerCase()) ||
      (it.itemCode || '').toLowerCase().includes(searchItem.toLowerCase());
    const matchCat = categoryFilter === 'Semua' || it.category === categoryFilter;
    return matchText && matchCat;
  });

  const filledEntries = items
    .map((it) => {
      const entry = usageMap[it.id] || { qty: '', unit: it.unit || 'pcs', note: '' };
      return {
        item: it,
        qty: Number(entry.qty || 0),
        unit: entry.unit || it.unit || 'pcs',
        note: entry.note || '',
      };
    })
    .filter((e) => e.qty > 0);

  const negativeStockEntries = filledEntries.filter(
    (ent) => ent.qty > Number(ent.item.stock || 0)
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setValidationError('');

    if (filledEntries.length === 0) {
      setValidationError(
        'Isi minimal 1 jumlah pemakaian (> 0) pada daftar barang di bawah sebelum konfirmasi.'
      );
      return;
    }

    setSubmitting(true);
    try {
      await onSubmitUsage({
        date,
        shift,
        entries: filledEntries.map((ent) => ({
          itemId: ent.item.id,
          qty: ent.qty,
          unit: ent.unit,
          note:
            ent.qty > Number(ent.item.stock || 0)
              ? `${ent.note ? `${ent.note} • ` : ''}[Stok Minus: ${Number(
                  (Number(ent.item.stock || 0) - ent.qty).toFixed(3)
                )} ${ent.unit}]`
              : ent.note,
        })),
      });

      const reset = {};
      items.forEach((it) => {
        reset[it.id] = { qty: '', unit: it.unit || 'pcs', note: '' };
      });
      setUsageMap(reset);
    } catch (err) {
      setValidationError(err.message || 'Gagal mencatat pemakaian shift ke Supabase.');
    } finally {
      setSubmitting(false);
    }
  };

  const usageHistory = transactions.filter((t) => t.type === 'PEMAKAIAN');
  const activeUsageHistory = usageHistory.filter((t) => !t.isReversed);
  const selectedActiveTrx = activeUsageHistory.filter((t) =>
    selectedRevIds.includes(t.id)
  );
  const allActiveSelected =
    activeUsageHistory.length > 0 &&
    selectedActiveTrx.length === activeUsageHistory.length;

  const handleToggleSelectRev = (id) => {
    setSelectedRevIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAllRev = () => {
    if (allActiveSelected) {
      setSelectedRevIds([]);
    } else {
      setSelectedRevIds(activeUsageHistory.map((t) => t.id));
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-[#231914] to-[#1C1512] text-[#FAF5ED] rounded-2xl p-5 border border-[#382A22] flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm text-xs">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[#D9A760] font-extrabold text-[11px] uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Scan Lembar Daily Out Stock</span>
          </div>
          <h3 className="text-sm font-extrabold text-white">
            Upload & Crop Foto Pemakaian (Tally Mark / Angka Total)
          </h3>
          <p className="text-[11px] text-[#CBBBA8]">
            Sistem otomatis menghitung goresan turus (tally mark) dan angka Total di kertas lalu mengisikannya ke kolom Pemakaian agar siap dikoreksi.
          </p>
        </div>

        <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#C88A3B] hover:bg-[#B57A2E] text-[#1C1512] font-extrabold cursor-pointer shrink-0 shadow-sm">
          <Camera className="w-4 h-4" />
          <span>{isScanningUsage ? 'Membaca Tally Mark...' : 'Scan Foto Pemakaian'}</span>
          <input
            type="file"
            accept="image/*"
            onChange={handleUploadUsageSheet}
            disabled={isScanningUsage}
            className="hidden"
          />
        </label>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-sm space-y-4 text-xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Laporan Pemakaian Bahan Akhir Shift
            </h3>
            <p className="text-[11px] text-slate-500">
              Seluruh daftar stok barang sudah ditampilkan otomatis. Cukup isi angka{' '}
              <strong>Pemakaian</strong> pada bahan yang terpakai saja.
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-[#FAF5ED] border border-[#E5D7C4] text-[#9A6B2F] font-bold self-start sm:self-auto">
            {filledEntries.length} barang diisi
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Tanggal</label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Shift</label>
            <select
              value={shift}
              onChange={(e) => setShift(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
            >
              <option value="Pagi">Shift Pagi</option>
              <option value="Sore">Shift Sore</option>
              <option value="Malam">Shift Malam</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">
              Petugas Shift (Sesuai Akun)
            </label>
            <input
              type="text"
              readOnly
              disabled
              value={staff}
              className="w-full px-3 py-2 bg-[#F4EFEA] text-slate-700 border border-[#DFD2C0] rounded-xl font-semibold cursor-not-allowed"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-[#9E8870] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchItem}
              onChange={(e) => setSearchItem(e.target.value)}
              placeholder="Cari kode atau nama barang..."
              className="w-full pl-8 pr-3 py-1.5 bg-white text-slate-900 border border-[#DFD2C0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
            />
          </div>
          <div className="flex items-center gap-1.5">
            {['Semua', 'Basah', 'Kering'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1 rounded-lg font-semibold border transition-colors ${
                  categoryFilter === cat
                    ? 'bg-[#1C1512] text-[#FAF5ED] border-[#1C1512]'
                    : 'bg-[#FAF5ED] text-[#5C4B3E] border-[#E5D7C4] hover:bg-[#F3E9DB]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto max-h-[55vh] h-[440px] overflow-y-auto border border-[#E5D7C4] rounded-xl relative">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F5EDE2] border-b border-[#E5D7C4] text-[#4A3B31]">
                <th className="sticky top-0 z-20 bg-[#F5EDE2] py-2.5 px-3 font-semibold">Kode Barang</th>
                <th className="sticky top-0 z-20 bg-[#F5EDE2] py-2.5 px-3 font-semibold">Nama Barang</th>
                <th className="sticky top-0 z-20 bg-[#F5EDE2] py-2.5 px-3 font-semibold text-right">Stok Tersedia</th>
                <th className="sticky top-0 z-20 bg-[#F5EDE2] py-2.5 px-3 font-semibold w-28">Pemakaian</th>
                <th className="sticky top-0 z-20 bg-[#F5EDE2] py-2.5 px-3 font-semibold w-28">Satuan</th>
                <th className="sticky top-0 z-20 bg-[#F5EDE2] py-2.5 px-3 font-semibold min-w-[200px]">
                  Catatan Shift (Opsional)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleItems.map((it) => {
                const entry = usageMap[it.id] || {
                  qty: '',
                  unit: it.unit || 'pcs',
                  note: '',
                };
                const numQty = Number(entry.qty || 0);
                const projectedStock = Number((Number(it.stock || 0) - numQty).toFixed(3));
                const isOver = numQty > 0 && projectedStock < 0;
                const isFilled = numQty > 0;

                return (
                  <tr
                    key={it.id}
                    className={
                      isOver
                        ? 'bg-amber-50/75'
                        : isFilled
                        ? 'bg-emerald-50/40'
                        : 'hover:bg-[#FAF6F0]/60'
                    }
                  >
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-500">
                      {it.itemCode}
                    </td>
                    <td className="py-2 px-3">
                      <span className="font-bold text-[#1C1512]">{it.name}</span>
                      <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-[#F5EFE6] text-[#7A6858]">
                        {it.category}
                      </span>
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-semibold ${
                        Number(it.stock || 0) < 0 ? 'text-rose-600 font-extrabold' : 'text-slate-600'
                      }`}
                    >
                      {it.stock} {it.unit}
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        placeholder="0"
                        value={entry.qty}
                        onChange={(e) => handleRowChange(it.id, 'qty', e.target.value)}
                        className={`w-full px-2.5 py-1.5 bg-white text-slate-900 border rounded-lg font-extrabold focus:outline-none focus:ring-2 ${
                          isOver
                            ? 'border-amber-500 focus:ring-amber-500 text-amber-800'
                            : isFilled
                            ? 'border-emerald-400 focus:ring-emerald-500'
                            : 'border-[#DFD2C0] focus:ring-[#C88A3B]'
                        }`}
                      />
                      {isOver && (
                        <p className="text-[10px] font-bold text-amber-800 mt-1">
                          Sisa stok: {projectedStock} {it.unit}
                        </p>
                      )}
                    </td>
                    <td className="py-2 px-3">
                      <input
                        list={`shift-unit-${it.id}`}
                        value={entry.unit}
                        onChange={(e) => handleRowChange(it.id, 'unit', e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-[#FAF6F0] text-slate-900 border border-[#DFD2C0] rounded-lg font-semibold focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
                      />
                      <datalist id={`shift-unit-${it.id}`}>
                        {UNIT_OPTIONS.map((u) => (
                          <option key={u} value={u} />
                        ))}
                      </datalist>
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="text"
                        placeholder="Catatan shift jika ada..."
                        value={entry.note}
                        onChange={(e) => handleRowChange(it.id, 'note', e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-white text-slate-900 border border-[#DFD2C0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
                      />
                    </td>
                  </tr>
                );
              })}
              {visibleItems.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-400">
                    Barang tidak ditemukan di daftar stok.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {negativeStockEntries.length > 0 && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 flex items-start gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-extrabold">
                Catatan Stok Minus ({negativeStockEntries.length} barang melebihi stok sistem):
              </p>
              <p className="text-[11px] mt-0.5">
                Input tetap dapat disimpan agar laporan shift tidak terhambat. Saldo barang berikut akan menjadi negatif dan otomatis tertutup saat barang masuk diinput:{' '}
                <strong>
                  {negativeStockEntries
                    .map(
                      (e) =>
                        `${e.item.name} (${Number(
                          (Number(e.item.stock || 0) - e.qty).toFixed(3)
                        )} ${e.unit})`
                    )
                    .join(', ')}
                </strong>
              </p>
            </div>
          </div>
        )}

        {validationError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2 font-medium">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{validationError}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={() => {
              const reset = {};
              items.forEach((it) => {
                reset[it.id] = { qty: '', unit: it.unit || 'pcs', note: '' };
              });
              setUsageMap(reset);
              setValidationError('');
            }}
            className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 font-semibold text-slate-600"
          >
            Reset Input
          </button>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold shadow-xs transition-colors"
          >
            <Check className="w-4 h-4" />
            <span>
              {submitting
                ? 'Menyimpan Pemakaian...'
                : `Konfirmasi Pemakaian Shift (${filledEntries.length} Barang)`}
            </span>
          </button>
        </div>
      </form>

      <div className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-sm space-y-3 text-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">Riwayat Pemakaian Bahan Shift</h3>
          {canApproveAudit && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={activeUsageHistory.length === 0}
                onClick={handleToggleSelectAllRev}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#DFD2C0] bg-[#FAF5ED] hover:bg-[#F1E6D6] text-[#5C4B3E] font-bold disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {allActiveSelected ? 'Batal Pilih' : 'Pilih Semua'}
              </button>
              <button
                type="button"
                disabled={selectedActiveTrx.length === 0}
                onClick={() => setShowBulkRevModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Kembalikan Terpilih ({selectedActiveTrx.length})</span>
              </button>
            </div>
          )}
        </div>
        <div className="overflow-x-auto overflow-y-auto max-h-[420px] border border-[#E5D7C4] rounded-xl relative">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-[#FAF5ED] border-b border-[#E5D7C4] text-[#5C4B3E]">
                {canApproveAudit && (
                  <th className="py-2.5 px-3 w-10 text-center bg-[#FAF5ED]">
                    <input
                      type="checkbox"
                      checked={allActiveSelected}
                      disabled={activeUsageHistory.length === 0}
                      onChange={handleToggleSelectAllRev}
                      className="w-3.5 h-3.5 rounded border-[#CBBBA8] accent-amber-600 cursor-pointer disabled:cursor-not-allowed"
                      title="Pilih semua transaksi aktif"
                      aria-label="Pilih semua transaksi aktif"
                    />
                  </th>
                )}
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Tanggal</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Shift</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Nama Barang</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Pemakaian</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Petugas</th>
                <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Catatan Shift</th>
                <th className="py-2.5 px-3 font-semibold text-right bg-[#FAF5ED]">Koreksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {usageHistory.map((trx) => {
                const isSelected = !trx.isReversed && selectedRevIds.includes(trx.id);
                return (
                <tr
                  key={trx.id}
                  className={
                    trx.isReversed
                      ? 'opacity-55 bg-slate-50'
                      : isSelected
                      ? 'bg-amber-50/50'
                      : ''
                  }
                >
                  {canApproveAudit && (
                    <td className="py-2.5 px-3 text-center">
                      {!trx.isReversed ? (
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelectRev(trx.id)}
                          className="w-3.5 h-3.5 rounded border-[#CBBBA8] accent-amber-600 cursor-pointer"
                          aria-label={`Pilih transaksi ${trx.itemName}`}
                        />
                      ) : (
                        <span className="text-[11px] text-slate-300">-</span>
                      )}
                    </td>
                  )}
                  <td className="py-2.5 px-3 text-slate-600">{formatDateID(trx.date)}</td>
                  <td className="py-2.5 px-3 font-semibold text-slate-700">{trx.shift || '-'}</td>
                  <td className="py-2.5 px-3 font-bold text-slate-900">
                    {trx.itemName}
                    {trx.isReversed && (
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px]">
                        Dibatalkan
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-bold text-rose-600">
                    -{trx.qty} {trx.unit}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">{trx.staff}</td>
                  <td className="py-2.5 px-3 text-slate-500">{trx.note || '-'}</td>
                  <td className="py-2.5 px-3 text-right">
                    {!trx.isReversed && canApproveAudit ? (
                      <button
                        type="button"
                        onClick={() => setReversingTrx(trx)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-amber-50 text-amber-800 font-bold"
                        title="Buat Transaksi Pembalik (Reversal)"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reversal</span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400">-</span>
                    )}
                  </td>
                </tr>
                );
              })}
              {usageHistory.length === 0 && (
                <tr>
                  <td colSpan={canApproveAudit ? 8 : 7} className="py-6 text-center text-slate-400">
                    Belum ada riwayat pemakaian shift.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {reversingTrx && (
        <ReversalDialog
          trx={reversingTrx}
          onCancel={() => setReversingTrx(null)}
          onConfirm={async (reason) => {
            await onReverseTransaction(reversingTrx, reason);
            setSelectedRevIds((prev) => prev.filter((id) => id !== reversingTrx.id));
            setReversingTrx(null);
          }}
        />
      )}

      {showBulkRevModal && (
        <BulkReversalDialog
          count={selectedActiveTrx.length}
          onCancel={() => setShowBulkRevModal(false)}
          onConfirm={async (reason) => {
            try {
              await onBulkReverseTransactions(selectedActiveTrx, reason);
              setSelectedRevIds([]);
              setShowBulkRevModal(false);
            } catch (err) {
              setShowBulkRevModal(false);
              showNotice(
                'Gagal Reversal Massal',
                err?.message || 'Terjadi kesalahan saat memproses reversal massal.'
              );
            }
          }}
        />
      )}

      {cropRawImage && (
        <ImageCropModal
          imageSrc={cropRawImage}
          onCancel={() => {
            if (cropRawImage.startsWith('blob:')) URL.revokeObjectURL(cropRawImage);
            setCropRawImage(null);
          }}
          onConfirmCrop={(croppedDataUrl) => {
            if (cropRawImage.startsWith('blob:')) URL.revokeObjectURL(cropRawImage);
            handleProcessUsageSheet(croppedDataUrl);
          }}
        />
      )}
    </div>
  );
}

// ============================================================================
// 10B. HALAMAN HISTORY HARIAN IN & OUT
// ============================================================================

function RiwayatHarianPage({
  items,
  transactions,
  canEditDailyHistory,
  onEditStockInTransaction,
  onEditUsageTransaction,
  onReverseTransaction,
}) {
  const [selectedDate, setSelectedDate] = useState(() => getTodayIso());
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showReversed, setShowReversed] = useState(true);
  const [editingStockInTrx, setEditingStockInTrx] = useState(null);
  const [editingUsageTrx, setEditingUsageTrx] = useState(null);
  const [reversingTrx, setReversingTrx] = useState(null);

  const todayIso = getTodayIso();
  const yesterdayIso = getOffsetDateIso(-1);

  const itemCodeMap = useMemo(() => {
    const map = new Map();
    items.forEach((it) => {
      map.set(it.id, it.itemCode || '');
    });
    return map;
  }, [items]);

  const dailyInOutTrx = useMemo(() => {
    return transactions.filter(
      (t) =>
        t.date === selectedDate && (t.type === 'MASUK' || t.type === 'PEMAKAIAN')
    );
  }, [transactions, selectedDate]);

  const activeInTrx = useMemo(
    () => dailyInOutTrx.filter((t) => t.type === 'MASUK' && !t.isReversed),
    [dailyInOutTrx]
  );

  const activeOutTrx = useMemo(
    () => dailyInOutTrx.filter((t) => t.type === 'PEMAKAIAN' && !t.isReversed),
    [dailyInOutTrx]
  );

  const totalInQty = useMemo(
    () => Number(activeInTrx.reduce((sum, t) => sum + Number(t.qty || 0), 0).toFixed(2)),
    [activeInTrx]
  );

  const totalOutQty = useMemo(
    () => Number(activeOutTrx.reduce((sum, t) => sum + Number(t.qty || 0), 0).toFixed(2)),
    [activeOutTrx]
  );

  const reversedCount = useMemo(
    () => dailyInOutTrx.filter((t) => t.isReversed).length,
    [dailyInOutTrx]
  );

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dailyInOutTrx.filter((trx) => {
      if (!showReversed && trx.isReversed) return false;
      if (typeFilter === 'IN' && trx.type !== 'MASUK') return false;
      if (typeFilter === 'OUT' && trx.type !== 'PEMAKAIAN') return false;
      if (q) {
        const code = (itemCodeMap.get(trx.itemId) || '').toLowerCase();
        const name = (trx.itemName || '').toLowerCase();
        const staff = (trx.staff || '').toLowerCase();
        const batch = (trx.batchCode || '').toLowerCase();
        const shift = (trx.shift || '').toLowerCase();
        const note = (trx.note || '').toLowerCase();
        if (
          !name.includes(q) &&
          !code.includes(q) &&
          !staff.includes(q) &&
          !batch.includes(q) &&
          !shift.includes(q) &&
          !note.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [dailyInOutTrx, showReversed, typeFilter, searchQuery, itemCodeMap]);

  const inCount = dailyInOutTrx.filter((t) => t.type === 'MASUK' && (showReversed || !t.isReversed)).length;
  const outCount = dailyInOutTrx.filter((t) => t.type === 'PEMAKAIAN' && (showReversed || !t.isReversed)).length;

  return (
    <div className="space-y-6 text-xs">
      {!canEditDailyHistory ? (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-3">
          <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-extrabold">Mode Lihat Saja (History IN & OUT)</p>
            <p className="text-[11px] text-amber-800 mt-0.5">
              Anda dapat memilih tanggal, memfilter IN / OUT, serta mencari nama barang atau petugas. Tombol <strong>Edit</strong> dan <strong>Reversal</strong> hanya aktif untuk Admin, Head Kitchen, atau staf yang diberi akses khusus.
            </p>
          </div>
        </div>
      ) : (
        <div className="p-3.5 rounded-2xl bg-emerald-50/80 border border-emerald-200 text-emerald-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <p className="font-bold">
              Akses Edit History Aktif — Anda dapat mengedit jumlah transaksi IN maupun OUT serta melakukan Reversal langsung dari halaman ini.
            </p>
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 border-b border-[#F1E8DC] pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#FAF5ED] border border-[#E5D7C4] flex items-center justify-center text-[#C88A3B] shrink-0">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-[#1C1512]">
                Riwayat Transaksi Harian — {formatFullDayDateID(selectedDate)}
              </h3>
              <p className="text-[11px] text-[#6E5D4F]">
                Pantau seluruh arus barang masuk (IN) dan pemakaian shift (OUT) per tanggal.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedDate(yesterdayIso)}
              className={`px-3 py-2 rounded-xl font-bold border transition-colors ${
                selectedDate === yesterdayIso
                  ? 'bg-[#1C1512] text-[#FAF5ED] border-[#1C1512]'
                  : 'bg-[#FAF5ED] text-[#5C4B3E] border-[#DFD2C0] hover:bg-[#F3E9DB]'
              }`}
            >
              Kemarin
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(todayIso)}
              className={`px-3 py-2 rounded-xl font-bold border transition-colors ${
                selectedDate === todayIso
                  ? 'bg-[#1C1512] text-[#FAF5ED] border-[#1C1512]'
                  : 'bg-[#FAF5ED] text-[#5C4B3E] border-[#DFD2C0] hover:bg-[#F3E9DB]'
              }`}
            >
              Hari Ini
            </button>
            <div className="inline-flex items-center gap-1.5 bg-white border border-[#DFD2C0] rounded-xl px-2.5 py-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#C88A3B]" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) setSelectedDate(e.target.value);
                }}
                className="bg-transparent text-slate-900 font-bold focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
            <p className="text-[11px] font-bold text-emerald-800">Total Barang Masuk (IN)</p>
            <p className="text-base font-extrabold text-emerald-950 mt-1">
              +{totalInQty} <span className="text-xs font-semibold text-emerald-700">unit</span>
            </p>
            <p className="text-[10px] text-emerald-700 mt-0.5">
              {activeInTrx.length} transaksi masuk aktif
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200">
            <p className="text-[11px] font-bold text-rose-800">Total Pemakaian (OUT)</p>
            <p className="text-base font-extrabold text-rose-950 mt-1">
              -{totalOutQty} <span className="text-xs font-semibold text-rose-700">unit</span>
            </p>
            <p className="text-[10px] text-rose-700 mt-0.5">
              {activeOutTrx.length} transaksi keluar aktif
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-[#FAF6F0] border border-[#E5D7C4]">
            <p className="text-[11px] font-bold text-[#6E5D4F]">Total Aktivitas Tanggal Ini</p>
            <p className="text-base font-extrabold text-[#1C1512] mt-1">
              {activeInTrx.length + activeOutTrx.length}{' '}
              <span className="text-xs font-semibold text-[#6E5D4F]">transaksi aktif</span>
            </p>
            <p className="text-[10px] text-[#6E5D4F] mt-0.5">
              {reversedCount > 0
                ? `${reversedCount} transaksi dibatalkan (Reversal)`
                : 'Tidak ada transaksi dibatalkan'}
            </p>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[#FAF5ED] border border-[#E5D7C4]">
            {[
              { id: 'ALL', label: `Semua (${inCount + outCount})` },
              { id: 'IN', label: `IN / Masuk (${inCount})` },
              { id: 'OUT', label: `OUT / Keluar (${outCount})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTypeFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg font-bold transition-all ${
                  typeFilter === tab.id
                    ? 'bg-[#1C1512] text-[#FAF5ED] shadow-2xs'
                    : 'text-[#6E5D4F] hover:text-[#1C1512]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 lg:justify-end">
            <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#5C4B3E] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showReversed}
                onChange={(e) => setShowReversed(e.target.checked)}
                className="w-3.5 h-3.5 rounded accent-[#C88A3B]"
              />
              <span>Tampilkan yang dibatalkan</span>
            </label>

            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-[#9E8870] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama barang, kode, atau petugas..."
                className="w-full pl-9 pr-8 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto border border-[#E5D7C4] rounded-xl">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gradient-to-r from-[#F9F3EA] to-[#F3E9DB] border-b border-[#E5D7C4] text-[#4A3B31]">
                <th className="py-2.5 px-3 font-semibold">Tipe</th>
                <th className="py-2.5 px-3 font-semibold">Nama Barang</th>
                <th className="py-2.5 px-3 font-semibold">Jumlah</th>
                <th className="py-2.5 px-3 font-semibold">Batch / Shift</th>
                <th className="py-2.5 px-3 font-semibold">Petugas</th>
                <th className="py-2.5 px-3 font-semibold">Catatan</th>
                <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredList.map((trx) => {
                const isIn = trx.type === 'MASUK';
                const itemCode = itemCodeMap.get(trx.itemId) || '';
                return (
                  <tr
                    key={trx.id}
                    className={
                      trx.isReversed ? 'opacity-55 bg-slate-50' : 'hover:bg-[#FAF6F0]/60'
                    }
                  >
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-extrabold border ${
                          isIn
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        {isIn ? 'IN • MASUK' : 'OUT • KELUAR'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-[#1C1512]">
                        {trx.itemName}
                        {trx.isReversed && (
                          <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px]">
                            Dibatalkan
                          </span>
                        )}
                      </div>
                      {itemCode && (
                        <div className="text-[10px] font-mono text-slate-400">{itemCode}</div>
                      )}
                    </td>
                    <td
                      className={`py-2.5 px-3 font-extrabold whitespace-nowrap ${
                        isIn ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {isIn ? `+${trx.qty}` : `-${trx.qty}`} {trx.unit}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {isIn ? (
                        <div>
                          <span className="font-mono text-[11px] font-semibold">
                            {trx.batchCode || '-'}
                          </span>
                          {trx.expiryDate && (
                            <span className="block text-[10px] text-slate-400">
                              Exp: {formatDateID(trx.expiryDate)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#FAF5ED] border border-[#E5D7C4] text-[#5C4B3E] font-bold text-[10px]">
                          Shift {trx.shift || '-'}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-700">{trx.staff}</td>
                    <td className="py-2.5 px-3 text-slate-500 max-w-xs truncate" title={trx.note}>
                      {trx.note || '-'}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      {trx.isReversed ? (
                        <span className="text-[11px] text-slate-400">-</span>
                      ) : canEditDailyHistory ? (
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (isIn) setEditingStockInTrx(trx);
                              else setEditingUsageTrx(trx);
                            }}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-bold ${
                              isIn
                                ? 'border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-800'
                                : 'border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800'
                            }`}
                            title={
                              isIn
                                ? 'Edit Jumlah Barang Masuk (IN)'
                                : 'Edit Jumlah Pemakaian (OUT)'
                            }
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setReversingTrx(trx)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-amber-50 text-amber-800 font-bold"
                            title="Buat Transaksi Pembalik (Reversal)"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reversal</span>
                          </button>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 text-slate-500 text-[10px] font-bold">
                          <Lock className="w-3 h-3" />
                          <span>Lihat Saja</span>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}

              {filteredList.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Tidak ada transaksi{' '}
                    {typeFilter === 'IN'
                      ? 'Barang Masuk (IN)'
                      : typeFilter === 'OUT'
                      ? 'Pemakaian (OUT)'
                      : 'IN / OUT'}{' '}
                    pada tanggal <strong>{formatDateID(selectedDate)}</strong>
                    {searchQuery.trim() ? ` untuk pencarian "${searchQuery.trim()}"` : ''}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editingStockInTrx && (
        <EditStockInDialog
          trx={editingStockInTrx}
          onCancel={() => setEditingStockInTrx(null)}
          onConfirm={async (updatedValues) => {
            await onEditStockInTransaction(editingStockInTrx, updatedValues);
            setEditingStockInTrx(null);
          }}
        />
      )}

      {editingUsageTrx && (
        <EditUsageDialog
          trx={editingUsageTrx}
          onCancel={() => setEditingUsageTrx(null)}
          onConfirm={async (updatedValues) => {
            await onEditUsageTransaction(editingUsageTrx, updatedValues);
            setEditingUsageTrx(null);
          }}
        />
      )}

      {reversingTrx && (
        <ReversalDialog
          trx={reversingTrx}
          onCancel={() => setReversingTrx(null)}
          onConfirm={async (reason) => {
            await onReverseTransaction(reversingTrx, reason);
            setReversingTrx(null);
          }}
        />
      )}
    </div>
  );
}

// ============================================================================
// 11. HALAMAN EVALUASI STOK MINGGUAN
// ============================================================================

function parsePhysicalStockText(rawText, items) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let detectedDate = '';
  if (lines.length > 0) {
    const dateMatch = lines[0].match(/\((\d{1,2})\/(\d{1,2})\/(\d{4})\)/);
    if (dateMatch) {
      const dd = dateMatch[1].padStart(2, '0');
      const mm = dateMatch[2].padStart(2, '0');
      const yyyy = dateMatch[3];
      detectedDate = `${yyyy}-${mm}-${dd}`;
    }
  }

  const updates = {};
  let matchedCount = 0;
  const unmatchedNames = [];

  lines.forEach((line) => {
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) return;

    const rawName = line.slice(0, colonIdx).trim();
    const rawValue = line.slice(colonIdx + 1).trim();
    if (!rawName || !rawValue) return;

    const numMatch = rawValue.match(/\d+(?:[.,]\d+)?/);
    if (!numMatch) return;

    const qty = Number(numMatch[0].replace(',', '.'));
    if (Number.isNaN(qty)) return;

    const found = findBestMatchingStockItem(items, '', rawName);
    if (found) {
      if (updates[found.id] === undefined) {
        matchedCount += 1;
      }
      updates[found.id] = String(qty);
    } else {
      unmatchedNames.push(`${rawName} (${qty})`);
    }
  });

  return { detectedDate, updates, matchedCount, unmatchedNames };
}

function EvaluasiMingguanPage({
  items,
  transactions,
  weeklyEvaluations,
  canApproveAudit,
  currentUser,
  onSaveWeeklyEvaluation,
  showNotice,
}) {
  const [startDate, setStartDate] = useState(() => getOffsetDateIso(-7));
  const [evalDate, setEvalDate] = useState(() => getTodayIso());
  const [physicalInputs, setPhysicalInputs] = useState(() => {
    const init = {};
    items.forEach((it) => {
      init[it.id] = String(it.stock);
    });
    return init;
  });
  const [reasons, setReasons] = useState({});
  const [applyAdjustmentChecked, setApplyAdjustmentChecked] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [savingEval, setSavingEval] = useState(false);
  const [evalError, setEvalError] = useState('');
  const [excelPreviewPayload, setExcelPreviewPayload] = useState(null);
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [cropRawImage, setCropRawImage] = useState(null);
  const [isScanningPhysical, setIsScanningPhysical] = useState(false);
  const [selectedHistoryWeekKey, setSelectedHistoryWeekKey] = useState('');

  const weeklyHistoryGroups = useMemo(() => {
    const groupMap = new Map();
    (weeklyEvaluations || []).forEach((ev) => {
      const periodStart = ev.period_start || ev.evaluation_date || '';
      const evaluationDate = ev.evaluation_date || ev.period_start || '';
      const key = `${periodStart}__${evaluationDate}`;
      if (!groupMap.has(key)) {
        groupMap.set(key, {
          key,
          periodStart,
          evaluationDate,
          evaluatedByName: ev.evaluated_by_name || '-',
          records: [],
        });
      }
      const group = groupMap.get(key);
      if ((!group.evaluatedByName || group.evaluatedByName === '-') && ev.evaluated_by_name) {
        group.evaluatedByName = ev.evaluated_by_name;
      }
      group.records.push(ev);
    });

    return Array.from(groupMap.values())
      .map((g) => ({
        ...g,
        records: [...g.records].sort((a, b) =>
          String(a.item_name || '').localeCompare(String(b.item_name || ''), 'id')
        ),
        matchCount: g.records.filter((r) => Number(r.variance) === 0).length,
        diffCount: g.records.filter((r) => Number(r.variance) !== 0).length,
      }))
      .sort((a, b) => {
        if (b.evaluationDate !== a.evaluationDate) {
          return String(b.evaluationDate).localeCompare(String(a.evaluationDate));
        }
        return String(b.periodStart).localeCompare(String(a.periodStart));
      });
  }, [weeklyEvaluations]);

  const activeHistoryWeek =
    weeklyHistoryGroups.find((g) => g.key === selectedHistoryWeekKey) ||
    weeklyHistoryGroups[0] ||
    null;

  useEffect(() => {
    setPhysicalInputs((prev) => {
      const next = { ...prev };
      items.forEach((it) => {
        if (next[it.id] === undefined) {
          next[it.id] = String(it.stock);
        }
      });
      return next;
    });
  }, [items]);

  const dateList = getDateRangeList(startDate, evalDate);
  const firstDateSlash = formatDateSlash(dateList[0]);
  const lastDateSlash = formatDateSlash(dateList[dateList.length - 1]);

  const evalRows = items.map((it) => {
    const dailyLedger = buildDailyLedgerForItem(it, transactions, dateList);
    const totalIn = dailyLedger.reduce((s, d) => s + d.inQty, 0);
    const totalOut = dailyLedger.reduce((s, d) => s + d.outQty, 0);
    const systemStock = Number(it.stock || 0);
    const rawVal = physicalInputs[it.id];
    const physicalStock =
      rawVal !== undefined && rawVal !== '' ? Number(rawVal) : systemStock;
    const diff = Number((physicalStock - systemStock).toFixed(2));
    return {
      item: it,
      dailyLedger,
      totalIn,
      totalOut,
      systemStock,
      physicalStock,
      diff,
      reason: reasons[it.id] || '',
    };
  });

  const rowsWithDiff = evalRows.filter((r) => r.diff !== 0);

  const handleApplyPasteText = () => {
    if (!pasteText.trim()) return;
    setEvalError('');
    const { detectedDate, updates, matchedCount, unmatchedNames } =
      parsePhysicalStockText(pasteText, items);

    if (detectedDate) {
      setEvalDate(detectedDate);
    }

    if (matchedCount > 0) {
      setPhysicalInputs((prev) => ({ ...prev, ...updates }));
    }

    const dateInfo = detectedDate
      ? ` Tanggal evaluasi otomatis diset ke ${formatDateID(detectedDate)}.`
      : '';
    const unmatchedInfo =
      unmatchedNames.length > 0
        ? ` (${unmatchedNames.length} barang tidak cocok: ${unmatchedNames.join(', ')})`
        : '';

    showNotice(
      matchedCount > 0 ? 'List Stok Fisik Diterapkan' : 'Tidak Ada Barang yang Cocok',
      matchedCount > 0
        ? `${matchedCount} barang berhasil terisi ke kolom Stok Fisik.${dateInfo}${unmatchedInfo}`
        : `Tidak ditemukan nama barang yang cocok dari teks yang ditempel.${dateInfo}${unmatchedInfo}`
    );

    if (matchedCount > 0 || detectedDate) {
      setPasteText('');
      setShowPasteModal(false);
    }
  };

  const handleUploadPhysicalSheet = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    setCropRawImage(objectUrl);
    e.target.value = '';
  };

  const handleProcessPhysicalSheet = async (croppedDataUrl) => {
    setCropRawImage(null);
    setIsScanningPhysical(true);
    setEvalError('');
    try {
      const catalogListText = items
        .map((i) => `- Kode: "${i.itemCode}", Nama: "${i.name}", Satuan: "${i.unit}"`)
        .join('\n');

      const prompt = `Kamu membaca foto lembar stok fisik dapur APK Salatiga dengan kolom: NAMA ITEM | OUT | TOTAL | UNIT.

ATURAN WAJIB:
1. Baca setiap baris dari atas ke bawah.
2. Ambil angka akhir stok fisik dari kolom TOTAL (jika TOTAL kosong, ambil angka di kolom OUT jika ada). Abaikan baris yang sama-sama kosong.
3. Ubah koma desimal menjadi titik (contoh: 4,5 menjadi 4.5).
4. Cocokkan HANYA dengan daftar barang resmi database berikut (gunakan exact itemCode dan name):
${catalogListText}

Kembalikan JSON valid tanpa markdown tambahan:
{
  "detectedItems": [
    { "itemCode": "kode persis", "name": "nama persis", "qty": 78, "unit": "satuan" }
  ]
}`;

      const res = await scanImageWithGemini(croppedDataUrl, prompt);
      const detected = Array.isArray(res?.detectedItems) ? res.detectedItems : [];

      const updates = {};
      let matchedCount = 0;
      const unmatchedNames = [];

      detected.forEach((det) => {
        const rawQty = det?.qty;
        if (rawQty === undefined || rawQty === null || String(rawQty).trim() === '') return;
        const parsedQty = Number(String(rawQty).replace(',', '.').trim());
        if (Number.isNaN(parsedQty) || parsedQty < 0) return;

        const found = findBestMatchingStockItem(items, det?.itemCode, det?.name);
        if (found) {
          if (updates[found.id] === undefined) {
            matchedCount += 1;
          }
          updates[found.id] = String(parsedQty);
        } else if (det?.name) {
          unmatchedNames.push(`${det.name} (${parsedQty})`);
        }
      });

      if (matchedCount > 0) {
        setPhysicalInputs((prev) => ({ ...prev, ...updates }));
      }

      const unmatchedInfo =
        unmatchedNames.length > 0
          ? ` (${unmatchedNames.length} barang tidak cocok: ${unmatchedNames.join(', ')})`
          : '';

      showNotice(
        matchedCount > 0 ? 'Scan Lembar Stok Fisik Selesai' : 'Tidak Ada Data Terbaca',
        matchedCount > 0
          ? `${matchedCount} barang berhasil diisi ke kolom Stok Fisik.${unmatchedInfo} Silakan periksa kembali sebelum menyimpan.`
          : `Tidak ditemukan item yang cocok dari hasil scan foto.${unmatchedInfo}`
      );
    } catch (err) {
      const msg = err?.message || 'Gagal membaca foto lembar stok fisik.';
      setEvalError(msg);
      showNotice('Scan Foto Gagal', msg);
    } finally {
      setIsScanningPhysical(false);
    }
  };

  const buildWeeklyExcelPayload = () => ({
    filename: `Evaluasi_Mingguan_APK_Salatiga_${evalDate}.xls`,
    headerTitle: 'APK SALATIGA',
    rightGroupTitle: `EVALUASI (${lastDateSlash})`,
    rightColumns: ['STOK FISIK', 'SELISIH', 'KETERANGAN'],
    dateList,
    rows: evalRows.map((r) => ({
      itemName: r.item.name,
      unit: r.item.unit,
      dailyLedger: r.dailyLedger,
      rightCells: [
        { value: r.physicalStock, bold: true },
        { value: r.diff > 0 ? `+${r.diff}` : r.diff, bold: true },
        { value: r.reason || (r.diff === 0 ? 'Sesuai' : '-'), align: 'left' },
      ],
    })),
  });

  return (
    <div className="space-y-6 text-xs">
      {!canApproveAudit && (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 flex items-center gap-2.5">
          <Lock className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Anda login sebagai <strong>{currentUser.role}</strong>. Halaman ini dalam{' '}
            <strong>Mode Lihat Saja</strong>. Evaluasi & penyesuaian stok hanya dapat dikonfirmasi oleh{' '}
            <strong>Admin</strong> atau <strong>Head Kitchen</strong>.
          </span>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[#F1E8DC] pb-4">
          <div>
            <h3 className="text-sm font-extrabold text-[#1C1512]">
              Evaluasi Mingguan — Pencocokan Stok Sistem vs Fisik
            </h3>
            <p className="text-[11px] text-[#6E5D4F]">
              Rekam hasil hitungan fisik mingguan ke database <code>weekly_evaluations</code> dan opsional sesuaikan stok sistem.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 bg-[#FAF5ED] border border-[#E5D7C4] px-2.5 py-1.5 rounded-xl">
              <span className="text-slate-500 font-semibold">Dari:</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="bg-transparent text-slate-900 font-bold focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-1.5 bg-[#FAF5ED] border border-[#E5D7C4] px-2.5 py-1.5 rounded-xl">
              <span className="text-slate-500 font-semibold">Evaluasi:</span>
              <input
                type="date"
                value={evalDate}
                onChange={(e) => setEvalDate(e.target.value)}
                className="bg-transparent text-slate-900 font-bold focus:outline-none"
              />
            </div>

            <button
              type="button"
              disabled={!canApproveAudit}
              onClick={() => setShowPasteModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#C88A3B] bg-amber-50 hover:bg-amber-100 text-[#1C1512] font-bold disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <ClipboardCheck className="w-3.5 h-3.5 text-[#C88A3B]" />
              <span>Tempel List Teks</span>
            </button>

            <label
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1C1512] hover:bg-[#2F231E] text-[#FAF5ED] font-bold ${
                !canApproveAudit || isScanningPhysical
                  ? 'opacity-50 cursor-not-allowed pointer-events-none'
                  : 'cursor-pointer'
              }`}
            >
              {isScanningPhysical ? (
                <RefreshCw className="w-3.5 h-3.5 text-[#D9A760] animate-spin" />
              ) : (
                <Camera className="w-3.5 h-3.5 text-[#D9A760]" />
              )}
              <span>
                {isScanningPhysical
                  ? 'Memindai Foto...'
                  : 'Upload Foto Lembar Fisik'}
              </span>
              <input
                type="file"
                accept="image/*"
                disabled={!canApproveAudit || isScanningPhysical}
                onChange={handleUploadPhysicalSheet}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={() => setExcelPreviewPayload(buildWeeklyExcelPayload())}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D8CBB8] bg-[#FAF5ED] hover:bg-[#F3E9DB] text-[#1C1512] font-bold"
            >
              <Eye className="w-3.5 h-3.5 text-[#C88A3B]" />
              <span>Preview Excel</span>
            </button>

            <button
              type="button"
              onClick={() => {
                downloadApkSalatigaExcel(buildWeeklyExcelPayload());
                showNotice('Excel Diunduh', 'Laporan Evaluasi Mingguan APK Salatiga berhasil diunduh.');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Unduh Excel</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[62vh] border border-[#E5D7C4] rounded-xl">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-gradient-to-r from-[#F9F3EA] to-[#F3E9DB] border-b border-[#E5D7C4] text-[#4A3B31]">
                <th className="py-2.5 px-3 font-semibold">Kode / Nama Barang</th>
                <th className="py-2.5 px-3 font-semibold text-center">In (Tgl)</th>
                <th className="py-2.5 px-3 font-semibold text-center">Out (Tgl)</th>
                <th className="py-2.5 px-3 font-semibold text-center">End Sistem (Tgl)</th>
                <th className="py-2.5 px-3 font-semibold w-28">Stok Fisik</th>
                <th className="py-2.5 px-3 font-semibold text-center">Selisih</th>
                <th className="py-2.5 px-3 font-semibold">Keterangan / Alasan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {evalRows.map((r) => (
                <tr
                  key={r.item.id}
                  className={r.diff !== 0 ? 'bg-amber-50/50' : 'hover:bg-[#FAF6F0]/60'}
                >
                  <td className="py-2.5 px-3">
                    <p className="font-bold text-[#1C1512]">{r.item.name}</p>
                    <p className="text-[10px] font-mono text-slate-400">
                      {r.item.itemCode} • {r.item.unit}
                    </p>
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className="font-bold text-emerald-700">+{r.totalIn}</span>
                    <span className="block text-[10px] text-slate-400">
                      ({firstDateSlash}-{lastDateSlash})
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className="font-bold text-rose-600">-{r.totalOut}</span>
                    <span className="block text-[10px] text-slate-400">
                      ({firstDateSlash}-{lastDateSlash})
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className="font-extrabold text-[#1C1512]">
                      {r.systemStock} {r.item.unit}
                    </span>
                    <span className="block text-[10px] text-slate-400">({lastDateSlash})</span>
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      disabled={!canApproveAudit}
                      value={physicalInputs[r.item.id] ?? r.systemStock}
                      onChange={(e) =>
                        setPhysicalInputs((prev) => ({
                          ...prev,
                          [r.item.id]: e.target.value,
                        }))
                      }
                      className="w-full px-2.5 py-1.5 bg-white text-slate-900 border border-[#DFD2C0] rounded-lg font-extrabold disabled:bg-slate-100"
                    />
                  </td>
                  <td className="py-2.5 px-3 text-center font-extrabold">
                    {r.diff === 0 ? (
                      <span className="text-emerald-700">0</span>
                    ) : r.diff < 0 ? (
                      <span className="text-rose-600">{r.diff}</span>
                    ) : (
                      <span className="text-amber-700">+{r.diff}</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      type="text"
                      disabled={!canApproveAudit}
                      value={r.reason}
                      onChange={(e) =>
                        setReasons((prev) => ({ ...prev, [r.item.id]: e.target.value }))
                      }
                      placeholder={r.diff !== 0 ? 'Wajib isi alasan selisih...' : 'Sesuai'}
                      className="w-full px-2.5 py-1.5 bg-white text-slate-900 border border-[#DFD2C0] rounded-lg disabled:bg-slate-100"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {evalError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{evalError}</span>
          </div>
        )}

        {canApproveAudit && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
            <label className="inline-flex items-center gap-2 font-bold text-[#4A3B31] cursor-pointer">
              <input
                type="checkbox"
                checked={applyAdjustmentChecked}
                onChange={(e) => setApplyAdjustmentChecked(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300"
              />
              <span>
                Juga sesuaikan stok sistem mengikuti Stok Fisik ({rowsWithDiff.length} item berselisih)
              </span>
            </label>

            <button
              type="button"
              disabled={savingEval}
              onClick={() => {
                setEvalError('');
                setShowConfirmModal(true);
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1C1512] hover:bg-[#2F231E] disabled:opacity-50 text-[#FAF5ED] font-extrabold shadow-2xs"
            >
              <Check className="w-4 h-4 text-[#D9A760]" />
              <span>
                {savingEval
                  ? 'Menyimpan Evaluasi...'
                  : 'Simpan Laporan Evaluasi Mingguan'}
              </span>
            </button>
          </div>
        )}
      </div>

      {weeklyHistoryGroups.length > 0 && activeHistoryWeek && (
        <div className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-[#1C1512]">
                Riwayat Evaluasi Mingguan Tersimpan (weekly_evaluations)
              </h3>
              <p className="text-[11px] text-[#6E5D4F]">
                Pilih minggu untuk meninjau ulang hasil pencocokan stok atau mengunduh arsip Excel.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={activeHistoryWeek.key}
                onChange={(e) => setSelectedHistoryWeekKey(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#DFD2C0] bg-[#FAF5ED] text-[#1C1512] font-bold text-xs focus:outline-none focus:ring-2 focus:ring-[#C88A3B]/35"
                aria-label="Pilih minggu evaluasi"
              >
                {weeklyHistoryGroups.map((g) => (
                  <option key={g.key} value={g.key}>
                    Minggu: {formatDateID(g.periodStart)} s/d {formatDateID(g.evaluationDate)} ({g.records.length} item)
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  downloadWeeklyEvaluationHistoryExcel(activeHistoryWeek);
                  showNotice(
                    'Excel Riwayat Diunduh',
                    `Arsip evaluasi ${formatDateID(activeHistoryWeek.periodStart)} s/d ${formatDateID(activeHistoryWeek.evaluationDate)} berhasil diunduh.`
                  );
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Unduh Excel</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="px-2.5 py-1 rounded-full bg-[#FAF5ED] border border-[#E5D7C4] text-[#5C4B3E] font-semibold">
              Tgl Evaluasi: <strong className="text-[#1C1512]">{formatDateID(activeHistoryWeek.evaluationDate)}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-full bg-[#FAF5ED] border border-[#E5D7C4] text-[#5C4B3E] font-semibold">
              Petugas: <strong className="text-[#1C1512]">{activeHistoryWeek.evaluatedByName}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold">
              Sesuai: {activeHistoryWeek.matchCount} item
            </span>
            <span className="px-2.5 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-700 font-bold">
              Selisih: {activeHistoryWeek.diffCount} item
            </span>
          </div>

          <div className="overflow-x-auto overflow-y-auto max-h-[380px] border border-[#E5D7C4] rounded-xl relative">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10">
                <tr className="bg-[#FAF5ED] border-b border-[#E5D7C4] text-[#5C4B3E]">
                  <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Nama Barang</th>
                  <th className="py-2.5 px-3 font-semibold text-center bg-[#FAF5ED]">Satuan</th>
                  <th className="py-2.5 px-3 font-semibold text-right bg-[#FAF5ED]">Stok Sistem</th>
                  <th className="py-2.5 px-3 font-semibold text-right bg-[#FAF5ED]">Stok Fisik</th>
                  <th className="py-2.5 px-3 font-semibold text-right bg-[#FAF5ED]">Selisih</th>
                  <th className="py-2.5 px-3 font-semibold bg-[#FAF5ED]">Keterangan</th>
                  <th className="py-2.5 px-3 font-semibold text-center bg-[#FAF5ED]">Penyesuaian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeHistoryWeek.records.map((ev) => {
                  const varianceNum = Number(ev.variance);
                  return (
                    <tr
                      key={ev.id}
                      className={varianceNum !== 0 ? 'bg-amber-50/40' : ''}
                    >
                      <td className="py-2 px-3 font-bold text-[#1C1512]">
                        {ev.item_name || 'Barang'}
                        {ev.item_unit && (
                          <span className="ml-1.5 text-[10px] font-semibold text-slate-400">
                            ({ev.item_unit})
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-center text-slate-600">
                        {ev.item_unit || '-'}
                      </td>
                      <td className="py-2 px-3 text-right font-semibold text-slate-700">
                        {ev.system_stock}
                      </td>
                      <td className="py-2 px-3 text-right font-bold text-[#1C1512]">
                        {ev.physical_stock}
                      </td>
                      <td
                        className={`py-2 px-3 text-right font-extrabold ${
                          varianceNum === 0
                            ? 'text-emerald-700'
                            : varianceNum < 0
                            ? 'text-rose-600'
                            : 'text-amber-700'
                        }`}
                      >
                        {varianceNum > 0 ? `+${ev.variance}` : ev.variance}
                      </td>
                      <td className="py-2 px-3 text-slate-600">{ev.reason || '-'}</td>
                      <td className="py-2 px-3 text-center">
                        {ev.adjustment_applied ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                            Ya
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 text-[10px] font-semibold">
                            Tidak
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showConfirmModal && (
        <ConfirmDialog
          title="Simpan Laporan Evaluasi Mingguan?"
          message={
            applyAdjustmentChecked && rowsWithDiff.length > 0
              ? `Evaluasi akan dicatat ke database DAN ${rowsWithDiff.length} barang yang berselisih akan disesuaikan otomatis mengikuti Stok Fisik melalui RPC record_stock_adjustment. Lanjutkan?`
              : 'Hasil hitung fisik evaluasi mingguan akan disimpan ke tabel weekly_evaluations tanpa mengubah stok sistem. Lanjutkan?'
          }
          confirmText="Ya, Simpan Evaluasi"
          onCancel={() => setShowConfirmModal(false)}
          onConfirm={async () => {
            setShowConfirmModal(false);
            setSavingEval(true);
            try {
              await onSaveWeeklyEvaluation({
                startDate,
                evalDate,
                rows: evalRows,
                applyStockAdjustment: applyAdjustmentChecked,
              });
            } catch (err) {
              setEvalError(err.message || 'Gagal menyimpan evaluasi mingguan.');
            } finally {
              setSavingEval(false);
            }
          }}
        />
      )}

      {excelPreviewPayload && (
        <ExcelPreviewModal
          payload={excelPreviewPayload}
          onClose={() => setExcelPreviewPayload(null)}
          onDownload={() => {
            downloadApkSalatigaExcel(excelPreviewPayload);
            setExcelPreviewPayload(null);
            showNotice('Excel Diunduh', 'File Excel Evaluasi Mingguan berhasil diunduh.');
          }}
        />
      )}

      {showPasteModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-[#E5D7C4] space-y-4 text-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-[#1C1512]">
                  Tempel List Teks Stok Fisik (WhatsApp)
                </h3>
                <p className="text-[11px] text-[#6E5D4F] mt-0.5">
                  Format: <code>NAMA BARANG : QTY SATUAN</code>. Baris pertama opsional dapat berisi tanggal <code>(dd/mm/yyyy)</code> untuk otomatis mengatur tanggal evaluasi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPasteModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
                aria-label="Tutup modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <textarea
              rows={9}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={`Stock Fisik (20/12/2026) :\n\nAYAM GEPREK : 78 pcs\nAYAM KREMES: 51 pcs\nSAUCE KARE : 4,5 kg\nGARAM NGOHIONG : 1,5 kg\nTELUR : 0 btr`}
              className="w-full p-3 rounded-xl border border-[#DFD2C0] bg-[#FAF5ED]/40 text-slate-900 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#C88A3B]/40"
            />

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowPasteModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!pasteText.trim()}
                onClick={handleApplyPasteText}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C88A3B] hover:bg-[#B57A2E] text-[#1C1512] font-extrabold disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Terapkan ke Tabel Fisik</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {cropRawImage && (
        <ImageCropModal
          imageSrc={cropRawImage}
          onCancel={() => {
            if (cropRawImage.startsWith('blob:')) URL.revokeObjectURL(cropRawImage);
            setCropRawImage(null);
          }}
          onConfirmCrop={(croppedDataUrl) => {
            if (cropRawImage.startsWith('blob:')) URL.revokeObjectURL(cropRawImage);
            handleProcessPhysicalSheet(croppedDataUrl);
          }}
        />
      )}
    </div>
  );
}

// ============================================================================
// 12. HALAMAN STOCK OPNAME BULANAN
// ============================================================================

function StockOpnamePage({
  items,
  transactions,
  soHistory,
  canApproveAudit,
  currentUser,
  onFinalizeSO,
  showNotice,
}) {
  const [startDate, setStartDate] = useState(() => getStartOfMonthIso());
  const [soDate, setSoDate] = useState(() => getTodayIso());
  const [physicalInputs, setPhysicalInputs] = useState(() => {
    const init = {};
    items.forEach((it) => {
      init[it.id] = String(it.stock);
    });
    return init;
  });
  const [adjustToSystem, setAdjustToSystem] = useState(true);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [soError, setSoError] = useState('');
  const [selectedArchive, setSelectedArchive] = useState(null);
  const [excelPreviewPayload, setExcelPreviewPayload] = useState(null);

  useEffect(() => {
    setPhysicalInputs((prev) => {
      const next = { ...prev };
      items.forEach((it) => {
        if (next[it.id] === undefined) {
          next[it.id] = String(it.stock);
        }
      });
      return next;
    });
  }, [items]);

  const dateList = getDateRangeList(startDate, soDate);
  const firstDateSlash = formatDateSlash(dateList[0]);
  const lastDateSlash = formatDateSlash(dateList[dateList.length - 1]);
  const periodLabel = formatMonthYearID(soDate);

  const soRows = items.map((it) => {
    const dailyLedger = buildDailyLedgerForItem(it, transactions, dateList);
    const totalIn = dailyLedger.reduce((s, d) => s + d.inQty, 0);
    const totalOut = dailyLedger.reduce((s, d) => s + d.outQty, 0);
    const systemStock = Number(it.stock || 0);
    const rawVal = physicalInputs[it.id];
    const physicalStock =
      rawVal !== undefined && rawVal !== '' ? Number(rawVal) : systemStock;
    const diff = Number((physicalStock - systemStock).toFixed(2));
    return {
      item: it,
      dailyLedger,
      totalIn,
      totalOut,
      systemStock,
      physicalStock,
      diff,
      status: diff === 0 ? 'Sesuai' : diff < 0 ? 'Kurang' : 'Lebih',
    };
  });

  const buildSOExcelPayload = () => ({
    filename: `Stock_Opname_APK_Salatiga_${soDate}.xls`,
    headerTitle: 'APK SALATIGA',
    rightGroupTitle: `SO (${lastDateSlash})`,
    rightColumns: ['STOK FISIK', 'SELISIH', 'STATUS'],
    dateList,
    rows: soRows.map((r) => ({
      itemName: r.item.name,
      unit: r.item.unit,
      dailyLedger: r.dailyLedger,
      rightCells: [
        { value: r.physicalStock, bold: true },
        { value: r.diff > 0 ? `+${r.diff}` : r.diff, bold: true },
        { value: r.status },
      ],
    })),
  });

  return (
    <div className="space-y-6 text-xs">
      {!canApproveAudit && (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 flex items-center gap-2.5">
          <Lock className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Anda login sebagai <strong>{currentUser.role}</strong>. Halaman ini dalam{' '}
            <strong>Mode Lihat Saja</strong>. Laporan Stock Opname hanya dapat dikunci oleh{' '}
            <strong>Admin</strong> atau <strong>Head Kitchen</strong>.
          </span>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[#F1E8DC] pb-4">
          <div>
            <h3 className="text-sm font-extrabold text-[#1C1512]">
              Stock Opname Bulanan — Periode {periodLabel}
            </h3>
            <p className="text-[11px] text-[#6E5D4F]">
              Masukkan hasil hitung fisik seluruh bahan Basah & Kering untuk dikunci permanen ke database.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 bg-[#FAF5ED] border border-[#E5D7C4] px-2.5 py-1.5 rounded-xl">
              <span className="text-slate-500 font-semibold">Mulai:</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="bg-transparent text-slate-900 font-bold focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-1.5 bg-[#FAF5ED] border border-[#E5D7C4] px-2.5 py-1.5 rounded-xl">
              <span className="text-slate-500 font-semibold">Tanggal SO:</span>
              <input
                type="date"
                value={soDate}
                onChange={(e) => setSoDate(e.target.value)}
                className="bg-transparent text-slate-900 font-bold focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => setExcelPreviewPayload(buildSOExcelPayload())}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D8CBB8] bg-[#FAF5ED] hover:bg-[#F3E9DB] text-[#1C1512] font-bold"
            >
              <Eye className="w-3.5 h-3.5 text-[#C88A3B]" />
              <span>Preview Excel</span>
            </button>

            <button
              type="button"
              onClick={() => {
                downloadApkSalatigaExcel(buildSOExcelPayload());
                showNotice('Excel Diunduh', 'Laporan Stock Opname APK Salatiga berhasil diunduh.');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Unduh Excel</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[62vh] border border-[#E5D7C4] rounded-xl">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-gradient-to-r from-[#F9F3EA] to-[#F3E9DB] border-b border-[#E5D7C4] text-[#4A3B31]">
                <th className="py-2.5 px-3 font-semibold">Kode / Nama Barang</th>
                <th className="py-2.5 px-3 font-semibold text-center">In (Tgl)</th>
                <th className="py-2.5 px-3 font-semibold text-center">Out (Tgl)</th>
                <th className="py-2.5 px-3 font-semibold text-center">End Sistem (Tgl)</th>
                <th className="py-2.5 px-3 font-semibold w-28">Stok Fisik</th>
                <th className="py-2.5 px-3 font-semibold text-center">Selisih</th>
                <th className="py-2.5 px-3 font-semibold text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {soRows.map((r) => (
                <tr
                  key={r.item.id}
                  className={r.diff !== 0 ? 'bg-amber-50/50' : 'hover:bg-[#FAF6F0]/60'}
                >
                  <td className="py-2.5 px-3">
                    <p className="font-bold text-[#1C1512]">{r.item.name}</p>
                    <p className="text-[10px] font-mono text-slate-400">
                      {r.item.itemCode} • {r.item.unit}
                    </p>
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className="font-bold text-emerald-700">+{r.totalIn}</span>
                    <span className="block text-[10px] text-slate-400">
                      ({firstDateSlash}-{lastDateSlash})
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className="font-bold text-rose-600">-{r.totalOut}</span>
                    <span className="block text-[10px] text-slate-400">
                      ({firstDateSlash}-{lastDateSlash})
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className="font-extrabold text-[#1C1512]">
                      {r.systemStock} {r.item.unit}
                    </span>
                    <span className="block text-[10px] text-slate-400">({lastDateSlash})</span>
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      disabled={!canApproveAudit}
                      value={physicalInputs[r.item.id] ?? r.systemStock}
                      onChange={(e) =>
                        setPhysicalInputs((prev) => ({
                          ...prev,
                          [r.item.id]: e.target.value,
                        }))
                      }
                      className="w-full px-2.5 py-1.5 bg-white text-slate-900 border border-[#DFD2C0] rounded-lg font-extrabold disabled:bg-slate-100"
                    />
                  </td>
                  <td className="py-2.5 px-3 text-center font-extrabold">
                    {r.diff === 0 ? (
                      <span className="text-emerald-700">0</span>
                    ) : r.diff < 0 ? (
                      <span className="text-rose-600">{r.diff}</span>
                    ) : (
                      <span className="text-amber-700">+{r.diff}</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        r.diff === 0
                          ? 'bg-emerald-50 text-emerald-700'
                          : r.diff < 0
                          ? 'bg-rose-50 text-rose-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {r.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {soError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{soError}</span>
          </div>
        )}

        {canApproveAudit && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
            <label className="inline-flex items-center gap-2 font-bold text-[#4A3B31] cursor-pointer">
              <input
                type="checkbox"
                checked={adjustToSystem}
                onChange={(e) => setAdjustToSystem(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300"
              />
              <span>Sesuaikan stok sistem mengikuti hasil Stok Fisik SO saat dikunci</span>
            </label>

            <button
              type="button"
              disabled={finalizing}
              onClick={() => {
                setSoError('');
                setShowConfirmModal(true);
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1C1512] hover:bg-[#2F231E] disabled:opacity-50 text-[#FAF5ED] font-extrabold shadow-2xs"
            >
              <ClipboardCheck className="w-4 h-4 text-[#D9A760]" />
              <span>
                {finalizing
                  ? 'Mengunci Laporan SO...'
                  : 'Selesaikan & Kunci Laporan Stock Opname'}
              </span>
            </button>
          </div>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-[#E5D7C4] p-5 shadow-2xs space-y-3">
        <h3 className="text-sm font-extrabold text-[#1C1512]">
          Arsip Stock Opname Bulanan (stock_opname_sessions)
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {soHistory.map((arch) => (
            <div
              key={arch.id}
              className="p-4 rounded-xl border border-[#E5D7C4] bg-[#FAF6F0]/70 flex items-center justify-between gap-3"
            >
              <div>
                <p className="font-extrabold text-[#1C1512]">SO {arch.period}</p>
                <p className="text-[11px] text-slate-500">
                  Tanggal: {formatDateID(arch.date)} • Oleh: {arch.staff}
                </p>
                <p className="text-[11px] mt-1 font-semibold text-slate-700">
                  Sesuai: {arch.matchedCount} item • Selisih: {arch.discrepancyCount} item
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedArchive(arch)}
                className="px-3 py-1.5 rounded-xl bg-white border border-[#D8CBB8] hover:bg-[#F3E9DB] font-bold text-[#1C1512]"
              >
                Detail SO
              </button>
            </div>
          ))}
          {soHistory.length === 0 && (
            <p className="text-slate-400 py-4">Belum ada arsip Stock Opname bulanan di database.</p>
          )}
        </div>
      </div>

      {showConfirmModal && (
        <ConfirmDialog
          title={`Kunci Stock Opname ${periodLabel}?`}
          message="Laporan Stock Opname akan disimpan ke tabel stock_opname_sessions & stock_opname_items melalui RPC finalize_stock_opname. Lanjutkan?"
          confirmText="Ya, Kunci Laporan SO"
          onCancel={() => setShowConfirmModal(false)}
          onConfirm={async () => {
            setShowConfirmModal(false);
            setFinalizing(true);
            try {
              await onFinalizeSO({
                startDate,
                soDate,
                periodLabel,
                adjustToSystem,
                rows: soRows,
              });
            } catch (err) {
              setSoError(err.message || 'Gagal mengunci laporan Stock Opname.');
            } finally {
              setFinalizing(false);
            }
          }}
        />
      )}

      {selectedArchive && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-extrabold text-slate-900 text-sm">
                  Arsip Stock Opname — {selectedArchive.period}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Tanggal: {formatDateID(selectedArchive.date)} • Petugas: {selectedArchive.staff}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedArchive(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="max-h-72 overflow-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3">Nama Barang</th>
                    <th className="py-2 px-3 text-right">Sistem</th>
                    <th className="py-2 px-3 text-right">Fisik</th>
                    <th className="py-2 px-3 text-right">Selisih</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedArchive.items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-3 font-bold">{it.itemName}</td>
                      <td className="py-2 px-3 text-right">
                        {it.systemStock} {it.unit}
                      </td>
                      <td className="py-2 px-3 text-right font-bold">
                        {it.physicalStock} {it.unit}
                      </td>
                      <td className="py-2 px-3 text-right font-bold">{it.diff}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedArchive(null)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white font-semibold"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {excelPreviewPayload && (
        <ExcelPreviewModal
          payload={excelPreviewPayload}
          onClose={() => setExcelPreviewPayload(null)}
          onDownload={() => {
            downloadApkSalatigaExcel(excelPreviewPayload);
            setExcelPreviewPayload(null);
            showNotice('Excel Diunduh', 'File Excel Stock Opname berhasil diunduh.');
          }}
        />
      )}
    </div>
  );
}

// ============================================================================
// 13. KOMPONEN MODAL PENDUKUNG (MOBILE TOUCH CROP + EDIT BARANG MASUK + CLOUD API KEY)
// ============================================================================

function ExcelPreviewModal({ payload, onClose, onDownload }) {
  const { headerTitle, rightGroupTitle, rightColumns, dateList, rows } = payload;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/65 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-6xl w-full p-5 shadow-2xl border border-slate-200 flex flex-col max-h-[90vh] space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              Preview Format Excel — {headerTitle}
            </h3>
            <p className="text-[11px] text-slate-500">
              Periode: {formatDateSlash(dateList[0])} s/d{' '}
              {formatDateSlash(dateList[dateList.length - 1])}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onDownload}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Unduh File Excel (.xls)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto border border-slate-300 rounded-xl">
          <table className="w-full text-[11px] border-collapse">
            <thead>
              <tr>
                <th className="bg-[#a6a6a6] border border-slate-600 px-2.5 py-1.5 text-left font-bold">
                  {headerTitle}
                </th>
                <th
                  colSpan={1 + dateList.length * 4 + rightColumns.length}
                  className="bg-[#f2f2f2] border border-slate-600 px-2.5 py-1.5 text-left font-bold"
                >
                  TANGGAL: {formatDateSlash(dateList[0])} s/d{' '}
                  {formatDateSlash(dateList[dateList.length - 1])}
                </th>
              </tr>
              <tr>
                <th className="bg-[#d9d9d9] border border-slate-600 px-2.5 py-1.5 text-left font-bold">
                  TANGGAL
                </th>
                <th className="bg-[#d9d9d9] border border-slate-600 px-2 py-1.5"></th>
                {dateList.map((d) => (
                  <th
                    key={d}
                    colSpan={4}
                    className="bg-[#6aa84f] border border-slate-600 px-2 py-1.5 text-center font-bold text-slate-900"
                  >
                    {formatDateSlash(d)}
                  </th>
                ))}
                <th
                  colSpan={rightColumns.length}
                  className="bg-[#6aa84f] border border-slate-600 px-2 py-1.5 text-center font-bold text-slate-900"
                >
                  {rightGroupTitle}
                </th>
              </tr>
              <tr>
                <th className="bg-[#ffff00] border border-slate-600 px-2.5 py-1.5 text-center font-bold">
                  ITEM
                </th>
                <th className="bg-[#ffff00] border border-slate-600 px-2.5 py-1.5 text-center font-bold">
                  QTY
                </th>
                {dateList.map((d) => (
                  <React.Fragment key={d}>
                    <th className="bg-[#ffff00] border border-slate-600 px-2 py-1 text-center font-bold">
                      OPEN
                    </th>
                    <th className="bg-[#ffff00] border border-slate-600 px-2 py-1 text-center font-bold">
                      IN
                    </th>
                    <th className="bg-[#ffff00] border border-slate-600 px-2 py-1 text-center font-bold">
                      OUT
                    </th>
                    <th className="bg-[#ffff00] border border-slate-600 px-2 py-1 text-center font-bold">
                      END
                    </th>
                  </React.Fragment>
                ))}
                {rightColumns.map((col) => (
                  <th
                    key={col}
                    className="bg-[#ffff00] border border-slate-600 px-2.5 py-1 text-center font-bold"
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => {
                const bgClass = idx % 2 === 0 ? 'bg-[#d9e1f2]' : 'bg-[#e2efda]';
                return (
                  <tr key={idx} className={bgClass}>
                    <td className="border border-slate-600 px-2.5 py-1 font-bold whitespace-nowrap">
                      {r.itemName.toUpperCase()}
                    </td>
                    <td className="border border-slate-600 px-2 py-1 text-center">{r.unit}</td>
                    {r.dailyLedger.map((dl) => (
                      <React.Fragment key={dl.date}>
                        <td className="border border-slate-600 px-2 py-1 text-center">{dl.open}</td>
                        <td className="border border-slate-600 px-2 py-1 text-center">
                          {dl.inQty > 0 ? dl.inQty : ''}
                        </td>
                        <td className="border border-slate-600 px-2 py-1 text-center">
                          {dl.outQty > 0 ? dl.outQty : ''}
                        </td>
                        <td className="border border-slate-600 px-2 py-1 text-center font-bold">
                          {dl.end}
                        </td>
                      </React.Fragment>
                    ))}
                    {r.rightCells.map((c, cIdx) => (
                      <td
                        key={cIdx}
                        className={`border border-slate-600 px-2.5 py-1 ${
                          c.align === 'left' ? 'text-left' : 'text-center'
                        } ${c.bold ? 'font-bold' : ''}`}
                      >
                        {c.value}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function ImageCropModal({ imageSrc, onCancel, onConfirmCrop }) {
  const imgRef = useRef(null);
  const previewBoxRef = useRef(null);
  const cropStageRef = useRef(null);
  const [rotation, setRotation] = useState(0);
  const [cropBox, setCropBox] = useState({ x: 5, y: 5, width: 90, height: 90 });
  const [dragState, setDragState] = useState(null);
  const [processingCrop, setProcessingCrop] = useState(false);
  const [imgNaturalSize, setImgNaturalSize] = useState({ w: 0, h: 0 });
  const [containerWidth, setContainerWidth] = useState(560);

  useEffect(() => {
    setRotation(0);
    setCropBox({ x: 5, y: 5, width: 90, height: 90 });
    setImgNaturalSize({ w: 0, h: 0 });
  }, [imageSrc]);

  useEffect(() => {
    const updateWidth = () => {
      if (previewBoxRef.current) {
        setContainerWidth(Math.max(240, previewBoxRef.current.clientWidth));
      }
    };
    updateWidth();
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0 && el.naturalHeight > 0) {
      setImgNaturalSize({ w: el.naturalWidth, h: el.naturalHeight });
    }
  }, [imageSrc]);

  const handleClose = () => {
    setRotation(0);
    onCancel();
  };

  const getPointerCoords = (e) => {
    if (e.touches && e.touches.length > 0) {
      return { clientX: e.touches[0].clientX, clientY: e.touches[0].clientY };
    }
    return { clientX: e.clientX, clientY: e.clientY };
  };

  const handlePointerStart = (e, mode) => {
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    const rect = (cropStageRef.current || imgRef.current)?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const { clientX, clientY } = getPointerCoords(e);
    setDragState({
      mode,
      startX: clientX,
      startY: clientY,
      rect,
      initialBox: { ...cropBox },
    });
  };

  useEffect(() => {
    if (!dragState) return;
    const handlePointerMove = (e) => {
      if (e.cancelable) e.preventDefault();
      const { clientX, clientY } = getPointerCoords(e);
      const dxPct = ((clientX - dragState.startX) / dragState.rect.width) * 100;
      const dyPct = ((clientY - dragState.startY) / dragState.rect.height) * 100;
      const init = dragState.initialBox;
      const minSize = 12;

      if (dragState.mode === 'move') {
        const nx = Math.max(0, Math.min(100 - init.width, init.x + dxPct));
        const ny = Math.max(0, Math.min(100 - init.height, init.y + dyPct));
        setCropBox({ ...init, x: nx, y: ny });
      } else if (dragState.mode === 'se') {
        const nw = Math.max(minSize, Math.min(100 - init.x, init.width + dxPct));
        const nh = Math.max(minSize, Math.min(100 - init.y, init.height + dyPct));
        setCropBox({ ...init, width: nw, height: nh });
      } else if (dragState.mode === 'sw') {
        const maxDx = init.width - minSize;
        const clampedDx = Math.max(-init.x, Math.min(maxDx, dxPct));
        const nh = Math.max(minSize, Math.min(100 - init.y, init.height + dyPct));
        setCropBox({
          ...init,
          x: init.x + clampedDx,
          width: init.width - clampedDx,
          height: nh,
        });
      } else if (dragState.mode === 'ne') {
        const nw = Math.max(minSize, Math.min(100 - init.x, init.width + dxPct));
        const maxDy = init.height - minSize;
        const clampedDy = Math.max(-init.y, Math.min(maxDy, dyPct));
        setCropBox({
          ...init,
          y: init.y + clampedDy,
          width: nw,
          height: init.height - clampedDy,
        });
      } else if (dragState.mode === 'nw') {
        const maxDx = init.width - minSize;
        const clampedDx = Math.max(-init.x, Math.min(maxDx, dxPct));
        const maxDy = init.height - minSize;
        const clampedDy = Math.max(-init.y, Math.min(maxDy, dyPct));
        setCropBox({
          x: init.x + clampedDx,
          y: init.y + clampedDy,
          width: init.width - clampedDx,
          height: init.height - clampedDy,
        });
      }
    };
    const handlePointerUp = () => setDragState(null);

    window.addEventListener('mousemove', handlePointerMove);
    window.addEventListener('mouseup', handlePointerUp);
    window.addEventListener('touchmove', handlePointerMove, { passive: false });
    window.addEventListener('touchend', handlePointerUp);
    return () => {
      window.removeEventListener('mousemove', handlePointerMove);
      window.removeEventListener('mouseup', handlePointerUp);
      window.removeEventListener('touchmove', handlePointerMove);
      window.removeEventListener('touchend', handlePointerUp);
    };
  }, [dragState]);

  const createRotatedSourceCanvas = (img, deg) => {
    const natW = img.naturalWidth || img.width || 800;
    const natH = img.naturalHeight || img.height || 600;
    const normalizedDeg = ((deg % 360) + 360) % 360;
    const isQuarter = normalizedDeg === 90 || normalizedDeg === 270;

    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = isQuarter ? natH : natW;
    tempCanvas.height = isQuarter ? natW : natH;
    const tempCtx = tempCanvas.getContext('2d');
    tempCtx.fillStyle = '#FFFFFF';
    tempCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
    tempCtx.save();
    tempCtx.translate(tempCanvas.width / 2, tempCanvas.height / 2);
    tempCtx.rotate((normalizedDeg * Math.PI) / 180);
    tempCtx.drawImage(img, -natW / 2, -natH / 2, natW, natH);
    tempCtx.restore();
    return tempCanvas;
  };

  const renderUpscaledScanCanvas = (img, sx, sy, sw, sh, deg = 0) => {
    const source = deg % 360 !== 0 ? createRotatedSourceCanvas(img, deg) : img;
    const longestSide = Math.max(sw, sh);
    const targetLongest =
      longestSide < 1800
        ? Math.min(2200, Math.max(1600, longestSide * 2))
        : Math.min(2200, longestSide);
    const scale = targetLongest / Math.max(1, longestSide);

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(sw * scale));
    canvas.height = Math.max(1, Math.round(sh * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if ('filter' in ctx) {
      ctx.filter = 'contrast(1.18) brightness(1.03)';
    }
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.92);
  };

  const executeCrop = async () => {
    const img = imgRef.current;
    if (!img || processingCrop) return;
    setProcessingCrop(true);
    try {
      if (img.decode) {
        await img.decode().catch(() => {});
      }
      const rotatedCanvas = createRotatedSourceCanvas(img, rotation);
      const srcW = rotatedCanvas.width;
      const srcH = rotatedCanvas.height;

      const sx = Math.max(0, Math.round((cropBox.x / 100) * srcW));
      const sy = Math.max(0, Math.round((cropBox.y / 100) * srcH));
      const sw = Math.max(10, Math.min(srcW - sx, Math.round((cropBox.width / 100) * srcW)));
      const sh = Math.max(10, Math.min(srcH - sy, Math.round((cropBox.height / 100) * srcH)));

      setRotation(0);
      onConfirmCrop(renderUpscaledScanCanvas(rotatedCanvas, sx, sy, sw, sh, 0));
    } finally {
      setProcessingCrop(false);
    }
  };

  const handleFullImageScan = async () => {
    const img = imgRef.current;
    if (!img || processingCrop) return;
    setProcessingCrop(true);
    try {
      if (img.decode) {
        await img.decode().catch(() => {});
      }
      const rotatedCanvas = createRotatedSourceCanvas(img, rotation);
      setRotation(0);
      onConfirmCrop(
        renderUpscaledScanCanvas(rotatedCanvas, 0, 0, rotatedCanvas.width, rotatedCanvas.height, 0)
      );
    } finally {
      setProcessingCrop(false);
    }
  };

  const isQuarterTurn = rotation === 90 || rotation === 270;
  const hasNaturalSize = imgNaturalSize.w > 0 && imgNaturalSize.h > 0;
  const rotNatW = isQuarterTurn ? imgNaturalSize.h : imgNaturalSize.w;
  const rotNatH = isQuarterTurn ? imgNaturalSize.w : imgNaturalSize.h;
  const maxStageH =
    typeof window !== 'undefined' ? Math.max(220, Math.round(window.innerHeight * 0.54)) : 420;
  const fitScale = hasNaturalSize
    ? Math.min(containerWidth / rotNatW, maxStageH / rotNatH)
    : 1;
  const stageW = hasNaturalSize ? Math.max(1, Math.round(rotNatW * fitScale)) : null;
  const stageH = hasNaturalSize ? Math.max(1, Math.round(rotNatH * fitScale)) : null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/80 flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl max-w-2xl w-full p-4 sm:p-5 shadow-2xl border border-slate-200 space-y-3">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <Crop className="w-4 h-4 text-[#C88A3B] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-slate-900">
                Potong Area Tabel pada Foto
              </h3>
              <p className="text-[11px] text-slate-500">
                Putar foto jika miring, lalu geser kotak atau tarik 4 sudut emas dengan jari / mouse
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="text-slate-400 hover:text-slate-700 p-1 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-[#FAF6F0] border border-[#E5D7C4] rounded-xl px-3 py-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={processingCrop}
              onClick={() => setRotation((r) => (r + 270) % 360)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DFD2C0] bg-white hover:bg-[#F3E9DB] disabled:opacity-50 text-[#1C1512] font-bold transition-colors"
              title="Putar Kiri (-90°)"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#C88A3B]" />
              <span>Putar Kiri (-90°)</span>
            </button>
            <button
              type="button"
              disabled={processingCrop}
              onClick={() => setRotation((r) => (r + 90) % 360)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DFD2C0] bg-white hover:bg-[#F3E9DB] disabled:opacity-50 text-[#1C1512] font-bold transition-colors"
              title="Putar Kanan (+90°)"
            >
              <RotateCw className="w-3.5 h-3.5 text-[#C88A3B]" />
              <span>Putar Kanan (+90°)</span>
            </button>
          </div>
          <span
            className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border ${
              rotation === 0
                ? 'bg-white text-[#5C4B3E] border-[#E5D7C4]'
                : 'bg-[#1C1512] text-[#D9A760] border-[#1C1512]'
            }`}
          >
            Rotasi: {rotation}°
          </span>
        </div>

        <div
          ref={previewBoxRef}
          className="relative bg-slate-950 rounded-xl overflow-hidden flex items-center justify-center max-h-[58vh] select-none touch-none"
        >
          <div
            ref={cropStageRef}
            style={hasNaturalSize ? { width: `${stageW}px`, height: `${stageH}px` } : undefined}
            className="relative inline-flex items-center justify-center overflow-hidden"
          >
            <img
              ref={imgRef}
              src={imageSrc}
              alt="Preview Crop"
              draggable={false}
              onLoad={(e) => {
                const el = e.currentTarget;
                if (el.naturalWidth && el.naturalHeight) {
                  setImgNaturalSize({ w: el.naturalWidth, h: el.naturalHeight });
                }
              }}
              style={
                hasNaturalSize
                  ? {
                      width: `${isQuarterTurn ? stageH : stageW}px`,
                      height: `${isQuarterTurn ? stageW : stageH}px`,
                      maxWidth: 'none',
                      maxHeight: 'none',
                      transform: `rotate(${rotation}deg)`,
                    }
                  : { transform: `rotate(${rotation}deg)` }
              }
              className={
                hasNaturalSize
                  ? 'block shrink-0 opacity-85 pointer-events-none select-none'
                  : 'max-h-[55vh] w-auto block opacity-85 pointer-events-none select-none'
              }
            />
            <div
              onMouseDown={(e) => handlePointerStart(e, 'move')}
              onTouchStart={(e) => handlePointerStart(e, 'move')}
              style={{
                left: `${cropBox.x}%`,
                top: `${cropBox.y}%`,
                width: `${cropBox.width}%`,
                height: `${cropBox.height}%`,
              }}
              className="absolute border-2 border-[#D9A760] bg-white/10 shadow-[0_0_0_9999px_rgba(0,0,0,0.5)] cursor-move touch-none"
            >
              <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 pointer-events-none">
                <div className="border-r border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div className="border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div className="border-b border-white/25" />
                <div className="border-r border-white/25" />
                <div className="border-r border-white/25" />
                <div />
              </div>

              <div
                onMouseDown={(e) => handlePointerStart(e, 'nw')}
                onTouchStart={(e) => handlePointerStart(e, 'nw')}
                className="w-7 h-7 -left-3.5 -top-3.5 absolute flex items-center justify-center cursor-nwse-resize touch-none"
              >
                <span className="w-4 h-4 bg-[#D9A760] border-2 border-white rounded-full shadow" />
              </div>
              <div
                onMouseDown={(e) => handlePointerStart(e, 'ne')}
                onTouchStart={(e) => handlePointerStart(e, 'ne')}
                className="w-7 h-7 -right-3.5 -top-3.5 absolute flex items-center justify-center cursor-nesw-resize touch-none"
              >
                <span className="w-4 h-4 bg-[#D9A760] border-2 border-white rounded-full shadow" />
              </div>
              <div
                onMouseDown={(e) => handlePointerStart(e, 'sw')}
                onTouchStart={(e) => handlePointerStart(e, 'sw')}
                className="w-7 h-7 -left-3.5 -bottom-3.5 absolute flex items-center justify-center cursor-nesw-resize touch-none"
              >
                <span className="w-4 h-4 bg-[#D9A760] border-2 border-white rounded-full shadow" />
              </div>
              <div
                onMouseDown={(e) => handlePointerStart(e, 'se')}
                onTouchStart={(e) => handlePointerStart(e, 'se')}
                className="w-7 h-7 -right-3.5 -bottom-3.5 absolute flex items-center justify-center cursor-nwse-resize touch-none"
              >
                <span className="w-4 h-4 bg-[#D9A760] border-2 border-white rounded-full shadow" />
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <button
            type="button"
            disabled={processingCrop}
            onClick={handleFullImageScan}
            className="px-3 py-2 rounded-xl border border-[#C88A3B] bg-[#FAF5ED] hover:bg-[#F3E9DB] font-bold text-[#1C1512]"
          >
            Langsung Scan Seluruh Foto
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="px-3.5 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={processingCrop}
              onClick={executeCrop}
              className="px-4 py-2 rounded-xl bg-[#1C1512] text-[#FAF5ED] font-extrabold"
            >
              {processingCrop ? 'Memproses...' : 'Potong & Baca Foto'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function EditStockInDialog({ trx, onCancel, onConfirm }) {
  const [newQty, setNewQty] = useState(String(trx.qty ?? ''));
  const [newUnit, setNewUnit] = useState(trx.unit || 'pcs');
  const [newBatchCode, setNewBatchCode] = useState(trx.batchCode || '');
  const [newExpiryDate, setNewExpiryDate] = useState(trx.expiryDate || '');
  const [editReason, setEditReason] = useState('Penyesuaian jumlah barang masuk');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (Number(newQty) <= 0) {
      setErrorMsg('Jumlah barang harus lebih dari 0.');
      return;
    }
    setLoading(true);
    try {
      await onConfirm({
        newQty: Number(newQty),
        newUnit,
        newBatchCode,
        newExpiryDate,
        editReason,
      });
    } catch (err) {
      setErrorMsg(err.message || 'Gagal menyimpan perubahan barang masuk.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4 text-xs"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
              <Edit3 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                Edit Jumlah Barang Masuk
              </h3>
              <p className="text-[11px] text-slate-500 font-semibold">
                {trx.itemName} (Sebelumnya: {trx.qty} {trx.unit})
              </p>
            </div>
          </div>
          <button type="button" onClick={onCancel} className="text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Jumlah Baru</label>
            <input
              type="number"
              step="any"
              min="0.01"
              required
              autoFocus
              value={newQty}
              onChange={(e) => setNewQty(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border-2 border-[#C88A3B] rounded-xl font-extrabold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]/40"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Satuan</label>
            <input
              list="edit-in-unit-list"
              value={newUnit}
              onChange={(e) => setNewUnit(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold"
            />
            <datalist id="edit-in-unit-list">
              {UNIT_OPTIONS.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Batch / No. DO</label>
            <input
              type="text"
              value={newBatchCode}
              onChange={(e) => setNewBatchCode(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-mono"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Tanggal Expired</label>
            <input
              type="date"
              value={newExpiryDate}
              onChange={(e) => setNewExpiryDate(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold"
            />
          </div>
        </div>

        <div>
          <label className="block font-bold text-slate-700 mb-1">Catatan / Alasan Edit</label>
          <input
            type="text"
            value={editReason}
            onChange={(e) => setEditReason(e.target.value)}
            className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold"
          />
        </div>

        {errorMsg && (
          <p className="text-rose-600 font-semibold bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
            {errorMsg}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2 rounded-xl bg-[#1C1512] hover:bg-[#2F231E] disabled:opacity-50 text-[#FAF5ED] font-extrabold"
          >
            {loading ? 'Menyimpan...' : 'Simpan Jumlah Baru'}
          </button>
        </div>
      </form>
    </div>
  );
}

function EditUsageDialog({ trx, onCancel, onConfirm }) {
  const [newQty, setNewQty] = useState(String(trx.qty ?? ''));
  const [newUnit, setNewUnit] = useState(trx.unit || 'pcs');
  const [newShift, setNewShift] = useState(trx.shift || 'Sore');
  const [newNote, setNewNote] = useState(trx.note || '');
  const [editReason, setEditReason] = useState('Penyesuaian jumlah pemakaian (OUT)');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (Number(newQty) <= 0) {
      setErrorMsg('Jumlah pemakaian (OUT) harus lebih dari 0.');
      return;
    }
    setLoading(true);
    try {
      await onConfirm({
        newQty: Number(newQty),
        newUnit,
        newShift,
        newNote,
        editReason,
      });
    } catch (err) {
      setErrorMsg(err.message || 'Gagal menyimpan perubahan pemakaian (OUT).');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4 text-xs"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
              <Edit3 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                Edit Jumlah Pemakaian (OUT)
              </h3>
              <p className="text-[11px] text-slate-500 font-semibold">
                {trx.itemName} (Sebelumnya: -{trx.qty} {trx.unit})
              </p>
            </div>
          </div>
          <button type="button" onClick={onCancel} className="text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Jumlah OUT Baru</label>
            <input
              type="number"
              step="any"
              min="0.01"
              required
              autoFocus
              value={newQty}
              onChange={(e) => setNewQty(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border-2 border-[#C88A3B] rounded-xl font-extrabold focus:outline-none focus:ring-2 focus:ring-[#C88A3B]/40"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Satuan</label>
            <input
              list="edit-out-unit-list"
              value={newUnit}
              onChange={(e) => setNewUnit(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold"
            />
            <datalist id="edit-out-unit-list">
              {UNIT_OPTIONS.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Shift</label>
            <select
              value={newShift}
              onChange={(e) => setNewShift(e.target.value)}
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-bold"
            >
              <option value="Pagi">Shift Pagi</option>
              <option value="Sore">Shift Sore</option>
              <option value="Malam">Shift Malam</option>
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Catatan Shift</label>
            <input
              type="text"
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              placeholder="Contoh: Koreksi tally mark"
              className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold"
            />
          </div>
        </div>

        <div>
          <label className="block font-bold text-slate-700 mb-1">Alasan Koreksi / Edit</label>
          <input
            type="text"
            value={editReason}
            onChange={(e) => setEditReason(e.target.value)}
            className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold"
          />
        </div>

        {errorMsg && (
          <p className="text-rose-600 font-semibold bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
            {errorMsg}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2 rounded-xl bg-[#1C1512] hover:bg-[#2F231E] disabled:opacity-50 text-[#FAF5ED] font-extrabold"
          >
            {loading ? 'Menyimpan...' : 'Simpan Jumlah Baru'}
          </button>
        </div>
      </form>
    </div>
  );
}

function ReversalDialog({ trx, onCancel, onConfirm }) {
  const [reason, setReason] = useState('Salah input jumlah / item');
  const [loading, setLoading] = useState(false);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4 text-xs">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <RotateCcw className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              Buat Transaksi Pembalik (Reversal)?
            </h3>
            <p className="text-slate-600 mt-1 leading-relaxed">
              Transaksi <strong>{trx.itemName}</strong> ({trx.qty} {trx.unit}) akan dibatalkan dengan membuat entri <code>REVERSAL</code> baru di database agar jejak audit tetap utuh.
            </p>
          </div>
        </div>

        <div>
          <label className="block font-bold text-slate-600 mb-1">Alasan Pembatalan / Koreksi</label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={async () => {
              setLoading(true);
              try {
                await onConfirm(reason);
              } finally {
                setLoading(false);
              }
            }}
            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold"
          >
            {loading ? 'Memproses Reversal...' : 'Ya, Catat Reversal'}
          </button>
        </div>
      </div>
    </div>
  );
}

function BulkReversalDialog({ count, onCancel, onConfirm }) {
  const [reason, setReason] = useState('Salah input pemakaian shift (batch)');
  const [loading, setLoading] = useState(false);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4 text-xs">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <RotateCcw className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              Konfirmasi Reversal Massal?
            </h3>
            <p className="text-slate-600 mt-1 leading-relaxed">
              Sebanyak <strong>{count}</strong> transaksi pemakaian shift yang dipilih akan dibatalkan sekaligus dan saldo stok akan dikembalikan. Entri <code>REVERSAL</code> akan dicatat agar jejak audit tetap utuh.
            </p>
          </div>
        </div>

        <div>
          <label className="block font-bold text-slate-600 mb-1">
            Alasan Pembatalan Massal
          </label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            disabled={loading}
            className="w-full px-3 py-2 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-semibold disabled:bg-slate-50"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600 disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={loading || count === 0}
            onClick={async () => {
              setLoading(true);
              try {
                await onConfirm(reason);
              } finally {
                setLoading(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold disabled:opacity-60"
          >
            {loading && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
            <span>{loading ? 'Mengembalikan Semua...' : 'Ya, Kembalikan Semua'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function ConfirmDialog({
  title,
  message,
  confirmText = 'Konfirmasi',
  danger = false,
  onCancel,
  onConfirm,
}) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4">
        <div className="flex items-start gap-3">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              danger ? 'bg-rose-50 text-rose-600' : 'bg-amber-50 text-amber-700'
            }`}
          >
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">{title}</h3>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">{message}</p>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2 text-xs">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600 hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-2 rounded-xl text-white font-bold ${
              danger
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-[#1C1512] hover:bg-[#2F231E]'
            }`}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}

function ApiKeyInlineButton({ isSynced, onSaveCloudKey }) {
  const [open, setOpen] = useState(false);
  const [hasKey, setHasKey] = useState(() => Boolean(getSavedApiKey()) || Boolean(isSynced));
  const [inputKey, setInputKey] = useState(() => getSavedApiKey());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setHasKey(Boolean(getSavedApiKey()) || Boolean(isSynced));
  }, [isSynced]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveCloudKey(inputKey);
      const exists = Boolean(inputKey.trim());
      setHasKey(exists);
      setOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setInputKey(getSavedApiKey());
          setOpen(true);
        }}
        className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl border transition-colors ${
          hasKey
            ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
            : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
        }`}
      >
        <Sparkles className="w-3.5 h-3.5" />
        <span>{hasKey ? 'API Key: Tersimpan (Cloud)' : 'Isi API Key Scan'}</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-extrabold text-slate-900">
                Pengaturan API Key Scan Foto (Khusus Admin & Head Kitchen)
              </h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-slate-600 leading-relaxed">
              Masukkan API Key <strong>Google Gemini</strong> (<code>AIzaSy...</code>) dari Google AI Studio. Setelah disimpan, key otomatis tersinkron ke cloud Supabase sehingga langsung aktif di semua HP dan laptop staf tanpa perlu diisi ulang.
            </p>

            <div>
              <label className="block font-bold text-slate-700 mb-1">API Key Google Gemini:</label>
              <input
                type="password"
                value={inputKey}
                onChange={(e) => setInputKey(e.target.value)}
                placeholder="AIzaSy..."
                className="w-full px-3.5 py-2.5 bg-white text-slate-900 border border-[#DFD2C0] rounded-xl font-mono"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-[#1C1512] disabled:opacity-50 text-[#FAF5ED] font-extrabold"
              >
                {saving ? 'Menyimpan ke Cloud...' : 'Simpan ke Semua Perangkat'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

const BULAN_PENDEK = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const BULAN_PANJANG = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const HARI_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

function parseIsoParts(iso) {
  if (!iso) return null;
  const clean = String(iso).slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return { y: parts[0], m: parts[1], d: parts[2] };
}

function toIsoString(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateID(iso) {
  const p = parseIsoParts(iso);
  if (!p) return '-';
  return `${String(p.d).padStart(2, '0')} ${BULAN_PENDEK[p.m - 1] || ''} ${p.y}`;
}

function formatDateSlash(iso) {
  const p = parseIsoParts(iso);
  if (!p) return '-';
  return `${String(p.d).padStart(2, '0')}/${String(p.m).padStart(2, '0')}`;
}

function formatFullDayDateID(iso) {
  const p = parseIsoParts(iso);
  if (!p) return '-';
  const dt = new Date(p.y, p.m - 1, p.d);
  const dayName = HARI_ID[dt.getDay()] || '';
  return `${dayName}, ${String(p.d).padStart(2, '0')} ${BULAN_PANJANG[p.m - 1] || ''} ${p.y}`;
}

function formatMonthYearID(iso) {
  const p = parseIsoParts(iso);
  if (!p) return '-';
  return `${BULAN_PANJANG[p.m - 1] || ''} ${p.y}`;
}

function getTodayIso() {
  return toIsoString(new Date());
}

function getOffsetDateIso(offsetDays) {
  const dt = new Date();
  dt.setDate(dt.getDate() + offsetDays);
  return toIsoString(dt);
}

function getOffsetMonthIso(baseIso, offsetMonths = 1) {
  const p = parseIsoParts(baseIso) || parseIsoParts(getTodayIso());
  const targetYear = p.y;
  const targetMonthIndex = p.m - 1 + offsetMonths;
  const lastDayOfTargetMonth = new Date(targetYear, targetMonthIndex + 1, 0).getDate();
  const clampedDay = Math.min(p.d, lastDayOfTargetMonth);
  return toIsoString(new Date(targetYear, targetMonthIndex, clampedDay));
}

function getStartOfMonthIso() {
  const dt = new Date();
  return toIsoString(new Date(dt.getFullYear(), dt.getMonth(), 1));
}

function getEndOfMonthIso() {
  const dt = new Date();
  return toIsoString(new Date(dt.getFullYear(), dt.getMonth() + 1, 0));
}

function getDateRangeList(startIso, endIso) {
  const s = parseIsoParts(startIso);
  const e = parseIsoParts(endIso);
  if (!s || !e) return [getTodayIso()];

  let cur = new Date(s.y, s.m - 1, s.d);
  const end = new Date(e.y, e.m - 1, e.d);
  if (cur > end) {
    return [toIsoString(end)];
  }

  const list = [];
  let guard = 0;
  while (cur <= end && guard < 62) {
    list.push(toIsoString(cur));
    cur.setDate(cur.getDate() + 1);
    guard += 1;
  }
  return list.length > 0 ? list : [getTodayIso()];
}

function getPeriodRange(mode) {
  const now = new Date();
  const todayIso = toIsoString(now);

  if (mode === 'yesterday') {
    const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const yestIso = toIsoString(yest);
    return { startIso: yestIso, endIso: yestIso, label: 'Kemarin' };
  }

  if (mode === 'this_week') {
    const dayOfWeek = (now.getDay() + 6) % 7;
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOfWeek);
    return { startIso: toIsoString(monday), endIso: todayIso, label: 'Minggu Ini' };
  }

  if (mode === 'last_week') {
    const dayOfWeek = (now.getDay() + 6) % 7;
    const thisMonday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOfWeek);
    const lastMonday = new Date(
      thisMonday.getFullYear(),
      thisMonday.getMonth(),
      thisMonday.getDate() - 7
    );
    const lastSunday = new Date(
      thisMonday.getFullYear(),
      thisMonday.getMonth(),
      thisMonday.getDate() - 1
    );
    return {
      startIso: toIsoString(lastMonday),
      endIso: toIsoString(lastSunday),
      label: 'Minggu Lalu',
    };
  }

  if (mode === 'this_month') {
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    return { startIso: toIsoString(first), endIso: todayIso, label: 'Bulan Ini' };
  }

  if (mode === 'last_month') {
    const firstLast = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const endLast = new Date(now.getFullYear(), now.getMonth(), 0);
    return {
      startIso: toIsoString(firstLast),
      endIso: toIsoString(endLast),
      label: 'Bulan Lalu',
    };
  }

  return { startIso: todayIso, endIso: todayIso, label: 'Hari Ini' };
}

function getStockStatus(item) {
  const stock = Number(item.stock || 0);
  const min = Number(item.minStock || 0);
  if (stock < 0) {
    return {
      label: 'Minus',
      badgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
    };
  }
  if (stock === 0) {
    return {
      label: 'Habis',
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    };
  }
  if (stock <= min) {
    return {
      label: 'Menipis',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  return {
    label: 'Aman',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  };
}

function findBestMatchingStockItem(items, scannedCode, scannedName) {
  const cleanCode = String(scannedCode || '')
    .trim()
    .toUpperCase();
  if (cleanCode) {
    const exactCode = items.find(
      (it) => String(it.itemCode || '').trim().toUpperCase() === cleanCode
    );
    if (exactCode) return exactCode;
  }

  const normalize = (str) =>
    String(str || '')
      .toUpperCase()
      .replace(/[^A-Z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const target = normalize(scannedName);
  if (!target) return null;

  const exactName = items.find((it) => normalize(it.name) === target);
  if (exactName) return exactName;

  const partialName = items.find((it) => {
    const candidate = normalize(it.name);
    return candidate.includes(target) || target.includes(candidate);
  });
  if (partialName) return partialName;

  const targetTokens = target.split(' ').filter((w) => w.length > 2);
  if (targetTokens.length === 0) return null;

  let bestItem = null;
  let bestScore = 0;
  items.forEach((it) => {
    const candTokens = normalize(it.name).split(' ');
    const overlap = targetTokens.filter((tok) => candTokens.includes(tok)).length;
    const score = overlap / Math.max(targetTokens.length, candTokens.length);
    if (score > bestScore && score >= 0.5) {
      bestScore = score;
      bestItem = it;
    }
  });

  return bestItem;
}

function buildDailyLedgerForItem(item, transactions, dateList) {
  const firstDate = dateList[0] || getTodayIso();
  const activeTrx = transactions.filter((t) => t.itemId === item.id && !t.isReversed);

  const deltaFromStart = activeTrx
    .filter(
      (t) =>
        t.date >= firstDate &&
        (t.type === 'MASUK' || t.type === 'PEMAKAIAN')
    )
    .reduce((sum, t) => sum + Number(t.signedQty || 0), 0);

  let runningStock = Number((Number(item.stock || 0) - deltaFromStart).toFixed(2));

  return dateList.map((d) => {
    const dayTrx = activeTrx.filter((t) => t.date === d);
    const inQty = Number(
      dayTrx
        .filter((t) => t.type === 'MASUK')
        .reduce((s, t) => s + Number(t.qty || 0), 0)
        .toFixed(2)
    );
    const outQty = Number(
      dayTrx
        .filter((t) => t.type === 'PEMAKAIAN')
        .reduce((s, t) => s + Number(t.qty || 0), 0)
        .toFixed(2)
    );
    const adjQty = Number(
      dayTrx
        .filter((t) => t.type !== 'MASUK' && t.type !== 'PEMAKAIAN')
        .reduce((s, t) => s + Number(t.signedQty || 0), 0)
        .toFixed(2)
    );

    const open = runningStock;
    const end = Number((open + inQty - outQty + adjQty).toFixed(2));
    runningStock = end;

    return { date: d, open, inQty, outQty, end };
  });
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadApkSalatigaExcel({
  filename,
  headerTitle,
  rightGroupTitle,
  rightColumns,
  dateList,
  rows,
}) {
  const totalCols = 2 + dateList.length * 4 + rightColumns.length;
  const dateHeaders = dateList
    .map(
      (d) =>
        `<th colspan="4" style="background:#6aa84f;border:1px solid #444;padding:4px;">${formatDateSlash(
          d
        )}</th>`
    )
    .join('');

  const subHeaders = dateList
    .map(
      () => `
      <th style="background:#ffff00;border:1px solid #444;padding:4px;">OPEN</th>
      <th style="background:#ffff00;border:1px solid #444;padding:4px;">IN</th>
      <th style="background:#ffff00;border:1px solid #444;padding:4px;">OUT</th>
      <th style="background:#ffff00;border:1px solid #444;padding:4px;">END</th>`
    )
    .join('');

  const rightSubHeaders = rightColumns
    .map(
      (c) =>
        `<th style="background:#ffff00;border:1px solid #444;padding:4px;">${c}</th>`
    )
    .join('');

  const bodyRows = rows
    .map((r, idx) => {
      const bg = idx % 2 === 0 ? '#d9e1f2' : '#e2efda';
      const ledgerCells = r.dailyLedger
        .map(
          (dl) => `
          <td style="border:1px solid #444;padding:4px;text-align:center;">${dl.open}</td>
          <td style="border:1px solid #444;padding:4px;text-align:center;">${
            dl.inQty > 0 ? dl.inQty : ''
          }</td>
          <td style="border:1px solid #444;padding:4px;text-align:center;">${
            dl.outQty > 0 ? dl.outQty : ''
          }</td>
          <td style="border:1px solid #444;padding:4px;text-align:center;font-weight:bold;">${
            dl.end
          }</td>`
        )
        .join('');

      const rightCellsHtml = r.rightCells
        .map(
          (c) =>
            `<td style="border:1px solid #444;padding:4px;text-align:${
              c.align || 'center'
            };${c.bold ? 'font-weight:bold;' : ''}">${c.value}</td>`
        )
        .join('');

      return `
        <tr style="background:${bg};">
          <td style="border:1px solid #444;padding:4px;font-weight:bold;">${String(
            r.itemName || ''
          ).toUpperCase()}</td>
          <td style="border:1px solid #444;padding:4px;text-align:center;">${r.unit}</td>
          ${ledgerCells}
          ${rightCellsHtml}
        </tr>`;
    })
    .join('');

  const html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
      <head><meta charset="UTF-8" /></head>
      <body>
        <table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:11px;">
          <tr>
            <th style="background:#a6a6a6;border:1px solid #444;padding:5px;text-align:left;">${headerTitle}</th>
            <th colspan="${
              totalCols - 1
            }" style="background:#f2f2f2;border:1px solid #444;padding:5px;text-align:left;">
              TANGGAL: ${formatDateSlash(dateList[0])} s/d ${formatDateSlash(
    dateList[dateList.length - 1]
  )}
            </th>
          </tr>
          <tr>
            <th style="background:#d9d9d9;border:1px solid #444;padding:4px;text-align:left;">TANGGAL</th>
            <th style="background:#d9d9d9;border:1px solid #444;padding:4px;"></th>
            ${dateHeaders}
            <th colspan="${
              rightColumns.length
            }" style="background:#6aa84f;border:1px solid #444;padding:4px;">${rightGroupTitle}</th>
          </tr>
          <tr>
            <th style="background:#ffff00;border:1px solid #444;padding:4px;">ITEM</th>
            <th style="background:#ffff00;border:1px solid #444;padding:4px;">QTY</th>
            ${subHeaders}
            ${rightSubHeaders}
          </tr>
          ${bodyRows}
        </table>
      </body>
    </html>`;

  const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  triggerBlobDownload(blob, filename || 'Laporan_APK_Salatiga.xls');
}

function downloadWeeklyEvaluationHistoryExcel(group) {
  const esc = (v) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const bodyRows = (group.records || [])
    .map((ev, idx) => {
      const bg = idx % 2 === 0 ? '#ffffff' : '#f9f3ea';
      const varianceNum = Number(ev.variance);
      const varianceDisplay = varianceNum > 0 ? `+${ev.variance}` : ev.variance;
      const varianceColor =
        varianceNum === 0 ? '#047857' : varianceNum < 0 ? '#e11d48' : '#b45309';

      return `
        <tr style="background:${bg};">
          <td style="border:1px solid #444;padding:4px;text-align:center;">${idx + 1}</td>
          <td style="border:1px solid #444;padding:4px;font-weight:bold;">${esc(
            String(ev.item_name || 'Barang').toUpperCase()
          )}</td>
          <td style="border:1px solid #444;padding:4px;text-align:center;">${esc(
            ev.item_unit || '-'
          )}</td>
          <td style="border:1px solid #444;padding:4px;text-align:right;">${esc(
            ev.system_stock
          )}</td>
          <td style="border:1px solid #444;padding:4px;text-align:right;font-weight:bold;">${esc(
            ev.physical_stock
          )}</td>
          <td style="border:1px solid #444;padding:4px;text-align:right;font-weight:bold;color:${varianceColor};">${esc(
            varianceDisplay
          )}</td>
          <td style="border:1px solid #444;padding:4px;">${esc(ev.reason || '-')}</td>
          <td style="border:1px solid #444;padding:4px;text-align:center;">${
            ev.adjustment_applied ? 'Ya' : 'Tidak'
          }</td>
        </tr>`;
    })
    .join('');

  const html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
      <head><meta charset="UTF-8" /></head>
      <body>
        <table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:11px;">
          <tr>
            <th colspan="8" style="background:#1c1512;color:#faf5ed;border:1px solid #444;padding:8px;text-align:left;font-size:13px;">
              RIWAYAT EVALUASI MINGGUAN — APK SALATIGA
            </th>
          </tr>
          <tr>
            <td colspan="8" style="background:#f3e9db;border:1px solid #444;padding:5px;text-align:left;">
              <strong>Periode:</strong> ${esc(formatDateID(group.periodStart))} s/d ${esc(
                formatDateID(group.evaluationDate)
              )} &nbsp;|&nbsp; <strong>Petugas:</strong> ${esc(
                group.evaluatedByName || '-'
              )} &nbsp;|&nbsp; <strong>Sesuai:</strong> ${
                group.matchCount
              } item &nbsp;|&nbsp; <strong>Selisih:</strong> ${group.diffCount} item
            </td>
          </tr>
          <tr style="background:#ffff00;">
            <th style="border:1px solid #444;padding:5px;">No</th>
            <th style="border:1px solid #444;padding:5px;">Nama Barang</th>
            <th style="border:1px solid #444;padding:5px;">Satuan</th>
            <th style="border:1px solid #444;padding:5px;">Stok Sistem</th>
            <th style="border:1px solid #444;padding:5px;">Stok Fisik</th>
            <th style="border:1px solid #444;padding:5px;">Selisih</th>
            <th style="border:1px solid #444;padding:5px;">Keterangan</th>
            <th style="border:1px solid #444;padding:5px;">Disesuaikan ke Sistem</th>
          </tr>
          ${bodyRows}
        </table>
      </body>
    </html>`;

  const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  triggerBlobDownload(
    blob,
    `Riwayat_Evaluasi_${group.periodStart}_sd_${group.evaluationDate}.xls`
  );
}

function downloadUsageChartExcel({
  usageRanking,
  periodLabel,
  cutoffIso,
  todayIso,
  totalDaysInRange,
}) {
  const sParts = parseIsoParts(cutoffIso);
  const eParts = parseIsoParts(todayIso);
  const daysBasis =
    Number(totalDaysInRange) > 0
      ? Number(totalDaysInRange)
      : sParts && eParts
      ? Math.max(
          1,
          Math.round(
            (Date.UTC(eParts.y, eParts.m - 1, eParts.d) -
              Date.UTC(sParts.y, sParts.m - 1, sParts.d)) /
              86400000
          ) + 1
        )
      : 1;

  const rowsHtml = usageRanking
    .map((r, idx) => {
      const avgDaily =
        typeof r.avgDaily === 'number'
          ? r.avgDaily
          : Number((Number(r.totalOut || 0) / daysBasis).toFixed(2));
      const avgWeekly =
        typeof r.avgWeekly === 'number' ? r.avgWeekly : Number((avgDaily * 7).toFixed(2));
      const avgMonthly =
        typeof r.avgMonthly === 'number' ? r.avgMonthly : Number((avgDaily * 30).toFixed(2));
      return `
      <tr>
        <td style="border:1px solid #444;padding:4px;text-align:center;">${idx + 1}</td>
        <td style="border:1px solid #444;padding:4px;">${r.itemCode}</td>
        <td style="border:1px solid #444;padding:4px;font-weight:bold;">${r.name}</td>
        <td style="border:1px solid #444;padding:4px;text-align:center;">${r.category}</td>
        <td style="border:1px solid #444;padding:4px;text-align:right;font-weight:bold;">${
          r.totalOut
        }</td>
        <td style="border:1px solid #444;padding:4px;text-align:center;">${r.unit}</td>
        <td style="border:1px solid #444;padding:4px;text-align:right;">${avgDaily}</td>
        <td style="border:1px solid #444;padding:4px;text-align:right;font-weight:bold;background:#f0f9ff;">${avgWeekly}</td>
        <td style="border:1px solid #444;padding:4px;text-align:right;font-weight:bold;background:#f5f3ff;">${avgMonthly}</td>
        <td style="border:1px solid #444;padding:4px;text-align:center;">${r.trxCount}x</td>
      </tr>`;
    })
    .join('');

  const html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
      <head><meta charset="UTF-8" /></head>
      <body>
        <table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:11px;">
          <tr>
            <th colspan="10" style="background:#1C1512;color:#FAF5ED;padding:6px;text-align:left;">
              GRAFIK PEMAKAIAN BAHAN DAPUR — APK SALATIGA (${periodLabel})
            </th>
          </tr>
          <tr>
            <td colspan="10" style="padding:4px;">Periode: ${formatDateID(
              cutoffIso
            )} s/d ${formatDateID(todayIso)} (${daysBasis} hari)</td>
          </tr>
          <tr style="background:#ffff00;">
            <th style="border:1px solid #444;padding:4px;">No</th>
            <th style="border:1px solid #444;padding:4px;">Kode</th>
            <th style="border:1px solid #444;padding:4px;">Nama Barang</th>
            <th style="border:1px solid #444;padding:4px;">Kategori</th>
            <th style="border:1px solid #444;padding:4px;">Total Keluar</th>
            <th style="border:1px solid #444;padding:4px;">Satuan</th>
            <th style="border:1px solid #444;padding:4px;">Rata-rata / Hari</th>
            <th style="border:1px solid #444;padding:4px;">Rata-rata / Minggu</th>
            <th style="border:1px solid #444;padding:4px;">Rata-rata / Bulan</th>
            <th style="border:1px solid #444;padding:4px;">Frekuensi</th>
          </tr>
          ${rowsHtml}
        </table>
      </body>
    </html>`;

  const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  triggerBlobDownload(blob, `Grafik_Pemakaian_APK_Salatiga_${todayIso}.xls`);
}

function downloadUsageChartImage({ usageRanking, periodLabel, cutoffIso, todayIso }) {
  const topList = usageRanking.slice(0, 15);
  const width = 900;
  const height = 140 + topList.length * 42;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#FAF6F0';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#1C1512';
  ctx.fillRect(0, 0, width, 84);

  ctx.fillStyle = '#D9A760';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('ANAK PANAH KOPI SALATIGA • KITCHEN INVENTORY', 28, 30);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(`Grafik Barang Paling Banyak Keluar — ${periodLabel}`, 28, 56);

  ctx.fillStyle = '#CBBBA8';
  ctx.font = '12px sans-serif';
  ctx.fillText(`${formatDateID(cutoffIso)} s/d ${formatDateID(todayIso)}`, 28, 74);

  const maxVal = topList[0]?.totalOut || 1;
  topList.forEach((item, idx) => {
    const y = 114 + idx * 42;
    ctx.fillStyle = '#1C1512';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(`${idx + 1}. ${item.name}`, 28, y);

    const barMaxW = 460;
    const barW = Math.max(12, Math.round((item.totalOut / maxVal) * barMaxW));
    ctx.fillStyle = idx === 0 ? '#C88A3B' : '#2E231E';
    ctx.fillRect(300, y - 13, barW, 18);

    ctx.fillStyle = '#1C1512';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(`${item.totalOut} ${item.unit}`, 300 + barW + 12, y);
  });

  canvas.toBlob((blob) => {
    if (blob) {
      triggerBlobDownload(blob, `Grafik_Pemakaian_APK_Salatiga_${todayIso}.png`);
    }
  }, 'image/png');
                }
