import { PassageAnalysis, SentenceAnalysis } from '../types';

export const PRESET_ANALYSES: SentenceAnalysis[] = [
  {
    id: 'demo-1',
    sentence:
      'Technology-enabled, we are able to be with one another, and also elsewhere, connected to wherever we want to be.',
    difficulty: 3,
    difficultyReason: '句首/句尾双过去分词作状语 + 并列表语 + wherever 引导介词宾语从句',
    mode: 'preset',
    segments: [
      { id: 'seg-1', text: 'Technology-enabled, ', role: 'modifier', nodeId: 'mod-1', label: '前置条件状语' },
      { id: 'seg-2', text: 'we ', role: 'trunk', nodeId: 'clause-1', label: '主句主语' },
      { id: 'seg-3', text: 'are able to be ', role: 'trunk', nodeId: 'clause-1', label: '主句谓语核心' },
      { id: 'seg-4', text: 'with one another, and also elsewhere, ', role: 'trunk', nodeId: 'clause-1', label: '并列表语' },
      { id: 'seg-5', text: 'connected to ', role: 'modifier', nodeId: 'mod-2', label: '伴随状语' },
      { id: 'seg-6', text: 'wherever we want to be.', role: 'clause', nodeId: 'clause-2', label: '宾语从句' },
    ],
    references: [
      { pronoun: 'Technology-enabled / connected', refersTo: '省略的逻辑主语均为 we', nodeId: 'mod-1' },
      { pronoun: 'wherever', refersTo: '相当于 any place where', nodeId: 'clause-2' },
    ],
    challenge: { question: '', targetWords: ['are'], hint: '', explanation: '' },
    clauses: [
      {
        id: 'clause-1',
        title: '分句 1',
        type: '主句',
        functionNote: '全句核心主干',
        parentNodeId: null,
        tokens: [
          { id: 'tok-1', text: 'we', role: '主语', segmentIds: ['seg-2'] },
          { id: 'tok-2', text: 'are able to be', role: '谓语核心', segmentIds: ['seg-3'] },
          { id: 'tok-3', text: 'with one another, and also elsewhere', role: '并列表语', segmentIds: ['seg-4'] },
        ],
        modifiers: [
          {
            id: 'mod-1',
            type: '条件/方式状语（过去分词）',
            text: 'Technology-enabled',
            target: '修饰整个主句（逻辑主语为 we）',
            plainTip: '相当于 When we are enabled by technology，因“我们是被技术赋能”，用过去分词 -enabled。',
            segmentIds: ['seg-1'],
          },
          {
            id: 'mod-2',
            type: '伴随状语（过去分词短语）',
            text: 'connected to [分句 2]',
            target: '补充说明主语 we 的状态',
            plainTip: '独立于前面的表语，补充说明“同时身处别处”的方式；介词 to 后完整衔接分句 2。',
            segmentIds: ['seg-5', 'seg-6'],
          },
        ],
      },
      {
        id: 'clause-2',
        title: '分句 2',
        type: '宾语从句',
        functionNote: '充当介词 to 的宾语',
        guideWordNote: '保持原句语序：引导词 wherever 兼作从句表语（= any place where）',
        parentNodeId: 'mod-2',
        tokens: [
          { id: 'tok-4', text: 'wherever', role: '引导词·表语', segmentIds: ['seg-6'], isGuideWord: true },
          { id: 'tok-5', text: 'we', role: '主语', segmentIds: ['seg-6'] },
          { id: 'tok-6', text: 'want to be', role: '谓语', segmentIds: ['seg-6'] },
        ],
        modifiers: [],
      },
    ],
    senseGroups: [
      { en: 'Technology-enabled,', zh: '在技术的赋能下，', note: '条件背景' },
      { en: 'we are able to be with one another,', zh: '我们既能陪伴在彼此身边，', note: '主干前半' },
      { en: 'and also elsewhere,', zh: '同时也能身处别处，', note: '并列延伸' },
      { en: 'connected to', zh: '随时连接到', note: '伴随状态' },
      { en: 'wherever we want to be.', zh: '任何我们想身处的空间。', note: '宾语从句' },
    ],
    translation: {
      smooth: '在技术的赋能下，我们既能陪伴在彼此身边，也能同时身处别处，随时连接到任何我们想去往的空间。',
      literal: '被技术赋能着，我们能够和彼此在一起，并且也在别处，连接着无论我们想在的任何地方。',
      steps: [
        '前置过去分词短语 Technology-enabled 转化为汉语介词结构“在技术的赋能下”。',
        '并列表语 with one another, and also elsewhere 增补关联词“既能……也能……”。',
        '句尾伴随状语 connected to... 顺译为独立分句“随时连接到……”。',
      ],
    },
    vocabulary: [
      {
        word: 'technology-enabled',
        phonetic: '/tekˈnɒlədʒi ɪˈneɪbld/',
        pos: 'adj.',
        cefr: 'C1',
        tag: '构词法',
        contextMeaning: '技术赋能的、依托科技实现的',
        explanation: '“名词 + 过去分词”复合形容词，比 with the help of technology 更简洁。',
      },
      {
        word: 'elsewhere',
        phonetic: '/ˌelsˈweə(r)/',
        pos: 'adv.',
        cefr: 'B2',
        tag: '核心搭配',
        contextMeaning: '在别处（此处暗指线上/虚拟空间）',
        explanation: '副词可直接作 be 的表语，与 with one another 构成“身在眼前、心在别处”的对照。',
      },
      {
        word: 'connected to',
        phonetic: '/kəˈnektɪd tuː/',
        pos: 'phr.',
        cefr: 'B1',
        tag: '核心搭配',
        contextMeaning: '与……保持网络连接/关联',
        explanation: '此处指虚拟在场与信息关联；to 为介词，后面可接名词性从句。',
      },
      {
        word: 'wherever',
        phonetic: '/weərˈevə(r)/',
        pos: 'conj.',
        cefr: 'B1',
        tag: '逻辑信号',
        contextMeaning: '无论何处、任何……的地方',
        explanation: '本句中引导宾语从句（= any place where），不能替换为 no matter where。',
      },
    ],
    rewrites: {
      simplified: {
        sentences: [
          'With the help of technology, we can stay with the people around us and be somewhere else at the same time.',
          'We stay connected to any online or distant space we want to be in.',
        ],
        explanation: '将复合分词与宾语从句拆分为 2 个直白短句，完整保留“虚拟在场/随时连接”的原意。',
      },
      template: {
        pattern: '名词-过去分词, 主句, 过去分词短语作伴随状语',
        formula: 'Noun-done, S + V + O, done-phrase...',
        exampleEn:
          'Data-driven, modern platforms are able to personalize recommendations, tailored to whatever users need most.',
        exampleZh:
          '在数据驱动下，现代平台能够提供个性化推荐，精准适配用户最需要的内容。',
        practicePrompt: '用这个骨架写一句关于学习、科技或日常生活的英文句子：',
        wordBank: [
          'AI-assisted / Mobile-powered（句首修饰）',
          'are able to explore / can learn independently（主干）',
          'supported by / guided by（句尾伴随状语）',
        ],
      },
    },
    quickQuestions: [
      '为什么这里用 connected 而不是 connecting？',
      'wherever 在这里能换成 no matter where 吗？',
      '遇到带多个逗号的长句怎么快速断句？',
    ],
  },
  {
    id: 'demo-2',
    sentence:
      'While generative AI can draft essays in seconds, students who rely on it uncritically risk losing the very analytical skills that higher education is designed to cultivate.',
    difficulty: 4,
    difficultyReason: 'While 让步状语从句 + 嵌套双定语从句 + risk doing 结构',
    mode: 'preset',
    segments: [
      { id: 'c-1', text: 'While generative AI can draft essays in seconds, ', role: 'clause', nodeId: 'c-c-2', label: '让步状语从句' },
      { id: 'c-2', text: 'students ', role: 'trunk', nodeId: 'c-c-1', label: '主句主语' },
      { id: 'c-3', text: 'who rely on it uncritically ', role: 'clause', nodeId: 'c-c-3', label: '定语从句' },
      { id: 'c-4', text: 'risk losing the very analytical skills ', role: 'trunk', nodeId: 'c-c-1', label: '主句谓语与宾语' },
      { id: 'c-5', text: 'that higher education is designed to cultivate.', role: 'clause', nodeId: 'c-c-4', label: '定语从句' },
    ],
    references: [
      { pronoun: 'it', refersTo: '前文的 generative AI', nodeId: 'c-c-3' },
      { pronoun: 'who', refersTo: '先行词 students', nodeId: 'c-c-3' },
      { pronoun: 'that', refersTo: '先行词 analytical skills', nodeId: 'c-c-4' },
    ],
    challenge: { question: '', targetWords: ['risk'], hint: '', explanation: '' },
    clauses: [
      {
        id: 'c-c-1',
        title: '分句 1',
        type: '主句',
        functionNote: '全句核心主干',
        parentNodeId: null,
        tokens: [
          { id: 'ct-1', text: 'students', role: '主语', segmentIds: ['c-2'] },
          { id: 'ct-2', text: 'risk', role: '谓语', segmentIds: ['c-4'] },
          { id: 'ct-3', text: 'losing the very analytical skills', role: '宾语', segmentIds: ['c-4'] },
        ],
        modifiers: [],
      },
      {
        id: 'c-c-2',
        title: '分句 2',
        type: '让步状语从句',
        functionNote: '句首 While 表让步（= Although）',
        parentNodeId: 'c-c-1',
        tokens: [
          { id: 'ct-4', text: 'While', role: '引导词（尽管）', segmentIds: ['c-1'], isGuideWord: true },
          { id: 'ct-5', text: 'generative AI', role: '主语', segmentIds: ['c-1'] },
          { id: 'ct-6', text: 'can draft', role: '谓语', segmentIds: ['c-1'] },
          { id: 'ct-7', text: 'essays in seconds', role: '宾语+状语', segmentIds: ['c-1'] },
        ],
        modifiers: [],
      },
      {
        id: 'c-c-3',
        title: '分句 3',
        type: '定语从句',
        functionNote: '修饰先行词 students',
        parentNodeId: 'c-c-1',
        tokens: [
          { id: 'ct-8', text: 'who', role: '引导词·主语', segmentIds: ['c-3'], isGuideWord: true },
          { id: 'ct-9', text: 'rely on', role: '谓语', segmentIds: ['c-3'] },
          { id: 'ct-10', text: 'it uncritically', role: '宾语+状语', segmentIds: ['c-3'] },
        ],
        modifiers: [],
      },
      {
        id: 'c-c-4',
        title: '分句 4',
        type: '定语从句',
        functionNote: '修饰先行词 analytical skills',
        parentNodeId: 'c-c-1',
        tokens: [
          { id: 'ct-11', text: 'that', role: '引导词·宾语', segmentIds: ['c-5'], isGuideWord: true },
          { id: 'ct-12', text: 'higher education', role: '主语', segmentIds: ['c-5'] },
          { id: 'ct-13', text: 'is designed to cultivate', role: '谓语', segmentIds: ['c-5'] },
        ],
        modifiers: [],
      },
    ],
    senseGroups: [
      { en: 'While generative AI can draft essays in seconds,', zh: '尽管生成式AI能在几秒内起草文章，', note: '让步背景' },
      { en: 'students who rely on it uncritically', zh: '盲目依赖它的学生', note: '主语+定语' },
      { en: 'risk losing the very analytical skills', zh: '可能丧失那些核心的分析能力，', note: '主句核心' },
      { en: 'that higher education is designed to cultivate.', zh: '而这些能力正是高等教育旨在培养的。', note: '定语从句' },
    ],
    translation: {
      smooth: '尽管生成式人工智能可以在几秒内起草文章，但缺乏批判性思考、盲目依赖它的学生，正面临丧失高等教育旨在培养的核心分析能力的风险。',
      literal: '虽然生成式AI能在几秒内起草文章，不加批判地依赖它的学生冒着失去正是高等教育被设计用来培养的分析技能的风险。',
      steps: [
        '句首 While 译作“尽管”，并在主句前补出转折词“但”。',
        '短定语从句 who rely on it uncritically 前置修饰“学生”。',
        'be designed to 去掉生硬被动腔，意译为“旨在”。',
      ],
    },
    vocabulary: [
      {
        word: 'the very',
        phonetic: '/ðə ˈveri/',
        pos: 'adj.',
        cefr: 'B2',
        tag: '熟词僻义',
        contextMeaning: '正是那个、恰恰是（表强调）',
        explanation: '位于名词前 the very + n. 不译为“非常”，而表示强烈强调。',
      },
      {
        word: 'uncritically',
        phonetic: '/ʌnˈkrɪtɪkli/',
        pos: 'adv.',
        cefr: 'C1',
        tag: '构词法',
        contextMeaning: '不加批判地、盲目地',
        explanation: 'un-（否定）+ critical + -ly，隐含作者的警示态度。',
      },
      {
        word: 'cultivate',
        phonetic: '/ˈkʌltɪveɪt/',
        pos: 'v.',
        cefr: 'C1',
        tag: '熟词僻义',
        contextMeaning: '培养、养成（能力/习惯）',
        explanation: '本义为“耕作”，在教育与抽象语境中常搭配 skills / habits。',
      },
    ],
    rewrites: {
      simplified: {
        sentences: [
          'Generative AI can write essays very quickly, yet some students depend on it without thinking.',
          'As a result, they may lose the key thinking skills that universities try to build.',
        ],
        explanation: '将嵌套的三个从句拆解为“现象转折 → 后果说明”两句短句，逻辑立现。',
      },
      template: {
        pattern: 'While [便利现象], [人群] who [行为] risk losing the very [核心能力] that [定语从句]',
        formula: 'While A, people who do B risk losing the very C that D...',
        exampleEn:
          'While short videos offer instant relaxation, people who scroll endlessly risk losing the very focus that deep reading helps to build.',
        exampleZh:
          '尽管短视频能带来即时放松，但无休止刷视频的人正面临丧失深度阅读所培养的专注力的风险。',
        practicePrompt: '用「While ..., people who ... risk losing the very ...」写一句你的观点句：',
        wordBank: [
          'online shopping / smart devices（话题A）',
          'depend on / indulge in（行为B）',
          'patience / creativity（核心能力C）',
        ],
      },
    },
    quickQuestions: [
      'the very analytical skills 里的 very 为什么不能翻译成“非常”？',
      '句首的 While 怎么判断是“当……时”还是“尽管”？',
      '主语 students 和谓语 risk 隔这么远怎么快速定位？',
    ],
  },
];

export const SAMPLE_PASSAGE: PassageAnalysis = {
  title: 'Deep Reading in an Age of Fragmented Attention',
  rawText: `As digital screens become ubiquitous in daily life, the way university students engage with written texts is quietly transforming. Technology-enabled, we are able to be with one another, and also elsewhere, connected to wherever we want to be.

However, cognitive researchers warn that constant notifications and rapid skimming may gradually erode our capacity for sustained attention. While generative AI can draft essays in seconds, students who rely on it uncritically risk losing the very analytical skills that higher education is designed to cultivate. Consequently, superficial reading habits often make it harder to absorb nuanced arguments.

Nevertheless, this phenomenon does not mean deep reading is doomed. By setting intentional boundaries and practicing deliberate reading strategies, learners can reclaim their focus and foster genuine empathy and comprehension.`,
  summaryZh:
    '文章探讨了数字屏幕与生成式 AI 时代大学生阅读方式的变化：虽然技术带来了即时连接，但碎片化浏览与盲目依赖 AI 会削弱深度专注与分析能力；通过设定边界与刻意练习，学习者仍可重塑深度阅读能力。',
  logicFlow: [
    '第 1 段 · 现象引入：数字技术无处不在，改变了连接与阅读方式',
    '第 2 段 · 转折警示（However / While / Consequently）：碎片化浏览与盲目依赖 AI 侵蚀专注力与分析能力',
    '第 3 段 · 积极对策（Nevertheless）：设定有意识的边界并刻意练习，即可夺回深度专注',
  ],
  crossReferences: [
    { expression: 'it（第 2 段第 2 句）', refersTo: '指代同句前方的 generative AI' },
    { expression: 'this phenomenon（第 3 段第 1 句）', refersTo: '指代第 2 段描述的“浅层阅读与专注力被侵蚀”的现象' },
  ],
  paragraphs: [
    {
      index: 0,
      roleLabel: '背景引入',
      gistZh: '数字屏幕普及正在悄然改变大学生的阅读与连接方式。',
      translationZh:
        '随着数字屏幕在日常生活中无处不在，大学生与书面文本互动的方式正在悄然发生转变。在技术的赋能下，我们既能陪伴在彼此身边，也能同时身处别处，随时连接到任何我们想去往的空间。',
      sentences: [
        {
          id: 'p0-s0',
          paragraphIndex: 0,
          text: 'As digital screens become ubiquitous in daily life, the way university students engage with written texts is quietly transforming.',
          isComplex: true,
          isTopicSentence: true,
          difficulty: 3,
          tag: 'As状语从句 + 省略that的定语从句',
        },
        {
          id: 'p0-s1',
          paragraphIndex: 0,
          text: 'Technology-enabled, we are able to be with one another, and also elsewhere, connected to wherever we want to be.',
          isComplex: true,
          difficulty: 3,
          tag: '双过去分词状语 + wherever宾语从句',
        },
      ],
    },
    {
      index: 1,
      roleLabel: '转折与隐患',
      gistZh: '碎片化浏览与盲目依赖 AI 会逐步侵蚀持续专注力与深度分析能力。',
      translationZh:
        '然而，认知研究人员警告称，持续不断的消息提醒和快速略读可能会逐渐侵蚀我们保持持久专注的能力。尽管生成式人工智能可以在几秒内起草文章，但缺乏批判性思考、盲目依赖它的学生，正面临丧失高等教育旨在培养的核心分析能力的风险。因此，浅层阅读习惯往往让人更难吸收细致入微的论证。',
      sentences: [
        {
          id: 'p1-s0',
          paragraphIndex: 1,
          text: 'However, cognitive researchers warn that constant notifications and rapid skimming may gradually erode our capacity for sustained attention.',
          isComplex: false,
          isTopicSentence: true,
          difficulty: 2,
          tag: '宾语从句',
        },
        {
          id: 'p1-s1',
          paragraphIndex: 1,
          text: 'While generative AI can draft essays in seconds, students who rely on it uncritically risk losing the very analytical skills that higher education is designed to cultivate.',
          isComplex: true,
          difficulty: 4,
          tag: 'While让步 + 双定语从句嵌套',
        },
        {
          id: 'p1-s2',
          paragraphIndex: 1,
          text: 'Consequently, superficial reading habits often make it harder to absorb nuanced arguments.',
          isComplex: false,
          difficulty: 2,
          tag: 'it形式宾语结构',
        },
      ],
    },
    {
      index: 2,
      roleLabel: '对策与展望',
      gistZh: '通过有意识的边界设定与刻意阅读策略，学习者能够重拾深度阅读。',
      translationZh:
        '尽管如此，这种现象并不意味着深度阅读注定消亡。通过设定有意识的边界并践行刻意的阅读策略，学习者能够重新夺回专注力，并培养真正的共情力与深度理解力。',
      sentences: [
        {
          id: 'p2-s0',
          paragraphIndex: 2,
          text: 'Nevertheless, this phenomenon does not mean deep reading is doomed.',
          isComplex: false,
          difficulty: 1,
        },
        {
          id: 'p2-s1',
          paragraphIndex: 2,
          text: 'By setting intentional boundaries and practicing deliberate reading strategies, learners can reclaim their focus and foster genuine empathy and comprehension.',
          isComplex: true,
          isTopicSentence: true,
          difficulty: 3,
          tag: 'By+并列动名词方式状语',
        },
      ],
    },
  ],
  quiz: [
    {
      id: 'q1',
      type: '细节同义替换题',
      question:
        'According to Paragraph 2, what risk do students face if they depend on generative AI without critical thinking?',
      options: [
        'A. They may spend more time drafting academic essays.',
        'B. They may weaken the core analytical abilities universities aim to develop.',
        'C. They will completely lose access to digital notifications.',
        'D. They will stop communicating with peers face to face.',
      ],
      answerIndex: 1,
      evidenceSentenceId: 'p1-s1',
      paraphrases: [
        { original: 'rely on it uncritically', option: 'depend on generative AI without critical thinking' },
        { original: 'risk losing the very analytical skills', option: 'weaken the core analytical abilities' },
        { original: 'higher education is designed to cultivate', option: 'universities aim to develop' },
      ],
      explanation:
        '定位第 2 段第 2 句（While 让步之后的主句是真正考点）。选项 B 精准同义替换了原文的 risk losing、analytical skills 和 cultivate。',
    },
    {
      id: 'q2',
      type: '主旨/态度题',
      question:
        'What is the author’s attitude toward the future of deep reading in the digital era?',
      options: [
        'A. Pessimistic and hopeless.',
        'B. Indifferent and detached.',
        'C. Cautiously optimistic with practical advice.',
        'D. Completely uncritical of digital screens.',
      ],
      answerIndex: 2,
      evidenceSentenceId: 'p2-s1',
      paraphrases: [
        { original: 'does not mean deep reading is doomed', option: 'optimistic（并非悲观无望）' },
        { original: 'setting intentional boundaries and practicing deliberate reading strategies', option: 'practical advice（切实可行的建议）' },
      ],
      explanation:
        '六级/考研态度题铁律：重点看末段转折词 Nevertheless 之后。作者先警示风险，但在末段明确表示深度阅读并未“注定消亡”，并给出了设定边界与刻意练习的实用策略，因此是“谨慎乐观并给出建议”。',
    },
  ],
  clozeQuiz: [
    {
      id: 'clz-1',
      targetWord: 'ubiquitous',
      cefr: 'C2',
      pos: 'adj.',
      meaning: '无处不在的、十分普遍的',
      sentenceWithBlank:
        'As digital screens become _____ in daily life, university students are reading in completely new ways.',
      options: ['ubiquitous', 'superficial', 'doomed', 'intentional'],
      clue: '前面有系动词 become，后接 in daily life，语义强调数字屏幕在生活中“无处不在”，故填形容词 ubiquitous。',
      evidenceSentenceId: 'p0-s0',
    },
    {
      id: 'clz-2',
      targetWord: 'erode',
      cefr: 'C1',
      pos: 'v.',
      meaning: '侵蚀、逐渐削弱',
      sentenceWithBlank:
        'Constant notifications and rapid skimming may gradually _____ our capacity for sustained attention.',
      options: ['foster', 'erode', 'reclaim', 'absorb'],
      clue: '情态动词 may + 副词 gradually 后需要动词原形；根据前文“消息打断与快速略读”的负向语境，应选表“逐渐侵蚀/削弱”的 erode。',
      evidenceSentenceId: 'p1-s0',
    },
    {
      id: 'clz-3',
      targetWord: 'uncritically',
      cefr: 'C1',
      pos: 'adv.',
      meaning: '不加批判地、盲目地',
      sentenceWithBlank:
        'Students who rely on generative AI _____ risk losing the analytical skills that higher education aims to cultivate.',
      options: ['consequently', 'elsewhere', 'uncritically', 'nevertheless'],
      clue: '空格修饰动词短语 rely on，需用方式副词；后文提示“面临丧失分析能力的风险”，说明是“不加批判地/盲目地”依赖，故选 uncritically。',
      evidenceSentenceId: 'p1-s1',
    },
  ],
};
