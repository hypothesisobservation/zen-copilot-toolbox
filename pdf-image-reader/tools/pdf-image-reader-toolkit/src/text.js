export function cleanPdfText(items) {
  const lines = [];
  let currentLine = '';

  for (const item of items) {
    if (typeof item.str !== 'string') {
      continue;
    }

    currentLine += item.str;
    if (item.hasEOL) {
      lines.push(currentLine.trim());
      currentLine = '';
    } else {
      currentLine += ' ';
    }
  }

  if (currentLine.trim()) {
    lines.push(currentLine.trim());
  }

  return lines
    .filter(Boolean)
    .join('\n')
    .replace(/[\t\u00a0 ]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function hasUsablePdfText(text) {
  const visibleCharacters = text.match(/[\p{L}\p{N}]/gu) ?? [];
  return visibleCharacters.length >= 20;
}