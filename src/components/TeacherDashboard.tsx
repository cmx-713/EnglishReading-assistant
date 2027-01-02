import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  MessageSquareQuote,
  Pencil,
  Pin,
  PlusCircle,
  Printer,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { BookTag, CefrLevel, SemesterConfig, ThemeDomainId } from '../types';
import { BOOK_TAGS, DISCOVERY_ARTICLES, THEME_DOMAINS } from '../data/discoveryCatalog';
import { extractTopComplexTextsFromRaw } from '../utils/complexPreanalyzer';
import {
  ClassStudentMetric,
  CloudArticleRow,
  createTeacherClass,
  deleteTeacherClass,
  fetchClassAnalyticsForTeacher,
  fetchTeacherClasses,
  insertManualTeacherArticle,
  supabase,
  TeacherClassRow,
  UserSessionProfile,
} from '../services/supabase';

const SEMESTER_STORAGE_KEY = 'zhidu_semester_config_v1';
const DEFAULT_SEMESTER_CONFIG: SemesterConfig = {
  name: '2027年春季学期',
  startDate: '2027-02-22',
  totalWeeks: 16,
};

function loadSemesterConfig(): SemesterConfig {
  try {
    const raw = localStorage.getItem(SEMESTER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SemesterConfig>;
      return {
        name: parsed.name?.trim() || DEFAULT_SEMESTER_CONFIG.name,
        startDate: parsed.startDate || DEFAULT_SEMESTER_CONFIG.startDate,
        totalWeeks:
          Number.isFinite(parsed.totalWeeks) && Number(parsed.totalWeeks) >= 4 && Number(parsed.totalWeeks) <= 24
            ? Number(parsed.totalWeeks)
            : DEFAULT_SEMESTER_CONFIG.totalWeeks,
      };
    }
  } catch {
    // Ignore storage error
  }
  return DEFAULT_SEMESTER_CONFIG;
}

function resolveTimestamp(ts?: number, dateStr?: string): number | null {
  if (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) return ts;
  if (dateStr) {
    const parsed = Date.parse(dateStr.replace(/\//g, '-'));
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function getTeachingWeek(ts: number | null, sem: SemesterConfig): number | null {
  if (!ts || !sem.startDate) return null;
  const start = new Date(`${sem.startDate}T00:00:00`).getTime();
  if (!Number.isFinite(start)) return null;
  const diffDays = Math.floor((ts - start) / 86_400_000);
  if (diffDays < 0) return null;
  const week = Math.floor(diffDays / 7) + 1;
  return week >= 1 && week <= sem.totalWeeks ? week : null;
}

interface StageSummary {
  activeStudents: number;
  cet4: number;
  cet6: number;
  orig: number;
  diffTotal: number;
  cet4Pct: number;
  cet6Pct: number;
  origPct: number;
  highTierPct: number; // 六级 + 原版
  sentences: number;
  reflections: number;
  quizzes: number;
  quizAccuracy: number | null;
}

function computeStageSummary(
  list: ClassStudentMetric[],
  sem: SemesterConfig,
  weekStart: number,
  weekEnd: number
): StageSummary {
  let cet4 = 0;
  let cet6 = 0;
  let orig = 0;
  let sentences = 0;
  let reflections = 0;
  let quizzes = 0;
  let quizCorrect = 0;
  let quizTotal = 0;
  const activeSet = new Set<string>();

  const inRange = (ts?: number, fallbackStr?: string) => {
    const w = getTeachingWeek(resolveTimestamp(ts, fallbackStr), sem);
    return w !== null && w >= weekStart && w <= weekEnd;
  };

  for (const s of list) {
    const raw = s.rawRecords || {};
    (raw.difficultyLogs || []).forEach((d) => {
      if (!inRange(d.timestamp, d.createdAt)) return;
      activeSet.add(s.userId);
      if (d.variant === 'b1') cet4++;
      else if (d.variant === 'b2') cet6++;
      else orig++;
    });
    (raw.sentences || []).forEach((item) => {
      if (!inRange(item.timestamp, item.analyzedAt)) return;
      activeSet.add(s.userId);
      sentences++;
    });
    (raw.reflections || []).forEach((item) => {
      if (!inRange(item.timestamp, item.createdAt)) return;
      activeSet.add(s.userId);
      reflections++;
    });
    (raw.quizzes || []).forEach((q) => {
      if (!inRange(q.timestamp, q.createdAt)) return;
      activeSet.add(s.userId);
      quizzes++;
      quizCorrect += q.correctCount || 0;
      quizTotal += q.totalCount || 0;
    });
  }

  const diffTotal = cet4 + cet6 + orig;
  const cet4Pct = diffTotal > 0 ? Math.round((cet4 / diffTotal) * 100) : 0;
  const cet6Pct = diffTotal > 0 ? Math.round((cet6 / diffTotal) * 100) : 0;
  const origPct = diffTotal > 0 ? Math.max(0, 100 - cet4Pct - cet6Pct) : 0;

  return {
    activeStudents: activeSet.size,
    cet4,
    cet6,
    orig,
    diffTotal,
    cet4Pct,
    cet6Pct,
    origPct,
    highTierPct: diffTotal > 0 ? cet6Pct + origPct : 0,
    sentences,
    reflections,
    quizzes,
    quizAccuracy: quizTotal > 0 ? Math.round((quizCorrect / quizTotal) * 100) : null,
  };
}

interface Props {
  user: UserSessionProfile;
  onArticlesUpdated: () => void;
  hiddenBuiltinIds: string[];
  onUpdateHiddenBuiltins: (nextIds: string[]) => void;
}

export const TeacherDashboard: React.FC<Props> = ({
  user,
  onArticlesUpdated,
  hiddenBuiltinIds,
  onUpdateHiddenBuiltins,
}) => {
  const [tab, setTab] = useState<'review' | 'manual' | 'students' | 'analytics'>('review');
  const [articles, setArticles] = useState<CloudArticleRow[]>([]);
  const [loadingArticles, setLoadingArticles] = useState(false);
  const [fetchingNow, setFetchingNow] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Inline edit title_zh & hook_zh in review pool
  const [editingArticleId, setEditingArticleId] = useState<string | null>(null);
  const [editTitleZh, setEditTitleZh] = useState('');
  const [editHookZh, setEditHookZh] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [preanalyzingId, setPreanalyzingId] = useState<string | null>(null);

  // Batch student & class management state
  const [classes, setClasses] = useState<TeacherClassRow[]>([]);
  const [newClassName, setNewClassName] = useState('');
  const [newClassSemester, setNewClassSemester] = useState('2026-2027 第一学期');
  const [creatingClass, setCreatingClass] = useState(false);
  const [importTargetClass, setImportTargetClass] = useState('');
  const [analyticsClassFilter, setAnalyticsClassFilter] = useState<string>('ALL');
  const [studentRawInput, setStudentRawInput] = useState('');
  const [importingStudents, setImportingStudents] = useState(false);
  const [importSummary, setImportSummary] = useState<{
    created: number;
    skippedExisting: number;
    failed: number;
    errors: string[];
  } | null>(null);

  // Class analytics state
  const [students, setStudents] = useState<ClassStudentMetric[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [copiedBrief, setCopiedBrief] = useState(false);

  // Semester & Teaching-Week Empirical Comparison State
  const [semesterConfig, setSemesterConfig] = useState<SemesterConfig>(() => loadSemesterConfig());
  const [semesterEditorOpen, setSemesterEditorOpen] = useState(false);
  const [draftSemester, setDraftSemester] = useState<SemesterConfig>(() => loadSemesterConfig());
  const [weekPreset, setWeekPreset] = useState<'ALL' | 'FIRST_HALF' | 'SECOND_HALF' | 'CUSTOM'>('ALL');
  const [customWeekStart, setCustomWeekStart] = useState(1);
  const [customWeekEnd, setCustomWeekEnd] = useState(16);

  // Manual article form
  const [mTitle, setMTitle] = useState('');
  const [mTitleZh, setMTitleZh] = useState('');
  const [mHookZh, setMHookZh] = useState('');
  const [mRawText, setMRawText] = useState('');
  const [mDomain, setMDomain] = useState<ThemeDomainId>('mission');
  const [mBook, setMBook] = useState<BookTag>('大英 3');
  const [mUnitRef, setMUnitRef] = useState('配套 Book 3 · Unit 5');
  const [mLevel, setMLevel] = useState<CefrLevel>('B2');
  const [mSource, setMSource] = useState('China Daily');
  const [mUrl, setMUrl] = useState('');
  const [mPinned, setMPinned] = useState(true);
  const [savingManual, setSavingManual] = useState(false);

  const loadAdminArticles = async () => {
    setLoadingArticles(true);
    try {
      if (supabase) {
        const { data, error } = await supabase
          .from('articles')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(80);
        if (!error && Array.isArray(data)) {
          setArticles(data as CloudArticleRow[]);
          return;
        }
      }
      const res = await fetch('/api/admin/articles', {
        headers: { Authorization: `Bearer ${user.accessToken}` },
      });
      if (res.ok) {
        const json = await res.json();
        setArticles(json.articles || []);
      }
    } finally {
      setLoadingArticles(false);
    }
  };

  const loadClassAnalytics = async () => {
    setLoadingStudents(true);
    try {
      const list = await fetchClassAnalyticsForTeacher();
      setStudents(list);
    } finally {
      setLoadingStudents(false);
    }
  };

  const loadClasses = async () => {
    const list = await fetchTeacherClasses();
    setClasses(list);
    setImportTargetClass((prev) => prev || list[0]?.name || '');
  };

  useEffect(() => {
    loadAdminArticles();
    loadClassAnalytics();
    loadClasses();
  }, []);

  const handleFetchNow = async () => {
    setFetchingNow(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/admin/fetch-now', {
        method: 'POST',
        headers: { Authorization: `Bearer ${user.accessToken}` },
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error(
          '当前为本地前端预览环境（localhost），未运行 Cloudflare Worker 后端；请合并部署到 Cloudflare 线上环境并配置 GUARDIAN_API_KEY 与 SUPABASE_SERVICE_ROLE_KEY 后点击此按钮。'
        );
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `抓取接口返回 ${res.status}`);
      }
      setStatusMsg(
        `✓ 抓取完成：共拉取 ${data.fetched} 篇，合规通过 ${data.accepted} 篇，自动拦截 ${data.rejected} 篇，已写入待审核池 ${data.inserted} 篇。`
      );
      await loadAdminArticles();
    } catch (err) {
      setStatusMsg(
        `抓取提示：${err instanceof Error ? err.message : '请确保已部署 Cloudflare Worker 并配置 SUPABASE_SERVICE_ROLE_KEY'}`
      );
    } finally {
      setFetchingNow(false);
    }
  };

  const handleReviewAction = async (
    id: string,
    patch: {
      status?: 'draft' | 'published' | 'rejected';
      is_pinned?: boolean;
      title_zh?: string;
      hook_zh?: string;
    }
  ) => {
    setStatusMsg(null);
    try {
      if (supabase) {
        const updateBody: Record<string, unknown> = { ...patch };
        if (patch.status === 'published') updateBody.published_at = new Date().toISOString();
        const { error } = await supabase.from('articles').update(updateBody).eq('id', id);
        if (error) throw new Error(error.message);
      } else {
        const res = await fetch('/api/admin/articles/review', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${user.accessToken}`,
          },
          body: JSON.stringify({ id, ...patch }),
        });
        if (!res.ok) throw new Error('审核操作失败');
      }
      await loadAdminArticles();
      onArticlesUpdated();
      setStatusMsg('✓ 文章内容与状态已更新并同步至导览大厅');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : '操作失败');
    }
  };

  const handlePreanalyzeArticle = async (art: CloudArticleRow, silent = false) => {
    const sentences = extractTopComplexTextsFromRaw(art.raw_text || '', 5);
    const paras = Array.isArray(art.paragraphs_json) ? art.paragraphs_json : [];
    const numberedText = paras
      .flatMap((p) => p.sentences || [])
      .map((s) => `[${s.id}] ${s.text}`)
      .join('\n')
      .slice(0, 6000);
    if (sentences.length === 0 && !numberedText) return;
    setPreanalyzingId(art.id);
    if (!silent) setStatusMsg(null);
    try {
      const res = await fetch('/api/admin/articles/preanalyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${user.accessToken}`,
        },
        body: JSON.stringify({ articleId: art.id, sentences, numberedText }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        if (!silent) {
          setStatusMsg(
            '预热提示：本地 Vite 开发服务器不包含服务端预热接口；部署到 Cloudflare Workers 后即可自动预拆 5 句长难句并预热全班统一的标准化自测题。'
          );
        }
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || '预热失败');
      if (!silent) {
        const quizNote =
          data.quizWarmed && data.clozeWarmed
            ? '，并已预热全班统一的阅读理解与语境词测题'
            : '';
        setStatusMsg(
          `✓ 已完成《${art.title}》预热：长难句新拆 ${data.newlyAnalyzed} 句、命中缓存 ${data.cachedHit} 句${quizNote}，全班学生打开即可 0ms 秒开。`
        );
      }
    } catch (err) {
      if (!silent) {
        setStatusMsg(err instanceof Error ? err.message : '预热缓存失败');
      }
    } finally {
      setPreanalyzingId(null);
    }
  };

  const handleDeleteArticle = async (art: CloudArticleRow) => {
    setStatusMsg(null);
    try {
      if (!supabase) throw new Error('未连接 Supabase');
      const { error } = await supabase.from('articles').delete().eq('id', art.id);
      if (error) throw new Error(error.message);
      await loadAdminArticles();
      onArticlesUpdated();
      setStatusMsg(`✓ 已彻底删除《${art.title}》`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : '删除文章失败');
    }
  };

  const syncHiddenBuiltinsToCloud = async (nextIds: string[], tip: string) => {
    onUpdateHiddenBuiltins(nextIds);
    setStatusMsg(tip);
    try {
      await fetch('/api/admin/builtins/hidden', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${user.accessToken}`,
        },
        body: JSON.stringify({ ids: nextIds }),
      });
    } catch {
      // Local state already updated
    }
  };

  const visibleBuiltinArticles = useMemo(
    () => DISCOVERY_ARTICLES.filter((a) => !hiddenBuiltinIds.includes(a.id)),
    [hiddenBuiltinIds]
  );

  const handleStartEditArticle = (art: CloudArticleRow) => {
    setEditingArticleId(art.id);
    setEditTitleZh(art.title_zh || '');
    setEditHookZh(art.hook_zh || '');
  };

  const handleSaveArticleEdit = async (id: string) => {
    setSavingEdit(true);
    try {
      await handleReviewAction(id, {
        title_zh: editTitleZh.trim(),
        hook_zh: editHookZh.trim(),
      });
      setEditingArticleId(null);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClassName.trim()) return;
    setCreatingClass(true);
    setStatusMsg(null);
    try {
      const created = await createTeacherClass(newClassName, newClassSemester);
      setNewClassName('');
      await loadClasses();
      setImportTargetClass(created.name);
      setStatusMsg(`✓ 已创建班级「${created.name}」并保存到 Supabase 数据库`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : '创建班级失败');
    } finally {
      setCreatingClass(false);
    }
  };

  const handleDeleteClass = async (cls: TeacherClassRow) => {
    setStatusMsg(null);
    try {
      await deleteTeacherClass(cls.id);
      await loadClasses();
      if (analyticsClassFilter === cls.name) setAnalyticsClassFilter('ALL');
      setStatusMsg(`✓ 已删除班级「${cls.name}」`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : '删除班级失败');
    }
  };

  const parsedStudentRows = useMemo(() => {
    const lines = studentRawInput
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const rows: Array<{ studentNo: string; name: string; className: string }> = [];
    for (const line of lines) {
      const parts = line
        .split(/[\t,，]+/)
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.length < 2) continue;
      // Skip header row
      if (parts[0].includes('学号') || parts[1].includes('姓名')) continue;
      rows.push({
        studentNo: parts[0],
        name: parts[1],
        className: importTargetClass || parts[2] || '默认班级',
      });
    }
    return rows;
  }, [studentRawInput, importTargetClass]);

  const handleStudentCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const text = await file.text();
    setStudentRawInput(text.replace(/^\uFEFF/, ''));
  };

  const handleBatchImportStudents = async () => {
    if (parsedStudentRows.length === 0) return;
    setImportingStudents(true);
    setImportSummary(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/admin/students/import', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${user.accessToken}`,
        },
        body: JSON.stringify({
          students: parsedStudentRows,
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error(
          '本地 Vite 开发服务器不包含服务端建号接口；推送部署到 Cloudflare Workers 并配置 SUPABASE_SERVICE_ROLE_KEY 后即可一键批量导入。'
        );
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `导入接口返回 ${res.status}`);
      }
      setImportSummary(data);
      setStatusMsg(
        `✓ 批量导入完成：新建 ${data.created} 人，已存在跳过 ${data.skippedExisting} 人${data.failed > 0 ? `，失败 ${data.failed} 人` : ''}。`
      );
      await loadClassAnalytics();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : '批量导入失败');
    } finally {
      setImportingStudents(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mTitle.trim() || !mRawText.trim()) return;
    setSavingManual(true);
    setStatusMsg(null);
    try {
      const createdArt = await insertManualTeacherArticle({
        title: mTitle,
        titleZh: mTitleZh,
        hookZh: mHookZh,
        rawText: mRawText,
        themeDomain: mDomain,
        bookTag: mBook,
        unitRef: mUnitRef,
        cefrLevel: mLevel,
        sourceName: mSource,
        sourceUrl: mUrl,
        isPinned: mPinned,
      });
      handlePreanalyzeArticle(createdArt, true);
      setMTitle('');
      setMTitleZh('');
      setMHookZh('');
      setMRawText('');
      setMUrl('');
      await loadAdminArticles();
      onArticlesUpdated();
      setTab('review');
      setStatusMsg('✓ 已成功上架教师精选文章，并置顶展示在导览大厅！');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : '上架失败');
    } finally {
      setSavingManual(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      '姓名',
      '学号',
      '班级',
      '邮箱',
      '精析长难句数',
      '生词本词数',
      '仿写次数',
      '自测次数',
      '自测正确率(%)',
      '高频薄弱句型',
      '四级阅读次数',
      '六级阅读次数',
      '原版阅读次数',
      '原版占比(%)',
      '最近活跃时间',
    ];
    const rows = filteredStudents.map((s) => [
      s.name,
      s.studentNo,
      s.className,
      s.email,
      s.sentencesCount,
      s.vocabCount,
      s.imitationsCount,
      s.quizzesCount,
      s.quizAccuracy ?? '',
      s.weakGrammarTop,
      s.diffCet4Count,
      s.diffCet6Count,
      s.diffOriginalCount,
      s.originalRatio ?? '',
      s.updatedAt,
    ]);
    const csvContent =
      '\uFEFF' +
      [headers, ...rows]
        .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        .join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const classTag = analyticsClassFilter === 'ALL' ? 'all-classes' : analyticsClassFilter;
    a.download = `zhidu-${classTag}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const draftArticles = useMemo(() => articles.filter((a) => a.status === 'draft'), [articles]);
  const publishedArticles = useMemo(() => articles.filter((a) => a.status === 'published'), [articles]);

  const allClassNames = useMemo(() => {
    const set = new Set<string>();
    classes.forEach((c) => {
      if (c.name) set.add(c.name);
    });
    students.forEach((s) => {
      if (s.className && s.className !== '未分班') set.add(s.className);
    });
    return Array.from(set);
  }, [classes, students]);

  const midWeek = Math.ceil(semesterConfig.totalWeeks / 2);

  const activeWeekRange = useMemo<[number, number] | null>(() => {
    if (weekPreset === 'ALL') return null;
    if (weekPreset === 'FIRST_HALF') return [1, midWeek];
    if (weekPreset === 'SECOND_HALF') return [midWeek + 1, semesterConfig.totalWeeks];
    const s = Math.max(1, Math.min(semesterConfig.totalWeeks, customWeekStart));
    const e = Math.max(s, Math.min(semesterConfig.totalWeeks, customWeekEnd));
    return [s, e];
  }, [weekPreset, midWeek, semesterConfig.totalWeeks, customWeekStart, customWeekEnd]);

  const classBaseStudents = useMemo(
    () =>
      analyticsClassFilter === 'ALL'
        ? students
        : students.filter((s) => s.className === analyticsClassFilter),
    [students, analyticsClassFilter]
  );

  const filteredStudents = useMemo(() => {
    if (!activeWeekRange) return classBaseStudents;
    const [wStart, wEnd] = activeWeekRange;
    const inRange = (ts?: number, fallbackStr?: string) => {
      const w = getTeachingWeek(resolveTimestamp(ts, fallbackStr), semesterConfig);
      return w !== null && w >= wStart && w <= wEnd;
    };
    return classBaseStudents.map((s) => {
      const raw = s.rawRecords || {};
      const sents = (raw.sentences || []).filter((item) => inRange(item.timestamp, item.analyzedAt));
      const imits = (raw.imitations || []).filter((item) => inRange(item.timestamp, item.createdAt));
      const qzs = (raw.quizzes || []).filter((item) => inRange(item.timestamp, item.createdAt));
      const diffs = (raw.difficultyLogs || []).filter((item) => inRange(item.timestamp, item.createdAt));
      const refs = (raw.reflections || []).filter((item) => inRange(item.timestamp, item.createdAt));

      const qCorrect = qzs.reduce((sum, q) => sum + (q.correctCount || 0), 0);
      const qTotal = qzs.reduce((sum, q) => sum + (q.totalCount || 0), 0);
      const cet4 = diffs.filter((d) => d.variant === 'b1').length;
      const cet6 = diffs.filter((d) => d.variant === 'b2').length;
      const orig = diffs.filter((d) => d.variant === 'original').length;
      const dTotal = cet4 + cet6 + orig;

      return {
        ...s,
        sentencesCount: sents.length,
        imitationsCount: imits.length,
        quizzesCount: qzs.length,
        quizAccuracy: qTotal > 0 ? Math.round((qCorrect / qTotal) * 100) : null,
        diffCet4Count: cet4,
        diffCet6Count: cet6,
        diffOriginalCount: orig,
        originalRatio: dTotal > 0 ? Math.round((orig / dTotal) * 100) : null,
        reflectionsCount: refs.length,
        reflections: refs,
      };
    });
  }, [classBaseStudents, activeWeekRange, semesterConfig]);

  const stageComparison = useMemo(() => {
    const first = computeStageSummary(classBaseStudents, semesterConfig, 1, midWeek);
    const second = computeStageSummary(
      classBaseStudents,
      semesterConfig,
      midWeek + 1,
      semesterConfig.totalWeeks
    );
    return { first, second, midWeek };
  }, [classBaseStudents, semesterConfig, midWeek]);

  const classHighlightsReflections = useMemo(() => {
    const items: Array<{
      studentName: string;
      className: string;
      passageTitle: string;
      studentResponse: string;
      praise: string;
      usedExpressions: string[];
      timestamp: number;
    }> = [];
    filteredStudents.forEach((s) => {
      (s.reflections || []).forEach((r) => {
        items.push({
          studentName: s.name,
          className: s.className,
          passageTitle: r.passageTitle,
          studentResponse: r.studentResponse,
          praise: r.praise,
          usedExpressions: r.usedExpressions || [],
          timestamp: r.timestamp || 0,
        });
      });
    });
    return items.sort((a, b) => b.timestamp - a.timestamp).slice(0, 6);
  }, [filteredStudents]);

  const handleSaveSemesterConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: SemesterConfig = {
      name: draftSemester.name.trim() || DEFAULT_SEMESTER_CONFIG.name,
      startDate: draftSemester.startDate || DEFAULT_SEMESTER_CONFIG.startDate,
      totalWeeks: Math.max(4, Math.min(24, Number(draftSemester.totalWeeks) || 16)),
    };
    setSemesterConfig(cleaned);
    setCustomWeekEnd((prev) => Math.min(prev, cleaned.totalWeeks));
    try {
      localStorage.setItem(SEMESTER_STORAGE_KEY, JSON.stringify(cleaned));
    } catch {
      // Ignore
    }
    setSemesterEditorOpen(false);
    setStatusMsg(
      `已更新学期设置：${cleaned.name}（${cleaned.startDate} 开学，共 ${cleaned.totalWeeks} 周）`
    );
  };

  const handleExportWeeklyCsv = () => {
    const headers = [
      '教学周',
      '活跃人数',
      '阶梯阅读总次',
      '四级次数',
      '四级占比(%)',
      '六级次数',
      '六级占比(%)',
      '原版次数',
      '原版占比(%)',
      '高阶阅读占比(六级+原版%)',
      '拆句次数',
      '微思辨篇次',
      '自测正确率(%)',
    ];
    const rows = Array.from({ length: semesterConfig.totalWeeks }, (_, i) => {
      const wk = i + 1;
      const m = computeStageSummary(classBaseStudents, semesterConfig, wk, wk);
      return [
        `第 ${wk} 周`,
        m.activeStudents,
        m.diffTotal,
        m.cet4,
        m.cet4Pct,
        m.cet6,
        m.cet6Pct,
        m.orig,
        m.origPct,
        m.highTierPct,
        m.sentences,
        m.reflections,
        m.quizAccuracy ?? '',
      ];
    });
    const csvContent =
      '\uFEFF' +
      [headers, ...rows]
        .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        .join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const classTag = analyticsClassFilter === 'ALL' ? 'all-classes' : analyticsClassFilter;
    a.download = `zhidu-weekly-${semesterConfig.name}-${classTag}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const classWeakTop = useMemo(() => {
    const map = new Map<string, number>();
    filteredStudents.forEach((s) => {
      if (s.weakGrammarTop && s.weakGrammarTop !== '暂无') {
        map.set(s.weakGrammarTop, (map.get(s.weakGrammarTop) || 0) + 1);
      }
    });
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
  }, [filteredStudents]);

  const classDiffStats = useMemo(() => {
    const cet4 = filteredStudents.reduce((sum, s) => sum + s.diffCet4Count, 0);
    const cet6 = filteredStudents.reduce((sum, s) => sum + s.diffCet6Count, 0);
    const orig = filteredStudents.reduce((sum, s) => sum + s.diffOriginalCount, 0);
    const total = cet4 + cet6 + orig;
    return {
      cet4,
      cet6,
      orig,
      total,
      cet4Pct: total > 0 ? Math.round((cet4 / total) * 100) : 0,
      cet6Pct: total > 0 ? Math.round((cet6 / total) * 100) : 0,
      origPct: total > 0 ? Math.max(0, 100 - Math.round((cet4 / total) * 100) - Math.round((cet6 / total) * 100)) : 0,
    };
  }, [filteredStudents]);

  const classTopVocab = useMemo(() => {
    const map = new Map<string, { word: string; meaning: string; count: number }>();
    filteredStudents.forEach((s) => {
      const seenInStudent = new Set<string>();
      (s.topVocabWords || []).forEach((v) => {
        const key = v.word.toLowerCase();
        if (!key || seenInStudent.has(key)) return;
        seenInStudent.add(key);
        const prev = map.get(key);
        if (prev) {
          prev.count += 1;
          if (!prev.meaning && v.meaning) prev.meaning = v.meaning;
        } else {
          map.set(key, { word: key, meaning: v.meaning, count: 1 });
        }
      });
    });
    return Array.from(map.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [filteredStudents]);

  const classDifficultyAdvice = useMemo(() => {
    if (classDiffStats.total === 0) {
      return '待收集本周学生阅读记录后自动生成分层建议。';
    }
    if (classDiffStats.cet4Pct >= 50) {
      return '半数以上阅读集中在「四级」档，建议课前先用 2 分钟梳理核心长难句主干，再引导过渡到六级/原版。';
    }
    if (classDiffStats.origPct >= 45) {
      return '近半数阅读已直读「原版」，班级整体接受度较高，课前可直接聚焦高阶表达与语篇逻辑迁移。';
    }
    return '班级在四级、六级与原版间呈阶梯分布，建议课前点拨共性卡壳句型，兼顾基础巩固与拔高拓展。';
  }, [classDiffStats]);

  const buildBriefText = () => {
    const today = new Date().toLocaleDateString('zh-CN');
    const pinnedTitle = publishedArticles.find((a) => a.is_pinned)?.title || '本周单元拓展外刊';
    const grammarText =
      classWeakTop.length > 0
        ? classWeakTop.map(([k, n], i) => `${i + 1}. ${k}（${n} 人高频卡壳）`).join('\n')
        : '暂无高频卡壳句型记录';
    const vocabText =
      classTopVocab.length > 0
        ? classTopVocab
            .map(
              (v, i) =>
                `${i + 1}. ${v.word}${v.meaning ? ` — ${v.meaning}` : ''}（${v.count} 人收藏）`
            )
            .join('\n')
        : '暂无高频生词收藏记录';

    const reflectText =
      classHighlightsReflections.length > 0
        ? classHighlightsReflections
            .slice(0, 3)
            .map(
              (r, i) =>
                `${i + 1}. 【${r.studentName} · 《${r.passageTitle}》】"${r.studentResponse}"`
            )
            .join('\n')
        : '暂无学生读后微思辨记录';

    const rangeLabel = activeWeekRange
      ? `${semesterConfig.name} · 第 ${activeWeekRange[0]}-${activeWeekRange[1]} 周`
      : `${semesterConfig.name} · 全部学期`;

    return [
      `【智读 · 课前 5 分钟精准讲评单】`,
      `班级：${analyticsClassFilter === 'ALL' ? '全部班级' : analyticsClassFilter} ｜ 统计区间：${rangeLabel} ｜ 生成日期：${today} ｜ 参考篇目：${pinnedTitle} ｜ 覆盖学生：${filteredStudents.length} 人`,
      ``,
      `一、阶梯阅读爬坡分布（1 分钟学情通报）`,
      `- 四级：${classDiffStats.cet4} 次（${classDiffStats.cet4Pct}%） ｜ 六级：${classDiffStats.cet6} 次（${classDiffStats.cet6Pct}%） ｜ 原版：${classDiffStats.orig} 次（${classDiffStats.origPct}%）`,
      `- 教学建议：${classDifficultyAdvice}`,
      ``,
      `二、高频卡壳句型 Top 3（2 分钟精准精讲）`,
      grammarText,
      ``,
      `三、高频收藏生词 Top 5（1 分钟词块点拨）`,
      vocabText,
      ``,
      `四、读后微思辨课堂讨论精选（1 分钟互动引出）`,
      reflectText,
    ].join('\n');
  };

  const handleCopyBrief = async () => {
    await navigator.clipboard.writeText(buildBriefText());
    setCopiedBrief(true);
    setTimeout(() => setCopiedBrief(false), 2000);
  };

  const handlePrintBrief = () => {
    const text = buildBriefText();
    const win = window.open('', '_blank', 'width=820,height=720');
    if (!win) return;
    const escaped = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    win.document.write(`<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>智读 · 课前 5 分钟精准讲评单</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif; color: #1A1C1A; padding: 36px 42px; line-height: 1.75; }
    pre { white-space: pre-wrap; font-family: inherit; font-size: 14px; background: #FAF9F6; border: 1px solid #E3E2E0; border-radius: 12px; padding: 24px 28px; }
    @media print { body { padding: 12px; } pre { border: none; background: #fff; } }
  </style>
</head>
<body>
  <pre>${escaped}</pre>
  <script>window.onload = function () { window.print(); };</script>
</body>
</html>`);
    win.document.close();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E3E2E0] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#872016]" />
            <h1 className="text-[19px] font-semibold text-[#1A1C1A]">教师端 · 外刊审核与学情看板</h1>
          </div>
          <p className="mt-0.5 text-xs text-[#8B716D]">
            当前教师账号：{user.email} · 严守 Human-in-the-Loop 内容审核机制与过程性评价留痕
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={fetchingNow}
            onClick={handleFetchNow}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#872016] px-3.5 py-2 text-xs font-medium text-white transition hover:bg-[#6E1810] disabled:opacity-50"
          >
            {fetchingNow ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            {fetchingNow ? '正在定向抓取五路外刊...' : '立即抓取五路外刊进审核池'}
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-[#436654]/30 bg-[#C2E9D3]/25 px-4 py-2.5 text-xs font-medium text-[#1A1C1A]">
          {statusMsg}
        </div>
      )}

      {/* Tabs */}
      <div className="inline-flex rounded-lg bg-[#EFEEEB] p-1 text-xs">
        <button
          type="button"
          onClick={() => setTab('review')}
          className={`rounded-md px-3.5 py-1.5 font-medium transition ${
            tab === 'review' ? 'bg-white text-[#872016] shadow-sm' : 'text-[#58413E]'
          }`}
        >
          待审核与已上架 ({draftArticles.length} 待审 / {publishedArticles.length} 已上)
        </button>
        <button
          type="button"
          onClick={() => setTab('manual')}
          className={`inline-flex items-center gap-1 rounded-md px-3.5 py-1.5 font-medium transition ${
            tab === 'manual' ? 'bg-white text-[#872016] shadow-sm' : 'text-[#58413E]'
          }`}
        >
          <PlusCircle className="h-3.5 w-3.5" />
          手动上架精选语料
        </button>
        <button
          type="button"
          onClick={() => setTab('students')}
          className={`inline-flex items-center gap-1 rounded-md px-3.5 py-1.5 font-medium transition ${
            tab === 'students' ? 'bg-white text-[#872016] shadow-sm' : 'text-[#58413E]'
          }`}
        >
          <UserPlus className="h-3.5 w-3.5" />
          班级与学生管理 ({classes.length} 班)
        </button>
        <button
          type="button"
          onClick={() => setTab('analytics')}
          className={`inline-flex items-center gap-1 rounded-md px-3.5 py-1.5 font-medium transition ${
            tab === 'analytics' ? 'bg-white text-[#872016] shadow-sm' : 'text-[#58413E]'
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          班级学情总览 ({students.length} 人)
        </button>
      </div>

      {tab === 'review' && (
        <div className="space-y-6">
          {/* Pending Review Pool */}
          <section className="rounded-xl border border-[#E3E2E0] bg-white p-5">
            <h2 className="mb-3 text-sm font-semibold text-[#1A1C1A]">
              待审核外刊池（{draftArticles.length} 篇 · 仅教师可见，审核通过后方展示给学生）
            </h2>
            {loadingArticles ? (
              <div className="py-8 text-center text-xs text-[#8B716D]">加载中...</div>
            ) : draftArticles.length === 0 ? (
              <div className="rounded-lg bg-[#FAF9F6] py-8 text-center text-xs text-[#8B716D]">
                当前待审核池为空。点击右上角「立即抓取五路外刊进审核池」即可从 The Guardian（深度非政治特稿）、Sixth Tone、China Daily、The Conversation 与 ScienceDaily 自动拉取最新语料。
              </div>
            ) : (
              <div className="divide-y divide-[#E3E2E0]">
                {draftArticles.map((art) => (
                  <div key={art.id} className="py-4 first:pt-1">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="rounded bg-[#F4F3F1] px-2 py-0.5 font-semibold text-[#872016]">
                            {art.source_name}
                          </span>
                          <span className="rounded bg-[#C2E9D3]/40 px-2 py-0.5 text-[#436654]">
                            {art.unit_ref} · {art.cefr_level}
                          </span>
                          <span className="text-[#8B716D]">
                            AI 相关性 {art.ai_relevance_score}/10 · {art.ai_safety_note}
                          </span>
                        </div>
                        <h3 className="font-english text-[16px] font-semibold text-[#1A1C1A]">
                          {art.title}
                        </h3>
                        <p className="mt-0.5 text-xs font-medium text-[#58413E]">{art.title_zh}</p>
                        <p className="mt-1 text-xs text-[#8B716D]">{art.hook_zh}</p>
                        {art.source_url && (
                          <a
                            href={art.source_url}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-[#436654] hover:underline"
                          >
                            核对原文出处
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleStartEditArticle(art)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E3E2E0] bg-white px-2.5 py-1.5 text-xs text-[#58413E] hover:bg-[#F4F3F1]"
                        >
                          <Pencil className="h-3 w-3" />
                          编辑导读
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await handleReviewAction(art.id, { status: 'published', is_pinned: false });
                            handlePreanalyzeArticle(art, true);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#436654] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#355243]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          审核上架
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReviewAction(art.id, { status: 'rejected' })}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E3E2E0] bg-white px-3 py-1.5 text-xs text-[#872016] hover:bg-[#FCDBD6]/35"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          驳回
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteArticle(art)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E3E2E0] bg-white px-2.5 py-1.5 text-xs text-[#8B716D] hover:border-[#872016]/40 hover:text-[#872016]"
                          title="从数据库彻底删除此篇"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          删除
                        </button>
                      </div>
                    </div>

                    {editingArticleId === art.id && (
                      <div className="mt-3 space-y-2.5 rounded-lg border border-[#872016]/25 bg-[#FAF9F6] p-3.5 text-xs">
                        <div>
                          <label className="mb-1 block font-medium text-[#58413E]">中文标题</label>
                          <input
                            type="text"
                            value={editTitleZh}
                            onChange={(e) => setEditTitleZh(e.target.value)}
                            className="w-full rounded-md border border-[#E3E2E0] bg-white px-3 py-1.5 outline-none focus:border-[#872016]"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block font-medium text-[#58413E]">
                            带着问题读（导读问题）
                          </label>
                          <textarea
                            rows={2}
                            value={editHookZh}
                            onChange={(e) => setEditHookZh(e.target.value)}
                            className="w-full rounded-md border border-[#E3E2E0] bg-white px-3 py-1.5 outline-none focus:border-[#872016]"
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingArticleId(null)}
                            className="rounded-md border border-[#E3E2E0] bg-white px-3 py-1 text-[#58413E] hover:bg-[#F4F3F1]"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            disabled={savingEdit}
                            onClick={() => handleSaveArticleEdit(art.id)}
                            className="inline-flex items-center gap-1 rounded-md bg-[#872016] px-3 py-1 font-medium text-white hover:bg-[#6E1810] disabled:opacity-50"
                          >
                            {savingEdit && <Loader2 className="h-3 w-3 animate-spin" />}
                            保存修改
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
                {visibleBuiltinArticles.map((art) => (
                  <div
                    key={art.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-[#EFEEEB] px-1.5 py-0.5 text-[10.5px] font-medium text-[#58413E]">
                          内置示范
                        </span>
                        <span className="font-english font-semibold text-[#1A1C1A]">
                          {art.title}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#8B716D]">
                        {art.titleZh} · {art.wordCount} 词
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          syncHiddenBuiltinsToCloud(
                            Array.from(new Set([...hiddenBuiltinIds, art.id])),
                            `✓ 已将内置文章《${art.title}》移出导览大厅`
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-[#E3E2E0] px-2.5 py-1 text-[11px] text-[#8B716D] hover:border-[#872016]/40 hover:text-[#872016]"
                        title="从导览大厅移除此内置文章"
                      >
                        <Trash2 className="h-3 w-3" />
                        删除
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* All Articles Currently Shown in Discovery Hall (Cloud + Built-in) */}
          <section className="rounded-xl border border-[#E3E2E0] bg-white p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#1A1C1A]">
                当前导览大厅全部文章（共 {publishedArticles.length + visibleBuiltinArticles.length} 篇：云端 {publishedArticles.length} + 内置 {visibleBuiltinArticles.length}）
              </h2>
              {hiddenBuiltinIds.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    syncHiddenBuiltinsToCloud([], '✓ 已恢复全部内置示范文至导览大厅')
                  }
                  className="rounded-md border border-[#E3E2E0] bg-[#FAF9F6] px-2.5 py-1 text-[11px] font-medium text-[#436654] hover:bg-[#EFEEEB]"
                >
                  恢复已移除的内置文 ({hiddenBuiltinIds.length})
                </button>
              )}
            </div>
            {publishedArticles.length === 0 && visibleBuiltinArticles.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#8B716D]">
                当前导览大厅暂无文章。
              </div>
            ) : (
              <div className="divide-y divide-[#E3E2E0]">
                {publishedArticles.map((art) => (
                  <div
                    key={art.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        {art.is_pinned && (
                          <span className="rounded bg-[#FCDBD6]/55 px-1.5 py-0.5 text-[10.5px] font-semibold text-[#872016]">
                            本周置顶
                          </span>
                        )}
                        <span className="font-english font-semibold text-[#1A1C1A]">
                          {art.title}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#8B716D]">
                        <span>
                          {art.source_name} · {art.unit_ref} · {art.cefr_level}
                        </span>
                        {art.source_url && (
                          <a
                            href={art.source_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-0.5 font-medium text-[#436654] hover:underline"
                          >
                            查看原文
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={preanalyzingId === art.id}
                        onClick={() => handlePreanalyzeArticle(art)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#E3E2E0] px-2.5 py-1 text-[11px] text-[#436654] hover:bg-[#F4F3F1] disabled:opacity-50"
                        title="预先拆解本篇 5 句典型长难句并写入全站公共缓存"
                      >
                        {preanalyzingId === art.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Sparkles className="h-3 w-3" />
                        )}
                        预拆 5 句
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartEditArticle(art)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#E3E2E0] px-2.5 py-1 text-[11px] text-[#58413E] hover:bg-[#F4F3F1]"
                      >
                        <Pencil className="h-3 w-3" />
                        编辑导读
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleReviewAction(art.id, { is_pinned: !art.is_pinned })
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-[#E3E2E0] px-2.5 py-1 text-[11px] text-[#58413E] hover:bg-[#F4F3F1]"
                      >
                        <Pin className="h-3 w-3" />
                        {art.is_pinned ? '取消置顶' : '置顶本周'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReviewAction(art.id, { status: 'draft' })}
                        className="rounded-md border border-[#E3E2E0] px-2.5 py-1 text-[11px] text-[#8B716D] hover:text-[#872016]"
                      >
                        下架回草稿
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteArticle(art)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#E3E2E0] px-2 py-1 text-[11px] text-[#8B716D] hover:border-[#872016]/40 hover:text-[#872016]"
                        title="彻底删除此篇"
                      >
                        <Trash2 className="h-3 w-3" />
                        删除
                      </button>
                    </div>
                    {editingArticleId === art.id && (
                      <div className="mt-2 w-full space-y-2.5 rounded-lg border border-[#872016]/25 bg-[#FAF9F6] p-3.5 text-xs">
                        <div>
                          <label className="mb-1 block font-medium text-[#58413E]">中文标题</label>
                          <input
                            type="text"
                            value={editTitleZh}
                            onChange={(e) => setEditTitleZh(e.target.value)}
                            className="w-full rounded-md border border-[#E3E2E0] bg-white px-3 py-1.5 outline-none focus:border-[#872016]"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block font-medium text-[#58413E]">
                            带着问题读（导读问题）
                          </label>
                          <textarea
                            rows={2}
                            value={editHookZh}
                            onChange={(e) => setEditHookZh(e.target.value)}
                            className="w-full rounded-md border border-[#E3E2E0] bg-white px-3 py-1.5 outline-none focus:border-[#872016]"
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingArticleId(null)}
                            className="rounded-md border border-[#E3E2E0] bg-white px-3 py-1 text-[#58413E] hover:bg-[#F4F3F1]"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            disabled={savingEdit}
                            onClick={() => handleSaveArticleEdit(art.id)}
                            className="inline-flex items-center gap-1 rounded-md bg-[#872016] px-3 py-1 font-medium text-white hover:bg-[#6E1810] disabled:opacity-50"
                          >
                            {savingEdit && <Loader2 className="h-3 w-3 animate-spin" />}
                            保存修改
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
                {visibleBuiltinArticles.map((art) => (
                  <div
                    key={art.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-[#EFEEEB] px-1.5 py-0.5 text-[10.5px] font-medium text-[#58413E]">
                          内置示范
                        </span>
                        <span className="font-english font-semibold text-[#1A1C1A]">
                          {art.title}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#8B716D]">
                        {art.titleZh} · {art.wordCount} 词
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          syncHiddenBuiltinsToCloud(
                            Array.from(new Set([...hiddenBuiltinIds, art.id])),
                            `✓ 已将内置文章《${art.title}》移出导览大厅`
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-[#E3E2E0] px-2.5 py-1 text-[11px] text-[#8B716D] hover:border-[#872016]/40 hover:text-[#872016]"
                        title="从导览大厅移除此内置文章"
                      >
                        <Trash2 className="h-3 w-3" />
                        删除
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'manual' && (
        <form
          onSubmit={handleManualSubmit}
          className="space-y-4 rounded-xl border border-[#E3E2E0] bg-white p-6 text-xs"
        >
          <h2 className="text-sm font-semibold text-[#1A1C1A]">手动录入本周教师精选拓展文</h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-[#58413E]">英文标题 *</label>
              <input
                required
                value={mTitle}
                onChange={(e) => setMTitle(e.target.value)}
                placeholder="English Article Title"
                className="font-english w-full rounded-lg border border-[#E3E2E0] px-3 py-2 outline-none focus:border-[#872016]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[#58413E]">中文标题</label>
              <input
                value={mTitleZh}
                onChange={(e) => setMTitleZh(e.target.value)}
                placeholder="简洁中文标题"
                className="w-full rounded-lg border border-[#E3E2E0] px-3 py-2 outline-none focus:border-[#872016]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[#58413E]">跨册主题域</label>
              <select
                value={mDomain}
                onChange={(e) => setMDomain(e.target.value as ThemeDomainId)}
                className="w-full rounded-lg border border-[#E3E2E0] bg-white px-3 py-2 outline-none"
              >
                {THEME_DOMAINS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[#58413E]">册次频道</label>
                <select
                  value={mBook}
                  onChange={(e) => setMBook(e.target.value as BookTag)}
                  className="w-full rounded-lg border border-[#E3E2E0] bg-white px-2 py-2 outline-none"
                >
                  {BOOK_TAGS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[#58413E]">难度</label>
                <select
                  value={mLevel}
                  onChange={(e) => setMLevel(e.target.value as CefrLevel)}
                  className="w-full rounded-lg border border-[#E3E2E0] bg-white px-2 py-2 outline-none"
                >
                  <option value="B1">B1</option>
                  <option value="B2">B2</option>
                  <option value="C1">C1</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[#58413E]">来源媒体</label>
                <input
                  value={mSource}
                  onChange={(e) => setMSource(e.target.value)}
                  className="w-full rounded-lg border border-[#E3E2E0] px-2 py-2 outline-none"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[#58413E]">关联单元标注</label>
              <input
                value={mUnitRef}
                onChange={(e) => setMUnitRef(e.target.value)}
                placeholder="配套 Book 3 · Unit 5"
                className="w-full rounded-lg border border-[#E3E2E0] px-3 py-2 outline-none focus:border-[#872016]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[#58413E]">原文出处链接（可选）</label>
              <input
                value={mUrl}
                onChange={(e) => setMUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-lg border border-[#E3E2E0] px-3 py-2 outline-none focus:border-[#872016]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[#58413E]">中文导读导语</label>
            <input
              value={mHookZh}
              onChange={(e) => setMHookZh(e.target.value)}
              placeholder="一句话引导语，帮助学生带着问题阅读"
              className="w-full rounded-lg border border-[#E3E2E0] px-3 py-2 outline-none focus:border-[#872016]"
            />
          </div>

          <div>
            <label className="mb-1 block text-[#58413E]">英文正文（段落间请空一行）*</label>
            <textarea
              required
              rows={7}
              value={mRawText}
              onChange={(e) => setMRawText(e.target.value)}
              placeholder="粘贴英文文章正文..."
              className="font-english w-full rounded-lg border border-[#E3E2E0] p-3 text-sm leading-relaxed outline-none focus:border-[#872016]"
            />
          </div>

          <div className="flex items-center justify-between">
            <label className="inline-flex items-center gap-2 text-[#58413E]">
              <input
                type="checkbox"
                checked={mPinned}
                onChange={(e) => setMPinned(e.target.checked)}
              />
              上架后置顶为本周推荐文章
            </label>
            <button
              type="submit"
              disabled={savingManual}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#872016] px-5 py-2.5 font-medium text-white hover:bg-[#6E1810] disabled:opacity-50"
            >
              {savingManual && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              直接上架到导览大厅
            </button>
          </div>
        </form>
      )}

      {tab === 'students' && (
        <div className="space-y-5">
          {/* 1. Create & Manage Classes (Stored in Supabase reading_assistant.classes) */}
          <section className="space-y-4 rounded-xl border border-[#E3E2E0] bg-white p-6 text-xs">
            <div>
              <h2 className="text-sm font-semibold text-[#1A1C1A]">1. 创建与管理班级（云端存储）</h2>
              <p className="mt-0.5 text-[11.5px] text-[#8B716D]">
                创建本学期授课班级（数据保存在 Supabase 数据库），后续可直接选班导入学生名单并分班查看学情与 5 分钟讲评单。
              </p>
            </div>

            <form onSubmit={handleCreateClass} className="flex flex-wrap items-end gap-3">
              <div className="min-w-[200px] flex-1">
                <label className="mb-1 block text-[#58413E]">班级名称 *</label>
                <input
                  type="text"
                  required
                  value={newClassName}
                  onChange={(e) => setNewClassName(e.target.value)}
                  placeholder="例如：2025级大英3 A1班"
                  className="w-full rounded-lg border border-[#E3E2E0] px-3 py-2 outline-none focus:border-[#872016]"
                />
              </div>
              <div className="min-w-[170px]">
                <label className="mb-1 block text-[#58413E]">学期（可选）</label>
                <input
                  type="text"
                  value={newClassSemester}
                  onChange={(e) => setNewClassSemester(e.target.value)}
                  placeholder="例如：2026-2027 第一学期"
                  className="w-full rounded-lg border border-[#E3E2E0] px-3 py-2 outline-none focus:border-[#872016]"
                />
              </div>
              <button
                type="submit"
                disabled={creatingClass || !newClassName.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#436654] px-4 py-2 font-medium text-white transition hover:bg-[#355243] disabled:opacity-50"
              >
                {creatingClass ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <PlusCircle className="h-3.5 w-3.5" />
                )}
                创建班级
              </button>
            </form>

            {classes.length > 0 ? (
              <div className="flex flex-wrap gap-2 pt-1">
                {classes.map((cls) => {
                  const count = students.filter((s) => s.className === cls.name).length;
                  const selected = importTargetClass === cls.name;
                  return (
                    <div
                      key={cls.id}
                      className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition ${
                        selected
                          ? 'border-[#872016] bg-[#FCDBD6]/35 text-[#872016]'
                          : 'border-[#E3E2E0] bg-[#FAF9F6] text-[#1A1C1A]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setImportTargetClass(cls.name)}
                        className="font-medium"
                      >
                        {cls.name}
                      </button>
                      <span className="font-mono-num text-[11px] text-[#8B716D]">{count} 人</span>
                      <button
                        type="button"
                        onClick={() => handleDeleteClass(cls)}
                        className="rounded p-0.5 text-[#8B716D] hover:bg-white hover:text-[#872016]"
                        title="删除班级"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-[11.5px] text-[#8B716D]">
                暂未创建班级；请先在上方创建一个班级，再选择该班级导入学生名单。
              </p>
            )}
          </section>

          {/* 2. Batch Import Students into Selected Class */}
          <section className="space-y-4 rounded-xl border border-[#E3E2E0] bg-white p-6 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[#1A1C1A]">
                  2. 选班批量导入学生名单（姓名 + 学号直登）
                </h2>
                <p className="mt-0.5 text-[11.5px] text-[#8B716D]">
                  选择目标班级后，从 Excel 直接复制「学号、姓名」两列粘贴至下方（或上传 CSV），学生无需注册与密码，直接用「姓名 + 学号」登录。
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-[#1A1C1A] hover:bg-[#EFEEEB]">
                <Upload className="h-3.5 w-3.5 text-[#872016]" />
                上传 CSV 名单
                <input
                  type="file"
                  accept=".csv,.txt"
                  onChange={handleStudentCsvUpload}
                  className="hidden"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="font-medium text-[#58413E]">导入目标班级：</label>
              <select
                value={importTargetClass}
                onChange={(e) => setImportTargetClass(e.target.value)}
                className="min-w-[220px] rounded-lg border border-[#E3E2E0] bg-white px-3 py-2 text-xs font-medium text-[#1A1C1A] outline-none focus:border-[#872016]"
              >
                <option value="">
                  {classes.length > 0 ? '按名单内第3列班级导入' : '请先在上方创建班级（或填第3列）'}
                </option>
                {classes.map((cls) => (
                  <option key={cls.id} value={cls.name}>
                    {cls.name}
                    {cls.semester ? `（${cls.semester}）` : ''}
                  </option>
                ))}
              </select>
            </div>

            <textarea
              rows={7}
              value={studentRawInput}
              onChange={(e) => setStudentRawInput(e.target.value)}
              placeholder={`每行一名学生（选定班级后只需粘贴「学号、姓名」两列），例如：\n20250101\t张明\n20250102\t李华`}
              className="font-mono-num w-full rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] p-3 text-xs leading-relaxed outline-none focus:border-[#872016] focus:bg-white"
            />

          <div className="flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              disabled={importingStudents || parsedStudentRows.length === 0}
              onClick={handleBatchImportStudents}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#872016] px-5 py-2.5 font-medium text-white transition hover:bg-[#6E1810] disabled:opacity-50"
            >
              {importingStudents ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <UserPlus className="h-3.5 w-3.5" />
              )}
              {importingStudents
                ? '正在批量建号...'
                : `一键批量导入（已识别 ${parsedStudentRows.length} 人）`}
            </button>
          </div>

          {parsedStudentRows.length > 0 && (
            <div className="rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] p-3.5">
              <div className="mb-2 text-[11.5px] font-medium text-[#58413E]">
                导入预览（共 {parsedStudentRows.length} 人，展示前 8 条）：
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {parsedStudentRows.slice(0, 8).map((row, i) => (
                  <div
                    key={`${row.studentNo}-${i}`}
                    className="flex items-center justify-between rounded bg-white px-2.5 py-1.5 text-[11.5px] ring-1 ring-[#E3E2E0]/70"
                  >
                    <span className="font-mono-num font-medium text-[#1A1C1A]">
                      {row.studentNo}
                    </span>
                    <span className="text-[#1A1C1A]">{row.name}</span>
                    <span className="text-[#8B716D]">{row.className}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {importSummary && importSummary.errors.length > 0 && (
            <div className="rounded-lg border border-[#872016]/25 bg-[#FCDBD6]/35 p-3 text-[11.5px] text-[#872016]">
              <div className="mb-1 font-medium">部分异常明细：</div>
              <ul className="list-disc space-y-0.5 pl-4">
                {importSummary.errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}
          </section>
        </div>
      )}

      {tab === 'analytics' && (
        <div className="space-y-5">
          {/* Class & Semester Teaching-Week Filter Strip */}
          <div className="space-y-3 rounded-xl border border-[#E3E2E0] bg-white px-4 py-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 font-medium text-[#8B716D]">按班级查看：</span>
                <button
                  type="button"
                  onClick={() => setAnalyticsClassFilter('ALL')}
                  className={`rounded-full px-3 py-1 font-medium transition ${
                    analyticsClassFilter === 'ALL'
                      ? 'bg-[#872016] text-white'
                      : 'bg-[#F4F3F1] text-[#58413E] hover:bg-[#EFEEEB]'
                  }`}
                >
                  全部班级 ({students.length})
                </button>
                {allClassNames.map((clsName) => {
                  const count = students.filter((s) => s.className === clsName).length;
                  const active = analyticsClassFilter === clsName;
                  return (
                    <button
                      key={clsName}
                      type="button"
                      onClick={() => setAnalyticsClassFilter(clsName)}
                      className={`rounded-full px-3 py-1 font-medium transition ${
                        active
                          ? 'bg-[#872016] text-white'
                          : 'bg-[#F4F3F1] text-[#58413E] hover:bg-[#EFEEEB]'
                      }`}
                    >
                      {clsName} ({count})
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  setDraftSemester(semesterConfig);
                  setSemesterEditorOpen((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] px-3 py-1.5 text-[11.5px] font-medium text-[#58413E] transition hover:bg-[#EFEEEB] hover:text-[#1A1C1A]"
              >
                <Calendar className="h-3.5 w-3.5 text-[#872016]" />
                {semesterConfig.name}（{semesterConfig.startDate} 起 · {semesterConfig.totalWeeks} 周）
                <span className="text-[#872016]">{semesterEditorOpen ? '收起' : '设置'}</span>
              </button>
            </div>

            {semesterEditorOpen && (
              <form
                onSubmit={handleSaveSemesterConfig}
                className="flex flex-wrap items-end gap-3 rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] p-3"
              >
                <div className="min-w-[160px] flex-1">
                  <label className="mb-1 block text-[11px] text-[#58413E]">学期名称</label>
                  <input
                    type="text"
                    value={draftSemester.name}
                    onChange={(e) => setDraftSemester((p) => ({ ...p, name: e.target.value }))}
                    placeholder="如：2027年春季学期"
                    className="w-full rounded-lg border border-[#E3E2E0] bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#872016]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[#58413E]">第一周开学日期</label>
                  <input
                    type="date"
                    value={draftSemester.startDate}
                    onChange={(e) => setDraftSemester((p) => ({ ...p, startDate: e.target.value }))}
                    className="font-mono-num rounded-lg border border-[#E3E2E0] bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#872016]"
                  />
                </div>
                <div className="w-[96px]">
                  <label className="mb-1 block text-[11px] text-[#58413E]">总教学周</label>
                  <input
                    type="number"
                    min={4}
                    max={24}
                    value={draftSemester.totalWeeks}
                    onChange={(e) =>
                      setDraftSemester((p) => ({ ...p, totalWeeks: Number(e.target.value) || 16 }))
                    }
                    className="font-mono-num w-full rounded-lg border border-[#E3E2E0] bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#872016]"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-[#436654] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#355243]"
                >
                  保存学期
                </button>
              </form>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E3E2E0]/75 pt-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 font-medium text-[#8B716D]">时间区间：</span>
                {(
                  [
                    { id: 'ALL', label: '全部时间' },
                    { id: 'FIRST_HALF', label: `前半学期（第 1–${midWeek} 周）` },
                    {
                      id: 'SECOND_HALF',
                      label: `后半学期（第 ${midWeek + 1}–${semesterConfig.totalWeeks} 周）`,
                    },
                    { id: 'CUSTOM', label: '自定义周次' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setWeekPreset(opt.id)}
                    className={`rounded-full px-2.5 py-1 font-medium transition ${
                      weekPreset === opt.id
                        ? 'bg-[#436654] text-white'
                        : 'bg-[#F4F3F1] text-[#58413E] hover:bg-[#EFEEEB]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {weekPreset === 'CUSTOM' && (
                <div className="flex items-center gap-1.5 text-[11.5px] text-[#58413E]">
                  <span>第</span>
                  <select
                    value={customWeekStart}
                    onChange={(e) => setCustomWeekStart(Number(e.target.value))}
                    className="font-mono-num rounded border border-[#E3E2E0] bg-white px-2 py-1 text-xs outline-none focus:border-[#872016]"
                  >
                    {Array.from({ length: semesterConfig.totalWeeks }, (_, i) => i + 1).map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </select>
                  <span>周 至 第</span>
                  <select
                    value={customWeekEnd}
                    onChange={(e) => setCustomWeekEnd(Number(e.target.value))}
                    className="font-mono-num rounded border border-[#E3E2E0] bg-white px-2 py-1 text-xs outline-none focus:border-[#872016]"
                  >
                    {Array.from({ length: semesterConfig.totalWeeks }, (_, i) => i + 1).map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </select>
                  <span>周</span>
                </div>
              )}
            </div>
          </div>

          {/* Summary Strip */}
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <div className="rounded-xl border border-[#E3E2E0] bg-white p-4">
              <div className="text-xs text-[#8B716D]">当前班级学生</div>
              <div className="font-english mt-1 text-2xl font-semibold text-[#1A1C1A]">
                {filteredStudents.length}
              </div>
            </div>
            <div className="rounded-xl border border-[#E3E2E0] bg-white p-4">
              <div className="text-xs text-[#8B716D]">累计拆句</div>
              <div className="font-english mt-1 text-2xl font-semibold text-[#872016]">
                {filteredStudents.reduce((s, a) => s + a.sentencesCount, 0)}
              </div>
            </div>
            <div className="rounded-xl border border-[#E3E2E0] bg-white p-4">
              <div className="text-xs text-[#8B716D]">累计生词</div>
              <div className="font-english mt-1 text-2xl font-semibold text-[#436654]">
                {filteredStudents.reduce((s, a) => s + a.vocabCount, 0)}
              </div>
            </div>
            <div className="rounded-xl border border-[#E3E2E0] bg-white p-4">
              <div className="text-xs text-[#8B716D]">高频薄弱句型 Top</div>
              <div className="mt-1.5 text-xs font-semibold text-[#1A1C1A]">
                {classWeakTop.length > 0
                  ? classWeakTop.map(([k, n]) => `${k}(${n})`).join(' · ')
                  : '暂无统计数据'}
              </div>
            </div>
          </div>

          {/* Class Adaptive Difficulty Trajectory */}
          <section className="rounded-xl border border-[#E3E2E0] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#1A1C1A]">
                  班级阶梯难度使用轨迹（四级 / 六级 / 原版）
                </h2>
                <p className="mt-0.5 text-[11.5px] text-[#8B716D]">
                  追踪班级学生从阶梯支架向原版外刊自主爬坡的分布比例，可直接导出用于教研实证分析
                </p>
              </div>
              <span className="font-mono-num text-xs text-[#8B716D]">
                累计 {classDiffStats.total} 次阅读记录
              </span>
            </div>

            {classDiffStats.total === 0 ? (
              <p className="mt-3 text-xs text-[#8B716D]">
                暂无班级阶梯难度记录；学生登录后在「阅读工作台」阅读或切换难度时将自动同步汇总。
              </p>
            ) : (
              <div className="mt-3.5 space-y-3">
                <div className="flex h-3 w-full overflow-hidden rounded-full bg-[#EFEEEB]">
                  {classDiffStats.cet4Pct > 0 && (
                    <div
                      style={{ width: `${classDiffStats.cet4Pct}%` }}
                      className="bg-[#D97706]"
                      title={`四级 ${classDiffStats.cet4} 次 (${classDiffStats.cet4Pct}%)`}
                    />
                  )}
                  {classDiffStats.cet6Pct > 0 && (
                    <div
                      style={{ width: `${classDiffStats.cet6Pct}%` }}
                      className="bg-[#436654]"
                      title={`六级 ${classDiffStats.cet6} 次 (${classDiffStats.cet6Pct}%)`}
                    />
                  )}
                  {classDiffStats.origPct > 0 && (
                    <div
                      style={{ width: `${classDiffStats.origPct}%` }}
                      className="bg-[#872016]"
                      title={`原版 ${classDiffStats.orig} 次 (${classDiffStats.origPct}%)`}
                    />
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-6 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-[#58413E]">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#D97706]" />
                    四级：<strong className="font-mono-num text-[#1A1C1A]">{classDiffStats.cet4}</strong> 次（{classDiffStats.cet4Pct}%）
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[#58413E]">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#436654]" />
                    六级：<strong className="font-mono-num text-[#1A1C1A]">{classDiffStats.cet6}</strong> 次（{classDiffStats.cet6Pct}%）
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[#58413E]">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#872016]" />
                    原版：<strong className="font-mono-num text-[#1A1C1A]">{classDiffStats.orig}</strong> 次（{classDiffStats.origPct}%）
                  </span>
                </div>
              </div>
            )}
          </section>

          {/* Semester First-Half vs Second-Half Empirical Progression Comparison */}
          <section className="rounded-xl border border-[#E3E2E0] bg-white p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[#1A1C1A]">
                  学期前后阶段实证对比（第 1–{stageComparison.midWeek} 周 vs 第{' '}
                  {stageComparison.midWeek + 1}–{semesterConfig.totalWeeks} 周）
                </h2>
                <p className="mt-0.5 text-[11.5px] text-[#8B716D]">
                  基于当前学期设置（{semesterConfig.startDate} 起，共 {semesterConfig.totalWeeks} 周）自动聚合阶段能力进阶，支持一键导出按周实证数据表
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportWeeklyCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#436654]/35 bg-[#E6F4F1]/55 px-3 py-1.5 text-xs font-medium text-[#0F766E] transition hover:bg-[#CCF0E7]/70"
              >
                <Download className="h-3.5 w-3.5" />
                导出按教学周实证表 (.csv)
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              {(() => {
                const { first, second } = stageComparison;
                const highDelta =
                  first.diffTotal > 0 && second.diffTotal > 0
                    ? second.highTierPct - first.highTierPct
                    : null;
                const accDelta =
                  first.quizAccuracy !== null && second.quizAccuracy !== null
                    ? second.quizAccuracy - first.quizAccuracy
                    : null;
                return (
                  <>
                    <div className="rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] p-3.5 text-xs">
                      <div className="text-[#8B716D]">高阶阅读占比（六级+原版）</div>
                      <div className="font-mono-num mt-1.5 flex items-baseline gap-2 text-base font-semibold text-[#1A1C1A]">
                        <span>{first.diffTotal > 0 ? `${first.highTierPct}%` : '—'}</span>
                        <span className="text-xs font-normal text-[#8B716D]">→</span>
                        <span className="text-[#436654]">
                          {second.diffTotal > 0 ? `${second.highTierPct}%` : '—'}
                        </span>
                      </div>
                      {highDelta !== null && (
                        <div className="mt-1 text-[11px] text-[#436654]">
                          {highDelta >= 0 ? `↑ 提升 ${highDelta} 个百分点` : `↓ 变化 ${highDelta} 个百分点`}
                        </div>
                      )}
                    </div>

                    <div className="rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] p-3.5 text-xs">
                      <div className="text-[#8B716D]">四级降维依赖占比</div>
                      <div className="font-mono-num mt-1.5 flex items-baseline gap-2 text-base font-semibold text-[#1A1C1A]">
                        <span>{first.diffTotal > 0 ? `${first.cet4Pct}%` : '—'}</span>
                        <span className="text-xs font-normal text-[#8B716D]">→</span>
                        <span className="text-[#872016]">
                          {second.diffTotal > 0 ? `${second.cet4Pct}%` : '—'}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-[#8B716D]">越低代表支架依赖逐步减少</div>
                    </div>

                    <div className="rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] p-3.5 text-xs">
                      <div className="text-[#8B716D]">读后自测平均正确率</div>
                      <div className="font-mono-num mt-1.5 flex items-baseline gap-2 text-base font-semibold text-[#1A1C1A]">
                        <span>{first.quizAccuracy !== null ? `${first.quizAccuracy}%` : '—'}</span>
                        <span className="text-xs font-normal text-[#8B716D]">→</span>
                        <span className="text-[#436654]">
                          {second.quizAccuracy !== null ? `${second.quizAccuracy}%` : '—'}
                        </span>
                      </div>
                      {accDelta !== null && (
                        <div className="mt-1 text-[11px] text-[#436654]">
                          {accDelta >= 0 ? `↑ 提升 ${accDelta} 个百分点` : `↓ 变化 ${accDelta} 个百分点`}
                        </div>
                      )}
                    </div>

                    <div className="rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] p-3.5 text-xs">
                      <div className="text-[#8B716D]">拆句 / 读后微思辨产出</div>
                      <div className="font-mono-num mt-1.5 flex items-baseline gap-2 text-sm font-semibold text-[#1A1C1A]">
                        <span>
                          {first.sentences}句 / {first.reflections}思辨
                        </span>
                        <span className="text-xs font-normal text-[#8B716D]">→</span>
                        <span className="text-[#872016]">
                          {second.sentences}句 / {second.reflections}思辨
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-[#8B716D]">
                        活跃：{first.activeStudents} 人 → {second.activeStudents} 人
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          </section>

          {/* Student Micro-Reflection Highlights for Classroom Discussion */}
          <section className="rounded-xl border border-[#E3E2E0] bg-white p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquareQuote className="h-4 w-4 text-[#436654]" />
                <div>
                  <h2 className="text-sm font-semibold text-[#1A1C1A]">
                    读后微思辨 · 课堂讨论精选（{classHighlightsReflections.length}）
                  </h2>
                  <p className="mt-0.5 text-[11.5px] text-[#8B716D]">
                    自动汇总学生回应「带着问题读」的简短英文观点，方便课前挑选 2–3 条投屏表扬或引出思辨讨论
                  </p>
                </div>
              </div>
            </div>

            {classHighlightsReflections.length === 0 ? (
              <p className="text-xs text-[#8B716D]">
                当前区间暂无学生微思辨提交；学生在文章底部「读后微思辨」提交后将自动同步展示于此。
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {classHighlightsReflections.map((item, idx) => (
                  <div
                    key={`${item.studentName}-${item.timestamp}-${idx}`}
                    className="rounded-xl border border-[#E3E2E0] bg-[#FAF9F6] p-3.5 text-xs"
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#1A1C1A]">
                        {item.studentName}
                        <span className="ml-1.5 font-normal text-[#8B716D]">
                          · {item.className}
                        </span>
                      </span>
                      <span className="max-w-[180px] truncate text-[11px] text-[#436654]">
                        《{item.passageTitle}》
                      </span>
                    </div>
                    <p className="font-english leading-relaxed text-[#1A1C1A]">
                      “{item.studentResponse}”
                    </p>
                    {item.praise && (
                      <p className="mt-1.5 text-[11px] text-[#58413E]">
                        <span className="font-medium text-[#436654]">亮点：</span>
                        {item.praise}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Pre-Class 5-Minute Precision Briefing Sheet */}
          <section className="rounded-xl border border-[#872016]/25 bg-[#FAF9F6] p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#E3E2E0] pb-3.5">
              <div className="flex items-center gap-2">
                <ClipboardList className="h-4 w-4 text-[#872016]" />
                <div>
                  <h2 className="text-sm font-semibold text-[#1A1C1A]">课前 5 分钟精准讲评单</h2>
                  <p className="mt-0.5 text-[11.5px] text-[#8B716D]">
                    自动汇总全班阶梯爬坡比例、高频卡壳句型与高频生词，支持一键复制或打印带进课堂
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyBrief}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E2E0] bg-white px-3 py-1.5 text-xs font-medium text-[#1A1C1A] transition hover:bg-[#EFEEEB]"
                >
                  {copiedBrief ? (
                    <Check className="h-3.5 w-3.5 text-[#436654]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-[#872016]" />
                  )}
                  {copiedBrief ? '已复制讲评单' : '一键复制'}
                </button>
                <button
                  type="button"
                  onClick={handlePrintBrief}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#872016] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#6E1810]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  打印 / 投影
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {/* 1. Difficulty climbing summary */}
              <div className="rounded-lg border border-[#E3E2E0] bg-white p-3.5">
                <div className="text-xs font-semibold text-[#1A1C1A]">
                  1. 阶梯爬坡分布（1 分钟）
                </div>
                <div className="mt-2 flex flex-wrap gap-2 text-[11.5px]">
                  <span className="rounded bg-[#FEF3C7] px-2 py-0.5 font-medium text-[#92400E]">
                    四级 {classDiffStats.cet4Pct}%
                  </span>
                  <span className="rounded bg-[#C2E9D3]/50 px-2 py-0.5 font-medium text-[#436654]">
                    六级 {classDiffStats.cet6Pct}%
                  </span>
                  <span className="rounded bg-[#FCDBD6]/55 px-2 py-0.5 font-medium text-[#872016]">
                    原版 {classDiffStats.origPct}%
                  </span>
                </div>
                <p className="mt-2.5 text-[11.5px] leading-relaxed text-[#58413E]">
                  {classDifficultyAdvice}
                </p>
              </div>

              {/* 2. Top weak grammar patterns */}
              <div className="rounded-lg border border-[#E3E2E0] bg-white p-3.5">
                <div className="text-xs font-semibold text-[#1A1C1A]">
                  2. 高频卡壳句型 Top 3（2 分钟）
                </div>
                {classWeakTop.length === 0 ? (
                  <p className="mt-2.5 text-[11.5px] text-[#8B716D]">
                    暂无班级薄弱句型汇总数据。
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {classWeakTop.map(([pattern, count], idx) => (
                      <li key={pattern} className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium text-[#1A1C1A]">
                          {idx + 1}. {pattern}
                        </span>
                        <span className="font-mono-num shrink-0 rounded bg-[#FCDBD6]/50 px-1.5 py-0.5 text-[10.5px] text-[#872016]">
                          {count} 人
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* 3. Top collected vocab */}
              <div className="rounded-lg border border-[#E3E2E0] bg-white p-3.5">
                <div className="text-xs font-semibold text-[#1A1C1A]">
                  3. 高频收藏生词 Top 5（2 分钟）
                </div>
                {classTopVocab.length === 0 ? (
                  <p className="mt-2.5 text-[11.5px] text-[#8B716D]">
                    暂无班级高频生词汇总数据。
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {classTopVocab.map((item) => (
                      <li key={item.word} className="flex items-baseline justify-between gap-2">
                        <div className="min-w-0 truncate">
                          <span className="font-english font-semibold text-[#1A1C1A]">
                            {item.word}
                          </span>
                          {item.meaning && (
                            <span className="ml-1.5 text-[11px] text-[#58413E]">
                              {item.meaning}
                            </span>
                          )}
                        </div>
                        <span className="font-mono-num shrink-0 text-[10.5px] text-[#436654]">
                          {item.count}人
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>

          {/* Student Table */}
          <section className="rounded-xl border border-[#E3E2E0] bg-white p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#1A1C1A]">班级过程性学习留痕明细</h2>
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredStudents.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-[#1A1C1A] hover:bg-[#EFEEEB] disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5 text-[#872016]" />
                导出平时成绩留痕 (.csv)
              </button>
            </div>

            {loadingStudents ? (
              <div className="py-8 text-center text-xs text-[#8B716D]">正在加载学情数据...</div>
            ) : filteredStudents.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#8B716D]">
                当前班级暂无学生云端记录；教师导入名单且学生登录后，阅读与拆句轨迹将自动汇总于此。
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E3E2E0] text-[#8B716D]">
                    <tr>
                      <th className="py-2 pr-3">姓名 / 学号</th>
                      <th className="py-2 pr-3">班级</th>
                      <th className="py-2 pr-3">拆句</th>
                      <th className="py-2 pr-3">生词</th>
                      <th className="py-2 pr-3">仿写</th>
                      <th className="py-2 pr-3">自测正确率</th>
                      <th className="py-2 pr-3">阶梯阅读（四/六/原）</th>
                      <th className="py-2 pr-3">薄弱句型</th>
                      <th className="py-2">最近活跃</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3E2E0]/70 text-[#1A1C1A]">
                    {filteredStudents.map((s) => (
                      <tr key={s.userId}>
                        <td className="py-2.5 pr-3">
                          <div className="font-medium">{s.name}</div>
                          <div className="font-mono-num text-[11px] text-[#8B716D]">
                            {s.studentNo}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-[#58413E]">{s.className}</td>
                        <td className="font-mono-num py-2.5 pr-3">{s.sentencesCount}</td>
                        <td className="font-mono-num py-2.5 pr-3 text-[#436654]">{s.vocabCount}</td>
                        <td className="font-mono-num py-2.5 pr-3">{s.imitationsCount}</td>
                        <td className="font-mono-num py-2.5 pr-3">
                          {s.quizAccuracy !== null ? `${s.quizAccuracy}%` : '—'}
                        </td>
                        <td className="font-mono-num py-2.5 pr-3 text-[11.5px] text-[#58413E]">
                          {s.diffCet4Count + s.diffCet6Count + s.diffOriginalCount > 0 ? (
                            <span>
                              {s.diffCet4Count} / {s.diffCet6Count} /{' '}
                              <strong className="text-[#872016]">{s.diffOriginalCount}</strong>
                              {s.originalRatio !== null && (
                                <span className="ml-1 text-[10.5px] text-[#8B716D]">
                                  (原{s.originalRatio}%)
                                </span>
                              )}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-[#872016]">{s.weakGrammarTop}</td>
                        <td className="py-2.5 text-[11px] text-[#8B716D]">{s.updatedAt}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
