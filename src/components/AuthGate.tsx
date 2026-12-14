import { User, signInWithPopup, signOut } from 'firebase/auth';
import { Lock, LogOut, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { OWNER_EMAIL, auth, googleProvider } from '../firebase';

interface AuthGateProps {
  authReady: boolean;
  user: User | null;
  domainDisplay: string;
}

export function AuthGate({ authReady, user, domainDisplay }: AuthGateProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const isWrongAccount =
    Boolean(user) &&
    (user?.email?.toLowerCase() !== OWNER_EMAIL.toLowerCase() || !user?.emailVerified);

  const handleGoogleLogin = async () => {
    setError('');
    setSubmitting(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setError('Login dibatalkan sebelum selesai.');
      } else if (code === 'auth/unauthorized-domain') {
        setError(
          `Domain ${window.location.hostname} belum didaftarkan di Firebase Console → Authentication → Settings → Authorized domains.`
        );
      } else {
        setError('Gagal masuk dengan akun Google. Silakan coba lagi.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSwitchAccount = async () => {
    setError('');
    await signOut(auth);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
        <div className="flex items-center gap-3 pb-5 border-b border-slate-100">
          <div
            className={`w-10 h-10 rounded-lg text-white flex items-center justify-center shrink-0 ${
              isWrongAccount ? 'bg-red-600' : 'bg-slate-900'
            }`}
          >
            {isWrongAccount ? <ShieldAlert className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
          </div>
          <div className="min-w-0">
            <div className="font-mono text-xs text-slate-500 truncate">{domainDisplay}</div>
            <h1 className="text-lg font-semibold text-slate-900">
              {!authReady
                ? 'Memeriksa Akses...'
                : isWrongAccount
                  ? 'Akses Ditolak'
                  : 'Dashboard Terkunci'}
            </h1>
          </div>
        </div>

        {!authReady ? (
          <div className="py-10 text-center text-xs text-slate-500">
            Memeriksa status login pemilik...
          </div>
        ) : isWrongAccount ? (
          <div className="pt-5 space-y-4">
            <p className="text-xs text-slate-600 leading-relaxed">
              Akun <span className="font-semibold text-slate-900">{user?.email || 'ini'}</span> tidak memiliki izin untuk membuka pengelola short link. Halaman ini khusus hanya untuk akun pemilik{' '}
              <span className="font-mono text-slate-900">{OWNER_EMAIL}</span>.
            </p>

            <button
              type="button"
              onClick={handleSwitchAccount}
              className="w-full h-10 inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>Keluar & Ganti Akun Google</span>
            </button>
          </div>
        ) : (
          <div className="pt-5 space-y-4">
            <p className="text-xs text-slate-600 leading-relaxed">
              Website pengelola short link <span className="font-mono text-slate-800">{domainDisplay}</span> dikunci agar orang lain tidak dapat mengakses atau mengubah tautan Anda.
            </p>

            <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs text-slate-600">
              Masuk dengan akun Google pemilik:{' '}
              <span className="font-mono font-medium text-slate-900">{OWNER_EMAIL}</span>
            </div>

            {error && (
              <p role="alert" className="text-xs font-medium text-red-600 leading-relaxed">
                {error}
              </p>
            )}

            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={submitting}
              className="w-full h-10 inline-flex items-center justify-center gap-2.5 px-4 py-2 text-sm font-semibold text-white bg-orange-600 rounded-lg hover:bg-orange-700 disabled:opacity-60 transition-colors"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                />
              </svg>
              <span>{submitting ? 'Membuka Login Google...' : 'Masuk dengan Google'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
