import React, { useState } from 'react';
import { Cloud, Loader2, LogIn, UserPlus, X } from 'lucide-react';
import {
  isSupabaseReady,
  signInWithEmail,
  signUpStudent,
  UserSessionProfile,
} from '../services/supabase';

interface Props {
  open: boolean;
  onClose: () => void;
  onSignedIn: (profile: UserSessionProfile) => void;
}

export const AuthModal: React.FC<Props> = ({ open, onClose, onSignedIn }) => {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [studentNo, setStudentNo] = useState('');
  const [className, setClassName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === 'login') {
        const prof = await signInWithEmail(email, password);
        onSignedIn(prof);
        onClose();
      } else {
        const res = await signUpStudent({ email, password, name, studentNo, className });
        if (res.needsEmailConfirm) {
          setNotice('注册成功！请前往邮箱点击验证链接后再登录（或在 Supabase 后台关闭邮箱验证以即刻免验证登录）。');
        } else if (res.profile) {
          onSignedIn(res.profile);
          onClose();
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败，请检查账号密码');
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
              双轨账号 · 云端学情留痕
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
              当前处于<strong>免登录游客模式</strong>（未检测到 <code>VITE_SUPABASE_URL</code> 环境变量）。
              评委与游客无需登录即可体验全部功能，所有学习记录自动保存在本机并支持 Base64 同步码。
            </div>
            <p className="text-[#8B716D]">
              如需开启本校学生云端留痕与教师端看板，请在项目根目录 <code>.env</code> 或 Cloudflare 环境变量中填入{' '}
              <code>VITE_SUPABASE_URL</code> 与 <code>VITE_SUPABASE_ANON_KEY</code>。
            </p>
          </div>
        ) : (
          <>
            <div className="mb-4 grid grid-cols-2 rounded-lg bg-[#F4F3F1] p-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setNotice(null);
                }}
                className={`rounded-md py-1.5 font-medium transition ${
                  mode === 'login' ? 'bg-white text-[#872016] shadow-sm' : 'text-[#58413E]'
                }`}
              >
                学生 / 教师登录
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                  setNotice(null);
                }}
                className={`rounded-md py-1.5 font-medium transition ${
                  mode === 'signup' ? 'bg-white text-[#872016] shadow-sm' : 'text-[#58413E]'
                }`}
              >
                新生注册
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              {mode === 'signup' && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-[#58413E]">姓名</label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="例如：张明"
                      className="w-full rounded-lg border border-[#E3E2E0] px-3 py-2 outline-none focus:border-[#872016]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[#58413E]">学号</label>
                    <input
                      type="text"
                      required
                      value={studentNo}
                      onChange={(e) => setStudentNo(e.target.value)}
                      placeholder="例如：20260101"
                      className="w-full rounded-lg border border-[#E3E2E0] px-3 py-2 outline-none focus:border-[#872016]"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="mb-1 block text-[#58413E]">班级 / 专业</label>
                    <input
                      type="text"
                      required
                      value={className}
                      onChange={(e) => setClassName(e.target.value)}
                      placeholder="例如：大英3 A班 · 计算机2501"
                      className="w-full rounded-lg border border-[#E3E2E0] px-3 py-2 outline-none focus:border-[#872016]"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-[#58413E]">邮箱</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@university.edu.cn"
                  className="w-full rounded-lg border border-[#E3E2E0] px-3 py-2 outline-none focus:border-[#872016]"
                />
              </div>

              <div>
                <label className="mb-1 block text-[#58413E]">密码（至少 6 位）</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-[#E3E2E0] px-3 py-2 outline-none focus:border-[#872016]"
                />
              </div>

              {error && (
                <div className="rounded-lg bg-[#FCDBD6]/55 px-3 py-2 text-[#872016]">{error}</div>
              )}
              {notice && (
                <div className="rounded-lg bg-[#C2E9D3]/40 px-3 py-2 text-[#436654]">{notice}</div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#872016] py-2.5 font-medium text-white transition hover:bg-[#6E1810] disabled:opacity-50"
              >
                {loading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : mode === 'login' ? (
                  <LogIn className="h-3.5 w-3.5" />
                ) : (
                  <UserPlus className="h-3.5 w-3.5" />
                )}
                {mode === 'login' ? '立即登录并同步云端' : '注册并开启云端留痕'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
};
