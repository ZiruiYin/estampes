# Estampes

Sometimes Claude Code gives a perfectly good explanation, except you have to render half the LaTeX in the head. Diagrams and charts in a terminal can be equally challenging to read. Estampes is a Claude plugin that opens a temporary, read-only browser page alongside Claude’s response, where it can render equations, diagrams, charts, mockups, and anything else that could use a little more screen real estate.

```
/estampes:show how does a login request travel through this code?
```

- The page is view-only. It complements the answer and never replaces it.
- The next call replaces the page in the same tab.
- Pages are deleted when the session ends. Say "keep that" to save one in your project's `estampes` folder, as a single HTML file that opens in any browser.
- Pages are made and kept on your computer, and blocked from loading anything from the internet.

## Install

It needs Node 20 or later. It is made to run on Windows, Mac and Linux, but has only been tested on Windows so far.

```
/plugin install estampes --marketplace ZiruiYin/estampes
```

## License

[MIT](LICENSE). Mermaid, Marked, KaTeX and the Alegreya Sans typeface come with Estampes under their own licenses, which are in `vendor/`.
