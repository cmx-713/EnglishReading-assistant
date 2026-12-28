import React, { useState } from 'react';
import { Eye, EyeOff, Loader2, SlidersHorizontal, X, Zap } from 'lucide-react';
import { ModelConfig } from '../types';
import { PROVIDER_PRESETS, ServerProxyStatus } from '../services/analyzer';

interface SettingsModalProps {
  open: boolean;
  config: ModelConfig;
  serverProxy?: ServerProxyStatus;
  onClose: () => void;
  onSave: (cfg: ModelConfig) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  config,
  serverProxy,
  onClose,
  onSave,
}) => {
  const [draft, setDraft] = useState<ModelConfig>({
    ...config,
    depth: config.depth || 'standard',
  });
  const [mode, setMode] = useState<'offline' | 'custom'>(
    config.apiKey.trim() ? 'custom' : 'offline'
  );
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState<string | null>(null);

  if (!open) return null;

  const handleTest = async () => {
    if (mode === 'offline') {
      if (serverProxy?.configured) {
        setTestMsg(`✓ 云端内置模型（${serverProxy.model || '已配置'}）已连通，学生免填密钥即可使用。`);
      } else {
        setTestMsg('✓ 离线演示模式无需网络，已就绪。');
      }
      return;
    }
    if (!draft.apiKey.trim()) {
      setTestMsg('请先填写 API Key 再测试连接。');
      return;
    }
    setTesting(true);
    setTestMsg(null);
    try {
      const endpoint = `${draft.baseUrl.replace(/\/+$/, '')}/chat/completions`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${draft.apiKey.trim()}`,
        },
        body: JSON.stringify({
          model: draft.model,
          messages: [{ role: 'user', content: 'Hi' }],
          max_tokens: 5,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setTestMsg('✓ 接口连通成功，可以正常解析！');
    } catch (err) {
      setTestMsg(`连接失败：${err instanceof Error ? err.message : '请检查地址或密钥'}`);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A1C1A]/35 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-[500px] rounded-2xl border border-[#E3E2E0] bg-white p-6 shadow-xl">
        {/* Header (Matching clause_5) */}
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[#872016]" />
            <h3 className="text-[15px] font-semibold text-[#1A1C1A]">模型与解析配置</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[#8B716D] hover:bg-[#F4F3F1] hover:text-[#1A1C1A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Selector Cards */}
        <div className="mb-5">
          <div className="mb-2 text-xs text-[#8B716D]">运行模式</div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setMode('offline')}
              className={`rounded-xl border p-3.5 text-left transition ${
                mode === 'offline'
                  ? 'border-[#872016] bg-white ring-1 ring-[#872016]/20'
                  : 'border-[#E3E2E0] bg-[#FAF9F6] hover:bg-[#F4F3F1]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`text-xs font-semibold ${
                    mode === 'offline' ? 'text-[#872016]' : 'text-[#1A1C1A]'
                  }`}
                >
                  {serverProxy?.configured ? '内置模型（推荐）' : '离线演示模式'}
                </span>
                <span
                  className={`h-2 w-2 rounded-full ${
                    mode === 'offline' ? 'bg-[#872016]' : 'bg-[#DBDAD7]'
                  }`}
                />
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-[#8B716D]">
                {serverProxy?.configured
                  ? `使用已配置的在线模型（${serverProxy.model || '默认'}），免填密钥，打开即用。`
                  : '使用内置精选语料与本地缓存，无需网络或密钥。'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setMode('custom')}
              className={`rounded-xl border p-3.5 text-left transition ${
                mode === 'custom'
                  ? 'border-[#872016] bg-white ring-1 ring-[#872016]/20'
                  : 'border-[#E3E2E0] bg-[#FAF9F6] hover:bg-[#F4F3F1]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`text-xs font-semibold ${
                    mode === 'custom' ? 'text-[#872016]' : 'text-[#1A1C1A]'
                  }`}
                >
                  自定义模型接口
                </span>
                <span
                  className={`h-2 w-2 rounded-full ${
                    mode === 'custom' ? 'bg-[#872016]' : 'bg-[#DBDAD7]'
                  }`}
                />
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-[#8B716D]">
                接入 OpenAI 兼容接口或 DeepSeek / 通义千问实时解析。
              </p>
            </button>
          </div>
        </div>

        {/* Custom Model Fields */}
        {mode === 'custom' && (
          <div className="mb-5 space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {PROVIDER_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      provider: p.id,
                      baseUrl: p.baseUrl,
                      model: p.model,
                      visionModel: p.visionModel,
                    })
                  }
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                    draft.provider === p.id
                      ? 'border-[#872016] bg-[#FCDBD6]/35 text-[#872016]'
                      : 'border-[#E3E2E0] bg-[#FAF9F6] text-[#58413E] hover:bg-[#F4F3F1]'
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#58413E]">接口地址 (Base URL)</label>
              <input
                type="text"
                value={draft.baseUrl}
                onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
                className="font-mono-num w-full rounded-lg border border-[#E3E2E0] px-3 py-2 text-xs text-[#1A1C1A] outline-none focus:border-[#872016]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-[#58413E]">模型名称</label>
                <input
                  type="text"
                  value={draft.model}
                  onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                  className="font-mono-num w-full rounded-lg border border-[#E3E2E0] px-3 py-2 text-xs text-[#1A1C1A] outline-none focus:border-[#872016]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#58413E]">API Key</label>
                <div className="relative">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={draft.apiKey}
                    onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                    placeholder="sk-..."
                    className="font-mono-num w-full rounded-lg border border-[#E3E2E0] py-2 pr-8 pl-3 text-xs text-[#1A1C1A] outline-none focus:border-[#872016]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[#8B716D] hover:text-[#1A1C1A]"
                  >
                    {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Analysis Depth Segmented Bar */}
        <div className="mb-5">
          <div className="mb-1.5 text-xs text-[#58413E]">解析详略深度</div>
          <div className="grid grid-cols-3 rounded-lg bg-[#EFEEEB] p-1 text-xs">
            {[
              { id: 'concise' as const, label: '精简主干' },
              { id: 'standard' as const, label: '标准精析' },
              { id: 'deep' as const, label: '考研深度' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setDraft({ ...draft, depth: item.id })}
                className={`rounded-[6px] py-1.5 font-medium transition ${
                  draft.depth === item.id
                    ? 'bg-white text-[#1A1C1A] shadow-[0_1px_2px_rgba(0,0,0,0.04)]'
                    : 'text-[#58413E] hover:text-[#1A1C1A]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {testMsg && (
          <div className="mb-4 rounded-lg bg-[#F4F3F1] px-3 py-2 text-xs text-[#58413E]">
            {testMsg}
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#E3E2E0] pt-4">
          <button
            type="button"
            onClick={handleTest}
            disabled={testing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E2E0] bg-white px-3 py-1.5 text-xs font-medium text-[#436654] transition hover:bg-[#F4F3F1] disabled:opacity-50"
          >
            {testing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Zap className="h-3.5 w-3.5" />
            )}
            测试连接
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-3.5 py-1.5 text-xs text-[#58413E] hover:bg-[#F4F3F1]"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => {
                onSave({
                  ...draft,
                  apiKey: mode === 'offline' ? '' : draft.apiKey,
                });
                onClose();
              }}
              className="rounded-lg bg-[#872016] px-4 py-1.5 text-xs font-medium text-white transition hover:bg-[#6E1810]"
            >
              保存配置
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
