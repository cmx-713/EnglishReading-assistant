import { SentenceAnalysis } from '../types';

interface CompactClauseSpec {
  type: string;
  functionNote: string;
  isSub?: boolean;
  tokens: Array<[string, string]>; // [text, role]
  modifiers?: Array<[string, string, string]>; // [type, text, plainTip]
}

interface CompactPreSpec {
  sentence: string;
  smooth: string;
  difficulty: number;
  reason: string;
  clauses: CompactClauseSpec[];
  senseGroups: Array<[string, string]>;
}

function toSentenceAnalysis(spec: CompactPreSpec, idx: number): SentenceAnalysis {
  const id = `pre-sent-${idx + 1}`;
  const mainId = `${id}-c0`;
  return {
    id,
    sentence: spec.sentence,
    difficulty: spec.difficulty,
    difficultyReason: spec.reason,
    mode: 'preset',
    segments: [
      { id: `${id}-s0`, text: spec.sentence, role: 'trunk', nodeId: mainId, label: '核心句' },
    ],
    references: [],
    challenge: { question: '', targetWords: [], hint: '', explanation: '' },
    clauses: spec.clauses.map((c, cIdx) => {
      const cid = `${id}-c${cIdx}`;
      return {
        id: cid,
        title: `分句 ${cIdx + 1}`,
        type: c.type,
        functionNote: c.functionNote,
        parentNodeId: c.isSub ? mainId : null,
        tokens: c.tokens.map(([text, role], tIdx) => ({
          id: `${cid}-t${tIdx}`,
          text,
          role,
          segmentIds: [`${id}-s0`],
        })),
        modifiers: (c.modifiers || []).map(([type, text, plainTip], mIdx) => ({
          id: `${cid}-m${mIdx}`,
          type,
          text,
          target: '修饰主句核心成分',
          plainTip,
          segmentIds: [`${id}-s0`],
        })),
      };
    }),
    senseGroups: spec.senseGroups.map(([en, zh]) => ({ en, zh, note: '' })),
    translation: {
      literal: spec.smooth,
      smooth: spec.smooth,
    },
    vocabulary: [],
    rewrites: {
      simplified: {
        sentences: [spec.sentence],
        explanation: spec.reason,
      },
      template: {
        pattern: spec.reason,
        formula: spec.clauses[0]?.tokens.map((t) => `[${t[1]}]`).join(' + ') || '主 + 谓 + 宾',
        exampleEn: spec.sentence,
        exampleZh: spec.smooth,
        practicePrompt: '',
      },
    },
    quickQuestions: [],
  };
}

/**
 * 内置 8 篇精选示范文每篇 5 句典型长难句（共 40 句）预拆库
 * 实现 0ms 秒开拆解，离线与评委体验零等待
 */
const COMPACT_SPECS: CompactPreSpec[] = [
  // === 1. Always Connected, Yet Rarely Heard ===
  {
    sentence:
      'Unlike digital messages, which allow us to edit our thoughts until they sound polished and safe, spoken dialogue unfolds in real time and demands full emotional presence.',
    smooth: '与允许我们反复润色想法直至显得圆滑安全的数字消息不同，口头对话是实时展开的，需要全身心的情感投入。',
    difficulty: 4,
    reason: '介词对比状语 + 非限定性定语从句嵌套时间状语从句 + 并列谓语主干',
    clauses: [
      {
        type: '主句',
        functionNote: '全句核心主干（并列谓语）',
        tokens: [
          ['spoken dialogue', '主语'],
          ['unfolds', '谓语1'],
          ['in real time', '方式状语'],
          ['and demands', '并列谓语2'],
          ['full emotional presence', '宾语'],
        ],
        modifiers: [
          ['对比状语', 'Unlike digital messages', '句首介词短语引出对比对象，引出后续定语从句'],
        ],
      },
      {
        type: '非限定性定语从句',
        functionNote: '补充说明 digital messages',
        isSub: true,
        tokens: [
          ['which', '关系代词·主语'],
          ['allow', '谓语'],
          ['us', '宾语'],
          ['to edit our thoughts', '宾语补足语'],
        ],
      },
      {
        type: '时间状语从句',
        functionNote: '嵌套在定语从句内修饰 edit',
        isSub: true,
        tokens: [
          ['until', '引导词'],
          ['they', '主语'],
          ['sound', '系动词'],
          ['polished and safe', '并列表语'],
        ],
      },
    ],
    senseGroups: [
      ['Unlike digital messages,', '与数字消息不同，'],
      ['which allow us to edit our thoughts until they sound polished and safe,', '数字消息允许我们反复编辑想法直到听起来圆滑稳妥，'],
      ['spoken dialogue unfolds in real time and demands full emotional presence.', '口头对话实时展开，且需要全然的情感在场。'],
    ],
  },
  {
    sentence:
      'Instead, students who intentionally set device-free hours during meals or group discussions frequently discover that unhurried listening deepens both mutual trust and independent thinking.',
    smooth: '相反，在用餐或小组讨论时有意识设定“无设备时段”的学生往往发现，不急不躁的倾听既能加深彼此信任，也能促进独立思考。',
    difficulty: 4,
    reason: '定语从句后置修饰主语 + that 引导宾语从句',
    clauses: [
      {
        type: '主句',
        functionNote: '全句核心主干',
        tokens: [
          ['students', '主语'],
          ['frequently discover', '谓语'],
          ['that ... thinking', '宾语从句'],
        ],
      },
      {
        type: '定语从句',
        functionNote: '修饰主语 students',
        isSub: true,
        tokens: [
          ['who', '关系代词·主语'],
          ['intentionally set', '谓语'],
          ['device-free hours', '宾语'],
          ['during meals or group discussions', '时间状语'],
        ],
      },
      {
        type: '宾语从句',
        functionNote: '充当 discover 的宾语',
        isSub: true,
        tokens: [
          ['unhurried listening', '主语'],
          ['deepens', '谓语'],
          ['both mutual trust and independent thinking', '并列宾语'],
        ],
      },
    ],
    senseGroups: [
      ['Instead, students who intentionally set device-free hours during meals or group discussions', '相反，在用餐或讨论时刻意设定“无屏幕时段”的学生'],
      ['frequently discover', '常常会发现'],
      ['that unhurried listening deepens both mutual trust and independent thinking.', '从容倾听能同时加深互信与独立思考。'],
    ],
  },
  {
    sentence:
      'Equipped with smartphones that buzz every few minutes, university students today enjoy unprecedented convenience in reaching friends across continents.',
    smooth: '手持每隔几分钟就震动一次的智能手机，如今的大学生在联系跨洲好友方面享有前所未有的便利。',
    difficulty: 3,
    reason: '过去分词短语作状语 + 定语从句修饰 smartphones',
    clauses: [
      {
        type: '主句',
        functionNote: '全句核心主干',
        tokens: [
          ['university students today', '主语'],
          ['enjoy', '谓语'],
          ['unprecedented convenience', '宾语'],
          ['in reaching friends across continents', '范围状语'],
        ],
        modifiers: [
          ['过去分词状语', 'Equipped with smartphones', '逻辑主语为 university students，表示“配备着智能手机”'],
        ],
      },
      {
        type: '定语从句',
        functionNote: '修饰 smartphones',
        isSub: true,
        tokens: [
          ['that', '关系代词·主语'],
          ['buzz', '谓语'],
          ['every few minutes', '频率状语'],
        ],
      },
    ],
    senseGroups: [
      ['Equipped with smartphones that buzz every few minutes,', '手握几分钟就震动一次的智能手机，'],
      ['university students today enjoy unprecedented convenience', '当代大学生享有前所未有的便利'],
      ['in reaching friends across continents.', '可以随时联系远隔重洋的朋友。'],
    ],
  },
  {
    sentence:
      'Whenever we glance at a glowing screen mid-sentence, we signal to the speaker that someone elsewhere deserves greater priority.',
    smooth: '每当我们在说话中途瞥向发亮的屏幕时，我们都在向说话者传递一个信号：屏幕另一端的某个人比他更重要。',
    difficulty: 3,
    reason: 'whenever 引导让步/时间状语从句 + that 引导宾语从句',
    clauses: [
      {
        type: '主句',
        functionNote: '全句核心主干',
        tokens: [
          ['we', '主语'],
          ['signal', '谓语'],
          ['to the speaker', '间接对象'],
          ['that ... priority', '宾语从句'],
        ],
      },
      {
        type: '时间状语从句',
        functionNote: '说明触发条件',
        isSub: true,
        tokens: [
          ['Whenever', '引导词'],
          ['we', '主语'],
          ['glance at', '谓语'],
          ['a glowing screen', '宾语'],
          ['mid-sentence', '时间状语'],
        ],
      },
      {
        type: '宾语从句',
        functionNote: '具体说明传递的信号内容',
        isSub: true,
        tokens: [
          ['someone elsewhere', '主语'],
          ['deserves', '谓语'],
          ['greater priority', '宾语'],
        ],
      },
    ],
    senseGroups: [
      ['Whenever we glance at a glowing screen mid-sentence,', '每当我们在交谈中途瞥向亮屏时，'],
      ['we signal to the speaker', '我们就在向对方发出信号'],
      ['that someone elsewhere deserves greater priority.', '别处的某个人值得更高的优先权。'],
    ],
  },
  {
    sentence:
      'Yet this constant connectivity often fosters an illusion of closeness while quietly eroding the patience required for genuine face-to-face conversation.',
    smooth: '然而，这种持续的连接常常滋生出一种亲密的错觉，同时悄然侵蚀着真诚面对面交流所需的耐心。',
    difficulty: 3,
    reason: 'while + 现在分词作伴随状语 + 过去分词 required 后置定语',
    clauses: [
      {
        type: '主句',
        functionNote: '全句核心主干',
        tokens: [
          ['this constant connectivity', '主语'],
          ['often fosters', '谓语'],
          ['an illusion of closeness', '宾语'],
        ],
        modifiers: [
          ['伴随状语', 'while quietly eroding the patience', 'while + doing 省略了与主句相同的主语 connectivity'],
          ['过去分词后置定语', 'required for genuine face-to-face conversation', '修饰 patience，表示“真诚面对面交流所需要的”'],
        ],
      },
    ],
    senseGroups: [
      ['Yet this constant connectivity often fosters an illusion of closeness', '然而这种持续在线常会制造亲密错觉'],
      ['while quietly eroding the patience', '同时悄然消磨掉耐心'],
      ['required for genuine face-to-face conversation.', '而这种耐心正是真诚面对面交谈所必需的。'],
    ],
  },

  // === 2. From Ancient Star Charts to Lunar Relay ===
  {
    sentence:
      'When China named its lunar relay satellite Queqiao—the legendary magpie bridge from Chinese folklore—it bridged not only the communication gap to the far side of the Moon, but also thousands of years of cultural imagination and modern aerospace science.',
    smooth: '当中国将月球中继卫星命名为“鹊桥”——中国民间传说中著名的喜鹊之桥——它不仅架通了通往月球背面的通信鸿沟，也连接了数千年的文化想象与现代航天科技。',
    difficulty: 5,
    reason: '时间状语从句 + 破折号同位语插入 + not only ... but also 并列宾语',
    clauses: [
      {
        type: '主句',
        functionNote: '全句核心主干',
        tokens: [
          ['it', '主语'],
          ['bridged', '谓语'],
          ['not only the communication gap ... but also ... aerospace science', '并列宾语'],
        ],
      },
      {
        type: '时间状语从句',
        functionNote: '交代背景事件',
        isSub: true,
        tokens: [
          ['When', '引导词'],
          ['China', '主语'],
          ['named', '谓语'],
          ['its lunar relay satellite', '宾语'],
          ['Queqiao', '宾补'],
        ],
        modifiers: [
          ['同位语插入语', '—the legendary magpie bridge from Chinese folklore—', '用双破折号解释 Queqiao 的文化意象'],
        ],
      },
    ],
    senseGroups: [
      ['When China named its lunar relay satellite Queqiao', '当中国将月球中继星命名为“鹊桥”'],
      ['—the legendary magpie bridge from Chinese folklore—', '——中国神话中传说里的鹊桥——'],
      ['it bridged not only the communication gap to the far side of the Moon,', '它不仅填补了通往月背的通信空白，'],
      ['but also thousands of years of cultural imagination and modern aerospace science.', '也联通了千年文化想象与现代航天科学。'],
    ],
  },
  {
    sentence:
      'Behind every calm countdown stood thousands of young engineers who tested each component relentlessly, knowing that a single overlooked detail could jeopardize years of collective effort.',
    smooth: '每一次沉着倒计时的背后，都站着成千上万名年轻工程师；他们一丝不苟地反复测试每个部件，深知任何一个被忽视的细节都可能毁掉多年的集体心血。',
    difficulty: 4,
    reason: '地点状语前置引发完全倒装 + 定语从句 + 现在分词伴随状语嵌套宾语从句',
    clauses: [
      {
        type: '主句（完全倒装）',
        functionNote: 'Behind... 地点状语置于句首引发主谓倒装',
        tokens: [
          ['Behind every calm countdown', '地点状语前置'],
          ['stood', '谓语'],
          ['thousands of young engineers', '真正主语'],
        ],
      },
      {
        type: '定语从句',
        functionNote: '修饰 engineers',
        isSub: true,
        tokens: [
          ['who', '关系代词·主语'],
          ['tested', '谓语'],
          ['each component', '宾语'],
          ['relentlessly', '方式状语'],
        ],
        modifiers: [
          ['现在分词伴随状语', 'knowing that ...', '说明工程师们反复测试的心理动因'],
        ],
      },
      {
        type: '宾语从句',
        functionNote: '充当 knowing 的宾语',
        isSub: true,
        tokens: [
          ['a single overlooked detail', '主语'],
          ['could jeopardize', '谓语'],
          ['years of collective effort', '宾语'],
        ],
      },
    ],
    senseGroups: [
      ['Behind every calm countdown stood thousands of young engineers', '每一次平静倒计时的背后都站着数千名年轻工程师'],
      ['who tested each component relentlessly,', '他们不知疲倦地测试每一个部件，'],
      ['knowing that a single overlooked detail could jeopardize years of collective effort.', '深知一个疏漏就可能危及多年的集体努力。'],
    ],
  },
  {
    sentence:
      'By sharing lunar samples and scientific payloads with international partners, China’s space program demonstrates that national ambition and global cooperation are not mutually exclusive.',
    smooth: '通过与国际伙伴共享月球样品和科学载荷，中国航天计划证明了国家抱负与全球合作并非相互排斥。',
    difficulty: 3,
    reason: 'by + 动名词方式状语 + that 引导宾语从句',
    clauses: [
      {
        type: '主句',
        functionNote: '全句核心主干',
        tokens: [
          ['China’s space program', '主语'],
          ['demonstrates', '谓语'],
          ['that ... exclusive', '宾语从句'],
        ],
        modifiers: [
          ['方式状语', 'By sharing lunar samples and scientific payloads with international partners', '说明“通过国际合作共享”的方式'],
        ],
      },
      {
        type: '宾语从句',
        functionNote: '充当 demonstrates 的宾语',
        isSub: true,
        tokens: [
          ['national ambition and global cooperation', '并列主语'],
          ['are not', '系动词'],
          ['mutually exclusive', '表语'],
        ],
      },
    ],
    senseGroups: [
      ['By sharing lunar samples and scientific payloads with international partners,', '通过与国际伙伴分享月壤和科学载荷，'],
      ['China’s space program demonstrates', '中国航天项目证明了'],
      ['that national ambition and global cooperation are not mutually exclusive.', '国家志向与全球合作并不冲突。'],
    ],
  },
  {
    sentence:
      'Exploration, at its finest, reminds humanity how much farther we can travel when curiosity is guided by responsibility.',
    smooth: '最崇高的探索提醒着全人类：当好奇心受到责任感的指引时，我们能够走得多远。',
    difficulty: 3,
    reason: '插入语隔离主谓 + how 引导宾语从句嵌套时间状语从句',
    clauses: [
      {
        type: '主句',
        functionNote: '插入语 at its finest 隔开主语与谓语',
        tokens: [
          ['Exploration', '主语'],
          ['reminds', '谓语'],
          ['humanity', '间接宾语'],
          ['how much farther ... responsibility', '直接宾语从句'],
        ],
        modifiers: [
          ['插入语', 'at its finest', '意为“在其最美好的状态下”，起强调作用'],
        ],
      },
      {
        type: '宾语从句',
        functionNote: '说明提醒的内容',
        isSub: true,
        tokens: [
          ['how much farther', '程度状语前置'],
          ['we', '主语'],
          ['can travel', '谓语'],
        ],
      },
      {
        type: '时间状语从句',
        functionNote: '限定条件',
        isSub: true,
        tokens: [
          ['when', '引导词'],
          ['curiosity', '主语'],
          ['is guided by responsibility', '被动谓语'],
        ],
      },
    ],
    senseGroups: [
      ['Exploration, at its finest, reminds humanity', '最可贵的探索提醒着人类'],
      ['how much farther we can travel', '我们还能前行多远'],
      ['when curiosity is guided by responsibility.', '当好奇心由责任感引领之时。'],
    ],
  },
  {
    sentence:
      'Landing safely on the uncharted lunar far side demanded breakthroughs in autonomous navigation and thermal control that no mission had previously achieved.',
    smooth: '在人类尚未踏足的月球背面安全着陆，需要在自主导航与热控领域实现此前任何任务都未曾达成的突破。',
    difficulty: 3,
    reason: '动名词短语作主语 + that 引导定语从句修饰 breakthroughs',
    clauses: [
      {
        type: '主句',
        functionNote: '动名词短语充当主语',
        tokens: [
          ['Landing safely on the uncharted lunar far side', '动名词主语'],
          ['demanded', '谓语'],
          ['breakthroughs', '宾语'],
          ['in autonomous navigation and thermal control', '后置定语'],
        ],
      },
      {
        type: '定语从句',
        functionNote: '跨越介词短语修饰 breakthroughs',
        isSub: true,
        tokens: [
          ['that', '关系代词·宾语'],
          ['no mission', '主语'],
          ['had previously achieved', '谓语'],
        ],
      },
    ],
    senseGroups: [
      ['Landing safely on the uncharted lunar far side', '在未知的月球背面安全着陆'],
      ['demanded breakthroughs in autonomous navigation and thermal control', '需要在自主导航和热控上取得突破'],
      ['that no mission had previously achieved.', '这些突破此前从未被任何任务实现过。'],
    ],
  },

  // === 3. Small Systems Beat Grand Resolutions ===
  {
    sentence:
      'Behavioral researchers point out that lasting growth rarely depends on heroic willpower; rather, it grows out of small, repeatable systems that lower the barrier to starting.',
    smooth: '行为研究者指出，持久的成长很少依赖惊人的意志力；相反，它源于那些能降低起步门槛、微小且可重复的系统。',
    difficulty: 4,
    reason: '分号并列对比 + that 宾语从句 + that 定语从句',
    clauses: [
      {
        type: '前半主句',
        functionNote: '引出研究观点',
        tokens: [
          ['Behavioral researchers', '主语'],
          ['point out', '谓语'],
          ['that lasting growth rarely depends on heroic willpower', '宾语从句'],
        ],
      },
      {
        type: '后半并列主句',
        functionNote: '分号 + rather 引出转折核心观点',
        tokens: [
          ['it', '主语(指 lasting growth)'],
          ['grows out of', '谓语'],
          ['small, repeatable systems', '宾语'],
        ],
      },
      {
        type: '定语从句',
        functionNote: '修饰 systems',
        isSub: true,
        tokens: [
          ['that', '关系代词·主语'],
          ['lower', '谓语'],
          ['the barrier to starting', '宾语'],
        ],
      },
    ],
    senseGroups: [
      ['Behavioral researchers point out that lasting growth rarely depends on heroic willpower;', '行为研究者指出，持久成长鲜少依赖英雄式的意志力；'],
      ['rather, it grows out of small, repeatable systems', '相反，它生长于微小而可复用的系统之中'],
      ['that lower the barrier to starting.', '这些系统能降低行动起步的门槛。'],
    ],
  },
  {
    sentence:
      'Stepping onto a university campus for the first time inspires nearly every freshman to draft an ambitious list of goals: mastering fluent English, reading thirty books, and exercising at dawn.',
    smooth: '初次踏入大学校园几乎会激励每一位新生拟定一份雄心勃勃的目标清单：练就流利英语、读完三十本书以及清晨锻炼。',
    difficulty: 3,
    reason: '动名词短语作主语 + 冒号引出三组动名词同位解释',
    clauses: [
      {
        type: '主句',
        functionNote: '动名词作主语 + inspire sb. to do 结构',
        tokens: [
          ['Stepping onto a university campus for the first time', '动名词主语'],
          ['inspires', '谓语'],
          ['nearly every freshman', '宾语'],
          ['to draft an ambitious list of goals', '宾补'],
        ],
        modifiers: [
          ['冒号同位说明', 'mastering fluent English, reading thirty books, and exercising at dawn', '三组并列动名词具体展开 list of goals'],
        ],
      },
    ],
    senseGroups: [
      ['Stepping onto a university campus for the first time', '第一次踏入大学校园'],
      ['inspires nearly every freshman to draft an ambitious list of goals:', '激励几乎每位新生写下雄心勃勃的目标清单：'],
      ['mastering fluent English, reading thirty books, and exercising at dawn.', '掌握流利英语、读三十本书和晨练。'],
    ],
  },
  {
    sentence:
      'Reading just one short English article after breakfast may feel modest on day one, yet across an academic year those quiet minutes accumulate into remarkable confidence.',
    smooth: '早餐后只读一篇英文短文在第一天或许显得微不足道，但在整个学年里，这些安静的片刻会汇聚成非凡的自信。',
    difficulty: 3,
    reason: '动名词作主语 + yet 并列转折句',
    clauses: [
      {
        type: '前半主句',
        functionNote: '动名词作主语',
        tokens: [
          ['Reading just one short English article after breakfast', '动名词主语'],
          ['may feel', '系动词'],
          ['modest', '表语'],
          ['on day one', '时间状语'],
        ],
      },
      {
        type: '后半转折主句',
        functionNote: 'yet 引出长期复利效果',
        tokens: [
          ['those quiet minutes', '主语'],
          ['accumulate into', '谓语'],
          ['remarkable confidence', '宾语'],
        ],
        modifiers: [
          ['时间状语', 'across an academic year', '强调“贯穿整个学年”的长期积累'],
        ],
      },
    ],
    senseGroups: [
      ['Reading just one short English article after breakfast may feel modest on day one,', '早饭后读一篇英文短文在第一天看似微不足道，'],
      ['yet across an academic year', '但纵观整个学年'],
      ['those quiet minutes accumulate into remarkable confidence.', '这些静谧的片刻会累积为惊人的自信。'],
    ],
  },
  {
    sentence:
      'A fresh start is therefore not a single dramatic morning in September, but a flexible mindset you can return to whenever you stumble.',
    smooth: '因此，崭新的开始并不是九月里某个充满仪式感的清晨，而是一种每当你跌倒时都能随时回归的灵活心态。',
    difficulty: 3,
    reason: 'not A but B 并列表语 + 省略 that 的定语从句 + whenever 状语从句',
    clauses: [
      {
        type: '主句',
        functionNote: 'not ... but ... 构成对比表语',
        tokens: [
          ['A fresh start', '主语'],
          ['is', '系动词'],
          ['not a single dramatic morning ... but a flexible mindset', '对比表语'],
        ],
      },
      {
        type: '定语从句（省 that）',
        functionNote: '修饰 mindset',
        isSub: true,
        tokens: [
          ['you', '主语'],
          ['can return to', '谓语'],
          ['whenever you stumble', '时间状语从句'],
        ],
      },
    ],
    senseGroups: [
      ['A fresh start is therefore not a single dramatic morning in September,', '因此新的开始并非九月某个轰轰烈烈的早晨，'],
      ['but a flexible mindset you can return to', '而是一种你可以随时回归的灵活心态'],
      ['whenever you stumble.', '每当你受挫跌倒之时。'],
    ],
  },
  {
    sentence:
      'When students shift their focus from being perfect to simply showing up, college becomes a space for steady self-discovery.',
    smooth: '当学生把注意力从“追求完美”转向“坚持到场”时，大学就成了一个稳步自我探索的空间。',
    difficulty: 2,
    reason: 'when 时间状语从句 + shift ... from A to B 固定搭配',
    clauses: [
      {
        type: '主句',
        functionNote: '全句核心主干',
        tokens: [
          ['college', '主语'],
          ['becomes', '系动词'],
          ['a space for steady self-discovery', '表语'],
        ],
      },
      {
        type: '时间状语从句',
        functionNote: '说明心态转变条件',
        isSub: true,
        tokens: [
          ['When', '引导词'],
          ['students', '主语'],
          ['shift', '谓语'],
          ['their focus', '宾语'],
          ['from being perfect to simply showing up', '方向状语'],
        ],
      },
    ],
    senseGroups: [
      ['When students shift their focus from being perfect to simply showing up,', '当学生将关注点从完美无缺转向坚持出场，'],
      ['college becomes a space for steady self-discovery.', '大学便成为稳步探索自我的空间。'],
    ],
  },

  // === 4. Why the Humanities Still Anchor the AI Era ===
  {
    sentence:
      'As artificial intelligence reshapes industries from medicine to finance, many undergraduates wonder whether studying literature, history, or philosophy still offers practical value in a fiercely competitive job market.',
    smooth: '随着人工智能重塑从医疗到金融的各行各业，许多本科生不禁怀疑，在竞争激烈的就业市场中，学习文学、历史或哲学是否仍具有实用价值。',
    difficulty: 4,
    reason: 'as 时间/伴随状语从句 + whether 宾语从句（动名词作主语）',
    clauses: [
      {
        type: '主句',
        functionNote: '全句核心主干',
        tokens: [
          ['many undergraduates', '主语'],
          ['wonder', '谓语'],
          ['whether ... job market', '宾语从句'],
        ],
      },
      {
        type: '时间状语从句',
        functionNote: '交代时代背景',
        isSub: true,
        tokens: [
          ['As', '引导词'],
          ['artificial intelligence', '主语'],
          ['reshapes', '谓语'],
          ['industries from medicine to finance', '宾语'],
        ],
      },
      {
        type: '宾语从句',
        functionNote: '充当 wonder 的宾语',
        isSub: true,
        tokens: [
          ['whether', '引导词'],
          ['studying literature, history, or philosophy', '动名词主语'],
          ['still offers', '谓语'],
          ['practical value', '宾语'],
        ],
      },
    ],
    senseGroups: [
      ['As artificial intelligence reshapes industries from medicine to finance,', '随着人工智能重塑从医疗到金融的诸多行业，'],
      ['many undergraduates wonder', '许多本科生疑惑'],
      ['whether studying literature, history, or philosophy still offers practical value in a fiercely competitive job market.', '在竞争残酷的就业市场里，研读文史哲是否仍有实用价值。'],
    ],
  },
  {
    sentence:
      'While algorithms excel at spotting patterns in massive datasets, they cannot decide which social problems deserve priority or how technological power should be fairly distributed.',
    smooth: '尽管算法擅长在海量数据集中发现规律，但它们无法决定哪些社会问题应优先解决，也无法裁定技术权力应如何公平分配。',
    difficulty: 4,
    reason: 'while 让步状语从句 + which / how 双并列宾语从句',
    clauses: [
      {
        type: '主句',
        functionNote: '全句核心主干',
        tokens: [
          ['they', '主语(指 algorithms)'],
          ['cannot decide', '谓语'],
          ['which ... or how ... distributed', '并列宾语从句'],
        ],
      },
      {
        type: '让步状语从句',
        functionNote: 'while 意为“虽然/尽管”',
        isSub: true,
        tokens: [
          ['While', '引导词'],
          ['algorithms', '主语'],
          ['excel at', '谓语'],
          ['spotting patterns in massive datasets', '宾语'],
        ],
      },
      {
        type: '并列宾语从句',
        functionNote: '具体列举算法无法决定的两大价值命题',
        isSub: true,
        tokens: [
          ['which social problems deserve priority', '宾语从句1'],
          ['or how technological power should be fairly distributed', '宾语从句2'],
        ],
      },
    ],
    senseGroups: [
      ['While algorithms excel at spotting patterns in massive datasets,', '尽管算法擅长在海量数据中识别模式，'],
      ['they cannot decide which social problems deserve priority', '它们却无法决定哪些社会问题值得优先解决'],
      ['or how technological power should be fairly distributed.', '也无法判断技术权力该如何公平分配。'],
    ],
  },
  {
    sentence:
      'History trains students to recognize how past innovations transformed communities, whereas literature nurtures the empathy required to understand lives far different from our own.',
    smooth: '历史训练学生洞察过往的创新如何重塑社会群体，而文学则滋养着理解与我们截然不同人生所需的共情力。',
    difficulty: 4,
    reason: 'whereas 对比并列句 + how 宾语从句 + 过去分词 required 后置定语',
    clauses: [
      {
        type: '前半主句',
        functionNote: '说明历史学科的价值',
        tokens: [
          ['History', '主语'],
          ['trains', '谓语'],
          ['students', '宾语'],
          ['to recognize how past innovations transformed communities', '宾补(含宾语从句)'],
        ],
      },
      {
        type: '后半对比主句',
        functionNote: 'whereas 引出文学学科的互补作用',
        tokens: [
          ['literature', '主语'],
          ['nurtures', '谓语'],
          ['the empathy', '宾语'],
        ],
        modifiers: [
          ['过去分词后置定语', 'required to understand lives far different from our own', '修饰 empathy，说明共情力的指向'],
        ],
      },
    ],
    senseGroups: [
      ['History trains students to recognize how past innovations transformed communities,', '历史训练学生看清昔日创新如何改变社区，'],
      ['whereas literature nurtures the empathy', '而文学则培育共情能力'],
      ['required to understand lives far different from our own.', '这种共情力是理解迥异人生所必需的。'],
    ],
  },
  {
    sentence:
      'Rather than viewing science and the humanities as rival camps, forward-looking universities increasingly treat them as complementary lenses.',
    smooth: '富有远见的大学不再将科学与人文视为对立阵营，而是越来越多地把它们看作相辅相成的观察视角。',
    difficulty: 3,
    reason: 'rather than + 动名词对比状语 + treat A as B 核心结构',
    clauses: [
      {
        type: '主句',
        functionNote: '全句核心主干',
        tokens: [
          ['forward-looking universities', '主语'],
          ['increasingly treat', '谓语'],
          ['them', '宾语'],
          ['as complementary lenses', '宾补'],
        ],
        modifiers: [
          ['对比状语', 'Rather than viewing science and the humanities as rival camps', '句首否定旧观念，突出新视角'],
        ],
      },
    ],
    senseGroups: [
      ['Rather than viewing science and the humanities as rival camps,', '与其把科学与人文视作对立阵营，'],
      ['forward-looking universities increasingly treat them as complementary lenses.', '具前瞻性的高校正日益将其视为互补透镜。'],
    ],
  },
  {
    sentence:
      'Graduates who combine technical fluency with ethical reflection are best positioned to guide innovation toward human well-being.',
    smooth: '能够将娴熟技术与伦理反思相结合的毕业生，最具备引领创新造福人类福祉的优势。',
    difficulty: 3,
    reason: 'who 引导定语从句修饰主语 + be best positioned to do 结构',
    clauses: [
      {
        type: '主句',
        functionNote: '全句核心主干',
        tokens: [
          ['Graduates', '主语'],
          ['are best positioned', '谓语'],
          ['to guide innovation toward human well-being', '目的/结果不定式'],
        ],
      },
      {
        type: '定语从句',
        functionNote: '限定具备复合素养的 Graduates',
        isSub: true,
        tokens: [
          ['who', '关系代词·主语'],
          ['combine', '谓语'],
          ['technical fluency with ethical reflection', '宾语与搭配'],
        ],
      },
    ],
    senseGroups: [
      ['Graduates who combine technical fluency with ethical reflection', '兼具技术素养与伦理反思的毕业生'],
      ['are best positioned to guide innovation toward human well-being.', '最适合引领创新走向人类福祉。'],
    ],
  },

  // === 5. Finding Pride in Everyday Craftsmanship ===
  {
    sentence:
      'Across workshops, hospitals, and laboratories, quiet mastery emerges when individuals refuse to settle for “good enough.” Whether restoring an ancient ceramic bowl or debugging a piece of public-service software, paying deliberate attention to quality transforms routine labor into a form of civic contribution.',
    smooth: '在工坊、医院和实验室里，当人们拒绝满足于“差不多就行”时，沉静的精湛技艺便会浮现。无论是修复一只古老的瓷碗，还是调试一款公共服务软件，对品质的刻意专注都能将日常劳动转化为一种公民贡献。',
    difficulty: 4,
    reason: 'when 时间状语从句 + whether ... or ... 让步分词结构 + 动名词作主语',
    clauses: [
      {
        type: '主句 1',
        functionNote: '引出工匠精神的诞生条件',
        tokens: [
          ['quiet mastery', '主语'],
          ['emerges', '谓语'],
          ['when individuals refuse to settle for "good enough"', '时间状语从句'],
        ],
      },
      {
        type: '主句 2',
        functionNote: '动名词短语作主语 + transform A into B',
        tokens: [
          ['paying deliberate attention to quality', '动名词主语'],
          ['transforms', '谓语'],
          ['routine labor', '宾语'],
          ['into a form of civic contribution', '宾补'],
        ],
        modifiers: [
          ['让步状语', 'Whether restoring an ancient ceramic bowl or debugging a piece of public-service software', '以古今两个跨行业例子说明工匠精神的普适性'],
        ],
      },
    ],
    senseGroups: [
      ['Across workshops, hospitals, and laboratories, quiet mastery emerges when individuals refuse to settle for “good enough.”', '在工坊、医院与实验室，当人们拒绝安于“过得去”时，静水流深的精湛便会涌现。'],
      ['Whether restoring an ancient ceramic bowl or debugging a piece of public-service software,', '无论修复古瓷还是调试公共服务软件，'],
      ['paying deliberate attention to quality transforms routine labor into a form of civic contribution.', '对质量的用心专注都会把日常劳动升华为公民贡献。'],
    ],
  },
  {
    sentence:
      'Two people may perform nearly identical tasks each morning, yet one counts the minutes until quitting time while the other treats every detail as a signature of personal pride.',
    smooth: '两个人每天清晨或许在做几乎一模一样的工作，但一个人只是熬着分钟盼下班，另一个人却把每个细节都视作个人尊严的签名。',
    difficulty: 3,
    reason: 'yet 转折并列 + while 对比并列双主干',
    clauses: [
      {
        type: '前半主句',
        functionNote: '设定相同起点',
        tokens: [
          ['Two people', '主语'],
          ['may perform', '谓语'],
          ['nearly identical tasks', '宾语'],
        ],
      },
      {
        type: '后半对比句',
        functionNote: 'one ... while the other ... 形成鲜明对比',
        tokens: [
          ['one counts the minutes until quitting time', '对比分句1'],
          ['while the other treats every detail as a signature of personal pride', '对比分句2'],
        ],
      },
    ],
    senseGroups: [
      ['Two people may perform nearly identical tasks each morning,', '两个人每天早上可能执行几乎相同的任务，'],
      ['yet one counts the minutes until quitting time', '但一人数着分钟熬到下班'],
      ['while the other treats every detail as a signature of personal pride.', '而另一人则将每个细节视作个人自豪的印记。'],
    ],
  },
  {
    sentence:
      'Treating a lab report, a team presentation, or a volunteer shift with genuine care builds the inner satisfaction that no paycheck alone can buy.',
    smooth: '以真诚用心对待一份实验报告、一次小组展示或一场志愿值班，能够建立起单靠薪水无法买到的内心满足感。',
    difficulty: 3,
    reason: '动名词短语作主语 + that 引导定语从句',
    clauses: [
      {
        type: '主句',
        functionNote: '动名词短语作主语',
        tokens: [
          ['Treating a lab report, a team presentation, or a volunteer shift with genuine care', '动名词主语'],
          ['builds', '谓语'],
          ['the inner satisfaction', '宾语'],
        ],
      },
      {
        type: '定语从句',
        functionNote: '修饰 inner satisfaction',
        isSub: true,
        tokens: [
          ['that', '关系代词·宾语'],
          ['no paycheck alone', '主语'],
          ['can buy', '谓语'],
        ],
      },
    ],
    senseGroups: [
      ['Treating a lab report, a team presentation, or a volunteer shift with genuine care', '用心对待实验报告、团队展示或志愿服务'],
      ['builds the inner satisfaction', '能够建立起内在的满足感'],
      ['that no paycheck alone can buy.', '这是单凭薪水买不到的。'],
    ],
  },
  {
    sentence:
      'The difference rarely lies in the prestige of the job title alone, but in whether the worker perceives purpose in what they create.',
    smooth: '差别很少仅仅在于职位头衔是否光鲜，而在于劳动者能否在自己创造的成果中感受到意义。',
    difficulty: 4,
    reason: 'rarely ... but ... 对比结构 + whether 介词宾语从句嵌套 what 宾语从句',
    clauses: [
      {
        type: '主句',
        functionNote: 'lie in A, but in B 并列介词结构',
        tokens: [
          ['The difference', '主语'],
          ['rarely lies in', '谓语'],
          ['the prestige of the job title alone, but in whether ...', '对比宾语'],
        ],
      },
      {
        type: '介词宾语从句',
        functionNote: '作介词 in 的宾语',
        isSub: true,
        tokens: [
          ['whether', '引导词'],
          ['the worker', '主语'],
          ['perceives', '谓语'],
          ['purpose', '宾语'],
          ['in what they create', '嵌套 what 从句'],
        ],
      },
    ],
    senseGroups: [
      ['The difference rarely lies in the prestige of the job title alone,', '差异很少只在于职位头衔的体面程度，'],
      ['but in whether the worker perceives purpose in what they create.', '而在于劳动者能否从所创造之物中看见意义。'],
    ],
  },
  {
    sentence:
      'For university students preparing to enter a rapidly shifting economy, cultivating craftsmanship begins long before graduation.',
    smooth: '对于正准备步入瞬息万变经济环境的大学生而言，培育工匠精神早在毕业之前就已经开始。',
    difficulty: 3,
    reason: '介词对象状语含现在分词后置定语 + 动名词作主语',
    clauses: [
      {
        type: '主句',
        functionNote: '动名词 cultivating craftsmanship 作主语',
        tokens: [
          ['cultivating craftsmanship', '动名词主语'],
          ['begins', '谓语'],
          ['long before graduation', '时间状语'],
        ],
        modifiers: [
          ['对象状语', 'For university students preparing to enter a rapidly shifting economy', 'preparing... 作后置定语修饰 students'],
        ],
      },
    ],
    senseGroups: [
      ['For university students preparing to enter a rapidly shifting economy,', '对准备迈入快速变化经济体的大学生而言，'],
      ['cultivating craftsmanship begins long before graduation.', '涵养工匠精神远在毕业之前便已启程。'],
    ],
  },

  // === 6. Seeing Beyond the Checklist: The Art of Slow Travel ===
  {
    sentence:
      'Slow travel proposes a quieter alternative: spending an unhurried afternoon in a neighborhood market, chatting with a local bookseller, or noticing how architectural styles reflect centuries of regional history.',
    smooth: '慢旅行提出了一种更静谧的选择：在社区市集度过一个不紧不慢的午后，与当地书店老板闲聊，或是留意建筑风格如何折射出数个世纪的地域历史。',
    difficulty: 4,
    reason: '冒号引出三组并列动名词同位语 + how 引导宾语从句',
    clauses: [
      {
        type: '主句',
        functionNote: '全句核心主干',
        tokens: [
          ['Slow travel', '主语'],
          ['proposes', '谓语'],
          ['a quieter alternative', '宾语'],
        ],
        modifiers: [
          ['冒号同位语', 'spending ..., chatting ..., or noticing ...', '三组动名词并列展开“慢旅行”的具体体验'],
        ],
      },
      {
        type: '宾语从句',
        functionNote: '充当 noticing 的宾语',
        isSub: true,
        tokens: [
          ['how', '引导词'],
          ['architectural styles', '主语'],
          ['reflect', '谓语'],
          ['centuries of regional history', '宾语'],
        ],
      },
    ],
    senseGroups: [
      ['Slow travel proposes a quieter alternative:', '慢旅行提供了一种更宁静的选择：'],
      ['spending an unhurried afternoon in a neighborhood market, chatting with a local bookseller,', '在街区市集悠闲度过午后、与当地书商攀谈，'],
      ['or noticing how architectural styles reflect centuries of regional history.', '或留意建筑风格如何映照出百年地域史。'],
    ],
  },
  {
    sentence:
      'Although their albums look impressive, they often return home exhausted, carrying little memory of how the city actually sounded or smelled.',
    smooth: '尽管他们的相册看起来令人惊艳，但回到家时往往精疲力竭，几乎记不起那座城市真实的声音与气息。',
    difficulty: 3,
    reason: 'although 让步状语从句 + 现在分词伴随状语 + how 介词宾语从句',
    clauses: [
      {
        type: '主句',
        functionNote: '全句核心主干',
        tokens: [
          ['they', '主语'],
          ['often return home', '谓语'],
          ['exhausted', '状态补语'],
        ],
        modifiers: [
          ['伴随状语', 'carrying little memory of ...', '现在分词补充说明疲惫归来后的失落状态'],
        ],
      },
      {
        type: '让步状语从句',
        functionNote: '与主句形成反差',
        isSub: true,
        tokens: [
          ['Although', '引导词'],
          ['their albums', '主语'],
          ['look', '系动词'],
          ['impressive', '表语'],
        ],
      },
      {
        type: '介词宾语从句',
        functionNote: '充当 of 的宾语',
        isSub: true,
        tokens: [
          ['how', '引导词'],
          ['the city', '主语'],
          ['actually sounded or smelled', '并列谓语'],
        ],
      },
    ],
    senseGroups: [
      ['Although their albums look impressive,', '尽管他们的相册看上去光鲜亮丽，'],
      ['they often return home exhausted,', '但回到家往往筋疲力尽，'],
      ['carrying little memory of how the city actually sounded or smelled.', '几乎不记得那座城市真实的声音与气味。'],
    ],
  },
  {
    sentence:
      'Guided by viral travel checklists, many young travelers sprint from one landmark to another, capturing identical sunset photos before rushing to the next train.',
    smooth: '在爆红打卡攻略的指引下，许多年轻游客从一个地标狂奔到下一个地标，拍下千篇一律的日落照片后便匆匆赶往下一班列车。',
    difficulty: 3,
    reason: '句首过去分词状语 + 句尾现在分词伴随状语',
    clauses: [
      {
        type: '主句',
        functionNote: '全句核心主干',
        tokens: [
          ['many young travelers', '主语'],
          ['sprint', '谓语'],
          ['from one landmark to another', '方向状语'],
        ],
        modifiers: [
          ['过去分词状语', 'Guided by viral travel checklists', '说明行动受到网红打卡清单支配'],
          ['现在分词伴随状语', 'capturing identical sunset photos before rushing to the next train', '生动勾勒走马观花式的拍照打卡画面'],
        ],
      },
    ],
    senseGroups: [
      ['Guided by viral travel checklists,', '在爆火打卡清单的引导下，'],
      ['many young travelers sprint from one landmark to another,', '许多年轻游客在景点间奔忙穿梭，'],
      ['capturing identical sunset photos before rushing to the next train.', '拍下雷同的落日照便赶往下一趟列车。'],
    ],
  },
  {
    sentence:
      'Ultimately, the deepest reward of crossing geographical borders is not collecting stamps in a passport, but challenging our own unspoken assumptions.',
    smooth: '归根结底，跨越地理边界最深厚的馈赠，不是在护照上集齐印章，而是挑战我们自己习以为常的固有成见。',
    difficulty: 3,
    reason: 'not doing A, but doing B 对比表语结构',
    clauses: [
      {
        type: '主句',
        functionNote: 'not ... but ... 构成核心表语',
        tokens: [
          ['the deepest reward of crossing geographical borders', '主语'],
          ['is', '系动词'],
          ['not collecting stamps ... but challenging our own unspoken assumptions', '对比动名词表语'],
        ],
      },
    ],
    senseGroups: [
      ['Ultimately, the deepest reward of crossing geographical borders', '归根结底，跨越地理边界最深层的收获'],
      ['is not collecting stamps in a passport,', '并非在护照上收集印章，'],
      ['but challenging our own unspoken assumptions.', '而是挑战我们潜意识里的固有预设。'],
    ],
  },
  {
    sentence:
      'By observing unfamiliar ways of living with curiosity and respect, travelers return with sharper eyes for the beauty hidden in their own hometowns.',
    smooth: '怀着好奇与尊重观察陌生的生活方式，旅行者归来时会拥有一双更敏锐的眼睛，去发现隐藏在自己故乡中的美。',
    difficulty: 3,
    reason: 'by + 动名词方式状语 + 过去分词 hidden 后置定语',
    clauses: [
      {
        type: '主句',
        functionNote: '全句核心主干',
        tokens: [
          ['travelers', '主语'],
          ['return', '谓语'],
          ['with sharper eyes for the beauty', '伴随状语'],
        ],
        modifiers: [
          ['方式状语', 'By observing unfamiliar ways of living with curiosity and respect', '说明观察异域文化的态度'],
          ['过去分词后置定语', 'hidden in their own hometowns', '修饰 beauty，意为“藏在自己家乡里的美”'],
        ],
      },
    ],
    senseGroups: [
      ['By observing unfamiliar ways of living with curiosity and respect,', '以好奇与尊重观察陌生的生活方式，'],
      ['travelers return with sharper eyes', '旅人归来时会带着更敏锐的目光'],
      ['for the beauty hidden in their own hometowns.', '去发现藏于故乡之中的美。'],
    ],
  },

  // === 7. Reimagining Cities Through Sponge Design ===
  {
    sentence:
      'The success of sponge corridors in cities from Wuhan to Shenzhen illustrates a broader shift in ecological thinking: durable resilience comes not from conquering nature with thicker walls, but from designing human habitats that breathe alongside natural cycles.',
    smooth: '从武汉到深圳等城市海绵廊道的成功，印证了生态理念的深层转变：持久的韧性并非来自修筑更厚高墙去征服自然，而是来自设计能与自然循环同频呼吸的人居环境。',
    difficulty: 5,
    reason: '冒号同位解释 + not from ... but from ... 对比状语 + that 定语从句',
    clauses: [
      {
        type: '前半主句',
        functionNote: '点明宏观生态转变',
        tokens: [
          ['The success of sponge corridors in cities from Wuhan to Shenzhen', '主语'],
          ['illustrates', '谓语'],
          ['a broader shift in ecological thinking', '宾语'],
        ],
      },
      {
        type: '冒号后核心解释句',
        functionNote: '具体阐述 shift 的内涵',
        tokens: [
          ['durable resilience', '主语'],
          ['comes', '谓语'],
          ['not from conquering nature ... but from designing human habitats', '对比来源状语'],
        ],
      },
      {
        type: '定语从句',
        functionNote: '修饰 human habitats',
        isSub: true,
        tokens: [
          ['that', '关系代词·主语'],
          ['breathe', '谓语'],
          ['alongside natural cycles', '伴随状语'],
        ],
      },
    ],
    senseGroups: [
      ['The success of sponge corridors in cities from Wuhan to Shenzhen illustrates a broader shift in ecological thinking:', '从武汉到深圳的海绵廊道之成功，折射出更宏大的生态思维转向：'],
      ['durable resilience comes not from conquering nature with thicker walls,', '持久韧性并非来自筑起更厚堤墙去征服自然，'],
      ['but from designing human habitats that breathe alongside natural cycles.', '而是源于设计出能与自然节律共同呼吸的人类栖居地。'],
    ],
  },
  {
    sentence:
      'In response, Chinese urban planners have pioneered the “sponge city” model, which replaces impervious surfaces with permeable pavements, sunken rain gardens, and restored wetlands.',
    smooth: '作为回应，中国城市规划者率先提出了“海绵城市”模式，用透水路面、下沉式雨水花园和修复湿地取代不透水硬质地表。',
    difficulty: 3,
    reason: '非限定性定语从句 + replace A with B 并列三项宾语',
    clauses: [
      {
        type: '主句',
        functionNote: '全句核心主干',
        tokens: [
          ['Chinese urban planners', '主语'],
          ['have pioneered', '谓语'],
          ['the "sponge city" model', '宾语'],
        ],
      },
      {
        type: '非限定性定语从句',
        functionNote: '解释“海绵城市”模式的具体做法',
        isSub: true,
        tokens: [
          ['which', '关系代词·主语'],
          ['replaces', '谓语'],
          ['impervious surfaces', '宾语'],
          ['with permeable pavements, sunken rain gardens, and restored wetlands', '方式并列短语'],
        ],
      },
    ],
    senseGroups: [
      ['In response, Chinese urban planners have pioneered the “sponge city” model,', '对此，中国城市规划者首创了“海绵城市”模式，'],
      ['which replaces impervious surfaces', '它取代了不透水地表，'],
      ['with permeable pavements, sunken rain gardens, and restored wetlands.', '代之以透水路面、下沉雨水花园与生态修复湿地。'],
    ],
  },
  {
    sentence:
      'However, as extreme downpours grow more frequent worldwide, rigid pipe networks are increasingly overwhelmed, turning busy avenues into sudden rivers while leaving underground aquifers depleted.',
    smooth: '然而，随着全球极端暴雨日趋频繁，刚性排水管网越来越不堪重负，将繁忙的街道变成突如其来的河流，同时却令地下含水层日益枯竭。',
    difficulty: 4,
    reason: 'as 时间状语从句 + 双现在分词结果状语（turning ... while leaving ...）',
    clauses: [
      {
        type: '主句',
        functionNote: '全句核心主干（被动语态）',
        tokens: [
          ['rigid pipe networks', '主语'],
          ['are increasingly overwhelmed', '被动谓语'],
        ],
        modifiers: [
          ['结果状语 1', 'turning busy avenues into sudden rivers', '现在分词表自然引发的严重后果'],
          ['结果状语 2', 'while leaving underground aquifers depleted', 'while 连接第二重并列后果，depleted 作宾补'],
        ],
      },
      {
        type: '时间状语从句',
        functionNote: '交代气候变化背景',
        isSub: true,
        tokens: [
          ['as', '引导词'],
          ['extreme downpours', '主语'],
          ['grow', '系动词'],
          ['more frequent worldwide', '表语'],
        ],
      },
    ],
    senseGroups: [
      ['However, as extreme downpours grow more frequent worldwide,', '然而随着全球极端暴雨愈发频繁，'],
      ['rigid pipe networks are increasingly overwhelmed,', '传统刚性管网日益不堪重负，'],
      ['turning busy avenues into sudden rivers while leaving underground aquifers depleted.', '既让繁华大道瞬间成河，又使地下含水层陷入枯竭。'],
    ],
  },
  {
    sentence:
      'Rather than treating stormwater as a nuisance to be expelled, these living landscapes absorb, filter, and store rainfall naturally for later use during dry seasons.',
    smooth: '这些鲜活的生态景观不再将雨水视为必须排走的麻烦，而是自然地吸收、过滤并储存降水，以备旱季之需。',
    difficulty: 3,
    reason: 'rather than 对比状语（含不定式被动定语）+ 三连并列谓语',
    clauses: [
      {
        type: '主句',
        functionNote: '三连动词精准刻画海绵机制',
        tokens: [
          ['these living landscapes', '主语'],
          ['absorb, filter, and store', '三连并列谓语'],
          ['rainfall', '宾语'],
          ['naturally for later use during dry seasons', '方式与目的状语'],
        ],
        modifiers: [
          ['对比状语', 'Rather than treating stormwater as a nuisance to be expelled', 'to be expelled 为不定式被动式修饰 nuisance'],
        ],
      },
    ],
    senseGroups: [
      ['Rather than treating stormwater as a nuisance to be expelled,', '与其将雨水视为亟待排走的麻烦，'],
      ['these living landscapes absorb, filter, and store rainfall naturally', '这些活态景观自然吸收、过滤并蓄存雨水'],
      ['for later use during dry seasons.', '留待旱季再行利用。'],
    ],
  },
  {
    sentence:
      'For decades, rapid urbanization favored vast expanses of concrete and asphalt designed to rush rainwater away as quickly as possible.',
    smooth: '几十年来，快速城市化偏爱大面积的混凝土和沥青路面，其设计初衷便是尽快将雨水排走。',
    difficulty: 3,
    reason: '过去分词短语 designed to ... 作后置定语',
    clauses: [
      {
        type: '主句',
        functionNote: '全句核心主干',
        tokens: [
          ['rapid urbanization', '主语'],
          ['favored', '谓语'],
          ['vast expanses of concrete and asphalt', '宾语'],
        ],
        modifiers: [
          ['过去分词后置定语', 'designed to rush rainwater away as quickly as possible', '修饰 concrete and asphalt，解释传统硬质地面的排水思路'],
        ],
      },
    ],
    senseGroups: [
      ['For decades, rapid urbanization favored vast expanses of concrete and asphalt', '数十年来，高速城镇化青睐大片混凝土与沥青路面'],
      ['designed to rush rainwater away as quickly as possible.', '其目的在于尽可能快地将雨水迅速排走。'],
    ],
  },

  // === 8. How Young Chinese Makers Turn Tradition into Global Design ===
  {
    sentence:
      'As these creations travel through international design fairs and digital storefronts, they offer a vivid example of how business success in the new age can align profit with cultural continuity—inviting global audiences to experience Chinese aesthetics through objects they truly love to use.',
    smooth: '当这些作品亮相国际设计展和数字商铺时，它们生动诠释了新时代的商业成功如何将盈利与文化传承相统一——邀请全球受众通过真正爱用的器物感受东方美学。',
    difficulty: 5,
    reason: 'as 状语从句 + how 介词宾语从句 + 破折号现在分词伴随状语嵌套省略 that 定语从句',
    clauses: [
      {
        type: '主句',
        functionNote: '全句核心主干',
        tokens: [
          ['they', '主语(指 these creations)'],
          ['offer', '谓语'],
          ['a vivid example', '宾语'],
        ],
        modifiers: [
          ['伴随状语', '—inviting global audiences to experience Chinese aesthetics through objects they truly love to use', '破折号引出升华意义，they truly love to use 修饰 objects'],
        ],
      },
      {
        type: '时间状语从句',
        functionNote: '说明出海场景',
        isSub: true,
        tokens: [
          ['As', '引导词'],
          ['these creations', '主语'],
          ['travel through', '谓语'],
          ['international design fairs and digital storefronts', '宾语'],
        ],
      },
      {
        type: '介词宾语从句',
        functionNote: '充当 of 的宾语',
        isSub: true,
        tokens: [
          ['how', '引导词'],
          ['business success in the new age', '主语'],
          ['can align', '谓语'],
          ['profit with cultural continuity', '宾语与搭配'],
        ],
      },
    ],
    senseGroups: [
      ['As these creations travel through international design fairs and digital storefronts,', '当这些作品走向国际设计展与线上商店，'],
      ['they offer a vivid example of how business success in the new age can align profit with cultural continuity', '它们生动示范了新时代商业成功如何让盈利与文化延续同频共振'],
      ['—inviting global audiences to experience Chinese aesthetics through objects they truly love to use.', '——邀请全球受众借由真正爱用的日常器物体验中国美学。'],
    ],
  },
  {
    sentence:
      'By pairing rural artisans with modern supply chains and ergonomic design, young founders ensure that each product earns loyalty through genuine durability before its cultural story ever needs to be told.',
    smooth: '通过将乡村手艺人对接现代供应链与人体工学设计，年轻创业者确保每件产品在讲述文化故事之前，先凭借货真价实的耐用性赢得消费者信赖。',
    difficulty: 4,
    reason: 'by + 动名词方式状语 + that 宾语从句嵌套 before 时间状语从句',
    clauses: [
      {
        type: '主句',
        functionNote: '全句核心主干',
        tokens: [
          ['young founders', '主语'],
          ['ensure', '谓语'],
          ['that ... told', '宾语从句'],
        ],
        modifiers: [
          ['方式状语', 'By pairing rural artisans with modern supply chains and ergonomic design', 'pair A with B 表示“将……与……配对结合”'],
        ],
      },
      {
        type: '宾语从句',
        functionNote: '说明产品立身之本',
        isSub: true,
        tokens: [
          ['each product', '主语'],
          ['earns', '谓语'],
          ['loyalty', '宾语'],
          ['through genuine durability', '方式状语'],
        ],
      },
      {
        type: '时间状语从句',
        functionNote: '嵌套在宾语从句尾部，强调实用先于情怀',
        isSub: true,
        tokens: [
          ['before', '引导词'],
          ['its cultural story', '主语'],
          ['ever needs to be told', '谓语(含不定式被动)'],
        ],
      },
    ],
    senseGroups: [
      ['By pairing rural artisans with modern supply chains and ergonomic design,', '通过把乡村匠人与现代供应链和人体工学设计结合，'],
      ['young founders ensure that each product earns loyalty through genuine durability', '年轻创始人确保每件产品先以过硬耐用性赢得口碑'],
      ['before its cultural story ever needs to be told.', '甚至在讲述其文化故事之前。'],
    ],
  },
  {
    sentence:
      'Across studios in Hangzhou, Chengdu, and Ningxia, a new generation of young Chinese designers is breathing fresh commercial life into centuries-old crafts.',
    smooth: '在杭州、成都和宁夏的工作室里，新一代中国年轻设计师正为流传数百年的传统手工艺注入崭新的商业活力。',
    difficulty: 2,
    reason: '地点状语前置 + breathe ... into ... 隐喻表达',
    clauses: [
      {
        type: '主句',
        functionNote: '全句核心主干',
        tokens: [
          ['a new generation of young Chinese designers', '主语'],
          ['is breathing', '谓语'],
          ['fresh commercial life', '宾语'],
          ['into centuries-old crafts', '方向状语'],
        ],
        modifiers: [
          ['地点状语', 'Across studios in Hangzhou, Chengdu, and Ningxia', '句首铺陈全国多地创作图景'],
        ],
      },
    ],
    senseGroups: [
      ['Across studios in Hangzhou, Chengdu, and Ningxia,', '在杭州、成都与宁夏的众多工作室里，'],
      ['a new generation of young Chinese designers is breathing fresh commercial life into centuries-old crafts.', '新一代中国青年设计师正为百年老手艺注入全新商业生命力。'],
    ],
  },
  {
    sentence:
      'Rather than locking heritage pieces behind museum glass, they weave traditional motifs and natural materials into everyday bags, lighting, and wearable tech.',
    smooth: '他们不再把非遗器物锁进博物馆的玻璃展柜，而是将传统纹样与天然材质融入日常包袋、灯具和可穿戴科技产品之中。',
    difficulty: 3,
    reason: 'rather than 对比状语 + weave A into B 核心隐喻结构',
    clauses: [
      {
        type: '主句',
        functionNote: '全句核心主干',
        tokens: [
          ['they', '主语'],
          ['weave', '谓语'],
          ['traditional motifs and natural materials', '宾语'],
          ['into everyday bags, lighting, and wearable tech', '去向并列短语'],
        ],
        modifiers: [
          ['对比状语', 'Rather than locking heritage pieces behind museum glass', '与静态陈列形成对比'],
        ],
      },
    ],
    senseGroups: [
      ['Rather than locking heritage pieces behind museum glass,', '与其将传统器物锁在博物馆玻璃柜后，'],
      ['they weave traditional motifs and natural materials', '他们把传统纹样与天然材料织入'],
      ['into everyday bags, lighting, and wearable tech.', '日常包袋、灯具与可穿戴科技之中。'],
    ],
  },
  {
    sentence:
      'What distinguishes these startups from short-lived trends is their refusal to rely on superficial nostalgia.',
    smooth: '让这些初创品牌区别于昙花一现潮流的关键，在于它们拒绝依赖浮于表面的怀旧情怀。',
    difficulty: 3,
    reason: 'what 引导主语从句 + refusal to do 不定式后置定语',
    clauses: [
      {
        type: '主句',
        functionNote: 'what 从句整体作主语',
        tokens: [
          ['What distinguishes these startups from short-lived trends', '主语从句'],
          ['is', '系动词'],
          ['their refusal to rely on superficial nostalgia', '表语'],
        ],
      },
      {
        type: '主语从句',
        functionNote: 'what = the thing that，充当从句主语',
        isSub: true,
        tokens: [
          ['What', '引导词·主语'],
          ['distinguishes', '谓语'],
          ['these startups', '宾语'],
          ['from short-lived trends', '对比介词短语'],
        ],
      },
    ],
    senseGroups: [
      ['What distinguishes these startups from short-lived trends', '使这些创业品牌区别于短暂跟风潮的'],
      ['is their refusal to rely on superficial nostalgia.', '是它们拒绝依赖浅层怀旧的态度。'],
    ],
  },
];

const PREANALYZED_MAP = new Map<string, SentenceAnalysis>();
COMPACT_SPECS.forEach((spec, idx) => {
  const key = spec.sentence.trim().replace(/\s+/g, ' ').toLowerCase();
  PREANALYZED_MAP.set(key, toSentenceAnalysis(spec, idx));
});

/**
 * 0ms 检索预拆长难句库（覆盖全部 8 篇内置示范文，每篇 5 句共 40 句）
 */
export function lookupPreanalyzedSentence(sentence: string): SentenceAnalysis | null {
  const key = sentence.trim().replace(/\s+/g, ' ').toLowerCase();
  return PREANALYZED_MAP.get(key) || null;
}
