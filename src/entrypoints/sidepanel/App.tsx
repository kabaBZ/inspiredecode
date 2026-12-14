import { useCallback, useEffect, useRef, useState } from 'react';
import { buildAgentInstructions } from '../../blueprint';
import { copyMarkdown, exportBundle, pickDirectory } from '../../export';
import type {
  Blueprint,
  CaptureResult,
  EndpointConfig,
  HistoryEntry,
  ProbeResult,
  Settings,
} from '../../shared';
import { BlueprintView } from './components/BlueprintView';
import { CaptureSection } from './components/CaptureSection';
import { HistorySection } from './components/HistorySection';
import { SettingsForm } from './components/SettingsForm';
import {
  assembleExportBundle,
  createDefaultSettings,
  draftToEndpoint,
  draftToSettings,
  formatError,
  settingsToDraft,
} from './helpers';
import type { SettingsDraft } from './helpers';
import { sendRuntime } from './runtime';
import type { DecodeResult, Notice, ProbeState } from './types';

export default function App() {
  const [settings, setSettings] = useState<Settings>(createDefaultSettings);
  const [draft, setDraft] = useState<SettingsDraft>(() => settingsToDraft(createDefaultSettings()));
  const [saving, setSaving] = useState(false);
  const [probe, setProbe] = useState<ProbeState>({ status: 'idle' });

  const [capture, setCapture] = useState<CaptureResult | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [decoding, setDecoding] = useState(false);
  const [blueprint, setBlueprint] = useState<Blueprint | null>(null);
  const [markdown, setMarkdown] = useState('');
  const [exporting, setExporting] = useState(false);

  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyMode, setHistoryMode] = useState(false);

  const [notice, setNotice] = useState<Notice | null>(null);
  const mountedRef = useRef(false);

  const refreshHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const entries = await sendRuntime<HistoryEntry[]>({ type: 'history:list' });
      setHistory(entries);
    } catch (error) {
      setNotice({ kind: 'error', text: `读取历史失败：${formatError(error)}` });
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (mountedRef.current) return;
    mountedRef.current = true;

    void (async () => {
      try {
        const loaded = await sendRuntime<Settings>({ type: 'settings:get' });
        setSettings(loaded);
        setDraft(settingsToDraft(loaded));
      } catch (error) {
        setNotice({ kind: 'error', text: `读取设置失败：${formatError(error)}` });
      }
    })();
    void refreshHistory();
  }, [refreshHistory]);

  function showError(prefix: string, error: unknown) {
    setNotice({ kind: 'error', text: `${prefix}：${formatError(error)}` });
  }

  function handleDraftChange(key: keyof SettingsDraft, value: string) {
    setDraft((current) => ({ ...current, [key]: value }));
    setProbe({ status: 'idle' });
    setNotice(null);
  }

  async function handleSaveSettings() {
    let next: Settings;
    try {
      next = draftToSettings(draft);
    } catch (error) {
      showError('设置无效', error);
      return;
    }

    setSaving(true);
    setNotice(null);
    try {
      await sendRuntime<void>({ type: 'settings:save', settings: next });
      setSettings(next);
      setDraft(settingsToDraft(next));
      setNotice({ kind: 'info', text: '设置已保存' });
    } catch (error) {
      showError('保存设置失败', error);
    } finally {
      setSaving(false);
    }
  }

  async function handleProbe() {
    let config: EndpointConfig;
    try {
      config = draftToEndpoint(draft);
    } catch (error) {
      setProbe({ status: 'error', message: formatError(error) });
      return;
    }
    setProbe({ status: 'probing' });
    try {
      const result = await sendRuntime<ProbeResult>({ type: 'endpoint:probe', config });
      setProbe({ status: 'success', result });
    } catch (error) {
      setProbe({ status: 'error', message: formatError(error) });
    }
  }

  async function handleCapture() {
    setCapturing(true);
    setNotice(null);
    setCapture(null);
    setBlueprint(null);
    setMarkdown('');
    setHistoryMode(false);
    try {
      const result = await sendRuntime<CaptureResult>({
        type: 'capture:all',
        options: settings.options,
      });
      setCapture(result);
      if (result.images[0]?.index === 1) {
        setNotice({ kind: 'info', text: `已取证 ${result.images.length} 张图片` });
      }
    } catch (error) {
      showError('取证失败', error);
    } finally {
      setCapturing(false);
    }
  }

  async function handleDecode() {
    if (!capture) return;
    if (JSON.stringify(draft) !== JSON.stringify(settingsToDraft(settings))) {
      setNotice({ kind: 'error', text: '设置尚未保存，请先保存设置再解码。' });
      return;
    }
    if (!settings.endpoint.baseUrl || !settings.endpoint.model) {
      setNotice({ kind: 'error', text: '请先填写端点地址和模型名称并保存设置。' });
      return;
    }

    setBlueprint(null);
    setMarkdown('');
    setDecoding(true);
    setNotice(null);
    try {
      const result = await sendRuntime<DecodeResult>({
        type: 'decode:start',
        capture,
        settings,
      });
      setBlueprint(result.blueprint);
      setMarkdown(result.markdown);
      setHistoryMode(false);
      setNotice({ kind: 'info', text: '解码完成，可复制或导出复刻蓝图' });
      void refreshHistory();
    } catch (error) {
      showError('解码失败', error);
    } finally {
      setDecoding(false);
    }
  }

  async function handleExport() {
    if (!capture || !blueprint || !markdown) return;

    setExporting(true);
    setNotice(null);
    try {
      const dir = await pickDirectory();
      if (dir) {
        const agentInstructions = buildAgentInstructions(blueprint);
        const bundle = assembleExportBundle(capture, blueprint, markdown, agentInstructions);
        await exportBundle(bundle, dir);
        setNotice({ kind: 'info', text: '素材包已导出到所选目录' });
      } else {
        await copyMarkdown(markdown);
        setNotice({ kind: 'info', text: '未选择目录，已复制 Markdown' });
      }
    } catch (error) {
      showError('导出失败', error);
    } finally {
      setExporting(false);
    }
  }

  async function handleHistoryLoad(id: string) {
    setHistoryLoading(true);
    setNotice(null);
    try {
      const entry = await sendRuntime<HistoryEntry | null>({ type: 'history:get', id });
      if (!entry) {
        setNotice({ kind: 'error', text: '历史记录不存在' });
        return;
      }
      setBlueprint(entry.blueprint);
      setMarkdown(entry.markdown);
      setCapture(null);
      setHistoryMode(true);
      setNotice({ kind: 'info', text: '已加载历史蓝图；历史不含图片，导出不可用' });
    } catch (error) {
      showError('读取历史失败', error);
    } finally {
      setHistoryLoading(false);
    }
  }

  async function handleHistoryClear() {
    if (!window.confirm('确定清空全部历史记录？此操作不可撤销。')) return;

    setHistoryLoading(true);
    setNotice(null);
    try {
      await sendRuntime<void>({ type: 'history:clear' });
      setHistory([]);
      if (historyMode) {
        setBlueprint(null);
        setMarkdown('');
        setHistoryMode(false);
      }
      setNotice({ kind: 'info', text: '历史已清空' });
    } catch (error) {
      showError('清空历史失败', error);
    } finally {
      setHistoryLoading(false);
    }
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNotice({ kind: 'info', text: `已复制${label}` });
    } catch (error) {
      showError('复制失败', error);
    }
  }

  function copyBlueprintJson() {
    if (!blueprint) return;
    void copyText(JSON.stringify(blueprint, null, 2), ' JSON');
  }

  const canExport = capture !== null && blueprint !== null && markdown !== '' && !historyMode;
  const exportHint = historyMode
    ? '历史记录不含图片，导出不可用。'
    : !capture
      ? '先取证当前笔记并完成解码，才能导出素材包。'
      : !blueprint || markdown === ''
        ? '解码完成后可导出素材包。'
        : null;

  return (
    <div className="app">
      <header className="app-header">
        <h1>InspireDecode</h1>
        <span className="tagline">爆款样本 → 复刻蓝图</span>
      </header>

      {notice && (
        <p className={`notice ${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>
          {notice.text}
        </p>
      )}

      <main className="app-body">
        <SettingsForm
          draft={draft}
          saving={saving}
          probing={probe.status === 'probing'}
          probe={probe}
          onChange={handleDraftChange}
          onSave={handleSaveSettings}
          onProbe={handleProbe}
        />

        <CaptureSection
          capture={capture}
          capturing={capturing}
          decoding={decoding}
          disabled={historyLoading || exporting || saving}
          onCapture={handleCapture}
          onDecode={handleDecode}
        />

        {blueprint && (
          <BlueprintView
            blueprint={blueprint}
            markdown={markdown}
            onCopyMarkdown={() => void copyText(markdown, '整份 Markdown')}
            onCopyJson={copyBlueprintJson}
            onCopyPrompt={(prompt, label) => void copyText(prompt, label)}
          />
        )}

        <section className="panel-section">
          <div className="section-head">
            <h2>导出</h2>
          </div>
          <button
            type="button"
            className="primary"
            onClick={handleExport}
            disabled={!canExport || exporting || historyLoading}
          >
            {exporting ? '导出中…' : '导出素材包'}
          </button>
          {exportHint && <p className="muted">{exportHint}</p>}
        </section>

        <HistorySection
          entries={history}
          loading={historyLoading}
          disabled={capturing || decoding || exporting}
          onLoad={handleHistoryLoad}
          onClear={handleHistoryClear}
        />
      </main>
    </div>
  );
}
