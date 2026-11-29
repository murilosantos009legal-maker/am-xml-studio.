import { XMLValidator } from 'fast-xml-parser';

export function validateXml(xml) {
  if (!xml || !xml.trim()) return { valid: false, message: 'O editor está vazio.' };
  const result = XMLValidator.validate(xml, {
    allowBooleanAttributes: false,
    unpairedTags: [],
  });
  if (result === true) {
    const topLevelElements = scanXml(xml).filter((node) => node.path.split('/').filter(Boolean).length === 1);
    if (topLevelElements.length !== 1) {
      return { valid: false, message: 'Um documento XML precisa ter exatamente um elemento raiz.' };
    }
    return { valid: true, message: 'XML bem formado.' };
  }
  return {
    valid: false,
    message: result?.err?.msg || 'O XML contém um erro de sintaxe.',
    line: result?.err?.line,
    column: result?.err?.col,
  };
}

function findTagEnd(xml, start) {
  let quote = null;
  for (let index = start; index < xml.length; index += 1) {
    const char = xml[index];
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '>') {
      return index;
    }
  }
  return -1;
}

function findDeclarationEnd(xml, start) {
  let quote = null;
  let bracketDepth = 0;
  for (let index = start; index < xml.length; index += 1) {
    const char = xml[index];
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '[') {
      bracketDepth += 1;
    } else if (char === ']') {
      bracketDepth = Math.max(0, bracketDepth - 1);
    } else if (char === '>' && bracketDepth === 0) {
      return index;
    }
  }
  return -1;
}

export function scanXml(xml) {
  const nodes = [];
  const stack = [];
  const rootCounts = new Map();
  let index = 0;

  while (index < xml.length) {
    const open = xml.indexOf('<', index);
    if (open < 0) break;
    if (xml.startsWith('<!--', open)) {
      const end = xml.indexOf('-->', open + 4);
      if (end < 0) break;
      index = end + 3;
      continue;
    }
    if (xml.startsWith('<![CDATA[', open)) {
      const end = xml.indexOf(']]>', open + 9);
      if (end < 0) break;
      index = end + 3;
      continue;
    }
    if (xml.startsWith('<?', open)) {
      const end = xml.indexOf('?>', open + 2);
      if (end < 0) break;
      index = end + 2;
      continue;
    }
    if (xml.startsWith('<!', open)) {
      const end = findDeclarationEnd(xml, open + 2);
      if (end < 0) break;
      index = end + 1;
      continue;
    }

    const end = findTagEnd(xml, open + 1);
    if (end < 0) break;
    const rawTag = xml.slice(open, end + 1);

    if (/^<\s*\//.test(rawTag)) {
      if (stack.length) stack.pop();
      index = end + 1;
      continue;
    }

    const nameMatch = /^<\s*([^\s/>]+)/.exec(rawTag);
    if (!nameMatch) {
      index = end + 1;
      continue;
    }
    const tag = nameMatch[1];
    const parent = stack[stack.length - 1];
    const counters = parent ? parent.childCounts : rootCounts;
    const siblingIndex = (counters.get(tag) || 0) + 1;
    counters.set(tag, siblingIndex);
    const path = parent ? `${parent.path}/${tag}[${siblingIndex}]` : `/${tag}[${siblingIndex}]`;
    const attributes = [];
    const attributeStart = nameMatch[0].length;
    const attributeText = rawTag.slice(attributeStart, -1);
    const attrRegex = /([^\s=/>]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
    let match;
    while ((match = attrRegex.exec(attributeText)) !== null) {
      const quote = match[2][0];
      const quoteOffset = match[0].indexOf(quote);
      const valueStart = open + attributeStart + match.index + quoteOffset + 1;
      const value = quote === '"' ? match[3] : match[4];
      attributes.push({
        name: match[1],
        value,
        quote,
        valueStart,
        valueEnd: valueStart + value.length,
      });
    }
    const node = { path, tag, attributes };
    nodes.push(node);
    const selfClosing = /\/\s*>$/.test(rawTag);
    if (!selfClosing) stack.push({ path, tag, childCounts: new Map() });
    index = end + 1;
  }
  return nodes;
}

function decodeAttributeValue(value) {
  return String(value)
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
}

export function attributeOptions(xml) {
  return scanXml(xml).flatMap((node) => node.attributes.map((attribute) => ({
    id: `${node.path}@@${attribute.name}`,
    path: node.path,
    tag: node.tag,
    attribute: attribute.name,
    value: decodeAttributeValue(attribute.value),
    label: `${node.path}  ·  @${attribute.name}="${attribute.value}"`,
  })));
}

function escapeAttributeValue(value, quote) {
  let escaped = String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;');
  if (quote === '"') escaped = escaped.replaceAll('"', '&quot;');
  else escaped = escaped.replaceAll("'", '&apos;');
  return escaped;
}

export function applyAttributePatches(xml, patches) {
  const nodes = scanXml(xml);
  const index = new Map();
  for (const node of nodes) {
    for (const attribute of node.attributes) {
      index.set(`${node.path}\u0000${attribute.name}`, attribute);
    }
  }
  const replacements = [];
  const seen = new Set();
  for (const patch of patches) {
    const key = `${patch.path}\u0000${patch.attribute}`;
    const target = index.get(key);
    if (!target) throw new Error(`O atributo ${patch.attribute} não existe em ${patch.path}.`);
    if (seen.has(key)) throw new Error(`Há mais de uma alteração para @${patch.attribute} em ${patch.path}.`);
    seen.add(key);
    replacements.push({
      start: target.valueStart,
      end: target.valueEnd,
      value: escapeAttributeValue(patch.value, target.quote),
    });
  }
  replacements.sort((a, b) => b.start - a.start);
  let result = xml;
  for (const item of replacements) {
    result = `${result.slice(0, item.start)}${item.value}${result.slice(item.end)}`;
  }
  const validation = validateXml(result);
  if (!validation.valid) throw new Error(`A alteração produziu XML inválido: ${validation.message}`);
  return result;
}

export function summarizeElements(xml) {
  const nodes = scanXml(xml);
  const tags = [...new Set(nodes.map((node) => node.tag))];
  const attributes = [...new Set(nodes.flatMap((node) => node.attributes.map((attribute) => attribute.name)))];
  return { nodeCount: nodes.length, tags, attributes, nodes };
}
