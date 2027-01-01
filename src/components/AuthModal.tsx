import React, { useState } from 'react';
import { Cloud, Loader2, LogIn, X } from 'lucide-react';
import {
  isSupabaseReady,
  signInWithEmail,
  UserSessionProfile,
} from '../services/supabase';

interface Props {
  open: boolean;
  onClose: () => void;
  onSignedIn: (profile: UserSessionProfile) => void;
}

export const AuthModal: React.FC<Props> = ({ open, onClose, onSignedIn }) => {
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const prof = await signInWithEmail(account, password);
      onSignedIn(prof);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败，请检查账号和密码');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A1C1A]/40 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-md rounded-2xl border border-[#E3E2E0] bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between border-b border-[#E3E2E0] pb-3">
          <div className="flex items-center gap-2">
            <Cloud className="h-4 w-4 text-[#436654]" />
            <h2 className="text-[15px] font-semibold text-[#1A1C1A]">
              智读账号登录
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[#8B716D] hover:bg-[#F4F3F1]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!isSupabaseReady ? (
          <div className="space-y-3 text-xs leading-relaxed text-[#58413E]">
            <div className="rounded-lg bg-[#FAF9F6] p-3.5 ring-1 ring-[#E3E2E0]">
              当前处于<strong>免登录体验模式</strong>（未检测到 <code>VITE_SUPABASE_URL</code> 环境变量），所有学习记录保存在本机并支持同步码迁移。
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            <div className="rounded-lg bg-[#FAF9F6] px-3 py-2.5 text-[11.5px] leading-relaxed text-[#58413E] ring-1 ring-[#E3E2E0]/80">
              学生账号由教师统一导入，无需注册。请直接使用<strong>学号</strong>与初始密码登录（教师请使用教师邮箱登录）。
            </div>

            <div>
              <label className="mb-1 block text-[#58413E]">学号 / 教师邮箱</label>
              <input
                type="text"
                required
                value={account}
                onChange={(e) => setAccount(e.target.value)}
                placeholder="学生请输入学号（如 20250101），教师请输入邮箱"
                className="w-full rounded-lg border border-[#E3E2E0] px-3 py-2 outline-none focus:border-[#872016]"
              />
            </div>

            <div>
              <label className="mb-1 block text-[#58413E]">密码</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="默认密码一般为学号后 6 位"
                className="w-full rounded-lg border border-[#E3E2E0] px-3 py-2 outline-none focus:border-[#872016]"
              />
            </div>

            {error && (
              <div className="rounded-lg bg-[#FCDBD6]/55 px-3 py-2 text-[#872016]">{error}</div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#872016] py-2.5 font-medium text-white transition hover:bg-[#6E1810] disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <LogIn className="h-3.5 w-3.5" />
              )}
              立即登录并同步云端
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
