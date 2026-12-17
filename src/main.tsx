import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import * as Sentry from '@sentry/react';
import App from './App.tsx';
import './index.css';
import {initCrashAndAnalytics, captureAppError} from './utils/monitoring';
import {AppErrorFallback} from './components/AppErrorFallback';

initCrashAndAnalytics();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Sentry.ErrorBoundary
      onError={(error, componentStack) => captureAppError(error, {componentStack})}
      fallback={({error, resetError}) => (
        <AppErrorFallback error={error} resetError={resetError} />
      )}
    >
      <App />
    </Sentry.ErrorBoundary>
  </StrictMode>,
);

