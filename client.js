/**
 * Client half of the restart button.
 *
 * Contributes a navigation row to the sidebar's global panel list (the list
 * that holds Plugins, Schedules and other panels) and the panel it opens: a
 * single confirmation card whose action asks the Host to relaunch.
 */

window.__ModuleLoader__.load({
  id: '@local/dsh-restart-button',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'restartButton'
    const PANEL_ID = 'restart'

    const zh = {
      trigger: '重启',
      title: '重启 DeepSeek Harness？',
      body: '正在运行的任务会中断。桌面版会关闭并重新打开应用（约 10 秒）；网页版会重启后台服务，页面随后自动重新连接。',
      cancel: '取消并返回',
      confirm: '立即重启',
      restarting: '正在重启…',
      failed: '重启失败：{message}',
      eyebrow: 'DeepSeek Harness',
    }

    const en = {
      trigger: 'Restart',
      title: 'Restart DeepSeek Harness?',
      body: 'Running tasks are interrupted. The desktop app closes and reopens itself (about 10 seconds); a standalone web host restarts its background service and the page reconnects afterwards.',
      cancel: 'Cancel and go back',
      confirm: 'Restart now',
      restarting: 'Restarting…',
      failed: 'Restart failed: {message}',
      eyebrow: 'DeepSeek Harness',
    }

    const CSS = `
.dsh-restart-page { box-sizing: border-box; display: flex; align-items: center; justify-content: center; min-height: 70vh; padding: 40px 24px; }
.dsh-restart-card { box-sizing: border-box; width: 100%; max-width: 440px; padding: 26px 26px 22px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 18px; background: var(--dsw-alias-bg-layer-2); box-shadow: var(--dsw-elevation-soft); color: var(--dsw-alias-label-primary); font-family: var(--dsw-font-family); }
.dsh-restart-eyebrow { display: flex; align-items: center; gap: 8px; margin: 0 0 12px; color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 16px; letter-spacing: 0.04em; text-transform: uppercase; }
.dsh-restart-card h2 { margin: 0; font-size: 18px; font-weight: 600; line-height: 26px; }
.dsh-restart-card p { margin: 10px 0 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; }
.dsh-restart-error { color: var(--dsw-alias-state-error-primary) !important; }
.dsh-restart-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 22px; }
.dsh-restart-action { height: 34px; padding: 0 16px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 9px; background: transparent; color: var(--dsw-alias-label-primary); font-family: inherit; font-size: 13px; cursor: pointer; }
.dsh-restart-action:not(:disabled):hover { background: var(--dsw-alias-interactive-bg-hover); }
.dsh-restart-action--primary { border-color: transparent; background: var(--dsw-alias-state-error-primary); color: #ffffff; }
.dsh-restart-action--primary:not(:disabled):hover { background: var(--dsw-alias-interactive-bg-hover-danger); }
.dsh-restart-action:disabled { opacity: 0.6; cursor: default; }
.dsh-restart-action:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 2px; }
.dsh-restart-spin { display: inline-flex; margin-right: 6px; vertical-align: -2px; }
@media (prefers-reduced-motion: no-preference) { .dsh-restart-spin { animation: dsh-restart-spin 1.1s linear infinite; } }
@keyframes dsh-restart-spin { to { transform: rotate(360deg); } }
`

    /** The sidebar glyph; the row supplies its edge length. */
    function RestartNavIcon({ size }) {
      return h(
        'svg',
        {
          viewBox: '0 0 16 16',
          width: size,
          height: size,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.5,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
        },
        h('path', { d: 'M13.5 6.5A5.5 5.5 0 1 0 14 9' }),
        h('path', { d: 'M13.7 2.6v4.1h-4.1' }),
      )
    }

    function Spinner() {
      return h(
        'svg',
        { className: 'dsh-restart-spin', viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none', stroke: 'currentColor', strokeWidth: 2, 'aria-hidden': true },
        h('path', { d: 'M8 1.5A6.5 6.5 0 1 1 1.5 8', strokeLinecap: 'round' }),
      )
    }

    function RestartPanel({ t: translate, onLeave }) {
      const t = typeof translate === 'function' ? translate : key => key
      const [phase, setPhase] = React.useState('idle')
      const [message, setMessage] = React.useState('')
      const busy = phase === 'pending'

      const restart = React.useCallback(async () => {
        setPhase('pending')
        setMessage('')
        try {
          const response = await fetch('/__dsh_restart/restart', {
            method: 'POST',
            headers: { 'x-dsh-restart': '1' },
            cache: 'no-store',
          })
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          const answer = await response.json().catch(() => ({}))
          const before = answer.pid
          const deadline = Date.now() + 120000
          while (Date.now() < deadline) {
            await new Promise(resolve => setTimeout(resolve, 800))
            try {
              const state = await fetch('/__dsh_restart/state', { cache: 'no-store' })
              if (!state.ok) continue
              const value = await state.json()
              if (value.pid !== before) {
                window.location.reload()
                return
              }
            } catch {
              // The Host is down while it relaunches; keep waiting.
            }
          }
          window.location.reload()
        } catch (error) {
          setMessage(t('failed', { message: error instanceof Error ? error.message : String(error) }))
          setPhase('error')
        }
      }, [t])

      return h(
        'div',
        { className: 'dsh-restart-page', 'data-dsh-restart': 'page' },
        h('style', null, CSS),
        h(
          'div',
          { className: 'dsh-restart-card' },
          h('p', { className: 'dsh-restart-eyebrow' }, h(RestartNavIcon, { size: 14 }), t('eyebrow')),
          h('h2', null, t('title')),
          h('p', null, t('body')),
          message === '' ? null : h('p', { className: 'dsh-restart-error', role: 'alert' }, message),
          h(
            'div',
            { className: 'dsh-restart-actions' },
            h('button', {
              type: 'button',
              className: 'dsh-restart-action',
              disabled: busy,
              onClick: () => { if (typeof onLeave === 'function') onLeave() },
            }, t('cancel')),
            h('button', {
              type: 'button',
              className: 'dsh-restart-action dsh-restart-action--primary',
              disabled: busy,
              onClick: () => { void restart() },
              autoFocus: true,
            }, busy ? h(React.Fragment, null, h(Spinner), t('restarting')) : t('confirm')),
          ),
        ),
      )
    }

    return {
      inject: ['slots', 'locale', 'layout'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }))
        const t = ctx.locale.bind(NS)

        // The panel the navigation row opens.
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
          inject: () => ({ onLeave: () => { ctx.layout.selectPanel(null) } }),
        }, RestartPanel))

        // The row itself, in the sidebar's global panel list.
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 90,
          label: () => t('trigger'),
          locale: NS,
        }, RestartNavIcon))
      },
    }
  },
})
