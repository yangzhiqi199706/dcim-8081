import React, { Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { APP_MODE_PREVIEW, resolveAppMode } from './appMode';
import { retireServiceWorkers } from './serviceWorkerRetirement';
import { installDomTranslationGuard } from './domTranslationGuard';
import { t } from './i18n';

installDomTranslationGuard();

const PreviewApp = React.lazy(() => import('./Page/PreviewApp'));
const DesignerApp = React.lazy(() => import('./Page/DesignerApp'));
const RibbonToolbarPreviewApp = React.lazy(() => import('./RibbonToolbarPreviewApp'));

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: (error && error.message) ? String(error.message) : '',
    };
  }

  componentDidCatch(error, info) {
    if (typeof console !== 'undefined' && console.error) {
      console.error('VIBuilder render error caught by AppErrorBoundary:', error, info);
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="notranslate"
          translate="no"
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: '#08132B',
            color: '#EAF4FF',
            fontFamily: 'Microsoft YaHei, sans-serif',
            padding: 24,
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              maxWidth: 480,
              width: '100%',
              background: '#0F224F',
              border: '1px solid rgba(71, 220, 255, 0.35)',
              borderRadius: 10,
              padding: 24,
              boxShadow: '0 12px 32px rgba(0, 0, 0, 0.45)',
            }}
          >
            <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 10 }}>
              {t('common.renderErrorTitle')}
            </div>
            <div style={{ fontSize: 13, color: '#9FC2F0', marginBottom: 16, wordBreak: 'break-word' }}>
              {this.state.message || t('common.renderErrorDesc')}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                padding: '8px 18px',
                borderRadius: 6,
                border: '1px solid #47DCFF',
                background: '#1652B2',
                color: '#FFFFFF',
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {t('common.reloadPage')}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppRouter() {
  const isLocalRibbonPreview = window.location.hostname === 'localhost'
    && new URLSearchParams(window.location.search).get('ribbonPreview') === '1';
  const App = isLocalRibbonPreview
    ? RibbonToolbarPreviewApp
    : (resolveAppMode(window.location.search) === APP_MODE_PREVIEW ? PreviewApp : DesignerApp);

  return (
    <Suspense fallback={<div aria-busy="true" />}>
      <App />
    </Suspense>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <AppErrorBoundary>
    <AppRouter />
  </AppErrorBoundary>
);

if (process.env.NODE_ENV === 'production') {
  retireServiceWorkers().catch(() => {});
}
