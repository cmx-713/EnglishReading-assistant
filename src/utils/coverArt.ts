import { ThemeDomainId } from '../types';

export interface ArticleCoverVisual {
  imageUrl: string;
  fallbackGradient: string;
  tagBg: string;
}

/**
 * 6 大主题域精选无版权高清封面图（Unsplash 免费可商用摄影图 + 兜底渐变底色）
 * 按文章 ID 稳定映射，确保同屏卡片视觉丰富且绝不盗链外刊原图。
 */
const DOMAIN_COVERS: Record<
  ThemeDomainId,
  { fallbackGradient: string; tagBg: string; images: string[] }
> = {
  digital: {
    fallbackGradient: 'linear-gradient(135deg, #0F2027 0%, #203A43 52%, #2C5364 100%)',
    tagBg: 'bg-sky-500/85 text-white',
    images: [
      'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1550751827-4bd374c3f58b?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1677442136019-21780ecad995?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=960&q=80',
    ],
  },
  mission: {
    fallbackGradient: 'linear-gradient(135deg, #1B1F3B 0%, #2D3561 55%, #4A3F55 100%)',
    tagBg: 'bg-[#872016]/90 text-white',
    images: [
      'https://images.unsplash.com/photo-1446776811953-b23d57bd21aa?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1614728894747-a83421e2b9c9?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1508804185872-d7badad00f7d?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1516339901601-2e1b62dc0c45?auto=format&fit=crop&w=960&q=80',
    ],
  },
  growth: {
    fallbackGradient: 'linear-gradient(135deg, #2C3E50 0%, #3F5E5A 55%, #5C7457 100%)',
    tagBg: 'bg-indigo-500/85 text-white',
    images: [
      'https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1523050854058-8df90110c9f1?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1513475382585-d06e58bcb0e0?auto=format&fit=crop&w=960&q=80',
    ],
  },
  humanities: {
    fallbackGradient: 'linear-gradient(135deg, #3D2C2E 0%, #5B403B 52%, #7D5A50 100%)',
    tagBg: 'bg-amber-600/85 text-white',
    images: [
      'https://images.unsplash.com/photo-1481627834876-b7833e8f5570?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1507842217343-583bb7270b66?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1469474968028-56623f02e42e?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=960&q=80',
    ],
  },
  economy: {
    fallbackGradient: 'linear-gradient(135deg, #2B2D42 0%, #4A4E69 52%, #6B5B53 100%)',
    tagBg: 'bg-orange-600/85 text-white',
    images: [
      'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1504384308090-c894fdcc538d?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=960&q=80',
    ],
  },
  sustainability: {
    fallbackGradient: 'linear-gradient(135deg, #134E5E 0%, #2C6E63 52%, #436654 100%)',
    tagBg: 'bg-emerald-600/85 text-white',
    images: [
      'https://images.unsplash.com/photo-1466611653911-95081537e5b7?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1501854140801-50d01698950b?auto=format&fit=crop&w=960&q=80',
      'https://images.unsplash.com/photo-1497435334941-8c899ee9e8e9?auto=format&fit=crop&w=960&q=80',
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

export function getArticleCoverVisual(
  articleId: string,
  domain: ThemeDomainId
): ArticleCoverVisual {
  const spec = DOMAIN_COVERS[domain] || DOMAIN_COVERS.digital;
  const idx = hashString(articleId || 'default') % spec.images.length;
  return {
    imageUrl: spec.images[idx],
    fallbackGradient: spec.fallbackGradient,
    tagBg: spec.tagBg,
  };
}
