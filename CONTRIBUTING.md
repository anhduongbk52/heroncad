# Contributing to HeronCAD

**English** | [Tiếng Việt](CONTRIBUTING.vi.md)

## Setup

```
npm install
npm test
npm run app
```

Requires Node.js 20 or later. Reading and writing DWG also needs ODA File Converter; nothing else does. New machine? Follow the step-by-step [setup guide](SETUP.md).

## Conventions

- **Behave like AutoCAD**: same command names, aliases, prompts and order of questions, so AutoCAD users feel at home.
- `src/core` does not depend on the UI and must have tests. A command is a generator; see the `commands*.ts` files.
- New commands should have a ribbon button (`src/ui/ribbon.ts`) and an icon (`src/ui/icons.ts`).
- DXF files must open in AutoCAD without AUDIT errors.
- Never lose data silently: tell the user about anything that cannot be read, and never overwrite the original file on your own.
- In the code, comments and user-facing strings are written in Vietnamese. Wrap strings in `tr('...')` or `` tr`... ${x}` ``, then add the English text to `src/core/en.ts` (or `electron/en.json`). The tests report anything missing. If you do not write Vietnamese, say so in the pull request and we will help.
- Commit messages, issues and pull requests are in English; adding Vietnamese is fine.

## Do not copy other projects' code

Learning features from the documentation and use of QCAD, LibreCAD or LibreDWG is fine, but do not copy or translate their source code into this project.

## Submitting changes

1. Create a branch, make the change, add tests.
2. Run `npm test` and `npm run build`.
3. Open a pull request describing what changed and how you tested it.

Do not attach real drawings from companies or customers to issues or pull requests. Draw a small file that shows the same problem.

By submitting a change you agree to release it under the project's license, GPL-3.0 or later.
