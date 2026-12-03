import { recordMatchRevision } from './revisions.js';

const ALLOWED_STATUSES = new Set(['scheduled', 'live', 'awaiting_confirmation', 'confirmed']);

export function parseScoreFile(text, fileName = 'scores.csv') {
  const content = String(text ?? '').replace(/^\uFEFF/, '').trim();
  if (!content) throw new Error('File không có dữ liệu.');

  let records;
  if (fileName.toLowerCase().endsWith('.json')) {
    let parsed;
    try {
      parsed = JSON.parse(content);
    } catch {
      throw new Error('JSON không hợp lệ.');
    }
    records = Array.isArray(parsed) ? parsed : parsed.matches;
    if (!Array.isArray(records)) throw new Error('JSON phải là một mảng hoặc có thuộc tính "matches".');
  } else {
    records = parseCsv(content);
  }

  if (records.length === 0) throw new Error('File không có dòng kết quả nào.');
  return records.map((record, index) => normalizeRecord(record, index + 1));
}

export function validateScoreUpdates(updates, knownMatchIds) {
  const knownIds = new Set(knownMatchIds);
  const seenIds = new Set();
  const errors = [];

  updates.forEach((update, index) => {
    const row = index + 1;
    if (!update.matchId) errors.push(`Dòng ${row}: thiếu match_id.`);
    else if (!knownIds.has(update.matchId)) errors.push(`Dòng ${row}: không tìm thấy trận ${update.matchId}.`);
    else if (seenIds.has(update.matchId)) errors.push(`Dòng ${row}: ${update.matchId} bị lặp.`);
    seenIds.add(update.matchId);

    if (!ALLOWED_STATUSES.has(update.status)) errors.push(`Dòng ${row}: trạng thái ${update.status || '(trống)'} không hợp lệ.`);
    if (!Number.isInteger(update.homeScore) || update.homeScore < 0) errors.push(`Dòng ${row}: home_score phải là số nguyên không âm.`);
    if (!Number.isInteger(update.awayScore) || update.awayScore < 0) errors.push(`Dòng ${row}: away_score phải là số nguyên không âm.`);
    if (update.status === 'live' && update.liveMinute !== null && (!Number.isInteger(update.liveMinute) || update.liveMinute < 1 || update.liveMinute > 120)) {
      errors.push(`Dòng ${row}: live_minute phải từ 1 đến 120.`);
    }
  });

  if (errors.length) throw new Error(errors.join('\n'));
  return updates;
}

export function applyScoreUpdates(matches, updates, { onRevision, now = () => new Date() } = {}) {
  validateScoreUpdates(updates, matches.map((match) => match.id));
  const changes = [];

  updates.forEach((update) => {
    const match = matches.find((item) => item.id === update.matchId);
    const before = {
      homeScore: match.homeScore,
      awayScore: match.awayScore,
      status: match.status,
    };
    const after = {
      homeScore: update.status === 'scheduled' ? 0 : update.homeScore,
      awayScore: update.status === 'scheduled' ? 0 : update.awayScore,
      status: update.status,
    };
    const revision = recordMatchRevision(
      match,
      {
        ...after,
        liveMinute: update.status === 'live' ? update.liveMinute : null,
      },
      { actor: update.actor, reason: update.reason },
      now(),
    );
    if (!revision) return;
    const change = { match, revision, before, after, actor: update.actor, reason: update.reason };
    changes.push(change);
    onRevision?.(change);
  });

  return changes;
}

export function createScoreCsvTemplate(matches) {
  const header = 'match_id,home_score,away_score,status,live_minute,actor,reason';
  const rows = matches.map((match) => [
    match.id,
    match.status === 'scheduled' ? '' : match.homeScore,
    match.status === 'scheduled' ? '' : match.awayScore,
    match.status,
    match.status === 'live' ? match.liveMinute || '' : '',
    'Ban tổ chức',
    'Nhập kết quả từ file',
  ].map(csvCell).join(','));
  return `\uFEFF${[header, ...rows].join('\r\n')}`;
}

function parseCsv(content) {
  const rows = content.split(/\r?\n/).filter((line) => line.trim()).map(parseCsvRow);
  if (rows.length < 2) throw new Error('CSV cần một dòng tiêu đề và ít nhất một dòng dữ liệu.');
  const headers = rows[0].map((header) => header.trim());
  return rows.slice(1).map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ''])));
}

function parseCsvRow(line) {
  const values = [];
  let value = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"' && quoted && line[index + 1] === '"') {
      value += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === ',' && !quoted) {
      values.push(value);
      value = '';
    } else {
      value += character;
    }
  }
  if (quoted) throw new Error('CSV có dấu ngoặc kép chưa đóng.');
  values.push(value);
  return values;
}

function normalizeRecord(record, row) {
  if (!record || typeof record !== 'object') throw new Error(`Dòng ${row}: dữ liệu không hợp lệ.`);
  const status = stringValue(record.status) || 'awaiting_confirmation';
  const scheduled = status === 'scheduled';
  return {
    matchId: stringValue(record.match_id ?? record.matchId),
    homeScore: scheduled ? 0 : integerValue(record.home_score ?? record.homeScore),
    awayScore: scheduled ? 0 : integerValue(record.away_score ?? record.awayScore),
    status,
    liveMinute: optionalInteger(record.live_minute ?? record.liveMinute),
    actor: stringValue(record.actor) || 'Ban tổ chức',
    reason: stringValue(record.reason) || 'Nhập kết quả từ file',
  };
}

function stringValue(value) {
  return value === undefined || value === null ? '' : String(value).trim();
}

function integerValue(value) {
  const normalized = stringValue(value);
  if (!/^\d+$/.test(normalized)) return Number.NaN;
  return Number.parseInt(normalized, 10);
}

function optionalInteger(value) {
  const normalized = stringValue(value);
  return normalized ? integerValue(normalized) : null;
}

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
