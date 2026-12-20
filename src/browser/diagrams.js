// Draws a quick page's Mermaid diagrams in the page's own colors.
window.estampes.drawing = (async () => {
  const FONT = '"Alegreya Sans", "Segoe UI", system-ui, sans-serif';
  // Mermaid sizes its boxes by measuring text, so the font has to be there first.
  await Promise.all(['400', '700'].map((weight) => document.fonts.load(`${weight} 17px "Alegreya Sans"`)));

  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    fontFamily: FONT,
    themeVariables: {
      fontFamily: FONT,
      fontSize: '17px',
      background: '#fafbfc',
      textColor: '#10253f',
      lineColor: '#4d6480',
      primaryColor: '#dfeaf5',
      primaryBorderColor: '#1f5fa8',
      primaryTextColor: '#10253f',
      secondaryColor: '#fdeadf',
      secondaryBorderColor: '#f47230',
      secondaryTextColor: '#10253f',
      tertiaryColor: '#f0f4f8',
      tertiaryBorderColor: '#b9c8d7',
      tertiaryTextColor: '#10253f',
      edgeLabelBackground: '#fafbfc',
      clusterBkg: '#f0f4f8',
      clusterBorder: '#b9c8d7',
      noteBkgColor: '#fdf3d9',
      noteBorderColor: '#f2a600',
      noteTextColor: '#10253f',
    },
    flowchart: { curve: 'basis', padding: 14 },
  });

  const figures = document.querySelectorAll('.diagram');
  for (const [index, figure] of figures.entries()) {
    const source = figure.textContent;
    try {
      const { svg } = await mermaid.render(`diagram-${index + 1}`, source);
      figure.innerHTML = svg;
      const drawing = figure.querySelector('svg');
      const width = drawing.viewBox.baseVal.width;
      // Shrinks to fit, but stops while the text can still be read. The figure scrolls from there.
      drawing.removeAttribute('height');
      Object.assign(drawing.style, { width: '100%', maxWidth: `${width}px`, minWidth: `${Math.round(width * 0.7)}px` });
    } catch (error) {
      window.estampes.add(`Diagram ${index + 1}: ${error.message}`);
      figure.classList.add('failed');
      figure.replaceChildren(
        Object.assign(document.createElement('p'), { textContent: 'This diagram could not be drawn. Here is its source.' }),
        Object.assign(document.createElement('pre'), { textContent: source.trim() }),
      );
    } finally {
      // Mermaid leaves its workspace behind when a diagram fails.
      document.getElementById(`ddiagram-${index + 1}`)?.remove();
    }
  }
})();
