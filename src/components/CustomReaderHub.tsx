import React, { useRef, useState } from 'react';
import { ClipboardPaste, FileUp, ImagePlus, Loader2 } from 'lucide-react';
import { ModelConfig, PassageAnalysis } from '../types';
import { parseArticleFile } from '../utils/fileImporter';
import { analyzePassage, extractTextFromImage } from '../services/analyzer';

interface Props {
  config: ModelConfig;
  onImported: (passage: PassageAnalysis) => void;
}

export const CustomReaderHub: React.FC<Props> = ({ config, onImported }) => {
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [importing, setImporting] = useState(false);
  const [ocrImporting, setOcrImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error(`读取图片 ${file.name} 失败`));
      reader.readAsDataURL(file);
    });

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    if (file.type.startsWith('image/')) {
      setOcrImporting(true);
      setErrorMsg(null);
      try {
        const base64 = await readFileAsDataUrl(file);
        const text = await extractTextFromImage(base64, config, 'passage');
        if (!text.trim()) {
          throw new Error('未能从图片中识别到有效英文正文，请换一张清晰照片重试。');
        }
        const analyzed = await analyzePassage(
          file.name.replace(/\.[^.]+$/, '') || '图片导入篇章',
          text,
          config
        );
        onImported(analyzed);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : '图片识别失败');
      } finally {
        setOcrImporting(false);
      }
      return;
    }

    setImporting(true);
    setErrorMsg(null);
    try {
      const imported = await parseArticleFile(file);
      const analyzed = await analyzePassage(imported.title, imported.content, config);
      onImported(analyzed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '导入文档失败');
    } finally {
      setImporting(false);
    }
  };

  const handleImageImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    e.target.value = '';

    setOcrImporting(true);
    setErrorMsg(null);
    try {
      const extractedParts: string[] = [];
      for (const file of files) {
        const base64 = await readFileAsDataUrl(file);
        const text = await extractTextFromImage(base64, config, 'passage');
        if (text) extractedParts.push(text);
      }
      const combined = extractedParts.join('\n\n').trim();
      if (!combined) {
        throw new Error('未能从图片中识别到有效英文正文，请换一张清晰照片重试。');
      }
      const title =
        files.length === 1
          ? files[0].name.replace(/\.[^.]+$/, '') || '图片导入篇章'
          : `图片导入篇章（共 ${files.length} 页）`;
      const analyzed = await analyzePassage(title, combined, config);
      onImported(analyzed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '图片识别失败');
    } finally {
      setOcrImporting(false);
    }
  };

  const handlePasteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteText.trim() || importing) return;
    setImporting(true);
    setErrorMsg(null);
    try {
      const analyzed = await analyzePassage(
        pasteTitle.trim() || '自选英文阅读材料',
        pasteText.trim(),
        config
      );
      onImported(analyzed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '篇章解析失败');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="border-b border-[#E3E2E0] pb-4">
        <h1 className="text-[22px] font-semibold tracking-tight text-[#1A1C1A]">自选伴读</h1>
        <p className="mt-1.5 text-xs leading-relaxed text-[#58413E]">
          上传你的四六级/考研阅读材料、教材书页照片或英文文献，即可使用阶梯改写、点词即查、长难句精析与 AI 助教。
        </p>
      </section>

      {errorMsg && (
        <div className="rounded-xl border border-[#872016]/30 bg-[#FCDBD6]/50 px-4 py-3 text-xs text-[#872016]">
          {errorMsg}
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept=".txt,.md,.markdown,.docx,.pdf,image/*"
        onChange={handleFileImport}
        className="hidden"
      />
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleImageImport}
        className="hidden"
      />

      {/* Two Clean Upload Action Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <button
          type="button"
          disabled={importing || ocrImporting}
          onClick={() => fileInputRef.current?.click()}
          className="group flex items-start gap-4 rounded-xl border border-[#E3E2E0] bg-white p-5 text-left transition hover:border-[#872016]/45 hover:bg-[#FAF9F6] disabled:opacity-55"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#FCDBD6]/55 text-[#872016]">
            {importing ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <FileUp className="h-5 w-5" />
            )}
          </div>
          <div>
            <div className="text-sm font-semibold text-[#1A1C1A] group-hover:text-[#872016]">
              {importing ? '正在解析文档...' : '上传文档伴读'}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#8B716D]">
              支持 <span className="font-mono-num">.pdf / .docx / .txt / .md</span> 英文阅读文章或专业文献自动分段解析
            </p>
          </div>
        </button>

        <button
          type="button"
          disabled={importing || ocrImporting}
          onClick={() => imageInputRef.current?.click()}
          className="group flex items-start gap-4 rounded-xl border border-[#E3E2E0] bg-white p-5 text-left transition hover:border-[#436654]/45 hover:bg-[#FAF9F6] disabled:opacity-55"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#E6F4F1] text-[#436654]">
            {ocrImporting ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <ImagePlus className="h-5 w-5" />
            )}
          </div>
          <div>
            <div className="text-sm font-semibold text-[#1A1C1A] group-hover:text-[#436654]">
              {ocrImporting ? '正在识别图片英文...' : '拍照 / 试卷图片识图'}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#8B716D]">
              支持上传单张或多张纸质试卷、课本书页清晰照片，自动提取英文正文
            </p>
          </div>
        </button>
      </div>

      {/* Direct Paste Box */}
      <form
        onSubmit={handlePasteSubmit}
        className="rounded-xl border border-[#E3E2E0] bg-white p-6"
      >
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#1A1C1A]">
          <ClipboardPaste className="h-4 w-4 text-[#872016]" />
          直接粘贴英文文本
        </div>

        <input
          type="text"
          value={pasteTitle}
          onChange={(e) => setPasteTitle(e.target.value)}
          placeholder="文章标题（可选，留空自动命名）"
          className="mb-3 w-full rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] px-3.5 py-2 text-xs text-[#1A1C1A] outline-none transition focus:border-[#872016] focus:bg-white"
        />

        <textarea
          value={pasteText}
          onChange={(e) => setPasteText(e.target.value)}
          rows={7}
          placeholder="在此粘贴英文文章或段落（按空行自动分段）..."
          className="font-english w-full rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] p-3.5 text-[15.5px] leading-relaxed text-[#1A1C1A] outline-none transition focus:border-[#872016] focus:bg-white"
        />

        <div className="mt-3.5 flex items-center justify-between gap-3">
          <span className="font-mono-num text-[11px] text-[#8B716D]">
            {pasteText.trim()
              ? `已输入约 ${pasteText.trim().split(/\s+/).filter(Boolean).length} 词`
              : '支持任意英文段落或整篇长文'}
          </span>
          <button
            type="submit"
            disabled={!pasteText.trim() || importing || ocrImporting}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#872016] px-5 py-2.5 text-xs font-medium text-white transition hover:bg-[#6E1810] disabled:opacity-50"
          >
            {importing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            开始伴读
          </button>
        </div>
      </form>
    </div>
  );
};
