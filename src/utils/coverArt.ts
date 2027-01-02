import { ThemeDomainId } from '../types';

export interface ArticleCoverVisual {
  imageUrl: string;
  fallbackGradient: string;
  tagBg: string;
}

/**
 * 细分题材语义关键词 → 专属 Unsplash 免费商用高清摄影图
 * 优先按中英文标题语义精准匹配，避免“演唱会配办公室”的错配。
 */
const TOPIC_KEYWORD_RULES: Array<{
  pattern: RegExp;
  images: string[];
}> = [
  {
    // 演唱会 / 音乐会 / 交响乐 / 演出经济
    pattern: /\b(concert|symphony|orchestra|music|musician|festival|stage|opera|live show)\b|演出|音乐|演唱|交响|剧场/i,
    images: [
      'https://images.unsplash.com/photo-1501386761578-eac5c94b800a?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1465847899084-d164df4dedc6?auto=format&fit=crop&w=960&q=80',
    ],
  },
  {
    // 火星 / 太空 / 月球 / 航天 / 卫星
    pattern: /\b(mars|lunar|moon|space|spacecraft|rocket|satellite|astronaut|planet|orbit|cosmos|star)\b|火星|月球|太空|航天|卫星|宇宙/i,
    images: [
      'https://images.unsplash.com/photo-1614728894747-a83421e2b9c9?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1446776811953-b23d57bd21aa?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=960&q=80',
    ],
  },
  {
    // 铁路 / 高铁 / 列车 / 假期出行
    pattern: /\b(railway|train|rail|passenger|commute|subway|station|high-speed)\b|铁路|高铁|列车|春运|出行/i,
    images: [
      'https://images.unsplash.com/photo-1474487548417-781cb71495f3?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1515165562839-978bbcf18277?auto=format&fit=crop&w=960&q=80',
    ],
  },
  {
    // 旅行 / 公路 / 风景 / 慢旅行
    pattern: /\b(travel|slow travel|highway|tourist|tourism|journey|passport|scenic)\b|旅行|公路|旅游|风景/i,
    images: [
      'https://images.unsplash.com/photo-1469474968028-56623f02e42e?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1?auto=format&fit=crop&w=960&q=80',
    ],
  },
  {
    // 海绵城市 / 气候 / 风电 / 环保 / 森林 / 野生动物
    pattern: /\b(sponge|climate|carbon|renewable|wind|solar|flood|rainwater|wildlife|forest|ocean|wildfire|ecology|environment)\b|海绵|气候|风电|环保|生态|碳|森林/i,
    images: [
      'https://images.unsplash.com/photo-1466611653911-95081537e5b7?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1501854140801-50d01698950b?auto=format&fit=crop&w=960&q=80',
    ],
  },
  {
    // AI / 算法 / 手机 / 数字连接 / 数据中心
    pattern: /\b(ai|artificial intelligence|algorithm|smartphone|digital|datacentre|data center|robot|chip|software|connected|screen)\b|人工智能|算法|手机|数字|芯片|在线/i,
    images: [
      'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1677442136019-21780ecad995?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1550751827-4bd374c3f58b?auto=format&fit=crop&w=960&q=80',
    ],
  },
  {
    // 医疗 / 健康 / 健身 / 睡眠 / 大脑
    pattern: /\b(medical|health|hospital|scan|patient|cancer|gym|fitness|exercise|sleep|brain|mental|wellbeing)\b|医疗|健康|健身|医院|扫描|大脑/i,
    images: [
      'https://images.unsplash.com/photo-1576091160550-2173dba999ef?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&w=960&q=80',
    ],
  },
  {
    // 非遗 / 手作 / 工艺 / 设计 / 陶瓷 / 传统
    pattern: /\b(craft|craftsmanship|artisan|ceramic|heritage|tradition|makers|design|museum|pottery)\b|非遗|手作|工匠|匠心|传统|工艺|设计/i,
    images: [
      'https://images.unsplash.com/photo-1565193566173-7a0ee3dbe261?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=960&q=80',
    ],
  },
  {
    // 大学 / 教育 / 读书 / 文学 / 人文 / 习惯
    pattern: /\b(university|campus|student|freshman|teacher|education|humanities|literature|books|reading|philosophy|resolution|habit)\b|大学|校园|教育|老师|文学|人文|读书|习惯/i,
    images: [
      'https://images.unsplash.com/photo-1481627834876-b7833e8f5570?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1523050854058-8df90110c9f1?auto=format&fit=crop&w=960&q=80',
    ],
  },
];

const DOMAIN_DEFAULTS: Record<
  ThemeDomainId,
  { fallbackGradient: string; tagBg: string; images: string[] }
> = {
  digital: {
    fallbackGradient: 'linear-gradient(135deg, #0F2027 0%, #203A43 52%, #2C5364 100%)',
    tagBg: 'bg-sky-500/85 text-white',
    images: [
      'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1550751827-4bd374c3f58b?auto=format&fit=crop&w=960&q=80',
    ],
  },
  mission: {
    fallbackGradient: 'linear-gradient(135deg, #1B1F3B 0%, #2D3561 55%, #4A3F55 100%)',
    tagBg: 'bg-[#872016]/90 text-white',
    images: [
      'https://images.unsplash.com/photo-1508804185872-d7badad00f7d?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1446776811953-b23d57bd21aa?auto=format&fit=crop&w=960&q=80',
    ],
  },
  growth: {
    fallbackGradient: 'linear-gradient(135deg, #2C3E50 0%, #3F5E5A 55%, #5C7457 100%)',
    tagBg: 'bg-indigo-500/85 text-white',
    images: [
      'https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1523050854058-8df90110c9f1?auto=format&fit=crop&w=960&q=80',
    ],
  },
  humanities: {
    fallbackGradient: 'linear-gradient(135deg, #3D2C2E 0%, #5B403B 52%, #7D5A50 100%)',
    tagBg: 'bg-amber-600/85 text-white',
    images: [
      'https://images.unsplash.com/photo-1481627834876-b7833e8f5570?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1507842217343-583bb7270b66?auto=format&fit=crop&w=960&q=80',
    ],
  },
  economy: {
    fallbackGradient: 'linear-gradient(135deg, #2B2D42 0%, #4A4E69 52%, #6B5B53 100%)',
    tagBg: 'bg-orange-600/85 text-white',
    images: [
      'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?auto=format&fit=crop&w=960&q=80',
    ],
  },
  sustainability: {
    fallbackGradient: 'linear-gradient(135deg, #134E5E 0%, #2C6E63 52%, #436654 100%)',
    tagBg: 'bg-emerald-600/85 text-white',
    images: [
      'https://images.unsplash.com/photo-1466611653911-95081537e5b7?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?auto=format&fit=crop&w=960&q=80',
    ],
  },
};

function hashString(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

/**
 * 根据文章中英文标题语义精准匹配封面图，未命中细分题材时再回退到 6 大主题域默认图
 */
export function getArticleCoverVisual(
  articleId: string,
  domain: ThemeDomainId,
  titleHint = ''
): ArticleCoverVisual {
  const spec = DOMAIN_DEFAULTS[domain] || DOMAIN_DEFAULTS.digital;
  const h = hashString(articleId || titleHint || 'default');

  if (titleHint) {
    for (const rule of TOPIC_KEYWORD_RULES) {
      if (rule.pattern.test(titleHint)) {
        return {
          imageUrl: rule.images[h % rule.images.length],
          fallbackGradient: spec.fallbackGradient,
          tagBg: spec.tagBg,
        };
      }
    }
  }

  return {
    imageUrl: spec.images[h % spec.images.length],
    fallbackGradient: spec.fallbackGradient,
    tagBg: spec.tagBg,
  };
}
