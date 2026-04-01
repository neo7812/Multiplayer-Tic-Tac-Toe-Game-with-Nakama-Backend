import { Client } from '@heroiclabs/nakama-js';

const OP = { MOVE: 1, STATE_UPDATE: 2, GAME_START: 3, GAME_END: 4 };
const client = new Client('defaultkey', '127.0.0.1', '7350', false);
const decoder = new TextDecoder();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, timeoutMs = 12000, stepMs = 120) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await sleep(stepMs);
  }
  return null;
}

async function authPlayer(name) {
  const device = `dev_${name}_${Date.now()}_${Math.floor(Math.random() * 1e9)}`;
  const username = `${name}_${Math.floor(Math.random() * 1e6)}`;
  const session = await client.authenticateDevice(device, true, username);
  const socket = client.createSocket(false, false);
  await socket.connect(session, true);

  const p = { session, socket, userId: session.user_id, events: [], matched: [] };
  socket.onmatchdata = (msg) => {
    let payload = {};
    try { payload = JSON.parse(decoder.decode(msg.data)); } catch {}
    p.events.push({ matchId: msg.match_id, op: msg.op_code, payload });
  };
  socket.onmatchmakermatched = (m) => p.matched.push(m);
  return p;
}

function pullEvent(players, matchId, op) {
  for (const p of players) {
    const idx = p.events.findIndex((e) => e.matchId === matchId && e.op === op);
    if (idx >= 0) return p.events.splice(idx, 1)[0];
  }
  return null;
}

function clearEvents(players, matchId, op) {
  for (const p of players) {
    p.events = p.events.filter((e) => !(e.matchId === matchId && e.op === op));
  }
}

async function rpc(session, id, payload = {}) {
  const r = await client.rpc(session, id, payload);
  return r.payload ?? {};
}

function parseLabel(label) {
  try {
    return typeof label === 'string' ? JSON.parse(label) : (label ?? {});
  } catch {
    return {};
  }
}

const checks = {
  backend_http: false,
  create_room: false,
  room_discovery: false,
  join_by_room_id: false,
  gameplay_end: false,
  stats_update: false,
  timer_separation: false,
  timed_matchmaking: false,
};

let p1;
let p2;

try {
  const ping = await fetch('http://127.0.0.1:7350/');
  checks.backend_http = ping.ok;

  p1 = await authPlayer('SmokeOne');
  p2 = await authPlayer('SmokeTwo');

  const room = await rpc(p1.session, 'create_match', { timer: true });
  const matchId = room.matchId;
  checks.create_room = Boolean(matchId);

  const j1 = await p1.socket.joinMatch(matchId);
  const label = parseLabel(j1.label);

  const discovered = await waitFor(async () => {
    const list = await rpc(p1.session, 'list_open_matches', { timer: true, limit: 50 });
    return Array.isArray(list.rooms) && list.rooms.some((r) => r.matchId === matchId);
  }, 8000, 250);
  checks.room_discovery = Boolean(discovered && label.timerEnabled === true);

  await p2.socket.joinMatch(matchId);
  const started = await waitFor(async () => pullEvent([p1, p2], matchId, OP.GAME_START), 10000);
  checks.join_by_room_id = Boolean(started);

  if (started) {
    let turn = started.payload.currentTurn;
    for (const pos of [0, 3, 1, 4, 2]) {
      const sender = turn === p1.userId ? p1 : p2;
      await sender.socket.sendMatchState(matchId, OP.MOVE, JSON.stringify({ position: pos }));

      const endEv = await waitFor(async () => {
        const ge = pullEvent([p1, p2], matchId, OP.GAME_END);
        if (ge) return { kind: 'end', ev: ge };
        const su = pullEvent([p1, p2], matchId, OP.STATE_UPDATE);
        if (su) return { kind: 'state', ev: su };
        return null;
      }, 12000);

      if (!endEv) break;
      if (endEv.kind === 'state') {
        const movedPos = endEv.ev.payload?.lastMove?.position;
        if (movedPos !== pos) {
          const matchingState = await waitFor(async () => {
            const su = pullEvent([p1, p2], matchId, OP.STATE_UPDATE);
            if (!su) return null;
            return su.payload?.lastMove?.position === pos ? su : null;
          }, 4000, 100);
          if (!matchingState) break;
          turn = matchingState.payload.currentTurn;
          clearEvents([p1, p2], matchId, OP.STATE_UPDATE);
          continue;
        }
        turn = endEv.ev.payload.currentTurn;
        clearEvents([p1, p2], matchId, OP.STATE_UPDATE);
      } else {
        checks.gameplay_end = true;
        break;
      }
    }
  }

  const statOk = await waitFor(async () => {
    const s1 = await rpc(p1.session, 'get_my_stats', {});
    const s2 = await rpc(p2.session, 'get_my_stats', {});
    return (s1.stats?.gamesPlayed >= 1 && s2.stats?.gamesPlayed >= 1) ? true : null;
  }, 10000, 300);
  checks.stats_update = Boolean(statOk);

  // Timer separation test: different timer queries should not match each other.
  p1.matched.length = 0;
  p2.matched.length = 0;
  const qTrue = '+properties.timer:true';
  const qFalse = '+properties.timer:false';
  const t1 = await p1.socket.addMatchmaker(qTrue, 2, 2, { timer: 'true' }, {});
  const t2 = await p2.socket.addMatchmaker(qFalse, 2, 2, { timer: 'false' }, {});
  await sleep(6000);
  checks.timer_separation = p1.matched.length === 0 && p2.matched.length === 0;
  await p1.socket.removeMatchmaker(t1.ticket).catch(() => {});
  await p2.socket.removeMatchmaker(t2.ticket).catch(() => {});

  // Timed matchmaking test
  p1.matched.length = 0;
  p2.matched.length = 0;
  const m1 = await p1.socket.addMatchmaker(qTrue, 2, 2, { timer: 'true' }, {});
  const m2 = await p2.socket.addMatchmaker(qTrue, 2, 2, { timer: 'true' }, {});
  const mm = await waitFor(async () => {
    if (p1.matched.length > 0 && p2.matched.length > 0) {
      return { a: p1.matched.shift(), b: p2.matched.shift() };
    }
    return null;
  }, 15000);

  if (mm) {
    const jm1 = await p1.socket.joinMatch(mm.a.match_id, mm.a.token);
    const jm2 = await p2.socket.joinMatch(mm.b.match_id, mm.b.token);
    const tid = jm1.match_id || jm2.match_id;
    const tstart = await waitFor(async () => pullEvent([p1, p2], tid, OP.GAME_START), 12000);
    checks.timed_matchmaking = Boolean(tstart && tstart.payload?.timerEnabled === true);
  }

  await p1.socket.removeMatchmaker(m1.ticket).catch(() => {});
  await p2.socket.removeMatchmaker(m2.ticket).catch(() => {});
} catch (e) {
  console.error('Smoke error:', e?.message || e);
} finally {
  try { p1?.socket.disconnect(true); } catch {}
  try { p2?.socket.disconnect(true); } catch {}
}

console.log(JSON.stringify(checks, null, 2));
const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
if (failed.length) {
  console.error('FAILED_CHECKS:', failed.join(', '));
  process.exitCode = 1;
} else {
  console.log('ALL_CHECKS_PASS');
}
