---
name: show
description: Answer as usual, with a picture beside it. Opens a temporary, view-only page in a browser tab with diagrams, charts, equations, tables or a layout made for the question.
argument-hint: "[what you want answered or shown]"
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/estampes.mjs" *), PowerShell(node "${CLAUDE_PLUGIN_ROOT}/estampes.mjs" *), Write(~/AppData/Local/Temp/estampes/**), Edit(~/AppData/Local/Temp/estampes/**), Write(//tmp/estampes-*/**), Edit(//tmp/estampes-*/**), Write(//private/tmp/estampes-*/**), Edit(//private/tmp/estampes-*/**)
---

The person asked for Estampes: your answer, plus a temporary page in their browser that helps them see it.

Their request: $ARGUMENTS

If there is no request, make the page about your last answer.

The page's file, in one of two formats:

```!
node "${CLAUDE_PLUGIN_ROOT}/estampes.mjs" open "${CLAUDE_SESSION_ID}" "${CLAUDE_PROJECT_DIR}"
```

## What to do

1. Do the work the request needs, as you would without Estampes.
2. Decide what is easier to see than to read: a flow, a structure, a comparison, a trend, a layout. The page shows that. It is not a copy of your answer.
3. Write the page to one of the two paths above with the Write tool.
4. Show it:

   ```
   node "${CLAUDE_PLUGIN_ROOT}/estampes.mjs" show "<the page's path>"
   ```

   It tells you what did not work on the page. Fix that in the same file and show it again.
5. Answer in the terminal, in full. The page is thrown away, so the answer must make sense without it, and nothing important may be only on the page. Say that the page is open, and point to it where that helps: "the diagram on the page shows the retry path".

Run each Estampes command by itself and exactly as written here, without variables or `&&`. Those run without asking the person for permission, and anything else does not.

The page is view-only. The person cannot reply or choose anything on it, so do not ask them anything there.

This is for this request only. Make another page when they call Estampes again. If they ask for a change to this page, edit its file and show it again.

## Quick format (.md)

Use this unless the page needs something it cannot do. Write only the content, and Estampes does the styling. It is Markdown, with one `#` title, plus equations and two kinds of drawn blocks.

Equations are LaTeX: `$E = mc^2$` within a line, and `$$` before and after for one on its own. They do not work inside diagrams and charts. In a table, write `\vert` for a bar. Prices with a dollar sign stay as they are.

Any Mermaid diagram, without colors or themes of its own:

````
```mermaid
flowchart LR
  Login --> Check
  Check -->|ok| Home
  Check -->|timeout| Login
```
````

A chart. The first column holds the labels, and each other column is a series, up to 8:

````
```chart
type: bar
title: Response time by endpoint
unit: ms
| endpoint | p50 | p95 |
| /login   | 40  | 180 |
| /search  | 95  | 410 |
```
````

| `type` | For |
|---|---|
| `bar` | Comparing amounts |
| `stack` | Amounts made of parts |
| `line` | Change over time, with evenly spaced rows |

Cells hold plain numbers, or nothing where there is no data. `title` and `unit` are optional. Only chart real numbers.

## Free HTML (.html)

Use this when the layout or the interaction is the point: a mockup of a screen, an explainer with sliders, an annotated drawing. It takes several times longer to write.

Write one complete HTML file with a `<title>`. Put all styles, scripts and pictures inside it, because the page cannot load anything from the internet or from disk. `localStorage` and cookies do not work either. Write equations as MathML, which browsers draw by themselves. Design it for its subject.

## Keeping a page

Pages are deleted when the session ends. When the person asks to keep one ("keep that"), run this, with a short name if its title is not a good one:

```
node "${CLAUDE_PLUGIN_ROOT}/estampes.mjs" keep "<the page's path>" "<name>"
```

It saves the page in the project's `estampes` folder as one HTML file that opens in any browser. Tell them where it is. If this creates the folder, git ignores it, through a `.gitignore` inside it. Commit a page only if they ask, with `git add -f`.
