import type { HistoryEntry } from '../../../shared';
import { formatTimestamp } from '../helpers';

interface HistorySectionProps {
  entries: HistoryEntry[];
  loading: boolean;
  disabled: boolean;
  onLoad: (id: string) => void;
  onClear: () => void;
}

export function HistorySection({ entries, loading, disabled, onLoad, onClear }: HistorySectionProps) {
  return (
    <section className="panel-section">
      <div className="section-head">
        <h2>历史</h2>
        <button
          type="button"
          className="link danger"
          onClick={onClear}
          disabled={disabled || loading || entries.length === 0}
        >
          清空
        </button>
      </div>

      {loading && <p className="muted">读取中…</p>}
      {!loading && entries.length === 0 && <p className="muted">暂无历史记录</p>}

      {entries.length > 0 && (
        <ul className="history-list">
          {entries.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                className="history-item"
                onClick={() => onLoad(entry.id)}
                disabled={disabled || loading}
              >
                <span className="history-title">{entry.note.title || '（无标题）'}</span>
                <span className="history-date">{formatTimestamp(entry.createdAt)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
