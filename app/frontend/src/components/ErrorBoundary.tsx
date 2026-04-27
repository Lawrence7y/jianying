import React from 'react';

interface State { hasError: boolean; error: Error | null; }

export default class ErrorBoundary extends React.Component<
  { children: React.ReactNode }, State
> {
  state: State = { hasError: false, error: null };

  static getDerivedStateFromError(e: Error) {
    return { hasError: true, error: e };
  }

  componentDidCatch(e: Error, info: React.ErrorInfo) {
    window.electronAPI?.writeRendererLog(
      `[ErrorBoundary] ${e.message}\n${e.stack || ''}\nComponentStack: ${info.componentStack}`
    );
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="welcome-overlay">
          <div className="welcome-card">
            <h1>出错了</h1>
            <p style={{ color: '#e03a3a', margin: '12px 0' }}>{this.state.error?.message || '未知错误'}</p>
            <button className="btn btn-primary btn-large" onClick={() => {
              this.setState({ hasError: false, error: null });
              window.location.reload();
            }}>重新加载</button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
