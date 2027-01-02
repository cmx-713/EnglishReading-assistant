import { BookTag, DiscoveryArticle, PassageParagraph, ThemeDomainId } from '../types';

export interface ThemeDomainMeta {
  id: ThemeDomainId;
  label: string;
  shortLabel: string;
  description: string;
  bookUnits: string;
}

export const THEME_DOMAINS: ThemeDomainMeta[] = [
  {
    id: 'growth',
    label: '青春成长与人生抉择',
    shortLabel: '青春成长',
    description: '入学启航、专业认知、体育精神与人生意义抉择',
    bookUnits: 'B1 U1/U6 · B2 U2/U3 · B4 U5',
  },
  {
    id: 'humanities',
    label: '情感、人文与审美视野',
    shortLabel: '人文审美',
    description: '亲情友情、语言使命、跨文化行走与审美精神',
    bookUnits: 'B1 U2/U5 · B2 U1 · B3 U3 · B4 U2',
  },
  {
    id: 'mission',
    label: '时代楷模、家国担当与探索',
    shortLabel: '家国探索',
    description: '时代榜样、战略科学家、丝路远航与大国航天梦',
    bookUnits: 'B1 U3 · B2 U4 · B3 U2/U5',
  },
  {
    id: 'digital',
    label: '数字时代与智慧社会',
    shortLabel: '数字社会',
    description: '社交媒体边界、数字深度对话与未来智慧城市',
    bookUnits: 'B1 U4 · B3 U1 · B4 U1',
  },
  {
    id: 'economy',
    label: '经济、商业与劳动价值',
    shortLabel: '经济劳动',
    description: '理性消费观、劳动尊严、宏观经济与新时代创新',
    bookUnits: 'B2 U5 · B3 U4/U6 · B4 U3',
  },
  {
    id: 'sustainability',
    label: '极简生活、生态与全球挑战',
    shortLabel: '生态全球',
    description: '少即是多、人与自然共生、能源与全球粮食安全',
    bookUnits: 'B2 U6 · B4 U4/U6',
  },
];

export const BOOK_TAGS: BookTag[] = ['大英 1', '大英 2', '大英 3', '大英 4', '时文拓展'];

const CLAUSE_REGEX =
  /\b(which|that|who|whom|whose|wherever|whatever|although|though|while|whereas|because|unless|if|when|where)\b/gi;

function buildStructuredParagraphs(
  items: Array<{ text: string; translationZh: string; roleLabel: string; gistZh: string }>,
  prefix: string
): PassageParagraph[] {
  return items.map((item, pIdx) => {
    const sents = item.text
      .replace(/\s+/g, ' ')
      .trim()
      .split(/(?<=[.!?])\s+(?=[A-Z"“'])/)
      .map((s) => s.trim())
      .filter(Boolean);

    return {
      index: pIdx,
      roleLabel: item.roleLabel,
      gistZh: item.gistZh,
      translationZh: item.translationZh,
      sentences: sents.map((text, sIdx) => {
        const words = text.split(/\s+/).length;
        const commas = (text.match(/,/g) || []).length;
        const hits = (text.match(CLAUSE_REGEX) || []).length;
        const difficulty = Math.min(
          5,
          Math.max(1, Math.round(words / 10 + commas * 0.55 + hits * 0.75))
        );
        const isComplex = difficulty >= 3 || words >= 20;
        const startsWithTurn =
          /^(However|Nevertheless|Yet|But|Therefore|Consequently|Ultimately|Instead)\b/i.test(text);
        return {
          id: `${prefix}-p${pIdx}-s${sIdx}`,
          paragraphIndex: pIdx,
          text,
          isComplex,
          isTopicSentence: sIdx === 0 || startsWithTurn,
          difficulty,
          tag:
            hits >= 2
              ? '多从句嵌套'
              : commas >= 2
                ? '多修饰/非谓语'
                : isComplex
                  ? '长难句'
                  : undefined,
        };
      }),
    };
  });
}

function makeCatalogArticle(spec: {
  id: string;
  title: string;
  titleZh: string;
  hookZh: string;
  themeDomain: ThemeDomainId;
  bookTag: BookTag;
  unitRef: string;
  cefrLevel: 'B1' | 'B2' | 'C1';
  sourceLabel: string;
  keyExpressions: string[];
  summaryZh: string;
  original: Array<{ text: string; translationZh: string; roleLabel: string; gistZh: string }>;
  b2Note: string;
  b2: Array<{ text: string; translationZh: string; roleLabel: string; gistZh: string }>;
  b1Note: string;
  b1: Array<{ text: string; translationZh: string; roleLabel: string; gistZh: string }>;
}): DiscoveryArticle {
  const rawText = spec.original.map((p) => p.text).join('\n\n');
  const wordCount = rawText.split(/\s+/).filter(Boolean).length;
  const readingMinutes = Math.max(2, Math.round(wordCount / 110));
  const paragraphs = buildStructuredParagraphs(spec.original, spec.id);

  return {
    id: spec.id,
    title: spec.title,
    titleZh: spec.titleZh,
    hookZh: spec.hookZh,
    themeDomain: spec.themeDomain,
    bookTag: spec.bookTag,
    unitRef: spec.unitRef,
    cefrLevel: spec.cefrLevel,
    readingMinutes,
    wordCount,
    sourceLabel: spec.sourceLabel,
    keyExpressions: spec.keyExpressions,
    passage: {
      id: spec.id,
      title: spec.title,
      titleZh: spec.titleZh,
      hookZh: spec.hookZh,
      keyExpressions: spec.keyExpressions,
      rawText,
      summaryZh: spec.summaryZh,
      logicFlow: spec.original.map((p, i) => `第 ${i + 1} 段 · ${p.roleLabel}：${p.gistZh}`),
      crossReferences: [],
      paragraphs,
      themeDomain: spec.themeDomain,
      bookTag: spec.bookTag,
      unitRef: spec.unitRef,
      cefrLevel: spec.cefrLevel,
      sourceLabel: spec.sourceLabel,
      adaptedVersions: {
        b2: {
          level: 'b2',
          noteZh: spec.b2Note,
          paragraphs: buildStructuredParagraphs(spec.b2, `${spec.id}-b2`),
        },
        b1: {
          level: 'b1',
          noteZh: spec.b1Note,
          paragraphs: buildStructuredParagraphs(spec.b1, `${spec.id}-b1`),
        },
      },
    },
  };
}

export const DISCOVERY_ARTICLES: DiscoveryArticle[] = [
  makeCatalogArticle({
    id: 'art-digital-dialogue',
    title: 'Always Connected, Yet Rarely Heard',
    titleZh: '时刻在线，却鲜少被真正听见',
    hookZh: '当“随时回复”取代了耐心的面对面倾听，大学生该如何在算法时代守住深度对话的能力？',
    themeDomain: 'digital',
    bookTag: '大英 3',
    unitRef: '配套 Book 3 · Unit 1',
    cefrLevel: 'B2',
    sourceLabel: '原创同主题拓展',
    keyExpressions: ['fragmented attention · 碎片化注意力', 'silent presence · 静默陪伴', 'deliberate boundaries · 有意识的边界'],
    summaryZh: '文章剖析了即时通讯带来的碎片化注意力困境，呼吁大学生建立有意识的数字边界，在深度对话中重建真实共情。',
    original: [
      {
        roleLabel: '现象切入',
        gistZh: '随时在线的便利反而悄悄侵蚀了面对面交谈的专注度。',
        text: 'Equipped with smartphones that buzz every few minutes, university students today enjoy unprecedented convenience in reaching friends across continents. Yet this constant connectivity often fosters an illusion of closeness while quietly eroding the patience required for genuine face-to-face conversation.',
        translationZh: '如今的大学生手握每隔几分钟就会震动的智能手机，在联系大洋彼岸的朋友方面享有前所未有的便利。然而，这种持续的连接感往往制造出一种亲密的假象，却在悄然侵蚀着真正面对面交谈所需的耐心。',
      },
      {
        roleLabel: '深层剖析',
        gistZh: '屏幕上的即时反馈让人习惯了“随时编辑自我”，回避真实对话中的不确定性。',
        text: 'Unlike digital messages, which allow us to edit our thoughts until they sound polished and safe, spoken dialogue unfolds in real time and demands full emotional presence. Whenever we glance at a glowing screen mid-sentence, we signal to the speaker that someone elsewhere deserves greater priority.',
        translationZh: '数字信息允许我们反复润色想法直到听起来妥帖安全，而口头对话则是在实时中展开的，需要全身心的情感投入。每当我们在对方说话中途瞥向发亮的屏幕，其实都在向说话者传递一个信号：远处的某个人比眼前人更值得优先关注。',
      },
      {
        roleLabel: '行动建议',
        gistZh: '技术本身无错，关键在于建立有意识的“离线时刻”。',
        text: 'Reclaiming meaningful conversation does not require abandoning technology altogether. Instead, students who intentionally set device-free hours during meals or group discussions frequently discover that unhurried listening deepens both mutual trust and independent thinking.',
        translationZh: '重拾有意义的对话并不需要彻底抛弃科技。相反，那些在用餐或小组讨论时有意识设定“无设备时段”的学生常常发现，从容不迫的倾听不仅能加深彼此信任，也能滋养独立思考。',
      },
    ],
    b2Note: '六级难度版：适度简化句首分词与长修饰链，保留核心书面词汇与清晰逻辑。',
    b2: [
      {
        roleLabel: '现象切入',
        gistZh: '智能手机带来即时联系，但也在削弱面对面交流的耐心。',
        text: 'With smartphones buzzing every few minutes, college students can easily contact friends around the world. However, staying online all the time often creates a false feeling of closeness and slowly weakens our patience for real face-to-face talks.',
        translationZh: '随着智能手机每隔几分钟就震动一次，大学生可以轻松联系世界各地的朋友。然而，时刻在线往往会制造虚假的亲近感，并慢慢削弱我们进行真正面对面交谈的耐心。',
      },
      {
        roleLabel: '深层剖析',
        gistZh: '真实对话需要当下专注，分心看手机会破坏尊重。',
        text: 'Text messages let us carefully edit our words before sending them, whereas real conversations happen live and require our full attention. When we check a bright screen while a friend is speaking, we quietly show that the online world matters more than the person beside us.',
        translationZh: '文字信息允许我们在发送前仔细修改措辞，而真实对话是即时发生的，需要我们全神贯注。当朋友说话时我们低头看亮起的屏幕，其实是在无声地表明：线上世界比身边的人更重要。',
      },
      {
        roleLabel: '行动建议',
        gistZh: '设定无手机时段，重新体会深度倾听的价值。',
        text: 'We do not need to give up digital tools to improve our communication. Instead, students who set phone-free time during meals or class discussions often find that calm listening builds stronger trust and clearer thinking.',
        translationZh: '改善沟通并不需要放弃数字工具。相反，在用餐或课堂讨论时设定无手机时段的学生常常会发现，平静的倾听能建立更牢固的信任和更清晰的思考。',
      },
    ],
    b1Note: '四级难度版：拆分为大一友好短句（12–16 词/句），替换低频词，保留全部观点。',
    b1: [
      {
        roleLabel: '现象切入',
        gistZh: '手机让联系变容易，却让面对面聊天变少。',
        text: 'Today, college students use smartphones all day. They can message friends in any country in one second. However, being online all the time does not always make us truly close. It often makes us less patient during real talks.',
        translationZh: '如今，大学生整天都在用智能手机。他们可以在一秒内给任何国家的朋友发消息。然而，时刻在线并不总能让我们真正亲近，反而常让我们在真实交谈中失去耐心。',
      },
      {
        roleLabel: '深层剖析',
        gistZh: '发消息可以修改，但面对面交流需要用心倾听。',
        text: 'When we send text messages, we have time to change our words. Real talk is different because it happens right now. If we look at our phones while a friend is talking, our friend may feel ignored.',
        translationZh: '发文字消息时，我们有时间修改用词。但真实交谈不同，它就发生在当下。如果朋友说话时我们看手机，朋友可能会觉得被忽视了。',
      },
      {
        roleLabel: '行动建议',
        gistZh: '吃饭和讨论时放下手机，信任和思考都会变好。',
        text: 'We do not have to stop using technology. We can simply put our phones away during meals and group talks. When we listen carefully, we build better trust and think more clearly.',
        translationZh: '我们不必停止使用科技。我们只需在吃饭和小组讨论时把手机收起来。当我们认真倾听时，我们能建立更好的信任，思考也会更清晰。',
      },
    ],
  }),

  makeCatalogArticle({
    id: 'art-space-relay',
    title: 'From Ancient Star Charts to Lunar Relay',
    titleZh: '从古人观星图到月球中继星',
    hookZh: '嫦娥探月工程为何频频用“鹊桥”“玉兔”命名？当浪漫神话遇见硬核航天工程，背后藏着怎样的团队精神？',
    themeDomain: 'mission',
    bookTag: '大英 3',
    unitRef: '配套 Book 3 · Unit 5',
    cefrLevel: 'B2',
    sourceLabel: '中国故事专题',
    keyExpressions: ['cultural continuity · 文化延续', 'precision engineering · 精密工程', 'collective resilience · 集体韧性'],
    summaryZh: '文章以中国探月工程的诗意命名切入，展现几代航天科研团队攻坚克难、将千年文化想象化为精密工程现实的历程。',
    original: [
      {
        roleLabel: '文化引入',
        gistZh: '中国探月工程把古老神话化作当代航天的文化标识。',
        text: 'When China named its lunar relay satellite Queqiao—the legendary magpie bridge from Chinese folklore—it bridged not only the communication gap to the far side of the Moon, but also thousands of years of cultural imagination and modern aerospace science.',
        translationZh: '当中国将月球中继卫星命名为“鹊桥”——这一源自中国民间传说的喜鹊之桥时，它架起的不仅是通往月球背面的通信桥梁，更连接了数千年的文化想象与现代航天科学。',
      },
      {
        roleLabel: '团队攻坚',
        gistZh: '每一次精密着陆背后，都是跨学科年轻团队对零失误的长期坚守。',
        text: 'Landing safely on the uncharted lunar far side demanded breakthroughs in autonomous navigation and thermal control that no mission had previously achieved. Behind every calm countdown stood thousands of young engineers who tested each component relentlessly, knowing that a single overlooked detail could jeopardize years of collective effort.',
        translationZh: '在未知的月球背面安全着陆，需要在自主导航与热控技术上实现前所未有的突破。每一次沉着冷静的倒计时背后，都站着成千上万名年轻工程师——他们不知疲倦地测试每一个部件，深知哪怕一个被忽视的细节，都可能危及多年集体努力的成果。',
      },
      {
        roleLabel: '精神升华',
        gistZh: '中国航天梦不仅是技术跨越，更是面向全人类的开放探索。',
        text: 'By sharing lunar samples and scientific payloads with international partners, China’s space program demonstrates that national ambition and global cooperation are not mutually exclusive. Exploration, at its finest, reminds humanity how much farther we can travel when curiosity is guided by responsibility.',
        translationZh: '通过与国际伙伴共享月球样品与科学载荷，中国航天计划证明了国家抱负与全球合作并非互斥。最崇高的探索提醒着全人类：当好奇心以责任感为指引，我们能够走得更远。',
      },
    ],
    b2Note: '六级难度版：简化复杂定语从句与插入语，突出航天术语与核心四级搭配。',
    b2: [
      {
        roleLabel: '文化引入',
        gistZh: '“鹊桥”中继星将中国传统神话与现代航天科技相连。',
        text: 'China named its lunar relay satellite Queqiao after a famous bridge in traditional Chinese folklore. This poetic name links ancient cultural dreams with modern space technology, while solving the signal challenge on the far side of the Moon.',
        translationZh: '中国以传统民间故事中著名的桥梁为月球中继卫星命名“鹊桥”。这一诗意的名字将古老的文化梦想与现代航天技术相连，同时解决了月球背面的信号难题。',
      },
      {
        roleLabel: '团队攻坚',
        gistZh: '年轻工程师通过反复测试攻克月背着陆难关。',
        text: 'Landing on the far side of the Moon required new breakthroughs in smart navigation and temperature control. Behind every smooth launch, thousands of young engineers tested every part carefully because even one tiny mistake could ruin years of teamwork.',
        translationZh: '在月球背面着陆需要在智能导航和温度控制方面取得新突破。每一次顺利发射背后，都有成千上万名年轻工程师仔细测试每个零件，因为哪怕一个小失误都可能毁掉多年的团队心血。',
      },
      {
        roleLabel: '精神升华',
        gistZh: '共享月球科研成果体现了合作共赢的探索精神。',
        text: 'By sharing lunar samples and research tools with global partners, China shows that national progress and international cooperation can go hand in hand. True space exploration shows how far humanity can reach when science serves everyone.',
        translationZh: '通过与全球伙伴共享月球样品和科研工具，中国展示了国家进步与国际合作可以携手并进。真正的太空探索表明，当科学服务于全人类时，我们能抵达多么遥远的地方。',
      },
    ],
    b1Note: '四级难度版：短句化表达，降低专业术语密度，方便大一学生流畅朗读与复述。',
    b1: [
      {
        roleLabel: '文化引入',
        gistZh: '“鹊桥”名字来自中国古老故事，用来帮助月球背面传信号。',
        text: 'China named its Moon satellite Queqiao. The name comes from an old Chinese story about a bridge in the sky. Today, this satellite sends signals from the far side of the Moon back to Earth. It joins old Chinese culture with modern science.',
        translationZh: '中国将月球卫星命名为“鹊桥”。这个名字来自中国关于天上桥梁的古老故事。如今，这颗卫星把月球背面的信号传回地球，把古老的中国文化与现代科学结合在了一起。',
      },
      {
        roleLabel: '团队攻坚',
        gistZh: '年轻工程师一遍遍检查零件，齐心协力完成任务。',
        text: 'Landing on the far side of the Moon was very hard. No country had done it before. Thousands of young engineers worked together day and night. They checked every small part carefully so the mission could succeed.',
        translationZh: '在月球背面着陆非常困难，此前没有任何国家做到过。成千上万名年轻工程师日夜合作，仔细检查每一个小零件，确保任务顺利成功。',
      },
      {
        roleLabel: '精神升华',
        gistZh: '中国与世界分享月球样本，共同探索宇宙。',
        text: 'China also shares Moon samples and research data with scientists from other countries. Space exploration is not just a race. When people work together with responsibility, all of humanity moves forward.',
        translationZh: '中国还与其他国家的科学家分享月球样本和研究数据。太空探索不仅仅是一场竞赛。当人们怀着责任感携手合作时，全人类都会向前迈进。',
      },
    ],
  }),

  makeCatalogArticle({
    id: 'art-fresh-start-habits',
    title: 'Small Systems Beat Grand Resolutions',
    titleZh: '微小的系统，胜过宏大的新年计划',
    hookZh: '大一入学立下的早起背词计划，为什么常在第三周失效？心理学研究揭示了坚持下去的真正秘密。',
    themeDomain: 'growth',
    bookTag: '大英 1',
    unitRef: '配套 Book 1 · Unit 1',
    cefrLevel: 'B1',
    sourceLabel: '原创同主题拓展',
    keyExpressions: ['fresh start effect · 全新开始效应', 'sustainable routine · 可持续日常', 'compound progress · 复利式进步'],
    summaryZh: '文章结合大一新生适应期特点，对比“宏大目标”与“微小日常系统”，鼓励学生通过低门槛稳定习惯实现长期成长。',
    original: [
      {
        roleLabel: '校园现象',
        gistZh: '大学新起点激发了高涨热情，但过高的目标往往难以持久。',
        text: 'Stepping onto a university campus for the first time inspires nearly every freshman to draft an ambitious list of goals: mastering fluent English, reading thirty books, and exercising at dawn. Yet by the middle of the semester, most of those grand promises quietly fade under the weight of daily coursework.',
        translationZh: '初次踏入大学校园，几乎每位大一新生都会写下一份雄心勃勃的目标清单：练就流利英语、读完三十本书、清晨坚持锻炼。然而到了学期中段，这些宏大的承诺大多会在繁重的日常课业下悄然褪色。',
      },
      {
        roleLabel: '心理学机制',
        gistZh: '真正起作用的是降低启动摩擦的“日常小系统”，而非一时意志力。',
        text: 'Behavioral researchers point out that lasting growth rarely depends on heroic willpower; rather, it grows out of small, repeatable systems that lower the barrier to starting. Reading just one short English article after breakfast may feel modest on day one, yet across an academic year those quiet minutes accumulate into remarkable confidence.',
        translationZh: '行为研究者指出，持久的成长很少依赖于惊人的意志力，而是源于能够降低启动门槛的微小、可重复系统。每天早饭后只读一篇英文短文，第一天看来或许微不足道，但贯穿整个学年，这些安静的片刻会累积出惊人的自信。',
      },
      {
        roleLabel: '成长启示',
        gistZh: '把“全新起点”变成每一天都可以重新开始的温柔节奏。',
        text: 'A fresh start is therefore not a single dramatic morning in September, but a flexible mindset you can return to whenever you stumble. When students shift their focus from being perfect to simply showing up, college becomes a space for steady self-discovery.',
        translationZh: '因此，全新起点并不是九月里某一个轰轰烈烈的清晨，而是一种无论何时受挫都能随时重启的弹性心态。当学生把注意力从“追求完美”转向“坚持到场”，大学就会成为稳步探索自我的广阔天地。',
      },
    ],
    b2Note: '六级难度版：保留清晰过渡逻辑与高频动词搭配，适合作为大一下学期过渡精读。',
    b2: [
      {
        roleLabel: '校园现象',
        gistZh: '新生入学常定下宏大计划，但学期中容易放弃。',
        text: 'Entering college for the first time encourages many freshmen to make big plans, such as speaking fluent English, reading dozens of books, and waking up early every day. However, by mid-semester, most of these big goals slowly disappear because of busy classes.',
        translationZh: '初次进入大学会激励许多新生制定宏大计划，比如练就流利英语、读几十本书、每天早起。然而到学期中，由于课程繁忙，大多数宏大目标都慢慢消失了。',
      },
      {
        roleLabel: '心理学机制',
        gistZh: '可重复的小习惯比单纯靠意志力更有效。',
        text: 'Researchers explain that real progress seldom comes from strong willpower alone. Instead, it comes from small daily habits that are easy to begin. Reading one short English passage after breakfast seems tiny at first, yet over a whole year those minutes build real skill and confidence.',
        translationZh: '研究者解释说，真正的进步很少单靠强大的意志力，而是来自容易开始的日常小习惯。早饭后读一篇英文短文起初看起来微不足道，但一整年下来，这些时间会积累出扎实的能力和自信。',
      },
      {
        roleLabel: '成长启示',
        gistZh: '不追求完美，允许自己随时重新出发。',
        text: 'So a fresh start is not just one exciting day in September. It is a calm attitude that helps you begin again whenever you fall behind. When students care more about steady effort than perfection, college turns into a rewarding journey.',
        translationZh: '所以，全新起点不仅仅是九月里令人兴奋的一天，更是一种在你落后时帮你重新开始的平和心态。当学生更看重持续努力而非完美时，大学就会变成一段收获满满的旅程。',
      },
    ],
    b1Note: '四级难度版：简短明快的大一入门句型，零生僻词压力。',
    b1: [
      {
        roleLabel: '校园现象',
        gistZh: '大一新生计划很多，但很难一直坚持。',
        text: 'New college students often make big plans in September. They want to read thirty books, run every morning, and learn English fast. However, busy homework soon makes these big plans hard to keep.',
        translationZh: '大一新生九月常定下宏大计划。他们想读三十本书、每天晨跑、快速学好英语。然而，繁忙的作业很快让这些大计划难以坚持。',
      },
      {
        roleLabel: '心理学机制',
        gistZh: '每天十分钟的小习惯更容易坚持并带来改变。',
        text: 'Experts say small daily habits work better than big promises. For example, reading one short English story after breakfast is easy to start. After one year, those ten minutes every day can make a huge difference.',
        translationZh: '专家说每天的小习惯比宏大的承诺更管用。比如，早饭后读一篇简短的英文故事很容易开始。一年后，每天这十分钟会带来巨大的变化。',
      },
      {
        roleLabel: '成长启示',
        gistZh: '只要每天坚持一小步，随时都是新的开始。',
        text: 'A fresh start can happen on any day, not only on the first day of school. You do not need to be perfect. Just take one small step each day, and you will see real growth.',
        translationZh: '全新起点可以发生在任何一天，而不仅仅是开学第一天。你不需要做到完美。每天只需迈出一小步，就能看到真正的成长。',
      },
    ],
  }),

  makeCatalogArticle({
    id: 'art-humanities-ai',
    title: 'Why the Humanities Still Anchor the AI Era',
    titleZh: '人工智能时代，人文学科为何依然是锚点',
    hookZh: '当代码和数据分析越来越快，学文科或修人文通识课过时了吗？看看技术专家为何反而强调“提出好问题”的能力。',
    themeDomain: 'growth',
    bookTag: '大英 2',
    unitRef: '配套 Book 2 · Unit 2',
    cefrLevel: 'B2',
    sourceLabel: '原创同主题拓展',
    keyExpressions: ['interdisciplinary bridge · 跨学科桥梁', 'ethical judgment · 伦理判断', 'asking the right question · 提出真问题'],
    summaryZh: '文章回应“人文学科是否过时”的校园热议，指出在 AI 擅长快速生成答案的今天，人文素养所赋予的价值判断与提问力愈发珍贵。',
    original: [
      {
        roleLabel: '现实争议',
        gistZh: '面对技术浪潮，许多大学生怀疑人文学科是否还有实用价值。',
        text: 'As artificial intelligence reshapes industries from medicine to finance, many undergraduates wonder whether studying literature, history, or philosophy still offers practical value in a fiercely competitive job market.',
        translationZh: '随着人工智能重塑从医疗到金融的各个行业，许多本科生开始怀疑：在竞争激烈的就业市场中，学习文学、历史或哲学是否还具有实用价值。',
      },
      {
        roleLabel: '核心论证',
        gistZh: '机器擅长高效计算与给答案，但人类需要靠人文思维定义目标与伦理边界。',
        text: 'While algorithms excel at spotting patterns in massive datasets, they cannot decide which social problems deserve priority or how technological power should be fairly distributed. History trains students to recognize how past innovations transformed communities, whereas literature nurtures the empathy required to understand lives far different from our own.',
        translationZh: '尽管算法擅长在海量数据中发现规律，但它们无法决定哪些社会问题应当优先解决，也无法判断技术力量应如何公平分配。历史训练学生洞察过往创新如何改变社会，而文学则滋养着理解迥异人生所需的共情力。',
      },
      {
        roleLabel: '跨界融合',
        gistZh: '未来的竞争力属于“懂技术工具 + 有文化判断”的复合型青年。',
        text: 'Rather than viewing science and the humanities as rival camps, forward-looking universities increasingly treat them as complementary lenses. Graduates who combine technical fluency with ethical reflection are best positioned to guide innovation toward human well-being.',
        translationZh: '前瞻性的大学不再将科学与人文视为对立阵营，而是日益将其视为互补的视角。那些兼具技术熟练度与伦理反思力的毕业生，最有可能引领创新走向增进人类福祉的方向。',
      },
    ],
    b2Note: '六级难度版：保留清晰对比论证（while / rather than），适合大二四级备考精读。',
    b2: [
      {
        roleLabel: '现实争议',
        gistZh: 'AI 兴起后，不少学生担心文科与人文课程不再实用。',
        text: 'As AI changes industries like medicine and finance, many college students ask whether studying history, literature, or philosophy is still useful in today’s competitive job market.',
        translationZh: '随着人工智能改变医疗和金融等行业，许多大学生都在问，在如今竞争激烈的就业市场中，学习历史、文学或哲学是否还有用。',
      },
      {
        roleLabel: '核心论证',
        gistZh: '算法能找规律，但不能替代人类的伦理选择与共情力。',
        text: 'Algorithms are great at analyzing huge amounts of data, yet they cannot decide which human problems matter most or what is fair. History teaches us how earlier inventions changed society, while literature builds our ability to understand different people and cultures.',
        translationZh: '算法非常擅长分析海量数据，但它们无法决定哪些人类问题最重要，也无法判断什么是公平。历史教会我们早期的发明如何改变社会，而文学培养了我们理解不同人群和文化的能力。',
      },
      {
        roleLabel: '跨界融合',
        gistZh: '科技与人文并非对立，复合型人才更具长远优势。',
        text: 'Instead of seeing science and the humanities as opposites, modern universities treat them as partners. Students who learn both digital skills and ethical thinking will be ready to use technology wisely.',
        translationZh: '现代大学不再把科学与人文看作对立面，而是把它们视为伙伴。同时掌握数字技能与伦理思考的学生，将有能力明智地运用科技。',
      },
    ],
    b1Note: '四级难度版：简明句式呈现“科技 vs 人文”双向观点，便于课堂口语讨论借鉴。',
    b1: [
      {
        roleLabel: '现实争议',
        gistZh: 'AI 越来越强，很多学生不确定学人文有没有用。',
        text: 'AI is changing many jobs today. Because of this, some college students wonder if subjects like history and literature are still useful for their future.',
        translationZh: '如今 AI 正在改变许多工作。正因如此，一些大学生想知道历史、文学这类学科对未来是否还有用。',
      },
      {
        roleLabel: '核心论证',
        gistZh: '电脑算得快，但只有人懂得公平与理解他人。',
        text: 'Computers can study data very fast, but they cannot tell right from wrong. History helps us learn from the past. Literature helps us understand other people’s feelings and cultures.',
        translationZh: '电脑可以很快地分析数据，但它们分不清是非对错。历史帮我们以史为鉴，文学帮我们理解他人的感受和文化。',
      },
      {
        roleLabel: '跨界融合',
        gistZh: '既懂技术又懂人文的学生更有竞争力。',
        text: 'Science and the humanities should work together. Students who understand both technology and human values can build a better world.',
        translationZh: '科学与人文应当携手合作。既懂技术又懂人类价值的学生，能够建设一个更美好的世界。',
      },
    ],
  }),

  makeCatalogArticle({
    id: 'art-craft-work',
    title: 'Finding Pride in Everyday Craftsmanship',
    titleZh: '在日常匠心中找回工作的尊严',
    hookZh: '同样是日复一日的工作，为什么有人觉得只是谋生，有人却能做出令人敬佩的“工匠精神”？',
    themeDomain: 'economy',
    bookTag: '大英 3',
    unitRef: '配套 Book 3 · Unit 4',
    cefrLevel: 'B2',
    sourceLabel: '原创同主题拓展',
    keyExpressions: ['sense of ownership · 主人翁意识', 'quiet mastery · 沉静的精湛技艺', 'dignity of labor · 劳动尊严'],
    summaryZh: '文章探讨“谋生型劳动者”与“创造型工匠”的心态差异，揭示专注打磨细节如何赋予普通岗位持久的成就感。',
    original: [
      {
        roleLabel: '现象对比',
        gistZh: '决定工作体验的往往不是岗位光环，而是投入其中的态度。',
        text: 'Two people may perform nearly identical tasks each morning, yet one counts the minutes until quitting time while the other treats every detail as a signature of personal pride. The difference rarely lies in the prestige of the job title alone, but in whether the worker perceives purpose in what they create.',
        translationZh: '两个人每天早晨可能从事着几乎完全相同的工作，但一个人只是数着分钟盼下班，另一个人却把每个细节都视作个人自豪感的签名。这种差异很少单单取决于头衔的光鲜程度，而在于劳动者能否在自己创造的成果中看见意义。',
      },
      {
        roleLabel: '匠心内核',
        gistZh: '工匠精神不是墨守成规，而是持续精进手艺与服务他人的自觉。',
        text: 'Across workshops, hospitals, and laboratories, quiet mastery emerges when individuals refuse to settle for “good enough.” Whether restoring an ancient ceramic bowl or debugging a piece of public-service software, paying deliberate attention to quality transforms routine labor into a form of civic contribution.',
        translationZh: '在工坊、医院与实验室里，当个体拒绝满足于“差不多就行”时，沉静的精湛技艺便由此诞生。无论是修复一只古老的瓷碗，还是调试一段公共服务软件，对品质的刻意打磨都能将日常劳作转化为对社会的贡献。',
      },
      {
        roleLabel: '青年启示',
        gistZh: '无论未来走向哪个专业领域，尊重劳动细节都是成长的起点。',
        text: 'For university students preparing to enter a rapidly shifting economy, cultivating craftsmanship begins long before graduation. Treating a lab report, a team presentation, or a volunteer shift with genuine care builds the inner satisfaction that no paycheck alone can buy.',
        translationZh: '对于即将步入瞬息万变经济环境的大学生而言，涵养工匠精神远在毕业之前就开始了。以真诚的用心对待一份实验报告、一次小组展示或一次志愿值守，能建立起任何薪水本身都无法买到的内在满足感。',
      },
    ],
    b2Note: '六级难度版：保留核心词 craftsmanship / prestige / civic contribution 的自然语境。',
    b2: [
      {
        roleLabel: '现象对比',
        gistZh: '相同的岗位，因为态度不同而产生截然不同的成就感。',
        text: 'Two people can do almost the same job every day, yet one waits eagerly for the workday to end while the other takes real pride in every detail. The difference usually depends not on a fancy title, but on whether we see meaning in our work.',
        translationZh: '两个人每天可以做几乎同样的工作，但一个人急切地盼着下班，另一个人却为每个细节感到由衷自豪。这种区别通常不在于光鲜的头衔，而在于我们能否在工作中看见意义。',
      },
      {
        roleLabel: '匠心内核',
        gistZh: '拒绝“差不多”，把每项普通工作都当成服务社会的作品。',
        text: 'In workshops, hospitals, and labs, true skill grows when people refuse to stop at “good enough.” Whether repairing an old vase or improving a public app, caring about quality turns ordinary labor into valuable service to society.',
        translationZh: '在工坊、医院和实验室里，当人们拒绝止步于“差不多就行”时，真正的技艺就会成长。无论是修复古花瓶还是改进公共软件，注重品质都能把普通劳动变成服务社会的宝贵贡献。',
      },
      {
        roleLabel: '青年启示',
        gistZh: '在校园里认真对待每一次作业与实践，就是培养匠心的开始。',
        text: 'College students do not need to wait until graduation to practice craftsmanship. Doing a lab report, a group project, or volunteer work carefully brings a deep pride that money alone cannot provide.',
        translationZh: '大学生不必等到毕业才去践行工匠精神。认真完成一份实验报告、一次小组项目或志愿服务，能带来单靠金钱无法提供的深层自豪感。',
      },
    ],
    b1Note: '四级难度版：用日常易懂短句讲清“劳动尊严与工匠精神”，适合口语复述。',
    b1: [
      {
        roleLabel: '现象对比',
        gistZh: '同样一份工作，心态不同感受就完全不同。',
        text: 'Two workers can do the same job every day. One feels bored and watches the clock. The other cares about every small detail and feels proud. The key difference is how they see the meaning of their work.',
        translationZh: '两位员工可以每天做同样的工作。一个觉得无聊一直看表，另一个在意每个小细节并感到自豪。关键区别在于他们如何看待工作的意义。',
      },
      {
        roleLabel: '匠心内核',
        gistZh: '用心把小事做好，普通工作也很有价值。',
        text: 'Great craft happens when people do not stop at “just okay.” A doctor, a craftsperson, or a software coder can all help society by doing careful work.',
        translationZh: '当人们不止步于“还行吧”时，伟大的匠心就诞生了。医生、手艺人或程序员，都能通过认真的工作帮助社会。',
      },
      {
        roleLabel: '青年启示',
        gistZh: '从认真做好每一次课程任务开始培养匠心。',
        text: 'As students, we can practice this spirit right now. When we take care with our homework and team projects, we feel real joy that money alone cannot bring.',
        translationZh: '作为学生，我们现在就能践行这种精神。当我们用心对待作业和小组项目时，会收获单靠金钱买不到的真正喜悦。',
      },
    ],
  }),

  makeCatalogArticle({
    id: 'art-slow-travel',
    title: 'Seeing Beyond the Checklist: The Art of Slow Travel',
    titleZh: '走出打卡清单：慢旅行的观察艺术',
    hookZh: '一天逛八个景点的“特种兵打卡”，真的让我们看懂了一座城市吗？慢下来或许能遇见更真实的文化肌理。',
    themeDomain: 'humanities',
    bookTag: '大英 3',
    unitRef: '配套 Book 3 · Unit 3',
    cefrLevel: 'B2',
    sourceLabel: '原创同主题拓展',
    keyExpressions: ['cultural texture · 文化肌理', 'hurried itinerary · 匆忙行程', 'active observation · 主动观察'],
    summaryZh: '文章对比“清单式打卡游”与“沉浸式慢旅行”，指出放慢脚步与当地生活产生真实互动，才能拓宽跨文化认知边界。',
    original: [
      {
        roleLabel: '旅行反思',
        gistZh: '社交媒体催生了紧赶慢赶的“景点打卡”，让人无暇真正感受当地。',
        text: 'Guided by viral travel checklists, many young travelers sprint from one landmark to another, capturing identical sunset photos before rushing to the next train. Although their albums look impressive, they often return home exhausted, carrying little memory of how the city actually sounded or smelled.',
        translationZh: '在爆款旅行清单的指引下，许多年轻游客从一个地标冲向另一个地标，拍下千篇一律的日落照片后便匆忙赶往下一班列车。尽管相册看起来令人艳羡，他们回家时却常常精疲力竭，对那座城市真实的声音与气息几乎毫无记忆。',
      },
      {
        roleLabel: '慢游价值',
        gistZh: '慢旅行鼓励走进街巷市场与普通人交谈，读懂文化肌理。',
        text: 'Slow travel proposes a quieter alternative: spending an unhurried afternoon in a neighborhood market, chatting with a local bookseller, or noticing how architectural styles reflect centuries of regional history. When we stop trying to consume every attraction, ordinary moments begin to reveal rich cultural texture.',
        translationZh: '慢旅行提出了一种更沉静的替代方案：在社区菜市场度过一个从容的下午，和当地书店老板聊聊天，或者观察建筑风格如何折射出数百年来的地域历史。当我们不再试图“消费”每一个景点，平凡的瞬间便开始展现丰厚的文化肌理。',
      },
      {
        roleLabel: '认知成长',
        gistZh: '旅行真正的收获，是用新视角重新审视自己的日常世界。',
        text: 'Ultimately, the deepest reward of crossing geographical borders is not collecting stamps in a passport, but challenging our own unspoken assumptions. By observing unfamiliar ways of living with curiosity and respect, travelers return with sharper eyes for the beauty hidden in their own hometowns.',
        translationZh: '归根结底，跨越地理边界最深厚的馈赠并非在护照上集齐印章，而是打破自己习以为常的固有预设。怀着好奇与尊重去观察陌生的生活方式，旅行者归来时，也会拥有一双更能发现故乡隐秘之美的敏锐眼睛。',
      },
    ],
    b2Note: '六级难度版：保留清晰段落对比与跨文化高频表达。',
    b2: [
      {
        roleLabel: '旅行反思',
        gistZh: '赶行程拍同款照片，常让人忽略城市真实面貌。',
        text: 'Following popular online lists, many young tourists hurry from one famous spot to another to take similar photos. Their photo albums look great, yet they often go home tired and remember very little about real local life.',
        translationZh: '跟着热门网络清单，许多年轻游客从一个著名景点赶往另一个景点拍相似的照片。他们的相册很好看，但回家时往往很累，对真实的当地生活却所记无几。',
      },
      {
        roleLabel: '慢游价值',
        gistZh: '走进社区市场与书店，才能体会城市背后的文化故事。',
        text: 'Slow travel offers a calmer way: walking through a local street market, talking with a shop owner, or noticing how old buildings tell local history. Once we stop rushing, simple daily scenes show us real culture.',
        translationZh: '慢旅行提供了一种更平静的方式：逛逛当地街市、和店主聊聊天，或者留意老建筑如何讲述地方历史。一旦不再赶路，简单的日常场景就会向我们展现真正的文化。',
      },
      {
        roleLabel: '认知成长',
        gistZh: '尊重多元生活，归来后也能重新发现家乡之美。',
        text: 'In the end, the best gift of travel is not collecting tickets, but opening our minds. When we watch different lifestyles with respect, we also learn to notice the quiet beauty in our own hometowns.',
        translationZh: '说到底，旅行最好的礼物不是收集票根，而是打开眼界。当我们怀着尊重观察不同的生活方式时，也会学会发现自己家乡沉静的美。',
      },
    ],
    b1Note: '四级难度版：轻松流畅的旅行话题短句，适合口语与写作模仿。',
    b1: [
      {
        roleLabel: '旅行反思',
        gistZh: '匆忙打卡拍照容易让人疲惫，记不住真正的风景。',
        text: 'Many young travelers follow online lists and visit too many places in one day. They take nice photos, but they feel very tired and forget what the city really felt like.',
        translationZh: '许多年轻游客跟着网上清单一天去太多地方。他们拍了好看的照片，却感到非常疲惫，忘了那座城市真正的感觉。',
      },
      {
        roleLabel: '慢游价值',
        gistZh: '放慢脚步逛市场、聊聊天，更能了解当地文化。',
        text: 'Slow travel is different. You can walk in a small street market, talk with local people, and enjoy a quiet afternoon. These small moments help you understand real local culture.',
        translationZh: '慢旅行则不同。你可以逛逛小街市，和当地人聊聊天，享受一个安静的下午。这些小瞬间能帮你理解真正的当地文化。',
      },
      {
        roleLabel: '认知成长',
        gistZh: '带着尊重看世界，也能发现身边的美。',
        text: 'Good travel opens our minds. When we respect different ways of living, we come home with fresh eyes and love our own hometown even more.',
        translationZh: '好的旅行能打开我们的眼界。当我们尊重不同的生活方式，归来时便拥有了全新的眼光，也会更爱自己的家乡。',
      },
    ],
  }),

  makeCatalogArticle({
    id: 'art-green-campus',
    title: 'Reimagining Cities Through Sponge Design',
    titleZh: '用“海绵设计”重塑与自然共生的城市',
    hookZh: '暴雨来袭时，现代城市为何常常“看海”？中国的“海绵城市”理念如何把钢筋水泥变成会呼吸的生态系统？',
    themeDomain: 'sustainability',
    bookTag: '大英 4',
    unitRef: '配套 Book 4 · Unit 1 & Unit 4',
    cefrLevel: 'C1',
    sourceLabel: '时文专题 · 生态与城市',
    keyExpressions: ['permeable pavement · 透水路面', 'ecological resilience · 生态韧性', 'working with nature · 顺应自然'],
    summaryZh: '文章以中国“海绵城市”实践为例，阐述从“硬性排水对抗自然”到“柔性蓄水顺应自然”的城市生态转型。',
    original: [
      {
        roleLabel: '城市痛点',
        gistZh: '传统不透水路面在极端降雨面前日益脆弱。',
        text: 'For decades, rapid urbanization favored vast expanses of concrete and asphalt designed to rush rainwater away as quickly as possible. However, as extreme downpours grow more frequent worldwide, rigid pipe networks are increasingly overwhelmed, turning busy avenues into sudden rivers while leaving underground aquifers depleted.',
        translationZh: '几十年来，快速城市化偏爱大面积铺设混凝土与沥青，试图以最快速度把雨水排走。然而，随着全球极端暴雨日益频繁，僵硬的地下管网愈发不堪重负，不仅让繁忙大道瞬间成河，也使地下水层日益枯竭。',
      },
      {
        roleLabel: '中国方案',
        gistZh: '海绵城市通过透水铺装、湿地公园等柔性设施实现雨水“渗、滞、蓄、用”。',
        text: 'In response, Chinese urban planners have pioneered the “sponge city” model, which replaces impervious surfaces with permeable pavements, sunken rain gardens, and restored wetlands. Rather than treating stormwater as a nuisance to be expelled, these living landscapes absorb, filter, and store rainfall naturally for later use during dry seasons.',
        translationZh: '作为回应，中国城市规划者率先探索出“海绵城市”模式，用透水铺装、下沉式雨水花园与修复湿地取代不透水地面。这些富有生命力的景观不再把暴雨视作必须排走的麻烦，而是自然地吸收、过滤并储存雨水，以备旱季之用。',
      },
      {
        roleLabel: '生态哲思',
        gistZh: '真正的智慧城市不仅靠传感器，更靠顺应自然规律的生态智慧。',
        text: 'The success of sponge corridors in cities from Wuhan to Shenzhen illustrates a broader shift in ecological thinking: durable resilience comes not from conquering nature with thicker walls, but from designing human habitats that breathe alongside natural cycles.',
        translationZh: '从武汉到深圳，海绵生态廊道的成功折射出生态思维的深层转向：持久的韧性并非来自筑起更厚的高墙去征服自然，而是来自设计出能够与自然循环同频呼吸的人类栖居地。',
      },
    ],
    b2Note: '六级难度版：保留 sponge city 与生态词汇，拆解高难度 C1 复合句。',
    b2: [
      {
        roleLabel: '城市痛点',
        gistZh: '大面积水泥路面导致暴雨内涝与地下水减少。',
        text: 'For many years, fast-growing cities covered the ground with concrete to drain rainwater quickly. Yet when heavy storms hit more often today, old drainage pipes easily overflow, causing street floods while leaving little water underground.',
        translationZh: '多年来，快速发展的城市用混凝土覆盖地面以求快速排水。然而如今暴雨更加频繁，旧排水管极易溢流，既导致街道内涝，又让地下存水越来越少。',
      },
      {
        roleLabel: '中国方案',
        gistZh: '海绵城市用透水地面与湿地花园自然蓄水净水。',
        text: 'To solve this, Chinese planners developed the “sponge city” idea. They build water-friendly pavements, rain gardens, and wetlands so the city can absorb, clean, and save rainwater for dry months instead of wasting it.',
        translationZh: '为解决这一问题，中国规划者提出了“海绵城市”理念。他们修建透水路面、雨水花园和湿地，让城市能够吸收、净化并储存雨水供旱季使用，而不是白白浪费。',
      },
      {
        roleLabel: '生态哲思',
        gistZh: '城市韧性源于顺应自然而非对抗自然。',
        text: 'Projects in cities like Wuhan and Shenzhen teach us an important lesson: true urban strength comes not from fighting nature with concrete walls, but from building cities that work together with natural cycles.',
        translationZh: '武汉、深圳等地的项目给我们上了重要一课：真正的城市韧性不是来自用水泥墙对抗自然，而是来自建设与自然循环协同共生的城市。',
      },
    ],
    b1Note: '四级难度版：用简洁直观的短句讲清“海绵城市”原理，零专业阅读障碍。',
    b1: [
      {
        roleLabel: '城市痛点',
        gistZh: '水泥路不透水，下大雨时街道容易积水。',
        text: 'Many modern cities have too many hard concrete roads. When heavy rain falls, water cannot go into the soil. As a result, streets quickly flood, and underground water is not refilled.',
        translationZh: '许多现代城市有太多坚硬的水泥路。下大雨时，雨水渗不进土壤。结果街道很快积水，地下水也得不到补充。',
      },
      {
        roleLabel: '中国方案',
        gistZh: '海绵城市像海绵一样吸水，旱季再拿出来用。',
        text: 'China created the “sponge city” design to help. Planners add parks, wetlands, and special roads that let rain pass through. Like a sponge, the city holds clean rainwater and uses it later in dry seasons.',
        translationZh: '中国提出了“海绵城市”设计来应对。规划者修建公园、湿地和能透水的特殊路面。就像海绵一样，城市把干净的雨水存起来，留到旱季使用。',
      },
      {
        roleLabel: '生态哲思',
        gistZh: '与自然和谐共处，城市才能更安全宜居。',
        text: 'Cities such as Wuhan and Shenzhen show that this idea works well. To build safer cities, humans should work with nature instead of fighting against it.',
        translationZh: '武汉和深圳等城市证明这一理念非常有效。要建设更安全的城市，人类应当顺应自然，而不是与自然对抗。',
      },
    ],
  }),

  makeCatalogArticle({
    id: 'art-youth-innovators',
    title: 'How Young Chinese Makers Turn Tradition into Global Design',
    titleZh: '中国青年创客如何把传统工艺变成世界设计',
    hookZh: '当非遗织锦、竹编与现代工业设计相遇，新一代青年创业者为何既赢得了市场，又讲好了中国文化故事？',
    themeDomain: 'economy',
    bookTag: '时文拓展',
    unitRef: '配套 Book 4 · Unit 3',
    cefrLevel: 'B2',
    sourceLabel: '每日时文 · 青年与创新',
    keyExpressions: ['cultural heritage · 文化遗产', 'modern functionality · 现代实用性', 'authentic storytelling · 真诚叙事'],
    summaryZh: '文章聚焦当代中国青年设计创业者，展现他们如何用现代功能性与真诚叙事激活传统手工艺，实现商业价值与文化传承双赢。',
    original: [
      {
        roleLabel: '新潮现象',
        gistZh: '越来越多中国青年创客正从传统文化中汲取现代设计灵感。',
        text: 'Across studios in Hangzhou, Chengdu, and Ningxia, a new generation of young Chinese designers is breathing fresh commercial life into centuries-old crafts. Rather than locking heritage pieces behind museum glass, they weave traditional motifs and natural materials into everyday bags, lighting, and wearable tech.',
        translationZh: '在杭州、成都乃至宁夏的众多工作室里，新一代中国青年设计师正为传承数百年的传统工艺注入崭新的商业活力。他们不再把非遗器物锁在博物馆玻璃柜后，而是将传统纹样与天然材质融入日常包袋、灯具与可穿戴科技之中。',
      },
      {
        roleLabel: '成功密码',
        gistZh: '打动海内外消费者的关键，是“当代实用功能 + 真诚文化故事”的结合。',
        text: 'What distinguishes these startups from short-lived trends is their refusal to rely on superficial nostalgia. By pairing rural artisans with modern supply chains and ergonomic design, young founders ensure that each product earns loyalty through genuine durability before its cultural story ever needs to be told.',
        translationZh: '使这些初创品牌区别于昙花一现潮流的，是它们拒绝依赖流于表面的怀旧噱头。通过将乡村手艺人、现代供应链与人体工学设计相结合，年轻创业者确保每件产品在讲述文化故事之前，先以扎实耐用的品质赢得认可。',
      },
      {
        roleLabel: '时代意义',
        gistZh: '文化自信与商业创新相互成就，让中国故事以更自然的方式走向世界。',
        text: 'As these creations travel through international design fairs and digital storefronts, they offer a vivid example of how business success in the new age can align profit with cultural continuity—inviting global audiences to experience Chinese aesthetics through objects they truly love to use.',
        translationZh: '当这些作品亮相国际设计展与线上商店，它们生动诠释了新时代的商业成功如何让商业收益与文化传承同向而行——邀请全球受众通过自己真心爱用的日常好物，自然地感受中国美学。',
      },
    ],
    b2Note: '六级难度版：保留清晰因果与创业主题表达，适合大二跨专业拓展精读。',
    b2: [
      {
        roleLabel: '新潮现象',
        gistZh: '年轻设计师正把传统工艺融入现代日常用品。',
        text: 'In studios across China, a new wave of young designers is bringing old traditional crafts back into modern life. Instead of keeping heritage only in museums, they use traditional patterns and natural materials to create everyday bags, lamps, and tech accessories.',
        translationZh: '在中国各地的工作室里，新一代年轻设计师正把古老的传统工艺带回现代生活。他们不再把非遗只留在博物馆里，而是运用传统纹样和天然材料制作日常包袋、灯具和科技配件。',
      },
      {
        roleLabel: '成功密码',
        gistZh: '先靠扎实品质站稳脚跟，再用真诚故事打动人。',
        text: 'These young teams succeed not just because their designs look nostalgic. They work closely with local craftspeople and focus on comfort and quality first, so customers love the product before even hearing its cultural story.',
        translationZh: '这些年轻团队成功不仅仅是因为设计带有怀旧感。他们与当地手艺人紧密合作，首先注重舒适度和品质，让消费者在听到文化故事之前就爱上产品本身。',
      },
      {
        roleLabel: '时代意义',
        gistZh: '好产品让中国美学自然走向世界。',
        text: 'When these creative items reach international markets, they show that modern business can protect culture while growing strong. People around the world naturally enjoy Chinese aesthetics through useful daily objects.',
        translationZh: '当这些创意好物进入国际市场时，它们表明现代商业完全可以在稳健成长的同时守护文化。世界各地的人们通过实用的日常好物，自然地欣赏到中国美学。',
      },
    ],
    b1Note: '四级难度版：简单清晰的短句结构，非常适合作为“用英语讲好中国故事”口语素材。',
    b1: [
      {
        roleLabel: '新潮现象',
        gistZh: '中国年轻设计师把老手艺做成好看的日常用品。',
        text: 'Many young Chinese designers are giving new life to old crafts. They do not just put traditional art in museums. They use old patterns and natural materials to make modern bags and lamps.',
        translationZh: '许多中国年轻设计师正在赋予老手艺新生命。他们不只是把传统艺术放进博物馆，而是用古老纹样和天然材料制作现代包袋和灯具。',
      },
      {
        roleLabel: '成功密码',
        gistZh: '品质好用加上手艺人的故事，赢得了大家喜爱。',
        text: 'Their products sell well because they are strong and useful. Young founders work with skilled local makers. Good quality comes first, and the cultural story makes each item even more special.',
        translationZh: '他们的产品畅销是因为结实好用。年轻创业者与技艺精湛的当地手艺人合作。过硬的品质排在第一位，而文化故事让每件物品更加特别。',
      },
      {
        roleLabel: '时代意义',
        gistZh: '好设计让世界更了解中国文化。',
        text: 'Today, people in many countries buy and use these creative items. This shows how good design can both build a business and share Chinese culture with the world.',
        translationZh: '如今，许多国家的人们购买并使用这些创意好物。这说明好设计既能成就一番事业，也能向世界分享中国文化。',
      },
    ],
  }),
];
