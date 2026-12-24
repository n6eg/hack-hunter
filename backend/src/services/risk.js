/**
 * Risk aggregation. NEVER classify a person as a cheater based on a single indicator.
 * We aggregate findings by severity and apply conservative thresholds.
 */
const SEVERITY_WEIGHT = {
  informational: 0,
  low: 1,
  medium: 3,
  high: 7,
  critical: 12,
};

const ORDER = ['informational', 'low', 'medium', 'high', 'critical'];

function computeRisk(findings) {
  if (!Array.isArray(findings) || findings.length === 0) {
    return { level: 'informational', score: 0, reasons: ['No indicators detected.'], counts: countBySeverity([]) };
  }

  const counts = countBySeverity(findings);
  let score = 0;
  for (const f of findings) {
    score += SEVERITY_WEIGHT[f.severity] ?? 0;
  }

  // Diversity: number of distinct modules with at least one non-info finding
  const modulesWithFindings = new Set(
    findings.filter((f) => f.severity !== 'informational').map((f) => f.module_key)
  );
  const diversity = modulesWithFindings.size;

  // Conservative thresholds. High/Critical require MULTIPLE indicators and/or diversity.
  let level = 'informational';
  const reasons = [];

  const nonInfo = findings.filter((f) => f.severity !== 'informational').length;
  if (nonInfo === 0) {
    level = 'informational';
    reasons.push('Only informational observations were recorded.');
  } else if (counts.critical >= 2 && diversity >= 2) {
    level = 'critical';
    reasons.push('Multiple critical indicators observed across independent modules.');
  } else if ((counts.critical >= 1 && (counts.high >= 2 || diversity >= 2)) || (counts.high >= 3 && diversity >= 2)) {
    level = 'high';
    reasons.push('Several high-severity indicators observed across more than one module.');
  } else if (counts.high >= 1 || counts.medium >= 3 || (counts.medium >= 1 && counts.low >= 3)) {
    level = 'medium';
    reasons.push('Notable indicators observed; manual review recommended.');
  } else {
    level = 'low';
    reasons.push('Low-severity indicators observed; likely benign but worth noting.');
  }

  // Explicit guardrail note
  if (nonInfo === 1) {
    reasons.push('Single indicator only — not sufficient on its own to draw conclusions.');
    if (level === 'high' || level === 'critical') level = 'medium';
  }

  return { level, score, reasons, counts, diversity, total: findings.length };
}

function countBySeverity(findings) {
  const counts = { informational: 0, low: 0, medium: 0, high: 0, critical: 0 };
  for (const f of findings) {
    if (counts[f.severity] !== undefined) counts[f.severity]++;
  }
  return counts;
}

function maxSeverity(a, b) {
  return ORDER.indexOf(a) >= ORDER.indexOf(b) ? a : b;
}

module.exports = { computeRisk, countBySeverity, maxSeverity, SEVERITY_WEIGHT };
