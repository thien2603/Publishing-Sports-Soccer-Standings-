import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_MATCHES, TEAMS } from '../src/data.js';
import { calculateStandings, calculateStandingsDetails } from '../src/standings.js';
import { compareStandings, createStandingsSnapshot } from '../src/snapshots.js';
import { recordMatchRevision, restoreMatchesToFrozenInput } from '../src/revisions.js';
import { applyScoreUpdates, createScoreCsvTemplate, parseScoreFile } from '../src/score-import.js';


test('official standings include only confirmed matches', () => {
  const rows = calculateStandings(TEAMS, DEMO_MATCHES);
  const tigers = rows.find((row) => row.teamId === 'tig');
  const phoenix = rows.find((row) => row.teamId === 'phx');
  const giaDinh = rows.find((row) => row.teamId === 'gdu');

  assert.equal(tigers.points, 4);
  assert.equal(tigers.played, 2);
  assert.equal(phoenix.played, 1);
  assert.equal(giaDinh.points, 1);
});

test('standings use points, goal difference and goals scored', () => {
  const rows = calculateStandings(TEAMS, DEMO_MATCHES);
  assert.equal(rows[0].teamId, 'tig');
  assert.equal(rows[0].goalDifference, 1);
  assert.equal(rows[0].points, 4);
});

test('confirming the live match recalculates points without mutating source data', () => {
  const updatedMatches = structuredClone(DEMO_MATCHES);
  updatedMatches.find((match) => match.id === 'match-03').status = 'confirmed';
  const rows = calculateStandings(TEAMS, updatedMatches);
  const giaDinh = rows.find((row) => row.teamId === 'gdu');

  assert.equal(giaDinh.played, 2);
  assert.equal(giaDinh.won, 1);
  assert.equal(giaDinh.points, 4);
  assert.equal(DEMO_MATCHES.find((match) => match.id === 'match-03').status, 'live');
});

test('changing a completed score updates wins, losses and goal difference', () => {
  const updatedMatches = structuredClone(DEMO_MATCHES);
  const firstMatch = updatedMatches.find((match) => match.id === 'match-01');
  firstMatch.homeScore = 3;
  firstMatch.awayScore = 0;
  const rows = calculateStandings(TEAMS, updatedMatches);
  const falcons = rows.find((row) => row.teamId === 'fal');
  const tigers = rows.find((row) => row.teamId === 'tig');

  assert.equal(falcons.points, 3);
  assert.equal(falcons.goalDifference, 2);
  assert.equal(tigers.points, 1);
  assert.equal(tigers.lost, 1);
});

test('awaiting confirmation results are excluded from official standings', () => {
  const updatedMatches = structuredClone(DEMO_MATCHES);
  updatedMatches.find((match) => match.id === 'match-01').status = 'awaiting_confirmation';
  const rows = calculateStandings(TEAMS, updatedMatches);
  assert.equal(rows.find((row) => row.teamId === 'tig').points, 1);
  assert.equal(rows.find((row) => row.teamId === 'fal').played, 1);
});

test('head-to-head is skipped until every mutual match is confirmed', () => {
  const teams = TEAMS.slice(0, 3);
  const details = calculateStandingsDetails(teams, []);
  assert.equal(details.tieBreakDecisions[0].headToHeadApplied, false);
  assert.equal(details.tieBreakDecisions[0].missingMutualMatches.length, 3);
});

test('three-way tie applies the mini-table after all mutual matches are confirmed', () => {
  const teams = TEAMS.slice(0, 3);
  const matches = [
    { id: 'a-b', homeTeamId: teams[0].id, awayTeamId: teams[1].id, homeScore: 1, awayScore: 0, status: 'confirmed' },
    { id: 'b-c', homeTeamId: teams[1].id, awayTeamId: teams[2].id, homeScore: 1, awayScore: 0, status: 'confirmed' },
    { id: 'c-a', homeTeamId: teams[2].id, awayTeamId: teams[0].id, homeScore: 1, awayScore: 0, status: 'confirmed' },
  ];
  const details = calculateStandingsDetails(teams, matches);
  assert.equal(details.tieBreakDecisions[0].headToHeadApplied, true);
  assert.deepEqual(details.tieBreakDecisions[0].missingMutualMatches, []);
  assert.ok(details.rows.every((row) => row.points === 3));
});

test('published snapshots keep frozen rows after live data changes', () => {
  const sourceMatches = structuredClone(DEMO_MATCHES);
  const snapshot = createStandingsSnapshot({
    label: 'Morning table', note: 'Before correction', teams: TEAMS, matches: sourceMatches,
    publishedAt: new Date('2026-12-03T02:00:00.000Z'),
  });
  const publishedFalcons = snapshot.rows.find((row) => row.teamId === 'fal');
  const correctedMatch = sourceMatches.find((match) => match.id === 'match-01');
  correctedMatch.homeScore = 0;
  correctedMatch.awayScore = 0;
  const current = calculateStandings(TEAMS, sourceMatches);
  const comparison = compareStandings(current, snapshot.rows);

  assert.equal(publishedFalcons.points, 0);
  assert.equal(Object.isFrozen(snapshot.rows), true);
  assert.ok(snapshot.checksum.startsWith('fnv1a-'));
  assert.equal(comparison.length, TEAMS.length);
});

test('round three produces a separate historical standings update', () => {
  const roundThreeMatches = DEMO_MATCHES.filter((match) => match.round === 3);
  const snapshot = createStandingsSnapshot({
    label: 'Vòng 3 — Bảng sau vòng đấu',
    note: 'Historical update',
    teams: TEAMS,
    matches: roundThreeMatches,
    publishedAt: new Date('2026-11-30T15:00:00.000Z'),
  });

  assert.equal(roundThreeMatches.length, 4);
  assert.equal(snapshot.includedMatchIds.length, 4);
  assert.equal(snapshot.publishedAt, '2026-11-30T15:00:00.000Z');
  assert.equal(snapshot.rows.find((row) => row.teamId === 'shk').points, 3);
});

test('historical snapshot restores match state and keeps the restore auditable', () => {
  const roundThreeMatches = DEMO_MATCHES.filter((match) => match.round === 3);
  const snapshot = createStandingsSnapshot({
    label: 'Round 3',
    note: 'Restore target',
    teams: TEAMS,
    matches: roundThreeMatches,
    publishedAt: new Date('2026-11-30T15:00:00.000Z'),
    publication: {
      sequence: 1,
      previousSnapshotId: null,
      event: { type: 'round_closed', round: 3 },
    },
  });
  const currentMatches = structuredClone(DEMO_MATCHES);
  const revisions = restoreMatchesToFrozenInput(
    currentMatches,
    snapshot.frozenInput,
    { actor: 'Ban tổ chức', reason: `Khôi phục ${snapshot.id}` },
    new Date('2026-12-03T04:00:00.000Z'),
  );
  const restoredRows = calculateStandings(TEAMS, currentMatches);

  assert.ok(revisions.length > 0);
  assert.ok(currentMatches.filter((match) => match.round === 4).every((match) => match.status === 'scheduled'));
  assert.deepEqual(
    restoredRows.map(({ teamId, points }) => ({ teamId, points })),
    snapshot.rows.map(({ teamId, points }) => ({ teamId, points })),
  );
  assert.equal(snapshot.publication.event.type, 'round_closed');
});

test('BTC confirmation appends exactly one auditable revision', () => {
  const match = structuredClone(DEMO_MATCHES.find((item) => item.status === 'awaiting_confirmation'));
  const initialRevisionCount = match.history.length;
  const revision = recordMatchRevision(
    match,
    { homeScore: match.homeScore, awayScore: match.awayScore, status: 'confirmed', liveMinute: null },
    { actor: 'Ban tổ chức', reason: 'Xác nhận theo biên bản trọng tài' },
    new Date('2026-12-03T03:05:00.000Z'),
  );

  assert.equal(match.status, 'confirmed');
  assert.equal(match.history.length, initialRevisionCount + 1);
  assert.equal(match.history.at(-1), revision);
  assert.equal(revision.from.status, 'awaiting_confirmation');
  assert.equal(revision.to.status, 'confirmed');
});

test('CSV score file is parsed with quoted audit fields', () => {
  const updates = parseScoreFile([
    'match_id,home_score,away_score,status,actor,reason',
    'match-02,2,1,confirmed,Ban tổ chức,"Trọng tài sửa, BTC xác nhận"',
  ].join('\n'), 'scores.csv');

  assert.equal(updates.length, 1);
  assert.deepEqual(updates[0], {
    matchId: 'match-02',
    homeScore: 2,
    awayScore: 1,
    status: 'confirmed',
    liveMinute: null,
    actor: 'Ban tổ chức',
    reason: 'Trọng tài sửa, BTC xác nhận',
  });
});

test('JSON score file accepts a matches wrapper', () => {
  const updates = parseScoreFile(JSON.stringify({
    matches: [{ matchId: 'match-04', homeScore: 1, awayScore: 0, status: 'awaiting_confirmation' }],
  }), 'scores.json');

  assert.equal(updates[0].matchId, 'match-04');
  assert.equal(updates[0].status, 'awaiting_confirmation');
  assert.equal(updates[0].actor, 'Ban tổ chức');
});

test('file import validates all rows before changing any match', () => {
  const sourceMatches = structuredClone(DEMO_MATCHES);
  const before = structuredClone(sourceMatches.find((match) => match.id === 'match-02'));
  const updates = [
    { matchId: 'match-02', homeScore: 2, awayScore: 1, status: 'confirmed', liveMinute: null, actor: 'BTC', reason: 'Import' },
    { matchId: 'missing-match', homeScore: 1, awayScore: 0, status: 'confirmed', liveMinute: null, actor: 'BTC', reason: 'Import' },
  ];

  assert.throws(() => applyScoreUpdates(sourceMatches, updates), /không tìm thấy trận missing-match/);
  assert.deepEqual(sourceMatches.find((match) => match.id === 'match-02'), before);
});

test('file import creates one revision per changed match and recalculates points', () => {
  const sourceMatches = structuredClone(DEMO_MATCHES);
  const callbacks = [];
  const updates = parseScoreFile([
    'match_id,home_score,away_score,status,actor,reason',
    'match-02,2,1,confirmed,BTC,Import vòng 4',
    'match-03,0,1,confirmed,BTC,Import vòng 4',
  ].join('\n'), 'scores.csv');
  const changes = applyScoreUpdates(sourceMatches, updates, {
    onRevision: (change) => callbacks.push(change.revision.id),
    now: () => new Date('2026-12-03T11:00:00.000Z'),
  });
  const rows = calculateStandings(TEAMS, sourceMatches);

  assert.equal(changes.length, 2);
  assert.equal(callbacks.length, 2);
  assert.equal(sourceMatches.find((match) => match.id === 'match-02').history.length, 2);
  assert.equal(sourceMatches.find((match) => match.id === 'match-03').history.length, 2);
  assert.equal(rows.find((row) => row.teamId === 'shk').points, 6);
  assert.equal(rows.find((row) => row.teamId === 'gdu').points, 4);
});

test('CSV template exposes the required score import columns', () => {
  const csv = createScoreCsvTemplate(DEMO_MATCHES);
  assert.match(csv, /match_id,home_score,away_score,status,live_minute,actor,reason/);
  assert.match(csv, /match-02,1,1,awaiting_confirmation/);
});
