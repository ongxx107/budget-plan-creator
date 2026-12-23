import { SourceTag } from '../components/badges.tsx';
import { Icon } from '../components/Icon.tsx';
import type { AdvisorState } from './advisor.ts';

interface AdvisorPanelProps {
  advisor: AdvisorState;
  onRetry: () => void;
}

/** The AI advisor's summary, or what is known about why there is none. */
export function AdvisorPanel({ advisor, onRetry }: AdvisorPanelProps) {
  if (advisor.status === 'off') {
    return (
      <section className="card advisor" aria-labelledby="advisor-title">
        <div className="card-head">
          <h3 id="advisor-title">AI advisor</h3>
          <span className="tag">Off</span>
        </div>
        <p>
          This plan is rule-based: every figure and recommendation is computed from your inputs. The
          AI advisor, which adds a written summary and advice specific to your business, is not set
          up on this server. To turn it on, set <code>ANTHROPIC_API_KEY</code> on the server.
        </p>
      </section>
    );
  }

  if (advisor.status === 'idle') {
    return (
      <section className="card advisor" aria-labelledby="advisor-title">
        <div className="card-head">
          <h3 id="advisor-title">AI advisor</h3>
          <SourceTag source="ai" />
        </div>
        <p>
          This version was saved without AI advice. The advisor can read it now and add a written
          summary and advice specific to this business.
        </p>
        <button type="button" className="button" onClick={onRetry}>
          <Icon name="ai" />
          Ask the AI advisor
        </button>
      </section>
    );
  }

  if (advisor.status === 'loading') {
    return (
      <section className="card advisor" aria-labelledby="advisor-title" aria-busy="true">
        <div className="card-head">
          <h3 id="advisor-title">AI advisor</h3>
          <SourceTag source="ai" />
        </div>
        <p role="status">
          The AI advisor is reading your plan. This usually takes under a minute; the plan below is
          already complete.
        </p>
        <div className="skeleton" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      </section>
    );
  }

  if (advisor.status === 'error') {
    return (
      <section className="card advisor" aria-labelledby="advisor-title">
        <div className="card-head">
          <h3 id="advisor-title">AI advisor</h3>
          <SourceTag source="ai" />
        </div>
        <p className="callout callout-warning" role="alert">
          <Icon name="alert" />
          <span>{advisor.message} The plan below is rule-based and complete without it.</span>
        </p>
        {advisor.retryable && (
          <button type="button" className="button" onClick={onRetry}>
            <Icon name="retry" />
            Ask the advisor again
          </button>
        )}
      </section>
    );
  }

  const { insights, model } = advisor.response;
  return (
    <section className="card advisor" aria-labelledby="advisor-title">
      <div className="card-head">
        <h3 id="advisor-title">Advisor&rsquo;s summary</h3>
        <SourceTag source="ai" />
      </div>
      <Prose className="advisor-summary" text={insights.executiveSummary} />
      <div className="advisor-columns">
        <div>
          <h4>How the budget serves your goal</h4>
          <Prose text={insights.strategicAlignment} />
        </div>
        <div>
          <h4>Market outlook</h4>
          <Prose text={insights.marketOutlook} />
        </div>
      </div>
      <p className="fine-print">
        Written by {model} from the figures in this plan. The figures themselves are computed, not
        generated.
      </p>
    </section>
  );
}

/** Plain text from the advisor, with blank lines as paragraph breaks. */
export function Prose({ text, className }: { text: string; className?: string }) {
  const paragraphs = text.split(/\n\s*\n/).filter((paragraph) => paragraph.trim() !== '');
  return (
    <div className={className}>
      {paragraphs.map((paragraph, i) => (
        <p key={i}>{paragraph.trim()}</p>
      ))}
    </div>
  );
}
