# Restart button

Adds a **重启 / Restart** entry to the left sidebar's navigation list — the column that holds Plugins, Schedules and other global panels — and the small confirmation page it opens.

## What it does

- **Navigation row** — the sidebar renders it like any other panel row, with a restart glyph and the label from this plugin's locale.
- **Confirmation page** — one card: what will happen, **立即重启 / Restart now**, and **取消并返回 / Cancel and go back** (returns to the conversation without touching anything).
- **Desktop app** — the Electron main process is terminated and the application binary is started again, so the whole window comes back (about 10 seconds). The relaunch runs from a detached helper process, so it survives the shutdown it triggers.
- **Standalone `dsh web`** — the Host exits through the launcher's bounded shutdown and the same command line is started again in the background once the old process is gone; the page polls the Host and reloads itself when the new process answers.

The two endpoints the page uses are same-origin only and require the `x-dsh-restart: 1` request header:

| Route | Method | Meaning |
| --- | --- | --- |
| `/__dsh_restart/state` | `GET` | `{ pid, scheduled, mode }` for the waiting poll |
| `/__dsh_restart/restart` | `POST` | schedule the relaunch; answers immediately |

## Limitations

- Confirming interrupts running tasks, turns, and background jobs. Session logs are appended per event, so finished work stays recorded, but in-flight work is lost.
- In a Desktop host the app is force-restarted: the current window disappears without a graceful quit.
- A standalone host restarted this way runs detached from the terminal that started it (no console output).
- The entry is a navigation row, so selecting it changes the main column to the confirmation page; cancelling returns to the conversation.
- Nothing else is changed: no profile files, settings, or credentials are touched.

## Removing it

Uninstall the bundle from **Plugins**; the navigation row, its panel, and the routes disappear with the plugin.
