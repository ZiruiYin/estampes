# Estampes

A Claude Code plugin that puts a picture beside an answer. Call it with a question, and Claude answers in the terminal as usual and also opens a page in your browser with the part that is easier to see than to read: a diagram, a chart, a comparison, a mockup.

```
/estampes:show how does a login request travel through this code?
```

- The page is view-only. It complements the answer and never replaces it.
- The next call replaces the page in the same tab.
- Pages are deleted when the session ends. Say "keep that" to save one in your project's `estampes` folder, as a single HTML file that opens in any browser.
- Everything stays on your computer. A page cannot load anything from the internet.

## Install

It needs Node 20 or later.

```
/plugin install estampes --marketplace ZiruiYin/estampes
```

## Two ways to write a page

| | Quick format | Free HTML |
|---|---|---|
| Claude writes | Markdown, with Mermaid diagrams and charts | The whole page |
| Good for | Flows, structures, comparisons, trends | Mockups, explainers with controls, custom layouts |
| Speed | A few seconds | Several times longer |

Claude picks the quick format unless the page needs more.

## How it works

| Path | What it does |
|---|---|
| `skills/show/SKILL.md` | What Claude is told when you call Estampes |
| `estampes.mjs` | The commands Claude runs: prepare, show, keep, and end |
| `src/server.mjs` | Serves one session's pages to one tab, on this computer only, until the session ends |
| `src/page.mjs`, `src/chart.mjs` | The quick format |
| `src/browser/` | What runs in the browser |
| `vendor/` | [Mermaid](https://mermaid.js.org), [Marked](https://marked.js.org) and the Alegreya Sans typeface, with their licenses |

Run the tests with `node --test`.
