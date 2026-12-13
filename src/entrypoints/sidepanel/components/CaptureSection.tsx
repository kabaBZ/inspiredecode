import type { CaptureResult } from '../../../shared';

interface CaptureSectionProps {
  capture: CaptureResult | null;
  capturing: boolean;
  decoding: boolean;
  onCapture: () => void;
  onDecode: () => void;
}

export function CaptureSection({
  capture,
  capturing,
  decoding,
  onCapture,
  onDecode,
}: CaptureSectionProps) {
  return (
    <section className="panel-section">
      <h2>取证与解码</h2>

      <div className="button-row">
        <button type="button" onClick={onCapture} disabled={capturing || decoding}>
          {capturing ? '取证中…' : '取证当前笔记'}
        </button>
        <button
          type="button"
          className="primary"
          onClick={onDecode}
          disabled={!capture || capturing || decoding}
        >
          {decoding ? '解码中…' : '解码'}
        </button>
      </div>

      {decoding && <p className="muted">正在解码，耗时取决于模型，请保持侧边栏打开…</p>}

      {capture && <NoteSummary capture={capture} />}
    </section>
  );
}

function NoteSummary({ capture }: { capture: CaptureResult }) {
  const { note, images } = capture;
  const statItems: Array<[string, number]> = [];
  if (typeof note.stats.likes === 'number') statItems.push(['点赞', note.stats.likes]);
  if (typeof note.stats.collects === 'number') statItems.push(['收藏', note.stats.collects]);
  if (typeof note.stats.comments === 'number') statItems.push(['评论', note.stats.comments]);
  if (typeof note.stats.shares === 'number') statItems.push(['分享', note.stats.shares]);

  return (
    <article className="note-card">
      <h3 className="note-title">{note.title || '（无标题）'}</h3>
      <p className="muted">作者：{note.author.name || '未知'}</p>

      {statItems.length > 0 && (
        <p className="stats">
          {statItems.map(([label, value]) => (
            <span key={label}>
              {label} {value}
            </span>
          ))}
        </p>
      )}

      {note.tags.length > 0 && (
        <div className="chips">
          {note.tags.map((tag) => (
            <span className="chip" key={tag}>
              {tag}
            </span>
          ))}
        </div>
      )}

      <p className="muted">{images.length} 张图片</p>

      {images.length > 0 && (
        <div className="thumbs">
          {images.map((image) => (
            <img key={image.index} src={image.dataUrl} alt={`图片 ${image.index + 1}`} />
          ))}
        </div>
      )}
    </article>
  );
}
