# Security

Easelkeep is a local desktop app: it has no servers and sends nothing anywhere. The only network access it performs is opening `mailto:` links in your email app and opening the project's GitHub pages when you click them. Your data lives in your library folder and, if you turn on sync, in the folder you chose.

## Reporting a vulnerability

Please **do not** open a public issue. Use GitHub's private vulnerability reporting on this repository (**Security → Report a vulnerability**). Include what you found, how to reproduce it, and which version and build (Settings → About) you used. You will get a reply as soon as possible, and a fix will be released and credited if you wish.

## Supported versions

Security fixes go into the latest release.

## What the app does to stay safe

- Commands from the interface can only read or write inside the library folder; paths that try to escape it are refused.
- Read-only queries and write batches are separate commands, and writes are atomic.
- The interface runs under a strict Content Security Policy with no remote scripts.
- Sync never shares the live database file; it writes consistent snapshots and backs up before replacing anything.
