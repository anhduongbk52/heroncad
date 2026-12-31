# Setting up a development machine

**English** | [Tiếng Việt](SETUP.vi.md)

This is for working on the HeronCAD source code on Windows. To use HeronCAD, just run the installer from [Releases](https://github.com/anhduongbk52/heroncad/releases).

## What to install

| Tool | Used for | Needed |
|---|---|---|
| [Git](https://git-scm.com/download/win) | Getting the code, committing | Yes |
| [Node.js 22](https://nodejs.org/dist/latest-v22.x/) (x64 `.msi`, includes npm) | Running, testing, building | Yes |
| [GitHub CLI](https://cli.github.com) | Signing in to GitHub, pushing, releases | To push or release |
| [ODA File Converter](https://www.opendesign.com/guestfiles/oda_file_converter) | Reading and writing DWG | For DWG |
| [Python](https://www.python.org/downloads/windows/) and [ezdxf](https://pypi.org/project/ezdxf/) | Checking DXF files with an independent tool | Recommended |
| AutoCAD | Comparing behavior, checking that DXF files open | Optional |
| [VS Code](https://code.visualstudio.com) | Editing the code | Optional |

TypeScript, Vite, Vitest and Electron do not need a separate install: `npm ci` gets the versions the project uses.

## Get the code and run it

Install Git and Node.js, open a **new** PowerShell window, then run:

```powershell
git clone https://github.com/anhduongbk52/heroncad
cd heroncad
npm ci
npx install-electron
npm test
npm run app
```

`npm test` should end with no failed tests. A few are skipped because they need sample files.

## Before your first commit

Sign in to GitHub (choose GitHub.com, HTTPS, then sign in with the browser):

```powershell
gh auth login
```

Set the name and email for your commits. They are public, so use the private address from GitHub → Settings → Emails:

```powershell
git config --global user.name "Your name"
git config --global user.email "ID+username@users.noreply.github.com"
```

## DWG

Install ODA File Converter (Windows x64 `.msi`) in its default folder under `C:\Program Files\ODA`; HeronCAD looks for it there. Restart HeronCAD afterwards; there is nothing to configure. Without it, HeronCAD uses AutoCAD to convert DWG if AutoCAD is installed. DXF needs neither.

## Checking DXF files

When installing Python, tick **Add python.exe to PATH**. Then:

```powershell
python -m pip install ezdxf
```

Write a sample drawing with HeronCAD and check it:

```powershell
$env:HERONCAD_SAMPLE = "$env:TEMP\heroncad-sample.dxf"
npx vitest run tests/export.test.ts
python -m ezdxf audit $env:HERONCAD_SAMPLE
Remove-Item Env:HERONCAD_SAMPLE
```

## Everyday commands

| Command | What it does |
|---|---|
| `npm run app` | Build and open the desktop app |
| `npm run dev` | Run in a browser at http://localhost:5178 (no DWG) |
| `npm test` | Run all tests |
| `npx vitest run --maxWorkers=1` | Run all tests with less load on the machine |
| `npm run build` | Type-check and build |
| `npm run dist` | Build the Windows installer into `release` |

## Troubleshooting

| Problem | Fix |
|---|---|
| `git`, `node`, `gh` or `python` "is not recognized" | Close PowerShell and open a new window |
| `npm.ps1 cannot be loaded` | Type `npm.cmd` instead of `npm`, and `npx.cmd` instead of `npx` |
| An `.msi` fails with code 1618 | Another installation is running; wait for it to finish, then try again |
| `electron.exe` is missing | Run `npx install-electron` in the source folder |
| Port 5178 is in use | Stop the other `npm run dev` |

Next: [Contributing to HeronCAD](CONTRIBUTING.md).
