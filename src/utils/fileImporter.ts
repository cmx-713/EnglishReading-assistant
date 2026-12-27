import mammoth from 'mammoth';

export interface ImportedArticle {
  title: string;
  content: string;
}

/**
 * 支持 .txt / .md / .docx / .pdf 多格式纯前端解析
 */
export async function parseArticleFile(file: File): Promise<ImportedArticle> {
  const name = file.name;
  const title = name.replace(/\.[^.]+$/, '');
  const ext = name.split('.').pop()?.toLowerCase() || '';

  if (ext === 'txt' || ext === 'md' || ext === 'markdown') {
    const raw = await file.text();
    const cleaned = raw
      .replace(/^#+\s+/gm, '')
      .replace(/\*\*(.*?)\*\*/g, '$1')
      .replace(/\*(.*?)\*/g, '$1')
      .replace(/\r\n/g, '\n')
      .trim();
    return { title, content: cleaned };
  }

  if (ext === 'docx') {
    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer });
    const cleaned = result.value
      .replace(/\r\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (!cleaned) {
      throw new Error('未能从该 Word 文档中提取到英文正文内容');
    }
    return { title, content: cleaned };
  }

  if (ext === 'pdf') {
    const pdfjsLib = await import('pdfjs-dist');
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url
    ).toString();

    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const pages: string[] = [];

    const maxPages = Math.min(pdf.numPages, 15);
    for (let p = 1; p <= maxPages; p++) {
      const page = await pdf.getPage(p);
      const textContent = await page.getTextContent();
      const pageText = textContent.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/-\s+/g, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
      if (pageText) pages.push(pageText);
    }

    const combined = pages.join('\n\n').trim();
    if (!combined) {
      throw new Error('该 PDF 可能是扫描图片版，暂无法直接提取文本；可截图后使用「上传图片」识别。');
    }
    return { title, content: combined };
  }

  throw new Error(`暂不支持 .${ext} 格式，请上传 .txt、.md、.docx 或 .pdf 文件。`);
}
