import type { SettingsDraft } from '../helpers';
import type { ProbeState } from '../types';

interface SettingsFormProps {
  draft: SettingsDraft;
  saving: boolean;
  probing: boolean;
  probe: ProbeState;
  onChange: (key: keyof SettingsDraft, value: string) => void;
  onSave: () => void;
  onProbe: () => void;
}

export function SettingsForm({
  draft,
  saving,
  probing,
  probe,
  onChange,
  onSave,
  onProbe,
}: SettingsFormProps) {
  return (
    <fieldset className="panel-section" disabled={saving || probing} style={{ minWidth: 0, margin: 0 }}>
      <h2>端点与设置</h2>

      <label className="field">
        <span>Base URL</span>
        <input
          type="url"
          value={draft.baseUrl}
          placeholder="https://api.example.com/v1"
          onChange={(event) => onChange('baseUrl', event.target.value)}
        />
      </label>

      <label className="field">
        <span>API Key</span>
        <input
          type="password"
          value={draft.apiKey}
          placeholder="sk-..."
          autoComplete="off"
          onChange={(event) => onChange('apiKey', event.target.value)}
        />
      </label>

      <label className="field">
        <span>模型</span>
        <input
          type="text"
          value={draft.model}
          placeholder="模型名称"
          onChange={(event) => onChange('model', event.target.value)}
        />
      </label>

      <label className="field">
        <span>自定义 headers（JSON，可留空）</span>
        <textarea
          rows={3}
          spellCheck={false}
          value={draft.headersText}
          placeholder={'{\n  "X-Custom": "value"\n}'}
          onChange={(event) => onChange('headersText', event.target.value)}
        />
      </label>

      <div className="grid-2">
        <label className="field">
          <span>最多取证张数</span>
          <input
            type="number"
            min={1}
            step={1}
            value={draft.maxImages}
            onChange={(event) => onChange('maxImages', event.target.value)}
          />
        </label>
        <label className="field">
          <span>图片长边（像素）</span>
          <input
            type="number"
            min={1}
            step={1}
            value={draft.longEdge}
            onChange={(event) => onChange('longEdge', event.target.value)}
          />
        </label>
      </div>

      <label className="field">
        <span>JPEG 质量（0–1）</span>
        <input
          type="number"
          min={0.1}
          max={1}
          step={0.05}
          value={draft.jpegQuality}
          onChange={(event) => onChange('jpegQuality', event.target.value)}
        />
      </label>

      <div className="button-row">
        <button type="button" onClick={onSave} disabled={saving}>
          {saving ? '保存中…' : '保存设置'}
        </button>
        <button type="button" className="primary" onClick={onProbe} disabled={probing}>
          {probing ? '测试中…' : '测试连接'}
        </button>
      </div>

      {probe.status === 'success' && (
        <p className="ok">
          测试图识别成功：{probe.result.model} · {probe.result.latencyMs} ms
        </p>
      )}
      {probe.status === 'error' && <p className="error">连接失败：{probe.message}</p>}
    </fieldset>
  );
}
