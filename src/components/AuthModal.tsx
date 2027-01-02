import React, { useState } from 'react';
import { Cloud, Loader2, LogIn, X } from 'lucide-react';
import {
  isSupabaseConfiguredNow,
  signInStudentByNameAndNo,
  signInWithEmail,
  UserSessionProfile,
} from '../services/supabase';

interface Props {
  open: boolean;
  onClose: () => void;
  onSignedIn: (profile: UserSessionProfile) => void;
}

export const AuthModal: React.FC<Props> = ({ open, onClose, onSignedIn }) => {
  const [roleTab, setRoleTab] = useState<'student' | 'teacher'>('student');
  const [studentName, setStudentName] = useState('');
  const [studentNo, setStudentNo] = useState('');
  const [teacherEmail, setTeacherEmail] = useState('');
  const [teacherPassword, setTeacherPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const prof =
        roleTab === 'student'
          ? await signInStudentByNameAndNo(studentName, studentNo)
          : await signInWithEmail(teacherEmail, teacherPassword);
      onSignedIn(prof);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败，请检查输入信息');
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
            <h2 className="text-[15px] font-semibold text-[#1A1C1A]">智读账号登录</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[#8B716D] hover:bg-[#F4F3F1]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!isSupabaseConfiguredNow() ? (
          <div className="space-y-3 text-xs leading-relaxed text-[#58413E]">
            <div className="rounded-lg bg-[#FAF9F6] p-3.5 ring-1 ring-[#E3E2E0]">
              当前处于<strong>免登录体验模式</strong>（未检测到 <code>VITE_SUPABASE_URL</code> 环境变量），所有学习记录保存在本机并支持同步码迁移。
            </div>
          </div>
        ) : (
          <>
            <div className="mb-4 grid grid-cols-2 rounded-lg bg-[#F4F3F1] p-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setRoleTab('student');
                  setError(null);
                }}
                className={`rounded-md py-1.5 font-medium transition ${
                  roleTab === 'student' ? 'bg-white text-[#872016] shadow-sm' : 'text-[#58413E]'
                }`}
              >
                学生登录
              </button>
              <button
                type="button"
                onClick={() => {
                  setRoleTab('teacher');
                  setError(null);
                }}
                className={`rounded-md py-1.5 font-medium transition ${
                  roleTab === 'teacher' ? 'bg-white text-[#872016] shadow-sm' : 'text-[#58413E]'
                }`}
              >
                教师登录
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
              {roleTab === 'student' ? (
                <>
                  <div className="rounded-lg bg-[#FAF9F6] px-3 py-2.5 text-[11.5px] leading-relaxed text-[#58413E] ring-1 ring-[#E3E2E0]/80">
                    无需注册与密码，直接输入教师导入的<strong>姓名</strong>与<strong>学号</strong>即可登录并同步学习记录。
                  </div>
                  <div>
                    <label className="mb-1 block text-[#58413E]">姓名</label>
                    <input
                      type="text"
                      required
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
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
                      placeholder="例如：20250101"
                      className="font-mono-num w-full rounded-lg border border-[#E3E2E0] px-3 py-2 outline-none focus:border-[#872016]"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="mb-1 block text-[#58413E]">教师邮箱</label>
                    <input
                      type="email"
                      required
                      value={teacherEmail}
                      onChange={(e) => setTeacherEmail(e.target.value)}
                      placeholder="name@university.edu.cn"
                      className="w-full rounded-lg border border-[#E3E2E0] px-3 py-2 outline-none focus:border-[#872016]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[#58413E]">密码</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={teacherPassword}
                      onChange={(e) => setTeacherPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-lg border border-[#E3E2E0] px-3 py-2 outline-none focus:border-[#872016]"
                    />
                  </div>
                </>
              )}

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
          </>
        )}
      </div>
    </div>
  );
};
