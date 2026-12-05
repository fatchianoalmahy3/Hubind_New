import React, { useState, useEffect } from 'react';
import {
  X,
  User,
  Eye,
  EyeOff,
  AlertCircle,
  LogIn,
  KeyRound,
  ShieldCheck,
} from 'lucide-react';
import {
  LocalAccountAuthService,
  AdminSessionUser,
} from '../core/auth/LocalAccountAuthService';
import { ToastManager } from '../core/ToastManager';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoginSuccess: (user: AdminSessionUser) => void;
  standalone?: boolean;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  isOpen,
  onClose,
  onLoginSuccess,
  standalone = false,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (isOpen) {
      setErrorMsg('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setErrorMsg('');

    const toastId = ToastManager.getInstance().show(
      'Memverifikasi Akun...',
      'pending',
      `Mencocokkan username "${username.trim().toLowerCase()}"`
    );

    try {
      const session = await LocalAccountAuthService.loginWithUsernamePassword(
        username,
        password
      );
      setPassword('');
      ToastManager.getInstance().update(
        toastId,
        `Selamat Datang, ${session.user.name}`,
        'success',
        `Login berhasil sebagai ${session.user.title} (${session.user.username})`
      );
      onLoginSuccess(session.user);
      if (!standalone) {
        onClose();
      }
    } catch (err: any) {
      const msg = err?.message || 'Username atau Password tidak sesuai.';
      setErrorMsg(msg);
      ToastManager.getInstance().update(toastId, 'Login Gagal', 'error', msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className={
        standalone
          ? 'min-h-[100dvh] w-full flex items-center justify-center p-4 bg-slate-100'
          : 'fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200'
      }
      onClick={standalone ? undefined : onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md max-h-[92vh] overflow-y-auto flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Modal */}
        <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
          <div className="flex items-center gap-3">
            <img
              src="/assets/logo-hubind.png"
              alt="Logo Hubind SMK PGRI 2 Ponorogo"
              className="w-10 h-10 rounded-xl object-cover shrink-0 bg-[#0d2645]"
            />
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Masuk Portal Pengelola
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500">
                SMK PGRI 2 Ponorogo · Autentikasi Server Hubin
              </p>
            </div>
          </div>
          {!standalone && (
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg hover:bg-slate-200/60 flex items-center justify-center text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
              aria-label="Tutup modal login"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 flex-1">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2 text-xs text-rose-700">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-500 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="admin-login-username"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Username
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="admin-login-username"
                type="text"
                autoComplete="username"
                autoFocus
                required
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  setErrorMsg('');
                }}
                placeholder="Masukkan username pengelola"
                className="w-full h-11 pl-10 pr-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 focus:bg-white transition-all"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="admin-login-password"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="admin-login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setErrorMsg('');
                }}
                placeholder="Masukkan password"
                className="w-full h-11 pl-10 pr-10 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 focus:bg-white transition-all"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || !username.trim() || !password}
            className="w-full h-11 px-4 rounded-xl bg-[#0D2645] hover:bg-[#163862] text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <LogIn className="w-4 h-4" />
            <span>{loading ? 'Memverifikasi Akun...' : 'Masuk ke Dashboard'}</span>
          </button>

          <div className="pt-2 border-t border-slate-100 flex items-start gap-2 text-[11px] text-slate-500 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-[#0D2645] shrink-0 mt-0.5" />
            <span>
              Gunakan kredensial resmi peran Anda (SuperAdmin, Hubin, Kepsek, Waka, Pokja, atau Kakomli). Hubungi SuperAdmin bila memerlukan reset akun.
            </span>
          </div>
        </form>

        {/* Modal Footer Info */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-100 text-center">
          <p className="text-[11px] text-slate-500">
            Siswa dan Guru Monitoring tidak perlu login di sini — gunakan Portal Siswa atau Portal Monitoring Guru pada halaman utama.
          </p>
        </div>
      </div>
    </div>
  );
};
