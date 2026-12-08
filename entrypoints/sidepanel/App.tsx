import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  Check,
  ChevronRight,
  Copy,
  Crosshair,
  Crown,
  Download,
  FileJson,
  FileSpreadsheet,
  MousePointerClick,
  Play,
  Search,
  Sparkles,
  Square,
  Table2,
  X,
} from 'lucide-react';
import {
  FREE_EXPORT_LIMIT,
  type ExtractedDataset,
  type ExtractedRow,
  type ExtractorCommand,
  type ExtractorEvent,
  type PaginationMode,
} from '../../shared/types';
import {
  downloadTextFile,
  slugifyFilename,
  toCsv,
  toJson,
  toTsv,
} from '../../shared/exportUtils';
import {
  PRO_CHECKOUT_URL,
  TEST_LICENSE_KEY,
  activateLicense,
  clearStoredLicenseState,
  getStoredLicenseState,
} from '../../shared/license';

function mergeUniqueRows(
  existing: ExtractedRow[],
  incoming: ExtractedRow[],
  columns: string[],
): ExtractedRow[] {
  const seen = new Set(
    existing.map((r) => columns.map((c) => r[c] ?? '').join('\u0001')),
  );
  const merged = [...existing];
  for (const row of incoming) {
    const key = columns.map((c) => row[c] ?? '').join('\u0001');
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(row);
    }
  }
  return merged;
}

export default function App() {
  const [dataset, setDataset] = useState<ExtractedDataset | null>(null);
  const [columnNames, setColumnNames] = useState<Record<string, string>>({});
  const [hiddenColumns, setHiddenColumns] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [isPicking, setIsPicking] = useState(false);
  const [isPickingNextBtn, setIsPickingNextBtn] = useState(false);
  const [nextBtnLabel, setNextBtnLabel] = useState<string | null>(null);
  const [paginationMode, setPaginationMode] = useState<PaginationMode>('next-button');
  const [maxPages, setMaxPages] = useState<number>(5);
  const [isPaginating, setIsPaginating] = useState(false);
  const [paginationStatus, setPaginationStatus] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isPro, setIsPro] = useState(false);
  const [showProModal, setShowProModal] = useState(false);
  const [licenseInput, setLicenseInput] = useState('');
  const [licenseError, setLicenseError] = useState<string | null>(null);
  const [isActivating, setIsActivating] = useState(false);

  useEffect(() => {
    void getStoredLicenseState().then((state) => {
      setIsPro(state.isPro);
    });

    const handleMessage = (message: ExtractorEvent) => {
      if (message.type === 'EXTRACTION_RESULT') {
        setIsPicking(false);
        setIsPickingNextBtn(false);
        setIsLoading(false);
        setError(null);
        setPaginationStatus(null);
        setDataset(message.payload);
        const initialNames: Record<string, string> = {};
        for (const col of message.payload.columns) {
          initialNames[col] = col;
        }
        setColumnNames(initialNames);
        setHiddenColumns(new Set());
        setSearchQuery('');
      } else if (message.type === 'EXTRACTION_ERROR') {
        setIsPicking(false);
        setIsPickingNextBtn(false);
        setIsLoading(false);
        setIsPaginating(false);
        setError(message.error);
      } else if (message.type === 'PICKER_CANCELLED') {
        setIsPicking(false);
        setIsPickingNextBtn(false);
        setIsLoading(false);
      } else if (message.type === 'NEXT_BUTTON_PICKED') {
        setIsPickingNextBtn(false);
        setNextBtnLabel(message.label);
        setPaginationStatus(`Next button set: "${message.label}"`);
      } else if (message.type === 'PAGINATION_BATCH') {
        setDataset((prev) => {
          if (!prev) return prev;
          const cols = prev.columns;
          const merged = mergeUniqueRows(prev.rows, message.rows, cols);
          return { ...prev, rows: merged };
        });
        if (message.done) {
          setIsPaginating(false);
          setPaginationStatus(
            message.reason ?? `Finished at page ${message.page}.`,
          );
        } else {
          setPaginationStatus(
            `Page ${message.page}/${maxPages} · captured ${message.rows.length} items`,
          );
        }
      }
    };

    chrome.runtime.onMessage.addListener(handleMessage);
    return () => chrome.runtime.onMessage.removeListener(handleMessage);
  }, [maxPages]);

  async function sendCommandToActiveTab(command: ExtractorCommand) {
    setError(null);
    try {
      let [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      if (!tab?.id) {
        [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      }
      if (!tab?.id) {
        setIsPicking(false);
        setIsPickingNextBtn(false);
        setIsLoading(false);
        setIsPaginating(false);
        setError('No active browser tab found.');
        return;
      }
      if (tab.url && (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://'))) {
        setIsPicking(false);
        setIsPickingNextBtn(false);
        setIsLoading(false);
        setIsPaginating(false);
        setError('Cannot extract from internal browser pages. Open a regular website first.');
        return;
      }

      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['extractor.js'],
      });

      await chrome.tabs.sendMessage(tab.id, command);
    } catch (err) {
      setIsPicking(false);
      setIsPickingNextBtn(false);
      setIsLoading(false);
      setIsPaginating(false);
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to connect to the active page. Try clicking the SnapList icon again or refreshing the tab.',
      );
    }
  }

  async function handleAutoDetect(candidateIndex = 0) {
    setIsPicking(false);
    setIsPickingNextBtn(false);
    setIsPaginating(false);
    setIsLoading(true);
    await sendCommandToActiveTab({ type: 'AUTO_DETECT', candidateIndex });
  }

  async function handleTogglePicker() {
    if (isPicking) {
      setIsPicking(false);
      await sendCommandToActiveTab({ type: 'STOP_PICKER' });
    } else {
      setIsPickingNextBtn(false);
      setIsPicking(true);
      await sendCommandToActiveTab({ type: 'START_PICKER' });
    }
  }

  async function handlePickNextButton() {
    if (isPickingNextBtn) {
      setIsPickingNextBtn(false);
      await sendCommandToActiveTab({ type: 'STOP_PICKER' });
    } else {
      setIsPicking(false);
      setIsPickingNextBtn(true);
      await sendCommandToActiveTab({ type: 'PICK_NEXT_BUTTON' });
    }
  }

  async function handleTogglePagination() {
    if (isPaginating) {
      setIsPaginating(false);
      setPaginationStatus('Stopped.');
      await sendCommandToActiveTab({ type: 'STOP_PAGINATION' });
      return;
    }
    if (!isPro) {
      setShowProModal(true);
      return;
    }
    setIsPaginating(true);
    setPaginationStatus(`Running (${paginationMode})...`);
    await sendCommandToActiveTab({
      type: 'START_PAGINATION',
      mode: paginationMode,
      maxPages,
      candidateIndex: dataset?.candidateIndex ?? 0,
    });
  }

  const visibleColumns = useMemo(() => {
    if (!dataset) return [];
    return dataset.columns.filter((col) => !hiddenColumns.has(col));
  }, [dataset, hiddenColumns]);

  const filteredRows = useMemo(() => {
    if (!dataset) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return dataset.rows;
    return dataset.rows.filter((row) =>
      visibleColumns.some((col) => (row[col] ?? '').toLowerCase().includes(q)),
    );
  }, [dataset, searchQuery, visibleColumns]);

  const exportableRows = useMemo(() => {
    if (isPro) return filteredRows;
    return filteredRows.slice(0, FREE_EXPORT_LIMIT);
  }, [filteredRows, isPro]);

  const renamedColumns = useMemo(
    () => visibleColumns.map((col) => columnNames[col]?.trim() || col),
    [visibleColumns, columnNames],
  );

  const projectedRows = useMemo(
    () =>
      exportableRows.map((row) => {
        const next: Record<string, string> = {};
        visibleColumns.forEach((origCol, idx) => {
          const renamed = renamedColumns[idx] ?? origCol;
          next[renamed] = row[origCol] ?? '';
        });
        return next;
      }),
    [exportableRows, visibleColumns, renamedColumns],
  );

  function toggleColumn(col: string) {
    setHiddenColumns((prev) => {
      const next = new Set(prev);
      if (next.has(col)) {
        next.delete(col);
      } else if (visibleColumns.length > 1) {
        next.add(col);
      }
      return next;
    });
  }

  function handleExportCsv() {
    if (!dataset) return;
    const csv = toCsv(renamedColumns, projectedRows);
    const filename = `${slugifyFilename(dataset.pageTitle)}.csv`;
    downloadTextFile(csv, filename, 'text/csv;charset=utf-8;');
  }

  function handleExportJson() {
    if (!dataset) return;
    const json = toJson(renamedColumns, projectedRows);
    const filename = `${slugifyFilename(dataset.pageTitle)}.json`;
    downloadTextFile(json, filename, 'application/json;charset=utf-8;');
  }

  async function handleCopySheets() {
    if (!dataset) return;
    const tsv = toTsv(renamedColumns, projectedRows);
    await navigator.clipboard.writeText(tsv);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function handleActivateLicense() {
    setIsActivating(true);
    setLicenseError(null);
    const res = await activateLicense(licenseInput);
    setIsActivating(false);
    if (res.ok) {
      setIsPro(true);
      setShowProModal(false);
      setLicenseInput('');
    } else {
      setLicenseError(res.error ?? 'Activation failed.');
    }
  }

  async function handleResetPro() {
    setIsPro(false);
    await clearStoredLicenseState();
  }

  const isTruncated = !isPro && filteredRows.length > FREE_EXPORT_LIMIT;

  return (
    <div className="flex h-screen flex-col bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <Table2 className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-sm font-semibold leading-none text-slate-900">SnapList</h1>
            <p className="mt-0.5 text-[11px] text-slate-500">Smart List & Review Exporter</p>
          </div>
        </div>

        {isPro ? (
          <button
            onClick={handleResetPro}
            title="Click to deactivate Pro (for testing)"
            className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-200"
          >
            <Crown className="h-3.5 w-3.5" />
            PRO
          </button>
        ) : (
          <button
            onClick={() => setShowProModal(true)}
            className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            <Crown className="h-3.5 w-3.5" />
            Upgrade
          </button>
        )}
      </header>

      {/* Primary Action Bar */}
      <div className="grid grid-cols-2 gap-2 border-b border-slate-200 bg-white px-4 py-3">
        <button
          onClick={() => handleAutoDetect(0)}
          disabled={isLoading || isPaginating}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {isLoading ? 'Scanning...' : 'Auto-Detect'}
        </button>

        <button
          onClick={handleTogglePicker}
          disabled={isPaginating}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition disabled:opacity-60 ${
            isPicking
              ? 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Crosshair className="h-3.5 w-3.5" />
          {isPicking ? 'Cancel Picker (Esc)' : 'Pick on Page'}
        </button>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="mx-4 mt-3 flex items-start justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="shrink-0 text-rose-500 hover:text-rose-700">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Content */}
      {!dataset ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <Table2 className="h-6 w-6" />
          </div>
          <h2 className="text-sm font-semibold text-slate-800">Ready to extract any web list</h2>
          <p className="mt-1.5 max-w-[260px] text-xs leading-relaxed text-slate-500">
            Open any product review page, directory, or table, then click{' '}
            <strong className="text-slate-700">Auto-Detect</strong> or{' '}
            <strong className="text-slate-700">Pick on Page</strong> to capture clean rows.
          </p>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Dataset Meta & Switcher */}
          <div className="flex items-center justify-between border-b border-slate-200 bg-slate-100/70 px-4 py-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-800">
                {filteredRows.length} rows
              </span>
              <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                {dataset.selectorHint}
              </span>
            </div>

            {dataset.totalCandidates > 1 && (
              <button
                onClick={() => handleAutoDetect(dataset.candidateIndex + 1)}
                disabled={isPaginating}
                className="inline-flex items-center gap-0.5 text-xs font-medium text-indigo-600 hover:text-indigo-800 disabled:opacity-50"
              >
                List {dataset.candidateIndex + 1}/{dataset.totalCandidates} · Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Auto-Pagination & Infinite Scroll Bar (Pro) */}
          <div className="space-y-1.5 border-b border-slate-200 bg-indigo-50/50 px-4 py-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setPaginationMode('next-button')}
                  disabled={isPaginating}
                  className={`rounded px-2 py-1 text-[11px] font-medium transition ${
                    paginationMode === 'next-button'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Next Btn
                </button>
                <button
                  onClick={() => setPaginationMode('scroll')}
                  disabled={isPaginating}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition ${
                    paginationMode === 'scroll'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <ArrowDownToLine className="h-3 w-3" />
                  Scroll
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {paginationMode === 'next-button' && (
                  <button
                    onClick={handlePickNextButton}
                    disabled={isPaginating}
                    title={nextBtnLabel ? `Selected: ${nextBtnLabel}` : 'Click Next button on page'}
                    className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition ${
                      isPickingNextBtn
                        ? 'border-rose-300 bg-rose-50 text-rose-700'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <MousePointerClick className="h-3 w-3" />
                    {isPickingNextBtn ? 'Click Next...' : nextBtnLabel ? 'Picked' : 'Pick Next'}
                  </button>
                )}

                <select
                  value={maxPages}
                  onChange={(e) => setMaxPages(Number(e.target.value))}
                  disabled={isPaginating}
                  aria-label="Max pages"
                  className="rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] font-medium text-slate-700 outline-none"
                >
                  <option value={3}>3p</option>
                  <option value={5}>5p</option>
                  <option value={10}>10p</option>
                  <option value={20}>20p</option>
                </select>

                <button
                  onClick={handleTogglePagination}
                  className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold text-white transition ${
                    isPaginating
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-slate-900 hover:bg-slate-800'
                  }`}
                >
                  {isPaginating ? (
                    <>
                      <Square className="h-3 w-3" />
                      Stop
                    </>
                  ) : (
                    <>
                      <Play className="h-3 w-3" />
                      {isPro ? 'Collect' : 'Pro'}
                    </>
                  )}
                </button>
              </div>
            </div>

            {paginationStatus && (
              <p className="text-[11px] font-medium text-indigo-700">{paginationStatus}</p>
            )}
          </div>

          {/* Search & Column Pills */}
          <div className="space-y-2 border-b border-slate-200 bg-white px-4 py-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter extracted rows..."
                className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-indigo-400 focus:bg-white"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {dataset.columns.map((col) => {
                const active = !hiddenColumns.has(col);
                return (
                  <button
                    key={col}
                    onClick={() => toggleColumn(col)}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                      active
                        ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200'
                        : 'bg-slate-100 text-slate-400 line-through'
                    }`}
                  >
                    {columnNames[col] || col}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Preview Table */}
          <div className="min-h-0 flex-1 overflow-auto bg-white">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-slate-100 shadow-xs">
                <tr>
                  <th className="w-8 border-b border-r border-slate-200 px-2 py-1.5 text-center text-[10px] font-semibold text-slate-400">
                    #
                  </th>
                  {visibleColumns.map((col) => (
                    <th
                      key={col}
                      className="min-w-[120px] border-b border-r border-slate-200 p-1"
                    >
                      <input
                        type="text"
                        value={columnNames[col] ?? col}
                        onChange={(e) =>
                          setColumnNames((prev) => ({ ...prev, [col]: e.target.value }))
                        }
                        className="w-full rounded bg-transparent px-1.5 py-0.5 text-[11px] font-semibold text-slate-700 outline-none focus:bg-white focus:ring-1 focus:ring-indigo-400"
                      />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {exportableRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    <td className="border-b border-r border-slate-100 px-2 py-1.5 text-center text-[10px] text-slate-400">
                      {idx + 1}
                    </td>
                    {visibleColumns.map((col) => (
                      <td
                        key={col}
                        className="max-w-[200px] truncate border-b border-r border-slate-100 px-2.5 py-1.5 text-slate-700"
                        title={row[col]}
                      >
                        {row[col] || <span className="text-slate-300">—</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Free Limit Banner */}
          {isTruncated && (
            <div className="flex items-center justify-between border-t border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
              <span>
                Free plan exports up to <strong>{FREE_EXPORT_LIMIT}</strong> of{' '}
                <strong>{filteredRows.length}</strong> rows.
              </span>
              <button
                onClick={() => setShowProModal(true)}
                className="font-semibold text-indigo-700 underline hover:text-indigo-900"
              >
                Unlock All
              </button>
            </div>
          )}

          {/* Export Footer */}
          <footer className="grid grid-cols-3 gap-2 border-t border-slate-200 bg-white px-4 py-3">
            <button
              onClick={handleExportCsv}
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-2.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              CSV
            </button>

            <button
              onClick={handleCopySheets}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  Copied!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Sheets
                </>
              )}
            </button>

            <button
              onClick={handleExportJson}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <FileJson className="h-3.5 w-3.5" />
              JSON
            </button>
          </footer>
        </div>
      )}

      {/* Pro Upgrade Modal */}
      {showProModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                  <Crown className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">SnapList Pro</h3>
                  <p className="text-xs text-slate-500">Auto-pagination & unlimited exports</p>
                </div>
              </div>
              <button
                onClick={() => setShowProModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <ul className="mt-4 space-y-1.5 text-xs text-slate-600">
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                Unlimited rows per export (no 20-row cap)
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                Auto-Pagination & Infinite Scroll multi-page collector
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                Excel-ready UTF-8 CSV, Google Sheets TSV & JSON
              </li>
            </ul>

            <div className="mt-4 space-y-2 border-t border-slate-100 pt-4">
              <label className="block text-[11px] font-medium text-slate-600">
                License Key (Test key: <code className="font-mono">{TEST_LICENSE_KEY}</code>)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={licenseInput}
                  onChange={(e) => setLicenseInput(e.target.value)}
                  placeholder="Enter Polar license key..."
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs outline-none focus:border-indigo-500"
                />
                <button
                  onClick={handleActivateLicense}
                  disabled={isActivating}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {isActivating ? '...' : 'Activate'}
                </button>
              </div>
              {licenseError && <p className="text-[11px] text-rose-600">{licenseError}</p>}
            </div>

            <a
              href={PRO_CHECKOUT_URL}
              target="_blank"
              rel="noreferrer"
              className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              Get Pro License ($19 lifetime)
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
