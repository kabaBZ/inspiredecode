import type { Blueprint, CarouselItem, Diagnosis } from '../../../shared';

interface BlueprintViewProps {
  blueprint: Blueprint;
  markdown: string;
  onCopyMarkdown: () => void;
  onCopyJson: () => void;
  onCopyPrompt: (prompt: string, label: string) => void;
}

const DIAGNOSIS_LABELS: Array<[keyof Diagnosis, string]> = [
  ['hook', '钩子'],
  ['audience', '受众'],
  ['emotion', '情绪'],
  ['whyItWorks', '为什么有效'],
  ['commentBait', '互动钩子'],
];

export function BlueprintView({
  blueprint,
  markdown,
  onCopyMarkdown,
  onCopyJson,
  onCopyPrompt,
}: BlueprintViewProps) {
  const { diagnosis, carousel, copy, execution } = blueprint;

  return (
    <section className="panel-section blueprint">
      <div className="section-head">
        <h2>复刻蓝图</h2>
      </div>

      <div className="copy-row">
        <button type="button" onClick={onCopyMarkdown}>
          复制整份 Markdown
        </button>
        <button type="button" onClick={onCopyJson}>
          复制 JSON
        </button>
      </div>

      <section>
        <h2>爆款诊断</h2>
        <dl className="diagnosis">
          {DIAGNOSIS_LABELS.map(([key, label]) => (
            <div className="diagnosis-row" key={key}>
              <dt>{label}</dt>
              <dd>{diagnosis[key] || '—'}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section>
        <h2>轮播卡片（{carousel.length} 张）</h2>
        <div className="carousel-list">
          {carousel.map((item) => (
            <CarouselCard key={item.index} item={item} onCopyPrompt={onCopyPrompt} />
          ))}
        </div>
      </section>

      <section>
        <h2>文案</h2>
        <p className="copy-title">{copy.title || '（无标题）'}</p>
        <div className="scroll-box">
          <p>{copy.body || '（无正文）'}</p>
        </div>
        {copy.hashtags.length > 0 && (
          <div className="chips">
            {copy.hashtags.map((tag) => (
              <span className="chip" key={tag}>
                {tag}
              </span>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2>执行清单</h2>
        <ol className="execution">
          {execution.map((step, index) => (
            <li key={`${index}-${step}`}>{step}</li>
          ))}
        </ol>
      </section>

      <details className="markdown-details">
        <summary>完整 Markdown</summary>
        <div className="scroll-box">
          <pre>{markdown}</pre>
        </div>
      </details>
    </section>
  );
}

function CarouselCard({
  item,
  onCopyPrompt,
}: {
  item: CarouselItem;
  onCopyPrompt: (prompt: string, label: string) => void;
}) {
  const gridParts: string[] = [];
  if (typeof item.grid.subjectTopPct === 'number') {
    gridParts.push(`主体顶部 ${item.grid.subjectTopPct}%`);
  }
  if (typeof item.grid.subjectHeightPct === 'number') {
    gridParts.push(`主体高度 ${item.grid.subjectHeightPct}%`);
  }
  if (item.grid.textBlocks && item.grid.textBlocks.length > 0) {
    gridParts.push(`文字块：${item.grid.textBlocks.join(' / ')}`);
  }

  return (
    <article className="carousel-card">
      <header className="carousel-head">
        <span className="badge">第 {item.index} 张</span>
        <span className="role">{item.role || '未标注'}</span>
        <button
          type="button"
          className="link"
          onClick={() => onCopyPrompt(
            item.negative.trim() ? `${item.promptZh}\n负面提示词：${item.negative}` : item.promptZh,
            `第 ${item.index} 张素材提示词`,
          )}
        >
          复制提示词
        </button>
      </header>

      <p>
        <b>构图</b> {item.composition || '—'}
      </p>
      {gridParts.length > 0 && <p className="muted">{gridParts.join(' · ')}</p>}
      <p>
        <b>图上文字</b> {item.onImageText || '无'}
      </p>
      <p>
        <b>素材提示词</b>
      </p>
      <div className="scroll-box">
        <pre>{item.promptZh || '（无提示词）'}</pre>
      </div>
      <p>
        <b>负面</b> {item.negative || '无'}
      </p>
      <p>
        <b>排版</b> {item.layout || '—'}
      </p>
    </article>
  );
}
