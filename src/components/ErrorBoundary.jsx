import { Component } from 'react';
import { AlertTriangle, Compass, RotateCcw } from 'lucide-react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  componentDidCatch(error, info) {
    console.error('AgriVisit route error boundary caught an error:', error, info);
  }

  handleReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  handleGoHome = () => {
    this.setState({ hasError: false });
    if (typeof this.props.onGoHome === 'function') {
      this.props.onGoHome();
    } else if (typeof window !== 'undefined') {
      window.location.assign('/');
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          padding: '2rem 1.25rem',
          background: 'var(--color-canvas, #ece7dc)',
          color: 'var(--color-ink, #111d17)',
          fontFamily: 'var(--font-body, system-ui, sans-serif)',
        }}
      >
        <section
          style={{
            width: '100%',
            maxWidth: '480px',
            background: 'var(--color-surface, #ffffff)',
            border: '1px solid var(--color-border, #d6cfc2)',
            borderRadius: '14px',
            boxShadow: 'var(--shadow-card, 0 10px 30px rgba(17, 29, 23, 0.12))',
            padding: '2rem',
            display: 'grid',
            gap: '1rem',
          }}
        >
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              background: 'var(--color-danger-soft, #fbe3dd)',
              color: 'var(--color-danger, #c8452f)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            aria-hidden="true"
          >
            <AlertTriangle size={22} strokeWidth={2.1} />
          </div>

          <div style={{ display: 'grid', gap: '0.45rem' }}>
            <h1
              style={{
                margin: 0,
                fontFamily: 'var(--font-display, Georgia, serif)',
                fontSize: '1.5rem',
                lineHeight: 1.25,
                color: 'var(--color-ink, #111d17)',
              }}
            >
              Something went wrong loading this page
            </h1>
            <p
              style={{
                margin: 0,
                fontSize: '0.95rem',
                lineHeight: 1.6,
                color: 'var(--color-ink-muted, #4a554d)',
              }}
            >
              An unexpected error interrupted this screen. You can reload the page or return to
              Explore farms to continue.
            </p>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: '0.25rem' }}>
            <button
              type="button"
              className="button button--primary"
              onClick={this.handleReload}
            >
              <RotateCcw size={16} strokeWidth={2} aria-hidden="true" />
              <span>Reload</span>
            </button>
            <button
              type="button"
              className="button button--ghost"
              onClick={this.handleGoHome}
            >
              <Compass size={16} strokeWidth={2} aria-hidden="true" />
              <span>Back to Explore farms</span>
            </button>
          </div>
        </section>
      </div>
    );
  }
}
