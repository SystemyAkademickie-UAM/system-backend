import {
  COMPLETION_REPORT_SCHEMA_VERSION,
  REPORT_PRETTY_INDENT_SPACES,
  REPORT_XML_NIL_ATTRIBUTE,
  REPORT_XML_NIL_TRUE,
  REPORT_XML_PROLOG,
  XML_CHAR_CONTROL_MAX,
  XML_CHAR_CR,
  XML_CHAR_LF,
  XML_CHAR_TAB,
  XML_EXCLUDED_FFFE,
  XML_EXCLUDED_FFFF,
  XML_HIGH_SURROGATE_MAX,
  XML_HIGH_SURROGATE_MIN,
  XML_LOW_SURROGATE_MAX,
  XML_LOW_SURROGATE_MIN,
} from '../../constants/group-report-constants';

/**
 * Child element name for each JSON array key.
 * Element names are fixed; they are never taken from user data.
 */
export const XML_ARRAY_ITEM_ELEMENT: Readonly<Record<string, string>> = {
  students: 'student',
  activities: 'activity',
  items: 'item',
  purchases: 'purchase',
  badges: 'badge',
  owned: 'item',
  purchased: 'event',
  usedHistory: 'event',
  categories: 'category',
  byTier: 'badgeTier',
  mostPopular: 'popularBadge',
  mostPopularItems: 'popularItem',
  stageBreakdown: 'stage',
  distribution: 'rankShare',
};

const XML_INDENT_UNIT = ' '.repeat(REPORT_PRETTY_INDENT_SPACES);

/**
 * Serializes a report model to XML 1.0.
 * Frozen gamification and shop models get `schemaVersion` only as a root attribute.
 * Models that already have `schemaVersion` also emit it as a child element.
 */
export function serializeReportXml(type: string, model: object): string {
  const record = model as Record<string, unknown>;
  const generatedAt = typeof record.generatedAt === 'string' ? record.generatedAt : '';
  const schemaVersion = record.schemaVersion === undefined
    ? String(COMPLETION_REPORT_SCHEMA_VERSION)
    : String(record.schemaVersion);
  const body = Object.entries(record)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => renderNode(key, value, 1))
    .join('\n');
  const lines = [
    REPORT_XML_PROLOG,
    `<report type="${escapeXml(type)}" schemaVersion="${escapeXml(schemaVersion)}" generatedAt="${escapeXml(generatedAt)}">`,
  ];
  if (body.length > 0) {
    lines.push(body);
  }
  lines.push('</report>');
  return `${lines.join('\n')}\n`;
}

function renderNode(name: string, value: unknown, depth: number): string {
  const pad = XML_INDENT_UNIT.repeat(depth);
  if (value === null) {
    return `${pad}<${name} ${REPORT_XML_NIL_ATTRIBUTE}="${REPORT_XML_NIL_TRUE}"/>`;
  }
  if (Array.isArray(value)) {
    return renderArray(name, value, depth, pad);
  }
  if (typeof value === 'object') {
    return renderObject(name, value as Record<string, unknown>, depth, pad);
  }
  return `${pad}<${name}>${escapeXml(primitiveText(value))}</${name}>`;
}

function renderArray(name: string, value: readonly unknown[], depth: number, pad: string): string {
  const itemName = XML_ARRAY_ITEM_ELEMENT[name];
  if (itemName === undefined) {
    throw new Error(`No XML item element for array "${name}"`);
  }
  if (value.length === 0) {
    return `${pad}<${name}>\n${pad}</${name}>`;
  }
  const children = value.map((item) => renderNode(itemName, item, depth + 1)).join('\n');
  return `${pad}<${name}>\n${children}\n${pad}</${name}>`;
}

function renderObject(
  name: string,
  value: Record<string, unknown>,
  depth: number,
  pad: string,
): string {
  const entries = Object.entries(value).filter(([, child]) => child !== undefined);
  if (entries.length === 0) {
    return `${pad}<${name}></${name}>`;
  }
  const children = entries.map(([key, child]) => renderNode(key, child, depth + 1)).join('\n');
  return `${pad}<${name}>\n${children}\n${pad}</${name}>`;
}

function primitiveText(value: unknown): string {
  if (typeof value === 'boolean' || typeof value === 'number') {
    return String(value);
  }
  return String(value);
}

/** Escapes XML text and drops characters that are illegal in XML 1.0. */
export function escapeXml(value: string): string {
  return stripIllegalXmlChars(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function stripIllegalXmlChars(value: string): string {
  let result = '';
  let index = 0;
  while (index < value.length) {
    const code = value.charCodeAt(index);
    if (code >= XML_HIGH_SURROGATE_MIN && code <= XML_HIGH_SURROGATE_MAX) {
      const next = value.charCodeAt(index + 1);
      if (next >= XML_LOW_SURROGATE_MIN && next <= XML_LOW_SURROGATE_MAX) {
        result += value[index] + value[index + 1];
        index += 2;
        continue;
      }
      index += 1;
      continue;
    }
    if (code >= XML_LOW_SURROGATE_MIN && code <= XML_LOW_SURROGATE_MAX) {
      index += 1;
      continue;
    }
    if (code === XML_EXCLUDED_FFFE || code === XML_EXCLUDED_FFFF) {
      index += 1;
      continue;
    }
    if (code <= XML_CHAR_CONTROL_MAX && code !== XML_CHAR_TAB && code !== XML_CHAR_LF && code !== XML_CHAR_CR) {
      index += 1;
      continue;
    }
    result += value[index];
    index += 1;
  }
  return result;
}
