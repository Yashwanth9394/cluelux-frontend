import { useState, useRef, useEffect } from 'react';
import { getThemePreference, setThemePreference, type ThemePreference } from '../lib/theme';
import { getUser, clearUser, type User } from '../lib/auth';
import { GoogleSignInButton } from './GoogleSignInButton';

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function SettingsDialog({ open, onOpenChange }: SettingsDialogProps) {
  const [theme, setTheme] = useState<ThemePreference>(getThemePreference());
  const [user, setUserState] = useState<User | null>(getUser);
  const panelRef = useRef<HTMLDivElement>(null);

  const isDark = theme === 'dark';

  const toggle = () => {
    const next: ThemePreference = isDark ? 'light' : 'dark';
    setTheme(next);
    setThemePreference(next);
  };

  const handleSignOut = () => {
    clearUser();
    setUserState(null);
  };

  // Close on outside click or Escape. There is deliberately no full-screen
  // click-catcher behind the panel: it used to cover the gear button, so the
  // gear could not close the panel it had opened. The gear (marked with
  // data-settings-toggle) is skipped here and toggles the panel itself.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Element;
      if (target.closest?.('[data-settings-toggle]')) return;
      if (panelRef.current && !panelRef.current.contains(target)) {
        onOpenChange(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOpenChange(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onOpenChange]);

  if (!open) return null;

  return (
    <>
      <div
        ref={panelRef}
        role="dialog"
        aria-label="Settings"
        className="fixed top-[4.75rem] right-4 z-50 w-64 bg-surface border-2 border-[var(--neo-line)] rounded-2xl shadow-neo p-4 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">Settings</h3>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label="Close settings"
            className="flex h-8 w-8 items-center justify-center rounded-lg border-2 border-[var(--neo-line)] bg-pastel-pink text-[#2a2723] text-base font-bold leading-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--neo-line)]"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>

        {/* Dark mode toggle */}
        <div className="flex items-center justify-between">
          <span className="text-sm text-gray-700 dark:text-gray-300">Dark Mode</span>
          <button
            onClick={toggle}
            role="switch"
            aria-checked={isDark}
            className={`relative inline-flex h-7 w-12 items-center rounded-full border-2 border-[var(--neo-line)] shadow-neo-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--neo-line)] ${
              isDark ? 'bg-pastel-butter' : 'bg-tile-absent'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full border-2 border-[var(--neo-line)] bg-surface transition-transform ${
                isDark ? 'translate-x-6' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>

        {/* Divider */}
        <div className="h-0.5 bg-edge" />

        {/* Account section */}
        {user ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              {user.picture ? (
                <img src={user.picture} alt="" className="w-8 h-8 rounded-full" referrerPolicy="no-referrer" />
              ) : (
                <div className="w-8 h-8 rounded-full bg-pastel-lilac border-2 border-[var(--neo-line)] flex items-center justify-center text-[#2a2723] text-xs font-bold">
                  {user.name.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">{user.name}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{user.email}</p>
              </div>
            </div>
            <button
              onClick={handleSignOut}
              className="w-full text-xs text-gray-500 dark:text-gray-400 hover:text-red-500 dark:hover:text-red-400 transition-colors text-left"
            >
              Sign out
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-xs text-gray-500 dark:text-gray-400">Sign in to save your progress</p>
            {import.meta.env.VITE_GOOGLE_CLIENT_ID ? (
              <GoogleSignInButton
                source="settings"
                onSuccess={(u) => setUserState(u)}
              />
            ) : (
              <p className="text-xs text-gray-400 dark:text-gray-500">Google sign-in not configured</p>
            )}
          </div>
        )}

        {/* Divider */}
        <div className="h-px bg-gray-200 dark:bg-slate-700" />

        {/* Feedback & social */}
        <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
          <a href="mailto:hello@cluelux.com" className="hover:text-gray-700 dark:hover:text-gray-200 transition-colors">
            Feedback
          </a>
          <a href="https://instagram.com/playcluelux" target="_blank" rel="noopener noreferrer" className="hover:text-gray-700 dark:hover:text-gray-200 transition-colors">
            @playcluelux
          </a>
        </div>
      </div>
    </>
  );
}
