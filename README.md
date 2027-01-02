# HeronCAD

**English** | [Tiếng Việt](README.vi.md)

2D CAD for technical drawing on the desktop, with AutoCAD-style commands. Reads and writes DWG and DXF, plots to PDF, has an English and Vietnamese interface (type `LANG` to switch), and includes an MCP server so AI assistants can read and draw. Built with TypeScript and Electron. Formerly VICAD.

## Install

Windows 10 or 11 (64-bit): download `HeronCAD-Setup-….exe` from [Releases](https://github.com/anhduongbk52/heroncad/releases) and run it. No administrator rights or Node.js needed. Uninstall from Windows Settings → Apps; your settings and autosaves are kept.

**Open drawings by double-clicking:** the installer adds HeronCAD to **Open with** for DWG and DXF but does not change your default program. To make it the default, right-click a `.dwg` file, choose **Open with → Choose another app → HeronCAD**, tick **Always use this app** and click OK; repeat for `.dxf`. Do the same with AutoCAD to switch back. If HeronCAD is already running, the file opens as a new tab.

The installer is not code-signed yet, so Windows may show "Windows protected your PC". Continue (**More info → Run anyway**) only if you downloaded the file from the page above. See the [Code signing policy](CODE_SIGNING.md), which also covers privacy.

## Run from source

```
npm install
npm run app    # desktop app
npm run dev    # run in a browser, http://localhost:5178
npm test       # tests
npm run dist   # build the Windows installer into the release folder
```

For the tools to install first, see [Setting up a development machine](SETUP.md).

## Basics

- Type a command, then press Enter or Space. Enter on an empty line repeats the last command, Esc cancels. Right-click works like Enter, or opens the shortcut menu when objects are selected.
- The command line takes one row. Messages appear over the bottom of the drawing and fade after a few seconds; F2 opens the full history (drag its top edge to resize, × closes it). Ctrl+9 hides the command line and closes the history; the line then shows only while you type or run a command.
- Coordinates: `x,y` absolute, `@dx,dy` relative, `@length<angle` polar. Or point the cursor in a direction and type a distance. Any number can be a calculation: `50/2`, `24*2`, `@(100-20)/2,0`.
- `CAL` calculates an expression. Type `'CAL` while another command is asking for a number or a point and the result answers it. Angles are in degrees.
  - Numbers: `+ - * / ^`, `sin cos tang asin acos atan sqrt sqr abs round trunc ln log exp`, `pi`, `cvunit(1,inch,mm)`.
  - Points: `[x,y]`, `[length<angle]`, `[@dx,dy]`, `@` for the last point. `dist ang rot ill plt pld vec nor` work on them.
  - From the drawing: `end mid cen int nod qua ins nea` ask for a snap, `cur` for any point, `rad` for the radius of a circle or arc. `(mid+cen)/2` is the point halfway between the two; `dee` is the distance between two endpoints.
  - Variables: `r1=25`, then `r1*2`. They last until HeronCAD closes.
- One-time object snap while a point is requested: `END MID CEN GCE NOD QUA INT EXT INS PER TAN NEA APP PAR NON`.
- Several scales on one sheet: click the Layout1 tab below the drawing area, type MV to add a viewport, pick its scale in the status bar, then lock it. Double-click inside a viewport to edit the model, outside it to return to paper. Plotting uses the layout's paper size, one sheet or all sheets in one PDF.
- Wheel to zoom, hold the middle button to pan, double-click it to zoom to extents.
- Drag left to right to select objects fully inside the window, right to left to also select objects it touches. Hold Shift to deselect.
- While drawing, type numbers into the boxes beside the cursor; Tab locks a box and moves to the next (length/angle, width/height, X/Y). F12 turns this off.
- The View tab switches between light and dark and shows the left toolbar. The arrow after the tab names (Ctrl+F1) minimizes the ribbon to panel buttons, then to tabs only; with tabs only, click a tab to open it over the drawing. Double-click a tab name to switch between minimized and full.
- `LA`, `ST` and `D` open the layer, text style and dimension style managers, laid out and named as in AutoCAD: freeze and lock layers, edit several at once, child styles, overrides and compare. Editing a style updates every object that uses it. Styles and layers are written as standard DXF/DWG records.
- The Home tab follows AutoCAD's panels: Draw, Modify, Annotation, Layers, Block, Properties, Utilities, Clipboard, View. An arrow on a button lists its variants, an arrow on a panel title opens the less used commands (pin it to keep it open), and panels fold into one button when the window is narrow.
- Select objects, then use the Layers and Properties panels on the Home tab, or right-click, to change their layer, color, lineweight or linetype. With nothing selected, the same boxes on the ribbon set the values for new objects.
- The tabs on the right edge show or hide the Layers, Properties, Blocks and AI panels; when all are closed the drawing gets the full width. Ctrl+1 toggles Properties.
- `MA` copies layer, color, linetype, lineweight, text style, dimension and hatch settings: select the source object, then click or window the targets. `S` chooses what is copied.
- `G` (GROUP) groups objects, with or without a name: one click then selects the whole group, and copies form their own group. `UNGROUP`, `GROUPEDIT` and Ctrl+H (group selection on/off) work as in AutoCAD; groups are kept in DXF and DWG.
- `HIDE` and `ISOLATE` hide objects temporarily, `UNISOLATE` shows them again; they are always saved.
- Dimensions follow the geometry: stretch, move, rotate, scale or edit an object and the dimensions snapped to it update, also inside blocks and through layout viewports. DRE attaches existing dimensions (`A` finds the points by position), DDA detaches them, DIMASSOC 1 makes new dimensions separate. The links are saved in the DXF as AutoCAD's own associative dimensions, in both directions.
- Drag the grip on a dimension's text, or use DIMTEDIT, to move it. Dimension and measuring commands also accept lines and arcs inside blocks, nested blocks and external references.
- Wherever a command asks for a length or an angle (RECTANG, OFFSET, FILLET, text height and others), type a number or click two points to measure it.
- Polylines have grips on their corners and in the middle of each side: drag a side to move it, or an arc side to bend it. A hatch has the same grips plus a round one in the centre that moves the whole area.
- To select, click an object or drag a window, which may start on top of an object: left to right takes what is fully inside, right to left takes everything it touches. You can zoom and pan while the window is open. While selecting, Shift removes objects, and `R` and `A` switch between removing and adding.
- `S` (STRETCH) accepts several crossing windows: corners inside any of them move, and objects you click or enclose fully move whole.
- Each object has its own linetype scale, multiplied by LTSCALE: set it in Properties or with CHPROP. CELTSCALE sets it for new objects.
- The cursor changes with the current step: crosshair only for points, pickbox only for selecting objects, plus a symbol for the command (brush for `MA`, erase mark for `E`...).
- With object snap or polar tracking, the crosshair stays with the mouse; the snap marker and preview show the point that will be used. Only grid snap (F9) makes the crosshair jump.
- Each drawing is a tab below the ribbon: Ctrl+N new, Ctrl+O open one or more files, Ctrl+Tab next tab, Ctrl+F4 close. An unfinished command is kept while you visit another tab.
- `LANG` selects English or Vietnamese (also on the first page of `OP`). The default is English, with AutoCAD terms.
- `OP` opens the options: background color, crosshair and pickbox size, autosave, right-click, polar tracking, grips, text defaults.
- Command options appear as buttons on the command line: click one or type the letter in parentheses. When asked to select objects, type ALL, L (last object), P (previous selection), W or C (window or crossing) followed by two corners, or a point `x,y`.
- F3 object snap, F7 grid, F8 ortho, F9 grid snap, F10 polar tracking, F11 object snap tracking.
- Object snap tracking (F11): rest the crosshair on a snap point for a moment, without clicking, and it gets a + mark; then follow the dotted lines from the marked points, or the crossing of two of them. Type a distance to go that far along the line.
- Objects lying on top of each other: point at them and press Shift+Space to step to the next one, then click. Ctrl+W turns on a list of the objects under the cursor (SELECTIONCYCLING).
- Text is typed and edited in place, at its real size and angle. Enter starts a new line, Enter on an empty line or a click outside finishes, Esc cancels. When editing single-line text, Enter finishes.
- `LAS` (Layer States Manager) saves and restores named sets of layer settings, stored in the DXF as AutoCAD does. DIMLAYER and HPLAYER put new dimensions and hatches on a layer of their own. Locked layers are dimmed (LAYLOCKFADECTL).
- `DATAEXTRACTION` (DX) lists blocks, attributes, layers, lengths and areas from the selection, the drawing or several files. Choose, order, filter, merge and total the columns, then place a table in the drawing or write XLSX or CSV. `DATALINKUPDATE` (DLU) refreshes the tables already placed.
- `BLOCKSPALETTE` (ADCENTER, ADC) opens the block library: add folders with DWG and DXF files, search them, then click or drag a thumbnail into the drawing. A file can be inserted whole, or opened to pick one of its blocks.
- `PARTS` inserts standard parts from a list of sizes or from your own dimensions: hex bolts, nuts, washers, IPE, UPN, equal angles and hollow sections. Double-click a placed part to change it. Type, size, standard and length are stored as attributes, so DATAEXTRACTION can count them.
- `SCRIPT` (SCR) runs an AutoCAD script file (.scr). The running line is shown above the drawing, Esc stops, `RESUME` continues, `RSCRIPT` runs the file again, and one Ctrl+Z undoes the whole run.

| Group | Commands |
|---|---|
| Draw | L, PL (arcs by center, radius, direction, angle), C (T: tangent to 2 objects), A (center, end, angle, chord, direction, radius), REC (D: width then height, A: area, R: rotation, F: fillet, C: chamfer), POL, EL, PO, T, H (hatch), SPL (spline), XL (construction line), RAY, DO, REVCLOUD, BO, DIV, ME, TB (table: paste from Excel, double-click to edit), MLINE (ML, two parallel polylines, grouped), ADDSELECTED, WIPEOUT (mask what is behind; P: from a closed polyline, F: frames) |
| Blocks | B (create), I (insert), ATT (attributes), ED (edit values), X (explode), BE (edit a block, all inserts follow; BS saves, BC closes; double-clicking a block also works), dynamic blocks (grips and Properties change length, angle, flip, position, visibility state, lookup and array of one insert; RESETBLOCK restores it), REFEDIT (edit a block in place, at its position, angle and scale, with the rest of the drawing dimmed but still snappable; REFSET adds or removes objects, REFCLOSE saves or discards), BURST (explode, attribute values become text), ATTSYNC, RENAME, BATTMAN (order, edit, remove and sync block attributes) |
| Library and parts | BLOCKSPALETTE (ADCENTER, ADC, block library), BLOCKSPALETTECLOSE, PARTS (standard parts); `-INSERT` and `-BLOCK` work on the command line |
| References | XREF (XR, manager), XATTACH (XA, attach a DWG/DXF; nested references and overlays), IMAGEATTACH (IAT), IMAGECLIP (ICL), IMAGEADJUST (IAD), IMAGEFRAME, BASE; `-XREF` and `-IMAGE` work on the command line, XCLIP (XC, clip blocks and xrefs, also inverted) |
| Files | AUDIT (find and fix errors), RECOVER (open what is still readable in a damaged file as a new drawing; the original is not touched), ETRANSMIT (one ZIP with the drawing, its references, images and fonts (added ones too), relative paths, list of missing files) |
| Copy | CO (`A`: evenly spaced copies), NCOPY (copy objects nested in a block), Ctrl+C, COPYBASE (Ctrl+Shift+C, with base point), Ctrl+V, PASTEBLOCK (Ctrl+Shift+V, paste as block), PASTEORIG (original coordinates). Works between HeronCAD windows |
| Modify | M, CO, RO, MI, SC, S, TR and EX (T: choose boundaries, F: fence, C: crossing, U: undo), O (E: erase source, L: layer, M: multiple), F and CHA (T: no trim, M: multiple, Shift: sharp corner), AR (R rectangular, PA path, PO polar), BR (the pick point is the first break point), J, X, E, ED, LEN, AL, MA, PE, OVERKILL, HE (edit hatch), DR (draw order), G (group), REVERSE, BLEND, BREAKATPOINT, EXTRIM (trim everything on one side), MOCORO, CHPROP, SETBYLAYER, OOPS, HATCHTOBACK, TEXTTOFRONT; text: TJUST, TXT2MTXT, TORIENT, TEXTFIT, TCOUNT, TCIRCLE, ARRAYEDIT (needs ARRAYASSOCIATIVITY = 1 when the array is made), SPLINEDIT (SPE), MLEDIT (multiline crossings, tees, corners), MLSTYLE, REGION (REG), SKETCH |
| Combine shapes | UNI (union), SU (subtract), IN (intersect), XOR (remove the common part). Inner loops become holes; the command reports the resulting area |
| Drafting | NUMBER (increasing part numbers with leaders), BREAKLINE (break symbol), TEXTALONG (text along a curve or arc), LINETAN (tangent to two circles or from a point), STAR, BOUNDINGBOX |
| Cut and divide | AX (trim or extend both ends to the nearest object), BREAKGAP (gap), CLIP (keep only what is inside a frame), SPLITEQUAL (split into separate pieces), ADDVERTEX, DELVERTEX |
| Arrange and select | ALIGNOBJ (align edges, distribute), MR (move and rotate), SCALETEXT, SELCHAIN (chain of connected objects), INVERTSEL |
| Calculate and count | MASSPROP (area, centroid, moments of inertia), SUMLENGTH (total length by layer), DISTOBJ (shortest distance), BLOCKLIST (count blocks into a table) |
| Extract data | DATAEXTRACTION (DX, EATTEXT), DATALINKUPDATE (DLU) |
| Scripts | SCRIPT (SCR), RSCRIPT, RESUME; `-LAYER`, `-INSERT`, `-BLOCK`, `-LINETYPE`, `-HATCH`, `-ARRAY`, `-MTEXT`, SOLID, CHANGE, CLAYER, CECOLOR, CELTYPE and TEXTSTYLE prompt in AutoCAD's order |
| Dimensions | DLI, DAL, DAN, DRA, DDI, DCO, DBA, D (Dimension Style Manager), MLD (leader), LE (multi-segment leader), MLE (add or remove arrowheads), MLA (align), QDIM (dimension a whole shape at once), DOR (ordinate, `O` sets the origin), TOL (geometric tolerance), DIMARC (arc length), DIMSPACE, DIMTEDIT, DIMEDIT, DIMOVERRIDE, DIMUPDATE, DIMBREAK, DIMJOGGED (DJO), DIMJOGLINE (DJL), DIMINSPECT, DIMREASSOCIATE (DRE), DIMDISASSOCIATE (DDA), DIMASSOC |
| Centers | DCE (center mark, per DIMCEN), CM (hole center lines), CL (center line between two edges) |
| Layers | LA (Layer Properties Manager), LAYISO, LAYUNISO, LAYOFF, LAYON, LAYFRZ, LAYTHW, LAYMCUR, LAYLCK, LAYULK, LAYMCH (move objects to a layer), LAYERP (undo layer changes), COPYTOLAYER, LAYCUR (move objects to the current layer), LAYMRG (merge), LAYDEL (delete with its objects), LAYERSTATE (LAS, layer states), LAYWALK (view layers one by one), LAYTRANS (translate to the layers of another file) |
| Layouts | LAYOUT (LO) create, copy, rename, delete; MVIEW (MV) rectangular, polygonal, from object, 2/3/4 viewports, lock, on/off; VPSCALE scale; VPLAYER hide layers per viewport; MS, PS, MODEL, CHSPACE, PSLTSCALE, PAGESETUP; ZOOM accepts `1/50XP`, VPCLIP, ALIGNSPACE, PSETUPIN (page setups from another file) |
| Named views | VIEW (V) saves the current display under a name, in Model or on a layout, together with its rotation, its UCS and, if you want, a layer snapshot, and opens, renames or deletes it; -VIEW does the same on the command line and can save a window |
| Coordinate systems | UCS sets your own origin and X direction: pick an origin and a point on X, `3` points, `Z` to rotate, `OB` from an object, `V` from the screen, `P` previous, `W` world, `NA` to save and restore by name. Typed coordinates and angles, the coordinate readout, grid, ortho, polar tracking, dimensions, text and Properties follow it; `*x,y` is a world coordinate. PLAN turns the Model screen to match a UCS |
| Model viewports | VPORTS opens a dialog with a preview to split the Model tab into 2, 3 or 4 viewports, split one further, and save, restore, rename or delete named configurations; -VPORTS does the same on the command line and also joins two. Drag the line between viewports to resize them, or the point where two lines meet to move both. Each viewport zooms and pans on its own; click one or press Ctrl+R to make it current, also in the middle of a command |
| Title block | TITLEBLOCK: border and title block, A4 to A0; select the frame and run it again, or double-click the frame, to edit. Plotting takes paper size and scale from the frame |
| Object snap | OS: settings for 14 snap modes as in AutoCAD, also during a command; OSMODE; F3 toggles. During a command, type END, MID, CEN, GCE, NOD, QUA, INT, EXT, INS, PER, TAN, NEA, APP, PAR, NON or use Shift + right-click for a single point |
| Variables | DIMCEN, DIMTXT, DIMDEC, DIMASZ, DIMSCALE and the other DIM variables, TEXTSIZE, FILLETRAD, OFFSETDIST, HPSCALE, HPANG, HPASSOC, HPISLANDDETECTION, CURSORSIZE, PICKBOX, GRIPS, GRIPSIZE, GRIPOBJLIMIT, POLARANG, ZOOMFACTOR, SAVETIME, PICKADD, DBLCLKEDIT, ISAVEBAK, DIMLAYER, HPLAYER, LAYLOCKFADECTL, SELECTIONCYCLING, WIPEOUTFRAME |
| Plot | PLOT (Ctrl+P): A4-A0, standard scales, vector PDF, CTB plot styles; MULTIPLOT: one page per selected frame, block or rectangle, turned to fit the paper; PUBLISH: layouts of several drawings into one or many PDFs; PNGOUT, JPGOUT |
| Tools | OP, MEA (measure: `D` distance, `R` radius, `A` angle, `AR` area), DI, AA, LI, ID, FIND, SELECTSIMILAR, FI or QSELECT (selection filter, also during a command), PU, ST, W, PR, LTS, Z, ZE, P, RE, CAL (calculator, also during a command), HIDE, ISOLATE, UNISOLATE, COLOR, LINETYPE, LWEIGHT, MULTIPLE, SETVAR, STATUS, UNITS (UN), LIMITS, COMPARE (differences between two drawings), SPELL (SP, Vietnamese), REPORTBUG (review the local error log and report a problem; nothing is sent by itself) |

## AI panel

Press Ctrl+Shift+A (or type `AI`) to open a chat panel beside the drawing. Ask for what you need, for example "draw a D200 flange with 8 D18 holes on a 160 bolt circle", or select objects and say "make this 20 mm longer". The AI draws in the open drawing, asks you to click a point when it needs one, and Ctrl+Z undoes its work.

The panel runs [Claude Code](https://claude.com/claude-code) or [Codex](https://developers.openai.com/codex) as installed on your computer; choose one in OP, AI page. Either way the AI gets only the HeronCAD tools below: no shell and no access to files except opening, saving and exporting drawings, the files you attach and the project folder you choose. With Codex, HeronCAD turns off its command, file and web tools and your other MCP servers for this panel only, and refuses to start a Codex version that is too old to be locked this way. You sign in yourself with your own account or API key; HeronCAD never sees or stores the credentials, and usage counts toward your account. What you type, the files you attach, and the drawing data and project documents the AI reads are sent to Anthropic (Claude Code) or OpenAI (Codex), or to the provider you configured there. HeronCAD is not affiliated with or endorsed by either company.

**Attach** gives the AI pictures, PDF, Excel (`.xlsx`), TXT or CSV files, up to 10 per message and 30 MB each. You can also drop files on the panel or paste a screenshot with Ctrl+V. The AI gets the text and a picture of the first four pages of a PDF, reads further pages itself and can zoom into small print. For Excel it reads the saved values, not formulas. Open DWG and DXF drawings with OPEN instead of attaching them.

**Project folder** lets the AI know a project in every chat. Choose a folder; HeronCAD remembers it for next time. Put your conventions (layers, text styles, materials) in `HERONCAD.md` there: **Edit conventions** creates the file, and the AI follows it whenever it draws. Other documents in the folder and its subfolders are listed for the AI, which reads the ones it needs. If the folder already has a `HERONCAD.md`, or someone else changes it, HeronCAD shows it and asks before the AI follows it, so check files you received from others. The AI cannot read documents outside that folder or change anything in it, except to add a line to `HERONCAD.md` after you have seen the exact text and agreed.

**History** lists earlier chats so you can reopen and continue them. They are the transcripts Claude Code or Codex keeps on your computer, listed separately for each; HeronCAD makes no copy. The AI can use a network share only after you have opened a file or chosen a project folder there yourself. Attached files are not kept by HeronCAD, but what was sent stays in those transcripts.

## MCP: let AI assistants read and draw

HeronCAD includes an [MCP](https://modelcontextprotocol.io) server. Open the HeronCAD desktop app, then register the bridge with your assistant. The quickest way is OP, AI page: it shows the text for ChatGPT, Codex and Claude Code with the paths of your computer already filled in, ready to copy. To do it by hand with Claude Code, if you used the installer (no Node.js needed):

```powershell
claude mcp add --scope user heroncad --env ELECTRON_RUN_AS_NODE=1 -- "$env:LOCALAPPDATA\Programs\HeronCAD\HeronCAD.exe" "$env:LOCALAPPDATA\Programs\HeronCAD\resources\app.asar\electron\mcp.cjs"
```

Adjust the paths if you chose another install folder. When running from source (Node.js 20 or later):

```powershell
claude mcp add --scope user heroncad -- node "HERONCAD_FOLDER\electron\mcp.cjs"
```

For Codex and the ChatGPT desktop app, add this to `%USERPROFILE%\.codex\config.toml` (`heroncad_ask` can wait up to 5 minutes for you, hence the longer timeout):

```toml
[mcp_servers.heroncad]
command = 'C:\Users\YOU\AppData\Local\Programs\HeronCAD\HeronCAD.exe'
args = ['C:\Users\YOU\AppData\Local\Programs\HeronCAD\resources\app.asar\electron\mcp.cjs']
env = { ELECTRON_RUN_AS_NODE = "1" }
tool_timeout_sec = 330
```

For other apps, add a stdio server with the same `command`, `args` and environment variables.

| Tools | What they do |
|---|---|
| `heroncad_drawings`, `heroncad_info`, `heroncad_query`, `heroncad_view` | Read open drawings, layers, blocks and objects, and take a picture |
| `heroncad_context` | The AI knows what you have selected, what you are looking at and what you just edited: select a shape and say "fix this" |
| `heroncad_ask`, `heroncad_show` | The AI asks you to click a point or select objects in the drawing (Esc to skip), or zooms to and selects something for you to review |
| `heroncad_draw`, `heroncad_update`, `heroncad_delete`, `heroncad_layer` | Draw, edit, delete and manage layers with JSON |
| `heroncad_run`, `heroncad_commands` | Run any drawing command as if typed on the command line |
| `heroncad_code` | The AI writes JavaScript that runs inside HeronCAD: calculations, loops, parametric drawing, bulk edits. It runs in a sandbox (no network, no files), each run is one undo step, and an error leaves the drawing unchanged |
| `heroncad_command_save`, `heroncad_command_list` | The AI writes new commands for you, such as `FLANGE`: they prompt like built-in ones and get a button on the My Commands tab. Installed only if you agree; view the code or delete them with `MYCOMMANDS` |
| `heroncad_new`, `heroncad_open`, `heroncad_save`, `heroncad_pdf`, `heroncad_undo` | Files, PDF export, undo |

- Each call is one Ctrl+Z step; on an error the drawing is restored. The command line logs what the AI did.
- The AI cannot edit a drawing while you are in the middle of a command in it, and never overwrites an existing file when saving under a new name.
- The connection stays on your computer, through a local pipe. Turn it off in OP, AI page.

## Source code

- `src/core`: geometry, hatching, blocks, objects, editing, command engine, DXF. Independent of the UI.
- `src/core/mesh.ts`, `src/ui/gpu.ts`: linework of large drawings (over 1,500 objects) is drawn by the graphics card with WebGL2, falling back to canvas.
- `src/ui`: canvas, panels, mouse and keyboard.
- `electron`: desktop shell and MCP server (`mcp.cjs` is the stdio bridge, `mcp-host.cjs` runs in the app, `mcp-tools.cjs` declares the tools).

To add a command, write a generator in `src/core/commands3.ts` and add it to `MORE3`; the command line picks it up. For a ribbon button, add the command name to `src/ui/ribbon.ts`. The button uses the icon of the same name in `src/ui/icons.ts`.

## Current limitations

- Plot styles: color tables (CTB) only. Drawings that use named plot styles (STB) are reported on open and plot with object colors. Patterned fill styles in a CTB plot solid, and CTB linetypes and the grays of colors 9 and 250-254 are approximate. When AutoCAD is installed, its CTB files are used in place of the built-in tables of the same name. CTB files cannot be edited here.
- MULTIPLOT recognizes rectangles drawn as one closed polyline, and frames made of lines only inside a block. A frame that matches several standard sizes uses the fallback paper you choose. On inch layouts the paper size is not recognized. PUBLISH and MULTIPLOT need the desktop app.
- Image export is limited to 16384 pixels per side and 150 megapixels.
- DATAEXTRACTION counts, unless you tick otherwise, the blocks placed directly in Model on visible layers, as BLOCKLIST does. Nested blocks, the contents of xrefs, and hidden or frozen layers are options; an xref itself is never counted as a block. Mirrored blocks are counted with the others; add the Mirrored column to separate them. Attribute values are never rounded, and codes such as 007 stay text. Dynamic blocks are counted under the name of the original block, whatever shape they have. A table made from a selection cannot be refreshed by DATALINKUPDATE: select the objects and the table, then run DATAEXTRACTION again. XLSX needs the desktop app.
- Dynamic blocks: made in AutoCAD, used in HeronCAD; parameters cannot be created or edited here yet. Blocks with dimensional constraints, a block properties table or user parameters keep their data and shape but cannot be changed, and you are told. The alignment grip has no effect.
- Block library: desktop app only, up to 20,000 files per folder, 8 levels deep. Images and xrefs inside a library file are left out and reported. Thumbnails are made automatically for DWG up to 3 MB and DXF up to 8 MB.
- Standard parts: only sizes checked against published manufacturer tables are listed. Bolts ISO 4014 and ISO 4017, nuts ISO 4032 and washers ISO 7089 from M5 to M30 (M5, M6, M8, M10, M12, M16, M20, M24, M30); IPE and UPN 80 to 300 (EN 10365); equal angles 40 to 150 (EN 10056-1). Bolt, nut and section data come from [Westfield Fasteners](https://www.westfieldfasteners.co.uk), [wermac.org](https://wermac.org) and the [ArcelorMittal Orange Book](https://orangebook.arcelormittal.com); washers from [fasten.it](https://fasten.it) and McMaster-Carr. Nut heights were found in one source only. Hollow sections have no size list: enter the dimensions; the suggested corner radius is the middle of the range allowed by EN 10219-2. Drawings are simplified (no head chamfer curves) and do not replace the standard for ordering or design.
- OFFSET: on an open polyline that bends back close to itself, a few pieces of the result can stay closer to the original than the distance; AutoCAD trims them. Gradient hatches: CURVED, spherical types and some shift values are approximate, and you are told on open.
- SCRIPT: AutoLISP is not supported. An unknown command or a wrong value stops the script and reports its line. Commands that open or close drawings do not run in a script, and commands that read or write files ask first. No script can start another program. DELAY works between commands only, and a command left waiting at the end of the file is ended. Commands follow the prompts AutoCAD uses in scripts: FILLET R and CHAMFER D end the command, COPY copies once unless you add M, TRIM and EXTEND ask for the edges first, and MTEXT reads lines until an empty one. For hatches and arrays use -HATCH and -ARRAY; HATCH and ARRAY ask in a different order. -HATCH has only the pattern and Select objects options, CHANGE only changes properties, and SOLID is stored as a solid hatch, so an unrotated polar -ARRAY places it by its center instead of its first point. If a script sets no text height, HeronCAD uses its own default (3.5; AutoCAD metric: 2.5). Test a script on a copy first.
- MTEXT keeps the font, height, width, slant, color and underline of each part, and its original codes are saved back unless you edit the text; editing the text or changing its font or style gives the whole text one format. Lines wrap at the frame width; tabs and indents inside the text are ignored, stacked fractions are shown as 1/2, and each table cell uses one format. Typed dimension text and text with fields keep their formatting too.
- Opening DXF: blocks, hatches, splines, construction lines and leaders (LEADER, MULTILEADER) are preserved; AutoCAD tables and fields are preserved and editable; tables linked to Excel become plain tables (you are told); xrefs and images are loaded from their saved path or next to the drawing, and missing ones are listed; embedded OLE tables are skipped. The app reports this and asks you to save to a new file.
- Xrefs and images: images with an inverted boundary, and clips on block arrays (MINSERT) or tilted blocks, are shown whole, and you are told. Files outside the drawing's folder, or on a network, are read only after you agree. Images over 4,096 pixels on a side are displayed at reduced resolution. AutoCAD loads only DWG files as xrefs: DXF xrefs work in HeronCAD, but attaching one or packing it with ETRANSMIT shows a warning. References work in the desktop app only.
- Objects pasted from other programs (OLE, for example a Paint logo) are kept unchanged on save, also inside blocks, and can be moved, resized and deleted. Pasted bitmaps are displayed; other content shows as a frame. They always stay horizontal, and their content cannot be edited.
- RECOVER rebuilds damaged text DXF record by record. A damaged DWG can be recovered only as far as ODA File Converter can still read it, and it does not report what it repaired. ETRANSMIT cannot change paths inside a referenced DWG or binary DXF, and warns when that matters.
- Layouts, viewports, scales, clip boundaries and per-viewport layer visibility are read from and written to DXF/DWG. 3D viewports are skipped with a notice. You can work inside a rotated viewport like in any other.
- HeronCAD draws in 2D. A named view tilted in 3D opens on the same place seen straight from above, and a UCS tilted in 3D is treated as the World UCS; both are kept when you save. The background, sun, live section and visual style of a view are not shown but are kept when you save; the visual style is kept only from DWG files and 2018 DXF files. All model viewports share one UCS. The AI assistant always works in world coordinates.
- DWG: reading and writing need ODA File Converter (free, opendesign.com), which converts through DXF; HeronCAD runs it for you on a copy. AutoCAD is not required and is used only if ODA is not installed. Desktop app only. When writing, the DWG is read back and its objects are counted before the file is replaced.
- Polyline width: W (or H for half-width) in PL, W in REC and PE; editable in the properties panel and copied by MA. Tapered segments are drawn solid even on a dashed layer.
- Arc length dimensions are saved as AutoCAD's own arc length dimensions, with the symbol set in the dimension style (before the text, above it or none). In DIMARC, `P` measures part of the arc and `L` adds a leader (arcs over 90°).
- Associative dimensions: points on external references are not linked. Moving a dimension off its geometry or erasing the geometry breaks the link, and you are told. When a file is opened, a dimension whose points no longer lie on its geometry is left as it is and listed in the opening report.
- DIMBREAK does not follow objects that you move later: run it again. Breaks, the line jog and the inspection frame are saved for HeronCAD; other programs show them until they rebuild the dimension. Breaks made in AutoCAD are shown as solid lines, and you are told.
- Associative arrays: rectangular and polar only; path arrays are always separate copies. Other programs see such an array as a block. MLINE objects from other programs become grouped polylines, and gaps cut in them are shown closed (you are told). REGION creates closed polylines, not ACIS regions.
- XCLIP keeps or drops each text as a whole, by its center. An inverted clip is saved as one polygon with a slit. UNITS is decimal only. SPELL checks the structure of accented Vietnamese syllables, offline; it does not check English or words without accents.
- Not available yet: leaders with block content (lines are kept, the symbol is dropped).
- WIPEOUT: straight edges only; masks that hide everything outside their boundary (inverted) are skipped with a notice.
- Layer states: 24-bit colors are read back only by HeronCAD; other programs see the nearest of the 255 standard colors. Per-viewport settings are not stored.
- Text and binary DXF can be read; text DXF is written. Text styles and fonts are kept on save; SHX fonts (including big fonts) are drawn, plotted and exported with their own strokes. Fonts are looked up among the fonts you added, next to the drawing, and in the AutoCAD and Windows Fonts folders; missing ones are listed on opening, and FONTS lets you add font files or choose substitutes. Substitutes never change the font names in the file. Text for VNI and TCVN3 fonts stays readable when the font is missing. Vertical text is drawn horizontally.
- Splines and ellipses cannot be joined with JOIN; convert them to polylines with PE first. FILLET joins a line or arc only to the first or last segment of an open polyline. PEDIT Fit gives arcs that can differ slightly from AutoCAD's.
- Hatches follow their boundary like AutoCAD (HPASSOC, on by default). New hatches fill only the outer ring of nested boundaries, as AutoCAD does by default; HPISLANDDETECTION changes this (0 alternate, 1 outer, 2 everything). If the boundary is left open, the hatch keeps its last shape until the boundary closes again. Moving only the hatch, deleting or exploding the boundary, or copying the hatch without its boundary breaks the link; the command line tells you.
- Tables (TB) are TABLE objects as in AutoCAD: merged cells, table styles (TS), 9 alignments, colors, borders, formulas such as `=Sum(C3:C5)*2`, fields in cells. While typing a formula, click a cell to insert its address; Sum, Average, Count and Cell can also pick cells in the drawing, including other tables. Formulas are shown in a readable form: `=Table2!D5+2*G3` takes D5 from another table (the dialog says which table that is and can show it in the drawing), and `d{=Table2!K7}x8` mixes text and formulas. Adding or deleting rows and columns shifts addresses everywhere they are used, and circular references are reported. Edit in a dialog (double-click the table), drag grips to resize columns. Mirrored tables stay readable tables, as in AutoCAD; unevenly scaled tables are written as blocks. `BANG_n` tables from older versions can still be edited and become TABLE objects.
- Fields (FIELD): date, file name, layout name, user, object properties (area, length, radius...), drawing properties, formulas. They update on open, save, plot and RE; dates change only with UPDATEFIELD. Double-click a text or dimension to edit it in place, then use the Insert Field button, the right-click menu or Ctrl+F to put a field at the cursor; with the cursor inside a field the same command edits it. In dimension text `<>` stays the measured value, for example `<> (d{=Table1!B3}x8)`. Text that comes from a field has a gray background on screen only (FIELDDISPLAY 0 or 1), never in plots or exports. Drawing properties (DWGPROPS: title, author, comments and custom properties) are read, saved and used by fields, including fields inside blocks; `-DWGPROPS` sets one from the command line or a script. On opening, HeronCAD lists fields whose property does not exist and keeps their text. Other field types (Sheet Set, LISP, plot information) keep their text and are written back unchanged.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Report bugs and suggest features in Issues, in English or Vietnamese.

## License

[GPL-3.0](LICENSE) or later. PDF files are read with [pdf.js](https://mozilla.github.io/pdf.js/) (Apache 2.0); its license and those of its fonts and decoders are in `resources\app.asar\dist\pdfjs`. You may use, modify and redistribute it; anyone who distributes a modified version must also publish its source under the same license.
