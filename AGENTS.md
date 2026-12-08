<!-- BEGIN:filemaker-agent-rules v=0.18.0 sha256=4cdc84ef9aa3 -->
# ADK project

This is an ADK project. Its subject is a FileMaker file: schema, scripts and layouts. There is no JavaScript toolchain here — no `package.json`, no dependencies to install, no build step — until someone runs `adk app add`.

`adk.json` is the project manifest. `files` maps a name to the address of a FileMaker file; `apps` maps a web viewer app to the file it deploys into; `standards`, when present, names the FileMaker standards pack the project follows, and `adk standards` shows what applies. It holds no passwords, so it is committed.

## Important Skills

- **`fm-cli`** — before running the `filemaker` CLI; the headless FileMaker client that can read/write schema, scripts, layouts
- **`filemaker-standards`** — before naming or designing anything in the file.
- **`filemaker-help`** — before writing a calculation or a script step whose exact behaviour matters.
- **`adk-project-setup`** — for `adk connect`, and for settling credentials.
- **`adk-webviewer-app`** — for `adk app add` and everything downstream of it.

`adk --help` lists every `adk` command. Check it before assuming a task is `filemaker`'s: where an `adk` command exists, it does more than send an op.

`adk` may not be on PATH. If the shell answers `command not found`, run it by its installed path, quoted because the path has spaces:

- macOS: `"$HOME/Library/Application Support/ADK/bin/adk"`
- Windows (PowerShell): `& "$env:LOCALAPPDATA\ADK\bin\adk.exe"`

Do not reinstall anything and do not search the disk.
<!-- END:filemaker-agent-rules -->
