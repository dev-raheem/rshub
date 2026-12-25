'use client';

import { useEffect } from 'react';

/**
 * Last-resort error boundary. It replaces the root layout, so it renders its own document and uses
 * inline styles (global CSS is not guaranteed to be loaded here).
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="en-IN">
      <body
        style={{
          margin: 0,
          fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
          background: '#f8fafc',
          color: '#0a1633',
        }}
      >
        <title>Something went wrong | RSHUB</title>
        <main
          id="main"
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            boxSizing: 'border-box',
          }}
        >
          <div role="alert" style={{ maxWidth: 480, textAlign: 'center' }}>
            <p style={{ margin: 0, fontSize: 32, fontWeight: 800, letterSpacing: '-0.02em' }}>
              <span style={{ color: '#1e4dd8' }}>RS</span>
              <span style={{ color: '#ff7a1a' }}>HUB</span>
            </p>
            <h1 style={{ fontSize: 24, fontWeight: 800, margin: '20px 0 8px' }}>
              Something went wrong
            </h1>
            <p style={{ fontSize: 14, color: '#475569', margin: 0, lineHeight: 1.6 }}>
              We hit an unexpected problem loading RSHUB. Please try again. If it keeps happening,
              come back in a few minutes.
            </p>
            <div
              style={{
                marginTop: 24,
                display: 'flex',
                gap: 12,
                justifyContent: 'center',
                flexWrap: 'wrap',
              }}
            >
              <button
                type="button"
                onClick={() => retry()}
                style={{
                  height: 44,
                  padding: '0 20px',
                  borderRadius: 12,
                  border: 0,
                  background: '#1e4dd8',
                  color: '#fff',
                  fontWeight: 600,
                  fontSize: 14,
                  cursor: 'pointer',
                }}
              >
                Try again
              </button>
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- full reload is intended after a root failure */}
              <a
                href="/"
                style={{
                  height: 44,
                  padding: '0 20px',
                  borderRadius: 12,
                  border: '1px solid #cbd5e1',
                  color: '#0a1633',
                  fontWeight: 600,
                  fontSize: 14,
                  display: 'inline-flex',
                  alignItems: 'center',
                  textDecoration: 'none',
                }}
              >
                Go to home
              </a>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
