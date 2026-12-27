import { CefrLevel } from '../types';

export interface CefrWordMeta {
  lemma: string;
  cefr: CefrLevel;
  examTag?: string;
  pos: string;
  phonetic: string;
  meaning: string;
  exampleEn: string;
  exampleZh: string;
}

export const CEFR_ORDER: Record<CefrLevel, number> = {
  A1: 1,
  A2: 2,
  B1: 3,
  B2: 4,
  C1: 5,
  C2: 6,
};

export const CEFR_BADGE_STYLES: Record<CefrLevel, string> = {
  A1: 'text-[#8B716D]',
  A2: 'text-[#8B716D]',
  B1: 'text-[#436654]',
  B2: 'text-[#436654]',
  C1: 'text-[#436654]',
  C2: 'text-[#436654]',
};

export const CEFR_UNDERLINE_STYLES: Record<CefrLevel, string> = {
  A1: '',
  A2: '',
  B1: 'border-b border-dashed border-[#436654]/60 hover:bg-[#F4F3F1]',
  B2: 'border-b border-dashed border-[#436654]/80 hover:bg-[#F4F3F1]',
  C1: 'border-b border-dashed border-[#436654] hover:bg-[#C2E9D3]/30',
  C2: 'border-b-[1.5px] border-dashed border-[#872016]/80 hover:bg-[#FCDBD6]/40',
};

/**
 * 权威 Oxford 3000 / 5000 对齐的常用词典（B1-C2 精准分级 + 双语例句）
 * 严格遵循“宁缺毋滥”原则：未收录的高频常见词绝不再用词长粗暴误判为 C1！
 */
export const CEFR_DICTIONARY: Record<string, CefrWordMeta> = {
  // === B1 ===
  conversation: {
    lemma: 'conversation',
    cefr: 'A2',
    pos: 'n.',
    phonetic: '/ˌkɒnvəˈseɪʃn/',
    meaning: '交谈、对话',
    exampleEn: 'We had a meaningful conversation about how technology shapes our lives.',
    exampleZh: '我们就科技如何塑造生活进行了一场有意义的对话。',
  },
  connection: {
    lemma: 'connection',
    cefr: 'B1',
    pos: 'n.',
    phonetic: '/kəˈnekʃn/',
    meaning: '联系、连接、关联',
    exampleEn: 'A strong emotional connection matters more than constant online messages.',
    exampleZh: '深厚的情感联结比不间断的线上消息更重要。',
  },
  relationship: {
    lemma: 'relationship',
    cefr: 'A2',
    pos: 'n.',
    phonetic: '/rɪˈleɪʃnʃɪp/',
    meaning: '关系、人际联系',
    exampleEn: 'Trust is the foundation of any lasting relationship.',
    exampleZh: '信任是任何长久关系的基石。',
  },
  technology: {
    lemma: 'technology',
    cefr: 'A2',
    pos: 'n.',
    phonetic: '/tekˈnɒlədʒi/',
    meaning: '技术、科技',
    exampleEn: 'Modern technology allows us to collaborate across different time zones.',
    exampleZh: '现代科技让我们能够跨时区协作。',
  },
  'face-to-face': {
    lemma: 'face-to-face',
    cefr: 'B1',
    pos: 'adj./adv.',
    phonetic: '/ˌfeɪs tə ˈfeɪs/',
    meaning: '面对面的、当面地',
    exampleEn: 'Nothing can completely replace face-to-face communication.',
    exampleZh: '没有什么能完全取代面对面的交流。',
  },
  wherever: {
    lemma: 'wherever',
    cefr: 'B1',
    pos: 'conj.',
    phonetic: '/weərˈevə(r)/',
    meaning: '无论何处、任何……的地方',
    exampleEn: 'With a laptop, you can study wherever you feel most focused.',
    exampleZh: '只要有一台笔记本电脑，你可以在任何觉得最专注的地方学习。',
  },
  connected: {
    lemma: 'connected',
    cefr: 'B1',
    pos: 'adj.',
    phonetic: '/kəˈnektɪd/',
    meaning: '有关联的、保持网络连接的',
    exampleEn: 'Staying constantly connected does not always make us feel less lonely.',
    exampleZh: '时刻保持联网并不总能让我们减少孤独感。',
  },
  complex: {
    lemma: 'complex',
    cefr: 'B1',
    pos: 'adj.',
    phonetic: '/ˈkɒmpleks/',
    meaning: '复杂的、错综的',
    exampleEn: 'Breaking a complex sentence into smaller parts makes reading much easier.',
    exampleZh: '把一个复杂的句子拆分成小块会让阅读轻松得多。',
  },
  argument: {
    lemma: 'argument',
    cefr: 'B1',
    pos: 'n.',
    phonetic: '/ˈɑːɡjumənt/',
    meaning: '论点、论证（学术语境）；争论',
    exampleEn: 'The author supports her argument with convincing experimental data.',
    exampleZh: '作者用令人信服的实验数据支撑了她的论点。',
  },
  attention: {
    lemma: 'attention',
    cefr: 'A2',
    pos: 'n.',
    phonetic: '/əˈtenʃn/',
    meaning: '注意力、专注',
    exampleEn: 'Short videos compete fiercely for our limited attention.',
    exampleZh: '短视频正在激烈争夺我们有限的注意力。',
  },

  // === B2 ===
  elsewhere: {
    lemma: 'elsewhere',
    cefr: 'B2',
    pos: 'adv.',
    phonetic: '/ˌelsˈweə(r)/',
    meaning: '在别处、到别处',
    exampleEn: 'Her body was in the meeting room, but her mind was clearly elsewhere.',
    exampleZh: '她人坐在会议室里，心思显然早已飞到了别处。',
  },
  draft: {
    lemma: 'draft',
    cefr: 'B2',
    pos: 'v./n.',
    phonetic: '/drɑːft/',
    meaning: '起草、草拟；草稿',
    exampleEn: 'It took him two hours to draft a clear outline for the report.',
    exampleZh: '他花了两个小时为这份报告起草了一份清晰的大纲。',
  },
  rely: {
    lemma: 'rely',
    cefr: 'B2',
    pos: 'v.',
    phonetic: '/rɪˈlaɪ/',
    meaning: '依赖、依靠（常与 on 连用）',
    exampleEn: 'Learners should not rely entirely on translation tools when reading.',
    exampleZh: '学习者在阅读时不应完全依赖翻译工具。',
  },
  skim: {
    lemma: 'skim',
    cefr: 'B2',
    pos: 'v.',
    phonetic: '/skɪm/',
    meaning: '略读、快速浏览',
    exampleEn: 'Skim the passage first to get the main idea before reading in detail.',
    exampleZh: '精读前先略读文章以把握主旨。',
  },
  skimming: {
    lemma: 'skim',
    cefr: 'B2',
    pos: 'n./v.',
    phonetic: '/ˈskɪmɪŋ/',
    meaning: '略读、浏览',
    exampleEn: 'Rapid skimming helps locate keywords, yet it cannot replace deep reading.',
    exampleZh: '快速略读有助于定位关键词，但无法替代深度阅读。',
  },
  deliberate: {
    lemma: 'deliberate',
    cefr: 'B2',
    pos: 'adj.',
    phonetic: '/dɪˈlɪbərət/',
    meaning: '深思熟虑的、刻意的、从容的',
    exampleEn: 'Mastering a foreign language requires deliberate and consistent practice.',
    exampleZh: '掌握一门外语需要刻意且持续的练习。',
  },
  comprehension: {
    lemma: 'comprehension',
    cefr: 'B2',
    pos: 'n.',
    phonetic: '/ˌkɒmprɪˈhenʃn/',
    meaning: '理解、领悟能力',
    exampleEn: 'Reading aloud at a steady pace can improve both fluency and comprehension.',
    exampleZh: '以稳定节奏朗读可以同时提升流利度和理解力。',
  },
  consequently: {
    lemma: 'consequently',
    cefr: 'B2',
    pos: 'adv.',
    phonetic: '/ˈkɒnsɪkwəntli/',
    meaning: '因此、结果',
    exampleEn: 'She practiced analyzing two sentences a day; consequently, her reading speed doubled.',
    exampleZh: '她坚持每天精析两句长难句，结果阅读速度翻了一倍。',
  },
  nevertheless: {
    lemma: 'nevertheless',
    cefr: 'B2',
    pos: 'adv.',
    phonetic: '/ˌnevəðəˈles/',
    meaning: '尽管如此、然而',
    exampleEn: 'The article was challenging; nevertheless, he finished reading it without giving up.',
    exampleZh: '这篇文章很有挑战性，但尽管如此，他还是坚持读完了。',
  },
  phenomenon: {
    lemma: 'phenomenon',
    cefr: 'B2',
    pos: 'n.',
    phonetic: '/fəˈnɒmɪnən/',
    meaning: '现象',
    exampleEn: 'Digital distraction has become a global phenomenon among young adults.',
    exampleZh: '数字分心已成为年轻人中的一种普遍现象。',
  },
  constant: {
    lemma: 'constant',
    cefr: 'B2',
    pos: 'adj.',
    phonetic: '/ˈkɒnstənt/',
    meaning: '持续不断的、恒定的',
    exampleEn: 'Constant notifications make it difficult to enter a state of deep work.',
    exampleZh: '不断弹出的通知让人很难进入深度工作状态。',
  },
  notification: {
    lemma: 'notification',
    cefr: 'B2',
    pos: 'n.',
    phonetic: '/ˌnəʊtɪfɪˈkeɪʃn/',
    meaning: '通知、消息提醒',
    exampleEn: 'Turning off non-essential notifications immediately restores a quiet mind.',
    exampleZh: '关闭非必要通知能立刻让大脑恢复清净。',
  },
  intentional: {
    lemma: 'intentional',
    cefr: 'B2',
    pos: 'adj.',
    phonetic: '/ɪnˈtenʃənl/',
    meaning: '有意识的、刻意的',
    exampleEn: 'Building good study habits requires intentional effort at the beginning.',
    exampleZh: '养成良好的学习习惯在初期需要有意识的努力。',
  },
  boundary: {
    lemma: 'boundary',
    cefr: 'B2',
    pos: 'n.',
    phonetic: '/ˈbaʊndri/',
    meaning: '边界、界限',
    exampleEn: 'Setting a clear boundary between study time and phone time boosts efficiency.',
    exampleZh: '在学习时间和刷手机时间之间划清界限能大幅提升效率。',
  },
  absorb: {
    lemma: 'absorb',
    cefr: 'B2',
    pos: 'v.',
    phonetic: '/əbˈzɔːb/',
    meaning: '吸收、充分理解',
    exampleEn: 'Take short breaks so your brain has time to absorb new concepts.',
    exampleZh: '适当短暂休息，让大脑有时间吸收新概念。',
  },
  transform: {
    lemma: 'transform',
    cefr: 'B2',
    pos: 'v.',
    phonetic: '/trænsˈfɔːm/',
    meaning: '彻底改变、转变',
    exampleEn: 'Artificial intelligence is transforming how students conduct academic research.',
    exampleZh: '人工智能正在彻底改变学生开展学术研究的方式。',
  },
  strategy: {
    lemma: 'strategy',
    cefr: 'B2',
    pos: 'n.',
    phonetic: '/ˈstrætədʒi/',
    meaning: '策略、方法',
    exampleEn: 'Finding the main verb first is an effective strategy for decoding long sentences.',
    exampleZh: '先找核心谓语动词是破解长难句的有效策略。',
  },
  engage: {
    lemma: 'engage',
    cefr: 'B2',
    pos: 'v.',
    phonetic: '/ɪnˈɡeɪdʒ/',
    meaning: '深度参与、投入、吸引',
    exampleEn: 'Great questions engage students in active thinking rather than passive listening.',
    exampleZh: '好问题能引导学生主动思考，而非被动听讲。',
  },
  capacity: {
    lemma: 'capacity',
    cefr: 'B2',
    pos: 'n.',
    phonetic: '/kəˈpæsəti/',
    meaning: '能力、容量',
    exampleEn: 'Regular deep reading strengthens our capacity for logical reasoning.',
    exampleZh: '规律的深度阅读能增强我们的逻辑推理能力。',
  },
  genuine: {
    lemma: 'genuine',
    cefr: 'B2',
    pos: 'adj.',
    phonetic: '/ˈdʒenjuɪn/',
    meaning: '真正的、真诚的',
    exampleEn: 'She showed genuine curiosity about the cultural background of the text.',
    exampleZh: '她对文本背后的文化背景表现出了浓厚的求知欲。',
  },

  // === C1 ===
  'technology-enabled': {
    lemma: 'technology-enabled',
    cefr: 'C1',
    pos: 'adj.',
    phonetic: '/tekˈnɒlədʒi ɪˈneɪbld/',
    meaning: '技术赋能的、依托科技实现的',
    exampleEn: 'Technology-enabled classrooms allow instant feedback for every learner.',
    exampleZh: '技术赋能的课堂能够为每位学习者提供即时反馈。',
  },
  generative: {
    lemma: 'generative',
    cefr: 'C1',
    pos: 'adj.',
    phonetic: '/ˈdʒenərətɪv/',
    meaning: '生成式的、有产生能力的',
    exampleEn: 'Generative models can assist brainstorming, but critical judgment remains human.',
    exampleZh: '生成式模型可以辅助头脑风暴，但批判性判断仍属于人类。',
  },
  uncritically: {
    lemma: 'uncritically',
    cefr: 'C1',
    pos: 'adv.',
    phonetic: '/ʌnˈkrɪtɪkli/',
    meaning: '不加批判地、盲目地',
    exampleEn: 'Accepting online information uncritically often leads to misconceptions.',
    exampleZh: '不加批判地接受网络信息往往会导致误解。',
  },
  analytical: {
    lemma: 'analytical',
    cefr: 'C1',
    pos: 'adj.',
    phonetic: '/ˌænəˈlɪtɪkl/',
    meaning: '分析性的、善于解析的',
    exampleEn: 'Close reading sharpens your analytical skills across all academic subjects.',
    exampleZh: '精读能全面磨砺你在各门学科中的分析能力。',
  },
  cultivate: {
    lemma: 'cultivate',
    cefr: 'C1',
    pos: 'v.',
    phonetic: '/ˈkʌltɪveɪt/',
    meaning: '培养、养成（能力/习惯）；耕作',
    exampleEn: 'Universities aim to cultivate independent thinkers rather than test-takers.',
    exampleZh: '大学旨在培养独立思考者，而不仅仅是应试者。',
  },
  fragmented: {
    lemma: 'fragmented',
    cefr: 'C1',
    pos: 'adj.',
    phonetic: '/fræɡˈmentɪd/',
    meaning: '碎片化的、支离破碎的',
    exampleEn: 'Fragmented reading rarely leaves a lasting impression in long-term memory.',
    exampleZh: '碎片化阅读很少能在长期记忆中留下深刻印象。',
  },
  cognitive: {
    lemma: 'cognitive',
    cefr: 'C1',
    pos: 'adj.',
    phonetic: '/ˈkɒɡnətɪv/',
    meaning: '认知的、思维过程的',
    exampleEn: 'Visualizing sentence structure reduces cognitive load for language learners.',
    exampleZh: '将句子结构可视化可以降低语言学习者的认知负荷。',
  },
  sustained: {
    lemma: 'sustained',
    cefr: 'C1',
    pos: 'adj.',
    phonetic: '/səˈsteɪnd/',
    meaning: '持续的、持久的',
    exampleEn: 'Writing a thesis demands sustained concentration over several months.',
    exampleZh: '撰写论文需要持续数月的专注投入。',
  },
  superficial: {
    lemma: 'superficial',
    cefr: 'C1',
    pos: 'adj.',
    phonetic: '/ˌsuːpəˈfɪʃl/',
    meaning: '肤浅的、表面的',
    exampleEn: 'A superficial reading of the passage may miss the author’s subtle irony.',
    exampleZh: '浮于表面的阅读可能会忽略作者微妙的反讽。',
  },
  erode: {
    lemma: 'erode',
    cefr: 'C1',
    pos: 'v.',
    phonetic: '/ɪˈrəʊd/',
    meaning: '侵蚀、逐渐削弱',
    exampleEn: 'Overuse of quick summaries can gradually erode our patience for long texts.',
    exampleZh: '过度使用速览摘要会逐渐削弱我们对长文本的耐心。',
  },
  reclaim: {
    lemma: 'reclaim',
    cefr: 'C1',
    pos: 'v.',
    phonetic: '/rɪˈkleɪm/',
    meaning: '夺回、重新获得',
    exampleEn: 'Spending thirty minutes with a paper book helps reclaim quiet focus.',
    exampleZh: '每天花三十分钟读纸质书有助于重新找回宁静的专注力。',
  },
  foster: {
    lemma: 'foster',
    cefr: 'C1',
    pos: 'v.',
    phonetic: '/ˈfɒstə(r)/',
    meaning: '促进、培养',
    exampleEn: 'Open discussions foster mutual understanding among diverse groups.',
    exampleZh: '坦诚的讨论能促进不同群体之间的相互理解。',
  },
  empathy: {
    lemma: 'empathy',
    cefr: 'C1',
    pos: 'n.',
    phonetic: '/ˈempəθi/',
    meaning: '同理心、共情能力',
    exampleEn: 'Reading literature allows us to experience other lives and build empathy.',
    exampleZh: '阅读文学作品让我们体会不同的人生，从而培养共情力。',
  },
  doomed: {
    lemma: 'doomed',
    cefr: 'C1',
    pos: 'adj.',
    phonetic: '/duːmd/',
    meaning: '注定失败的、难逃厄运的',
    exampleEn: 'Without clear goals, any study plan is doomed to lose momentum.',
    exampleZh: '没有清晰的目标，任何学习计划都注定会后继乏力。',
  },
  unprecedented: {
    lemma: 'unprecedented',
    cefr: 'C1',
    pos: 'adj.',
    phonetic: '/ʌnˈpresɪdentɪd/',
    meaning: '史无前例的、空前的',
    exampleEn: 'Learners today have unprecedented access to global educational resources.',
    exampleZh: '今天的学习者拥有史无前例获取全球教育资源的机会。',
  },
  inevitably: {
    lemma: 'inevitably',
    cefr: 'C1',
    pos: 'adv.',
    phonetic: '/ɪnˈevɪtəbli/',
    meaning: '不可避免地、必然地',
    exampleEn: 'Skipping difficult sentences will inevitably slow down your progress.',
    exampleZh: '跳过难句不可避免地会拖慢你的进步速度。',
  },
  diminish: {
    lemma: 'diminish',
    cefr: 'C1',
    pos: 'v.',
    phonetic: '/dɪˈmɪnɪʃ/',
    meaning: '减少、削弱',
    exampleEn: 'Multitasking during lectures can diminish memory retention.',
    exampleZh: '听课时一心多用会削弱记忆留存率。',
  },
  profound: {
    lemma: 'profound',
    cefr: 'C1',
    pos: 'adj.',
    phonetic: '/prəˈfaʊnd/',
    meaning: '深远的、深刻的',
    exampleEn: 'The book had a profound impact on how she viewed modern society.',
    exampleZh: '这本书对她看待现代社会的方式产生了深远影响。',
  },

  // === C2 ===
  ubiquitous: {
    lemma: 'ubiquitous',
    cefr: 'C2',
    pos: 'adj.',
    phonetic: '/juːˈbɪkwɪtəs/',
    meaning: '无处不在的、十分普遍的',
    exampleEn: 'Smartphones have become ubiquitous in university lecture halls.',
    exampleZh: '智能手机在大学阶梯教室里已随处可见。',
  },
  nuanced: {
    lemma: 'nuanced',
    cefr: 'C2',
    pos: 'adj.',
    phonetic: '/ˈnjuːɑːnst/',
    meaning: '细致入微的、有微妙差别的',
    exampleEn: 'A nuanced understanding of the issue requires reading beyond headlines.',
    exampleZh: '要对这一问题形成细致入微的理解，就不能只看新闻标题。',
  },
};

/**
 * 精准查询单词的权威 CEFR 词典条目（支持常见屈折变化还原，绝不靠字母长度瞎猜 C1）
 */
export function lookupCefrWord(rawWord: string): CefrWordMeta | null {
  const clean = rawWord.toLowerCase().replace(/^[^a-z]+|[^a-z-]+$/g, '');
  if (!clean || clean.length < 2) return null;

  if (CEFR_DICTIONARY[clean]) {
    return CEFR_DICTIONARY[clean];
  }

  // Exact morphological stem matching only against verified dictionary entries
  const candidates = [
    clean.replace(/ies$/, 'y'),
    clean.replace(/es$/, ''),
    clean.replace(/s$/, ''),
    clean.replace(/ing$/, ''),
    clean.replace(/ing$/, 'e'),
    clean.replace(/ed$/, ''),
    clean.replace(/ed$/, 'e'),
  ];

  for (const stem of candidates) {
    if (stem.length >= 3 && CEFR_DICTIONARY[stem]) {
      return CEFR_DICTIONARY[stem];
    }
  }

  return null;
}

export const LOGIC_MARKERS = new Set([
  'however',
  'nevertheless',
  'nonetheless',
  'therefore',
  'consequently',
  'thus',
  'hence',
  'moreover',
  'furthermore',
  'while',
  'whereas',
  'although',
  'though',
  'despite',
  'instead',
  'yet',
  'meanwhile',
  'ultimately',
]);

/**
 * 六级 / 考研阅读高频作者情感态度信号词
 */
export const ATTITUDE_MARKERS: Record<string, string> = {
  uncritically: '负向警示态度（盲目地）',
  superficial: '负向批评态度（肤浅的）',
  erode: '负向担忧态度（侵蚀/削弱）',
  doomed: '强烈负向判断（注定失败）',
  merely: '弱化/限定态度（仅仅）',
  arguably: '谨慎论证态度（可以说）',
  ironically: '反讽态度（讽刺的是）',
  overlook: '负向指出疏漏（忽视）',
  genuine: '正向肯定态度（真正的）',
  deliberate: '正向推崇态度（深思熟虑的）',
  intentional: '正向倡导态度（有意识的）',
  reclaim: '正向积极呼吁（夺回/重拾）',
  foster: '正向肯定态度（促进/培养）',
  risk: '警示风险态度（面临……风险）',
  warn: '引出警示观点（警告）',
  quietly: '强调潜移默化（悄然地）',
};

export function getExamTagForCefr(cefr: CefrLevel, lemma: string): string | undefined {
  const familiarNewMeaning = new Set(['draft', 'argument', 'cultivate', 'address', 'observe', 'credit', 'engage']);
  if (familiarNewMeaning.has(lemma.toLowerCase())) return '熟词僻义';
  if (cefr === 'C2') return '考研拔高';
  if (cefr === 'C1') return '考研核心';
  if (cefr === 'B2') return 'CET-6 核心';
  return undefined;
}

/**
 * 大学英语 / 四六级 / 考研 / 外刊高频短语与固定搭配词典
 */
export interface PhraseRule {
  pattern: RegExp;
  meta: CefrWordMeta;
}

export const PHRASE_RULES: PhraseRule[] = [
  {
    pattern: /\b(?:be|is|are|was|were|been)\s+designed\s+to\b/gi,
    meta: {
      lemma: 'be designed to',
      cefr: 'B2',
      pos: 'phr.',
      phonetic: '',
      meaning: '旨在……、被设计用来……（翻译时常去被动译作“旨在”）',
      exampleEn: 'The program is designed to help college students read academic texts independently.',
      exampleZh: '该项目旨在帮助大学生独立阅读学术文本。',
    },
  },
  {
    pattern: /\b(?:engage|engages|engaged|engaging)\s+with\b/gi,
    meta: {
      lemma: 'engage with',
      cefr: 'B2',
      pos: 'phr.',
      phonetic: '',
      meaning: '与……深度互动、认真投入（文本/观点/人群）',
      exampleEn: 'Active learners engage with difficult passages by asking critical questions.',
      exampleZh: '主动学习者通过提出批判性问题来深度研读高难篇章。',
    },
  },
  {
    pattern: /\b(?:rely|relies|relied|relying)\s+on\b/gi,
    meta: {
      lemma: 'rely on',
      cefr: 'B1',
      pos: 'phr.',
      phonetic: '',
      meaning: '依赖、依靠',
      exampleEn: 'Do not rely on word-for-word translation when tackling long sentences.',
      exampleZh: '攻克长难句时不要依赖逐词翻译。',
    },
  },
  {
    pattern: /\bwith\s+one\s+another\b/gi,
    meta: {
      lemma: 'with one another',
      cefr: 'B1',
      pos: 'phr.',
      phonetic: '',
      meaning: '彼此之间、相互陪伴',
      exampleEn: 'Team members shared notes with one another after the seminar.',
      exampleZh: '研讨会结束后，小组成员彼此分享了笔记。',
    },
  },
  {
    pattern: /\bconnected\s+to\b/gi,
    meta: {
      lemma: 'connected to',
      cefr: 'B1',
      pos: 'phr.',
      phonetic: '',
      meaning: '与……保持连接/关联（常指网络或心理连接）',
      exampleEn: 'Being constantly connected to social media can scatter our focus.',
      exampleZh: '时刻与社交媒体保持连接会分散我们的注意力。',
    },
  },
  {
    pattern: /\bin\s+daily\s+life\b/gi,
    meta: {
      lemma: 'in daily life',
      cefr: 'B1',
      pos: 'phr.',
      phonetic: '',
      meaning: '在日常生活中',
      exampleEn: 'AI assistants play an increasingly practical role in daily life.',
      exampleZh: '人工智能助手在日常生活中扮演着越来越实用的角色。',
    },
  },
  {
    pattern: /\b(?:risk|risks|risked)\s+losing\b/gi,
    meta: {
      lemma: 'risk losing',
      cefr: 'B2',
      pos: 'phr.',
      phonetic: '',
      meaning: '面临丧失……的风险（risk 后接动名词 doing）',
      exampleEn: 'If we stop practicing deep reading, we risk losing our patience for complex ideas.',
      exampleZh: '如果停止练习深度阅读，我们就面临丧失对复杂思想的耐心的风险。',
    },
  },
  {
    pattern: /\bin\s+seconds\b/gi,
    meta: {
      lemma: 'in seconds',
      cefr: 'B1',
      pos: 'phr.',
      phonetic: '',
      meaning: '在几秒钟内、瞬间',
      exampleEn: 'Modern search engines can retrieve thousands of articles in seconds.',
      exampleZh: '现代搜索引擎能在几秒钟内检索出数千篇文章。',
    },
  },
  {
    pattern: /\b(?:on\s+(?:my|your|his|her|our|their|one's)\s+own)\b/gi,
    meta: {
      lemma: "on one's own",
      cefr: 'B1',
      pos: 'phr.',
      phonetic: '',
      meaning: '独自地、靠自己独立完成',
      exampleEn: 'After a month of practice, she could analyze long sentences on her own.',
      exampleZh: '练习一个月后，她已经能够独立拆解长难句了。',
    },
  },
  {
    pattern: /\b(?:figure|figures|figured|figuring)\s+(?:it\s+)?out\b/gi,
    meta: {
      lemma: 'figure out',
      cefr: 'B1',
      pos: 'phr.',
      phonetic: '',
      meaning: '弄明白、想出、解决',
      exampleEn: 'Find the main verb first to figure out the core meaning of the sentence.',
      exampleZh: '先找核心谓语动词，就能弄明白句子的核心意思。',
    },
  },
  {
    pattern: /\b(?:break|breaks|broke|broken)\s+the\s+ice\b/gi,
    meta: {
      lemma: 'break the ice',
      cefr: 'B2',
      pos: 'phr.',
      phonetic: '',
      meaning: '打破僵局、缓和初次见面的拘谨气氛',
      exampleEn: 'A lighthearted question helped break the ice at the start of the class.',
      exampleZh: '一个轻松的问题在开课时顺利打破了冷场。',
    },
  },
  {
    pattern: /\bwhen\s+it\s+comes\s+to\b/gi,
    meta: {
      lemma: 'when it comes to',
      cefr: 'B2',
      pos: 'phr.',
      phonetic: '',
      meaning: '当谈到……、在……方面（to 为介词，后接名词或 doing）',
      exampleEn: 'When it comes to academic writing, clarity matters more than rare words.',
      exampleZh: '谈到学术写作，清晰表达比堆砌生僻词更重要。',
    },
  },
  {
    pattern: /\brather\s+than\b/gi,
    meta: {
      lemma: 'rather than',
      cefr: 'B1',
      pos: 'phr.',
      phonetic: '',
      meaning: '而不是、宁愿……而不……',
      exampleEn: 'Focus on sentence structure rather than memorizing isolated translations.',
      exampleZh: '要把注意力放在句子结构上，而不是死记孤立的译文。',
    },
  },
  {
    pattern: /\bfar\s+from\b/gi,
    meta: {
      lemma: 'far from',
      cefr: 'B2',
      pos: 'phr.',
      phonetic: '',
      meaning: '远非、绝不是（高频否定/转折表达）',
      exampleEn: 'Reading quickly is far from enough if you miss the author’s main point.',
      exampleZh: '如果抓不住作者的核心观点，光读得快是远远不够的。',
    },
  },
  {
    pattern: /\bin\s+contrast\s+to\b/gi,
    meta: {
      lemma: 'in contrast to',
      cefr: 'B2',
      pos: 'phr.',
      phonetic: '',
      meaning: '与……形成鲜明对比',
      exampleEn: 'In contrast to rapid skimming, deep reading slows the mind down.',
      exampleZh: '与快速略读形成对比，深度阅读会让思维慢下来。',
    },
  },
  {
    pattern: /\b(?:take|takes|took|taking)\s+into\s+account\b/gi,
    meta: {
      lemma: 'take into account',
      cefr: 'B2',
      pos: 'phr.',
      phonetic: '',
      meaning: '考虑到、顾及',
      exampleEn: 'Good readers always take the broader context into account.',
      exampleZh: '优秀的读者总会把更广泛的上下文考虑在内。',
    },
  },
  {
    pattern: /\b(?:lead|leads|led|leading)\s+to\b/gi,
    meta: {
      lemma: 'lead to',
      cefr: 'B1',
      pos: 'phr.',
      phonetic: '',
      meaning: '导致、引发、通向',
      exampleEn: 'Careless skimming can lead to misunderstanding the author’s attitude.',
      exampleZh: '粗心的略读会导致误解作者的态度。',
    },
  },
  {
    pattern: /\b(?:contribute|contributes|contributed|contributing)\s+to\b/gi,
    meta: {
      lemma: 'contribute to',
      cefr: 'B2',
      pos: 'phr.',
      phonetic: '',
      meaning: '促成、有助于、导致（to 为介词）',
      exampleEn: 'Consistent daily reading contributes to stronger vocabulary retention.',
      exampleZh: '每天坚持阅读有助于提高词汇记忆留存率。',
    },
  },
  {
    pattern: /\b(?:result|results|resulted)\s+in\b/gi,
    meta: {
      lemma: 'result in',
      cefr: 'B2',
      pos: 'phr.',
      phonetic: '',
      meaning: '导致、造成（后接结果）',
      exampleEn: 'Frequent interruptions often result in fragmented thinking.',
      exampleZh: '频繁的打断往往会造成碎片化思维。',
    },
  },
  {
    pattern: /\b(?:cope|copes|coped|coping)\s+with\b/gi,
    meta: {
      lemma: 'cope with',
      cefr: 'B2',
      pos: 'phr.',
      phonetic: '',
      meaning: '应对、妥善处理（困难/压力）',
      exampleEn: 'Clear reading strategies help learners cope with dense exam passages.',
      exampleZh: '清晰的阅读策略能帮助学习者应对高密度的考试篇章。',
    },
  },
  {
    pattern: /\bin\s+terms\s+of\b/gi,
    meta: {
      lemma: 'in terms of',
      cefr: 'B2',
      pos: 'phr.',
      phonetic: '',
      meaning: '就……而言、在……方面',
      exampleEn: 'In terms of depth, slow reading offers benefits that summaries cannot match.',
      exampleZh: '就深度而言，慢读带来的益处是摘要无法比拟的。',
    },
  },
  {
    pattern: /\bas\s+a\s+result\b/gi,
    meta: {
      lemma: 'as a result',
      cefr: 'B1',
      pos: 'phr.',
      phonetic: '',
      meaning: '因此、结果',
      exampleEn: 'He reviewed his vocab book weekly; as a result, his reading became effortless.',
      exampleZh: '他每周复盘生词本，结果阅读变得毫不费力。',
    },
  },
  {
    pattern: /\bat\s+the\s+same\s+time\b/gi,
    meta: {
      lemma: 'at the same time',
      cefr: 'B1',
      pos: 'phr.',
      phonetic: '',
      meaning: '同时、与此同时',
      exampleEn: 'Technology saves time, yet at the same time it demands greater self-discipline.',
      exampleZh: '科技节省了时间，但同时也要求更高的自律。',
    },
  },
];

export interface TextChunk {
  text: string;
  phraseMeta?: CefrWordMeta;
}

/**
 * 将英文句子切分为普通文本段与命中的短语搭配段（不重叠、最长匹配优先）
 */
export function splitTextWithPhrases(text: string): TextChunk[] {
  const matches: { start: number; end: number; meta: CefrWordMeta }[] = [];

  for (const rule of PHRASE_RULES) {
    const regex = new RegExp(rule.pattern.source, 'gi');
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      matches.push({
        start: m.index,
        end: m.index + m[0].length,
        meta: rule.meta,
      });
    }
  }

  if (matches.length === 0) return [{ text }];

  // Sort by start ascending, then longest match descending
  matches.sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start));

  const chunks: TextChunk[] = [];
  let cursor = 0;

  for (const m of matches) {
    if (m.start < cursor) continue; // skip overlapping
    if (m.start > cursor) {
      chunks.push({ text: text.slice(cursor, m.start) });
    }
    chunks.push({ text: text.slice(m.start, m.end), phraseMeta: m.meta });
    cursor = m.end;
  }

  if (cursor < text.length) {
    chunks.push({ text: text.slice(cursor) });
  }

  return chunks;
}
