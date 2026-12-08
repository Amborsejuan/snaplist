import type {
  ExtractedDataset,
  ExtractedRow,
  ExtractorCommand,
  PaginationMode,
} from '../shared/types';

declare global {
  interface Window {
    __snaplistInjected?: boolean;
  }
}

interface ListCandidate {
  container: Element;
  items: Element[];
  score: number;
  hint: string;
}

export default defineUnlistedScript(() => {
  if (window.__snaplistInjected) return;
  window.__snaplistInjected = true;

  let pickerActive = false;
  let pickerMode: 'list' | 'next-button' = 'list';
  let overlayEl: HTMLDivElement | null = null;
  let badgeEl: HTMLDivElement | null = null;
  let currentHoveredContainer: ListCandidate | null = null;
  let nextButtonEl: Element | null = null;
  let lastExtractedHint: string | null = null;
  let paginationStopRequested = false;

  function ensureOverlay() {
    if (!overlayEl) {
      overlayEl = document.createElement('div');
      overlayEl.id = '__snaplist-overlay';
      Object.assign(overlayEl.style, {
        position: 'fixed',
        pointerEvents: 'none',
        zIndex: '2147483646',
        border: '2px solid #4f46e5',
        backgroundColor: 'rgba(79, 70, 229, 0.10)',
        borderRadius: '6px',
        transition: 'all 0.08s ease-out',
        display: 'none',
      });
      document.documentElement.appendChild(overlayEl);
    }

    if (!badgeEl) {
      badgeEl = document.createElement('div');
      badgeEl.id = '__snaplist-badge';
      Object.assign(badgeEl.style, {
        position: 'fixed',
        pointerEvents: 'none',
        zIndex: '2147483647',
        backgroundColor: '#1e1b4b',
        color: '#ffffff',
        fontSize: '12px',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontWeight: '600',
        padding: '4px 10px',
        borderRadius: '9999px',
        boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
        display: 'none',
      });
      document.documentElement.appendChild(badgeEl);
    }
  }

  function hideOverlay() {
    if (overlayEl) overlayEl.style.display = 'none';
    if (badgeEl) badgeEl.style.display = 'none';
  }

  function getElementSignature(el: Element): string {
    const tag = el.tagName.toLowerCase();
    const classes = Array.from(el.classList)
      .filter((c) => !c.startsWith('hover') && !c.startsWith('active') && c.length < 32)
      .slice(0, 3)
      .sort()
      .join('.');
    return classes ? `${tag}.${classes}` : tag;
  }

  function isIgnoredElement(el: Element): boolean {
    const tag = el.tagName.toLowerCase();
    if (['script', 'style', 'noscript', 'svg', 'path', 'meta', 'link'].includes(tag)) {
      return true;
    }
    if (el.id === '__snaplist-overlay' || el.id === '__snaplist-badge') {
      return true;
    }
    return false;
  }

  function isNavLike(el: Element): boolean {
    let curr: Element | null = el;
    while (curr) {
      const tag = curr.tagName.toLowerCase();
      if (tag === 'nav' || tag === 'header' || tag === 'footer') return true;
      const role = curr.getAttribute('role');
      if (role === 'navigation' || role === 'menubar') return true;
      curr = curr.parentElement;
    }
    return false;
  }

  function findRepeatingCandidateFromTarget(target: Element): ListCandidate | null {
    // Check if inside an HTML table first
    const table = target.closest('table');
    if (table) {
      const rows = Array.from(table.querySelectorAll('tbody tr, tr')).filter(
        (tr) => tr.querySelectorAll('td').length > 0,
      );
      if (rows.length >= 2) {
        return {
          container: table,
          items: rows,
          score: rows.length * 10,
          hint: 'table',
        };
      }
    }

    // Walk up the DOM to find a parent whose children share a repeating signature
    let current: Element | null = target;
    let depth = 0;
    while (current && current !== document.body && depth < 8) {
      const parentEl: HTMLElement | null = current.parentElement;
      if (!parentEl) break;

      const sig = getElementSignature(current);
      const siblings: Element[] = Array.from(parentEl.children).filter(
        (child) =>
          !isIgnoredElement(child) &&
          getElementSignature(child) === sig &&
          (child.textContent?.trim().length ?? 0) > 8,
      );

      if (siblings.length >= 2) {
        const totalText = siblings.reduce(
          (acc, el) => acc + (el.textContent?.trim().length ?? 0),
          0,
        );
        return {
          container: parentEl,
          items: siblings,
          score: siblings.length * Math.min(totalText / siblings.length, 200),
          hint: sig,
        };
      }

      current = parentEl;
      depth++;
    }

    return null;
  }

  function detectAllCandidates(): ListCandidate[] {
    const candidates: ListCandidate[] = [];
    const seenContainers = new Set<Element>();

    // 1. HTML Tables
    for (const table of Array.from(document.querySelectorAll('table'))) {
      const rows = Array.from(table.querySelectorAll('tr')).filter(
        (tr) => tr.querySelectorAll('td').length > 0,
      );
      if (rows.length >= 2 && !seenContainers.has(table)) {
        seenContainers.add(table);
        candidates.push({
          container: table,
          items: rows,
          score: rows.length * 120,
          hint: 'table',
        });
      }
    }

    // 2. Repeating list/card containers
    const allContainers = document.querySelectorAll('ul, ol, div, section, main');
    for (const container of Array.from(allContainers)) {
      if (seenContainers.has(container) || isNavLike(container)) continue;
      const children = Array.from(container.children).filter((c) => !isIgnoredElement(c));
      if (children.length < 3) continue;

      const groups = new Map<string, Element[]>();
      for (const child of children) {
        const textLen = child.textContent?.trim().length ?? 0;
        if (textLen < 12) continue;
        const sig = getElementSignature(child);
        const list = groups.get(sig) ?? [];
        list.push(child);
        groups.set(sig, list);
      }

      for (const [sig, items] of groups.entries()) {
        if (items.length >= 3) {
          const avgLen =
            items.reduce((sum, el) => sum + (el.textContent?.trim().length ?? 0), 0) /
            items.length;
          // Penalize tiny menu-like items, reward rich content cards/rows
          if (avgLen < 15) continue;
          seenContainers.add(container);
          candidates.push({
            container,
            items,
            score: items.length * Math.min(avgLen, 250),
            hint: sig,
          });
          break;
        }
      }
    }

    return candidates.sort((a, b) => b.score - a.score).slice(0, 8);
  }

  function cleanText(raw: string): string {
    return raw.replace(/\s+/g, ' ').trim();
  }

  function extractTextSegments(el: Element): string[] {
    const segments: string[] = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent || isIgnoredElement(parent)) return NodeFilter.FILTER_REJECT;
        const style = window.getComputedStyle(parent);
        if (style.display === 'none' || style.visibility === 'hidden') {
          return NodeFilter.FILTER_REJECT;
        }
        const text = cleanText(node.textContent ?? '');
        return text.length > 0 ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });

    let node: Node | null;
    while ((node = walker.nextNode())) {
      const text = cleanText(node.textContent ?? '');
      if (text && segments[segments.length - 1] !== text) {
        segments.push(text);
      }
    }

    return segments;
  }

  function buildDataset(
    candidate: ListCandidate,
    candidateIndex: number,
    totalCandidates: number,
  ): ExtractedDataset {
    const rawRows: string[][] = [];
    let headers: string[] = [];

    if (candidate.hint === 'table') {
      const headerCells = Array.from(
        candidate.container.querySelectorAll('thead th, tr:first-child th'),
      );
      if (headerCells.length > 0) {
        headers = headerCells.map((th, idx) => cleanText(th.textContent ?? '') || `Col ${idx + 1}`);
      }

      for (const tr of candidate.items) {
        const cells = Array.from(tr.querySelectorAll('td')).map((td) =>
          cleanText(td.textContent ?? ''),
        );
        if (cells.some((c) => c.length > 0)) {
          rawRows.push(cells);
        }
      }
    } else {
      for (const item of candidate.items) {
        const segments = extractTextSegments(item).slice(0, 12);
        const primaryLink = item.querySelector('a[href]')?.getAttribute('href');
        if (primaryLink && !primaryLink.startsWith('javascript:')) {
          const absUrl = new URL(primaryLink, window.location.href).href;
          segments.push(absUrl);
        }
        if (segments.length > 0) {
          rawRows.push(segments);
        }
      }
    }

    const maxCols = Math.max(
      headers.length,
      ...rawRows.map((r) => r.length),
      1,
    );

    const columns: string[] = Array.from({ length: maxCols }, (_, i) =>
      headers[i] ? headers[i] : `Column ${i + 1}`,
    );

    const rows: ExtractedRow[] = rawRows.map((cells) => {
      const row: ExtractedRow = {};
      columns.forEach((col, idx) => {
        row[col] = cells[idx] ?? '';
      });
      return row;
    });

    return {
      id: `${Date.now()}`,
      sourceUrl: window.location.href,
      pageTitle: document.title || window.location.hostname,
      selectorHint: candidate.hint,
      candidateIndex,
      totalCandidates,
      columns,
      rows,
      extractedAt: Date.now(),
    };
  }

  function handleMouseMove(e: MouseEvent) {
    if (!pickerActive) return;
    const target = document.elementFromPoint(e.clientX, e.clientY);
    if (!target || isIgnoredElement(target)) return;

    ensureOverlay();
    if (!overlayEl || !badgeEl) return;

    if (pickerMode === 'next-button') {
      const clickable = target.closest('a, button, [role="button"]') ?? target;
      const rect = clickable.getBoundingClientRect();
      Object.assign(overlayEl.style, {
        display: 'block',
        top: `${rect.top}px`,
        left: `${rect.left}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
      });
      const label = clickable.textContent?.trim().slice(0, 24) || clickable.tagName;
      badgeEl.textContent = `Click to set Next Button: "${label}"`;
      Object.assign(badgeEl.style, {
        display: 'block',
        top: `${Math.max(rect.top - 28, 8)}px`,
        left: `${Math.max(rect.left, 8)}px`,
      });
      return;
    }

    const candidate = findRepeatingCandidateFromTarget(target);
    currentHoveredContainer = candidate;

    if (candidate) {
      const rect = candidate.container.getBoundingClientRect();
      Object.assign(overlayEl.style, {
        display: 'block',
        top: `${Math.max(rect.top, 0)}px`,
        left: `${Math.max(rect.left, 0)}px`,
        width: `${Math.min(rect.width, window.innerWidth)}px`,
        height: `${Math.min(rect.height, window.innerHeight)}px`,
      });
      badgeEl.textContent = `SnapList: ${candidate.items.length} items (${candidate.hint})`;
      Object.assign(badgeEl.style, {
        display: 'block',
        top: `${Math.max(rect.top - 28, 8)}px`,
        left: `${Math.max(rect.left, 8)}px`,
      });
    } else {
      const rect = target.getBoundingClientRect();
      Object.assign(overlayEl.style, {
        display: 'block',
        top: `${rect.top}px`,
        left: `${rect.left}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
      });
      badgeEl.textContent = 'Hover a list item or table row';
      Object.assign(badgeEl.style, {
        display: 'block',
        top: `${Math.max(rect.top - 28, 8)}px`,
        left: `${Math.max(rect.left, 8)}px`,
      });
    }
  }

  function stopPicker() {
    pickerActive = false;
    document.body.style.cursor = '';
    hideOverlay();
    document.removeEventListener('mousemove', handleMouseMove, true);
    document.removeEventListener('click', handleClick, true);
    document.removeEventListener('keydown', handleKeyDown, true);
  }

  function handleClick(e: MouseEvent) {
    if (!pickerActive) return;
    e.preventDefault();
    e.stopPropagation();

    const target = e.target as Element | null;

    if (pickerMode === 'next-button') {
      const clickable = target?.closest('a, button, [role="button"]') ?? target;
      stopPicker();
      if (!clickable) {
        chrome.runtime.sendMessage({ type: 'PICKER_CANCELLED' });
        return;
      }
      nextButtonEl = clickable;
      const label = clickable.textContent?.trim().slice(0, 30) || clickable.tagName;
      chrome.runtime.sendMessage({
        type: 'NEXT_BUTTON_PICKED',
        label,
      });
      return;
    }

    const candidate =
      currentHoveredContainer ?? (target ? findRepeatingCandidateFromTarget(target) : null);

    stopPicker();

    if (!candidate) {
      chrome.runtime.sendMessage({
        type: 'EXTRACTION_ERROR',
        error: 'No repeating list or table found at the clicked element. Try clicking directly on a list card or table row.',
      });
      return;
    }

    lastExtractedHint = candidate.hint;
    const dataset = buildDataset(candidate, 0, 1);
    chrome.runtime.sendMessage({
      type: 'EXTRACTION_RESULT',
      payload: dataset,
    });
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape' && pickerActive) {
      stopPicker();
      chrome.runtime.sendMessage({ type: 'PICKER_CANCELLED' });
    }
  }

  function startPicker(mode: 'list' | 'next-button' = 'list') {
    if (pickerActive) stopPicker();
    pickerMode = mode;
    pickerActive = true;
    document.body.style.cursor = 'crosshair';
    document.addEventListener('mousemove', handleMouseMove, true);
    document.addEventListener('click', handleClick, true);
    document.addEventListener('keydown', handleKeyDown, true);
  }

  function findAutoNextButton(): Element | null {
    if (nextButtonEl && document.contains(nextButtonEl)) {
      return nextButtonEl;
    }
    const selectors = [
      'a[rel="next"]',
      'button[aria-label*="next" i]',
      'a[aria-label*="next" i]',
      '[class*="pagination"] [class*="next" i] a',
      '[class*="pagination"] [class*="next" i] button',
      'a.next',
      'button.next',
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el && (el as HTMLElement).offsetParent !== null) return el;
    }
    const textMatches = Array.from(document.querySelectorAll('a, button')).filter((el) => {
      const txt = el.textContent?.trim().toLowerCase() ?? '';
      return (
        txt === 'next' ||
        txt === 'next page' ||
        txt === '下一頁' ||
        txt === '›' ||
        txt === '»'
      );
    });
    return textMatches.find((el) => (el as HTMLElement).offsetParent !== null) ?? null;
  }

  function sleep(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function runPagination(
    mode: PaginationMode,
    maxPages: number,
    candidateIndex: number,
  ) {
    paginationStopRequested = false;
    let currentPage = 1;

    while (!paginationStopRequested && currentPage < maxPages) {
      if (mode === 'next-button') {
        const btn = findAutoNextButton();
        if (!btn) {
          chrome.runtime.sendMessage({
            type: 'PAGINATION_BATCH',
            page: currentPage,
            columns: [],
            rows: [],
            done: true,
            reason: 'Next button not found. Try using "Pick Next Btn" first.',
          });
          return;
        }
        const isDisabled =
          (btn as HTMLButtonElement).disabled ||
          btn.getAttribute('aria-disabled') === 'true' ||
          btn.classList.contains('disabled');
        if (isDisabled) {
          chrome.runtime.sendMessage({
            type: 'PAGINATION_BATCH',
            page: currentPage,
            columns: [],
            rows: [],
            done: true,
            reason: 'Reached the last page.',
          });
          return;
        }
        (btn as HTMLElement).click();
        await sleep(1800);
      } else {
        const prevHeight = document.documentElement.scrollHeight;
        window.scrollTo({ top: prevHeight, behavior: 'smooth' });
        await sleep(1800);
        const newHeight = document.documentElement.scrollHeight;
        if (newHeight <= prevHeight + 20) {
          chrome.runtime.sendMessage({
            type: 'PAGINATION_BATCH',
            page: currentPage,
            columns: [],
            rows: [],
            done: true,
            reason: 'Reached bottom of page.',
          });
          return;
        }
      }

      if (paginationStopRequested) break;
      currentPage++;

      const candidates = detectAllCandidates();
      const matched =
        (lastExtractedHint
          ? candidates.find((c) => c.hint === lastExtractedHint)
          : undefined) ?? candidates[candidateIndex % Math.max(candidates.length, 1)];

      if (!matched) {
        chrome.runtime.sendMessage({
          type: 'PAGINATION_BATCH',
          page: currentPage,
          columns: [],
          rows: [],
          done: true,
          reason: 'List structure changed after navigation.',
        });
        return;
      }

      const dataset = buildDataset(matched, candidateIndex, candidates.length);
      const isLast = currentPage >= maxPages;
      chrome.runtime.sendMessage({
        type: 'PAGINATION_BATCH',
        page: currentPage,
        columns: dataset.columns,
        rows: dataset.rows,
        done: isLast,
        reason: isLast ? `Completed ${maxPages} pages.` : undefined,
      });
    }
  }

  chrome.runtime.onMessage.addListener((message: ExtractorCommand) => {
    if (message.type === 'START_PICKER') {
      startPicker('list');
    } else if (message.type === 'PICK_NEXT_BUTTON') {
      startPicker('next-button');
    } else if (message.type === 'STOP_PICKER') {
      stopPicker();
    } else if (message.type === 'STOP_PAGINATION') {
      paginationStopRequested = true;
    } else if (message.type === 'START_PAGINATION') {
      void runPagination(message.mode, message.maxPages, message.candidateIndex ?? 0);
    } else if (message.type === 'AUTO_DETECT') {
      stopPicker();
      const candidates = detectAllCandidates();
      if (candidates.length === 0) {
        chrome.runtime.sendMessage({
          type: 'EXTRACTION_ERROR',
          error: 'No repeating lists or tables detected automatically on this page. Try using "Pick on Page" instead.',
        });
        return;
      }
      const idx = (message.candidateIndex ?? 0) % candidates.length;
      const selected = candidates[idx];
      if (!selected) return;
      lastExtractedHint = selected.hint;
      // Briefly flash the detected container
      ensureOverlay();
      if (overlayEl) {
        const rect = selected.container.getBoundingClientRect();
        Object.assign(overlayEl.style, {
          display: 'block',
          top: `${Math.max(rect.top, 0)}px`,
          left: `${Math.max(rect.left, 0)}px`,
          width: `${Math.min(rect.width, window.innerWidth)}px`,
          height: `${Math.min(rect.height, window.innerHeight)}px`,
        });
        setTimeout(hideOverlay, 1200);
      }

      const dataset = buildDataset(selected, idx, candidates.length);
      chrome.runtime.sendMessage({
        type: 'EXTRACTION_RESULT',
        payload: dataset,
      });
    }
  });
});
