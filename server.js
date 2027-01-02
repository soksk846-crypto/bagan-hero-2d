const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' }, pingTimeout: 20000, pingInterval: 10000, transports: ['websocket', 'polling'] });
app.use(express.json({ limit: '25mb' }));
app.use(express.static(path.join(__dirname, 'public')));
const OWNER_PIN = process.env.OWNER_PIN || 'solo951@';
const ADS_DB_PATH = path.join(__dirname, 'ads.json');
let sponsorAds = [];
try { const _fs = require('fs'); if (_fs.existsSync(ADS_DB_PATH)) { const _p = JSON.parse(_fs.readFileSync(ADS_DB_PATH, 'utf8')); if (Array.isArray(_p)) sponsorAds = _p; } } catch (_) {}
function saveAdsDb() { try { require('fs').writeFileSync(ADS_DB_PATH, JSON.stringify(sponsorAds)); } catch (_) {} }
app.get('/api/ad', (_req, res) => res.json({ ads: sponsorAds }));
app.post('/api/ad', (req, res) => {
  const { pin, id, title, type, rewardGold, phone, link, dataUrl } = req.body || {};
  if (pin !== OWNER_PIN) return res.status(403).json({ ok: false, error: 'Invalid Owner PIN' });
  const ad = { id: id || ('ad_' + Date.now()), title: String(title || 'Sponsor Ad').slice(0, 60), type: type === 'video' ? 'video' : 'image', rewardGold: Math.max(10, Math.min(50000, Number(rewardGold) || 150)), phone: String(phone||'').trim(), link: String(link||'').trim(), dataUrl };
  sponsorAds.push(ad);
  saveAdsDb();
  io.emit('adUpdated', { ads: sponsorAds });
  res.json({ ok: true, ads: sponsorAds });
});
app.delete('/api/ad/:id', (req, res) => {
  const { pin } = req.body || {};
  if (pin !== OWNER_PIN) return res.status(403).json({ ok: false, error: 'Invalid Owner PIN' });
  sponsorAds = sponsorAds.filter(a => a.id !== req.params.id);
  saveAdsDb();
  io.emit('adUpdated', { ads: sponsorAds });
  res.json({ ok: true, ads: sponsorAds });
});


// ---- SERVER-VERIFIED ANTI-CHEAT REFERRAL DATABASE (MAX 10 / DEVICE) ----
const fs = require('fs');
const REF_DB_PATH = path.join(__dirname, 'referrals.json');
let refDb = { devices: {}, codes: {} };
try {
  if (fs.existsSync(REF_DB_PATH)) {
    const parsed = JSON.parse(fs.readFileSync(REF_DB_PATH, 'utf8'));
    if (parsed && parsed.devices && parsed.codes) refDb = parsed;
  }
} catch (_) {}
function saveRefDb() {
  try { fs.writeFileSync(REF_DB_PATH, JSON.stringify(refDb, null, 2)); } catch (_) {}
}
function genShortCode(prefix) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return prefix + out;
}

app.post('/api/referral/register', (req, res) => {
  const deviceId = String(req.body?.deviceId || '').trim().slice(0, 48);
  let code = String(req.body?.inviteCode || '').trim().toUpperCase();
  if (!deviceId) return res.status(400).json({ ok: false, error: 'Missing deviceId' });
  if (refDb.devices[deviceId]) {
    const dev = refDb.devices[deviceId];
    return res.json({ ok: true, inviteCode: dev.inviteCode, count: Math.min(10, dev.count || 0), claimedCount: Math.min(10, dev.claimedCount || 0) });
  }
  if (!/^BH-INV-[A-Z0-9]{4}$/.test(code) || refDb.codes[code]) {
    do { code = genShortCode('BH-INV-'); } while (refDb.codes[code]);
  }
  refDb.devices[deviceId] = { inviteCode: code, count: 0, claimedCount: 0, usedRef: '', redeemedBy: [], ackCodes: [] };
  refDb.codes[code] = deviceId;
  saveRefDb();
  res.json({ ok: true, inviteCode: code, count: 0, claimedCount: 0 });
});

app.post('/api/referral/redeem', (req, res) => {
  const deviceId = String(req.body?.deviceId || '').trim().slice(0, 48);
  const refCode = String(req.body?.refCode || '').trim().toUpperCase();
  if (!deviceId || !/^BH-INV-[A-Z0-9]{4}$/.test(refCode)) return res.status(400).json({ ok: false, error: 'Invalid code format' });
  if (!refDb.devices[deviceId]) {
    let myCode;
    do { myCode = genShortCode('BH-INV-'); } while (refDb.codes[myCode]);
    refDb.devices[deviceId] = { inviteCode: myCode, count: 0, claimedCount: 0, usedRef: '', redeemedBy: [], ackCodes: [] };
    refDb.codes[myCode] = deviceId;
  }
  const friendDev = refDb.devices[deviceId];
  if (friendDev.usedRef) return res.status(400).json({ ok: false, error: 'ဤဖုန်းသည် Code သုံးပြီးပါပြီ' });
  const ownerId = refDb.codes[refCode];
  if (!ownerId || !refDb.devices[ownerId]) return res.status(404).json({ ok: false, error: 'ဤ Invite Code မရှိပါ' });
  if (ownerId === deviceId) return res.status(400).json({ ok: false, error: 'ကိုယ့် Code ကိုယ် ပြန်သုံးလို့မရပါ' });
  const ownerDev = refDb.devices[ownerId];
  if (ownerDev.redeemedBy.includes(deviceId)) return res.status(400).json({ ok: false, error: 'ဤဖုန်းဖြင့် အတည်ပြုပြီးပါပြီ' });
  if ((ownerDev.count || 0) >= 10) return res.status(400).json({ ok: false, error: 'ဖိတ်ခေါ်ခွင့် 10/10 ပြည့်သွားပါပြီ' });

  const ackCode = genShortCode('BH-ACK-');
  friendDev.usedRef = refCode;
  ownerDev.redeemedBy.push(deviceId);
  ownerDev.ackCodes.push(ackCode);
  ownerDev.count = Math.min(10, (ownerDev.count || 0) + 1);
  saveRefDb();
  res.json({ ok: true, ackCode, ownerCount: ownerDev.count });
});

app.get('/api/referral/status', (req, res) => {
  const code = String(req.query?.code || '').trim().toUpperCase();
  const ownerId = refDb.codes[code];
  if (!ownerId || !refDb.devices[ownerId]) return res.status(404).json({ ok: false, error: 'Not found' });
  const d = refDb.devices[ownerId];
  res.json({ ok: true, inviteCode: code, count: Math.min(10, d.count || 0), claimedCount: Math.min(10, d.claimedCount || 0) });
});

app.post('/api/referral/claim', (req, res) => {
  const deviceId = String(req.body?.deviceId || '').trim().slice(0, 48);
  const dev = refDb.devices[deviceId];
  if (!dev) return res.status(404).json({ ok: false, error: 'Device not registered' });
  const total = Math.min(10, dev.count || 0);
  const prevClaimed = Math.min(10, dev.claimedCount || 0);
  const newlyClaimed = Math.max(0, total - prevClaimed);
  if (newlyClaimed <= 0) return res.json({ ok: true, newlyClaimed: 0, totalCount: total, rewardGold: 0, grantWeapon: false, grantHero: false });
  const grantWeapon = prevClaimed < 5 && total >= 5;
  const grantHero = prevClaimed < 10 && total >= 10;
  dev.claimedCount = total;
  saveRefDb();
  res.json({ ok: true, newlyClaimed, totalCount: total, rewardGold: newlyClaimed * 1500, grantWeapon, grantHero });
});


// ---- 9-DIGIT PLAYER ID REGISTRY, ONLINE PRESENCE & PLAY INVITES ----
const playersById = new Map(); // playerId -> { playerId, name, role, mode, socketId }
function broadcastPresence() {
  io.emit('presenceUpdate', Array.from(playersById.values()).map(p => ({ playerId: p.playerId, name: p.name, role: p.role, mode: p.mode, avatar: p.avatar || '' })));
}
app.post('/api/friends/find', (req, res) => {
  const pid = String(req.body?.playerId || '').replace(/\D/g, '').slice(0, 9);
  const p = playersById.get(pid);
  if (!p) return res.json({ ok: false, error: 'Not found' });
  res.json({ ok: true, player: { playerId: p.playerId, name: p.name, role: p.role, mode: p.mode, avatar: p.avatar || '', online: true } });
});


// ---- GLOBAL TOP 10 LEADERBOARD (FILE-PERSISTED) ----
const LB_DB_PATH = path.join(__dirname, 'leaderboards.json');
let globalLb = [];
try {
  if (fs.existsSync(LB_DB_PATH)) {
    const p = JSON.parse(fs.readFileSync(LB_DB_PATH, 'utf8'));
    if (Array.isArray(p)) globalLb = p;
  }
} catch (_) {}
function saveLb() { try { fs.writeFileSync(LB_DB_PATH, JSON.stringify(globalLb, null, 2)); } catch (_) {} }
app.get('/api/leaderboard', (_req, res) => res.json({ ok: true, top: globalLb.slice(0, 10) }));
app.post('/api/leaderboard/submit', (req, res) => {
  const pid = String(req.body?.playerId || '').replace(/\D/g, '').slice(0, 9);
  if (!pid) return res.status(400).json({ ok: false });
  const entry = {
    playerId: pid,
    name: String(req.body?.name || 'Hero').trim().slice(0, 16),
    hero: HERO_CLASSES.includes(req.body?.hero) ? req.body.hero : 'Knight',
    clearedRoom: Math.max(0, Math.min(100, Number(req.body?.clearedRoom) || 0)),
    bossRushBest: Math.max(0, Number(req.body?.bossRushBest) || 0),
    pvpWins: Math.max(0, Number(req.body?.pvpWins) || 0),
    updatedAt: Date.now()
  };
  const idx = globalLb.findIndex(x => x.playerId === pid);
  if (idx >= 0) globalLb[idx] = entry; else globalLb.push(entry);
  globalLb.sort((a, b) => (b.clearedRoom - a.clearedRoom) || (b.bossRushBest - a.bossRushBest) || (b.pvpWins - a.pvpWins));
  globalLb = globalLb.slice(0, 50);
  saveLb();
  res.json({ ok: true, top: globalLb.slice(0, 10) });
});

const rooms = new Map();

app.get('/api/rooms', (_req, res) => {
  const list = [];
  for (const [code, rm] of rooms.entries()) {
    const count = Object.keys(rm.players || {}).length;
    const max = rm.mode === 'pvp' ? 10 : 5;
    list.push({ code, mode: rm.mode || 'coop', count, max, hostId: rm.hostId || null });
  }
  res.json({ ok: true, rooms: list });
});

const HERO_CLASSES = ['Knight','Ranger','Mage','Lancer','Ninja','Paladin','Healer','Alchemist','Crossbow','Monk','NayHtoo'];

io.on('connection', (socket) => {
  socket.on('joinRoom', ({ roomId = 'BAGAN1', name = 'Hero', role = 'Knight', mode = 'coop', teamSize = 5, preferredTeam = '' } = {}) => {
    const code = String(roomId || 'BAGAN1').toUpperCase().slice(0, 12);
    if (!HERO_CLASSES.includes(role)) role = 'Knight';
    const maxPlayers = mode === 'pvp' ? Math.min(10, Math.max(2, Number(teamSize || 1) * 2)) : 5;
    if (!rooms.has(code)) {
      rooms.set(code, { code, mode, teamSize: Math.min(5, Math.max(1, Number(teamSize) || 1)), stage: 1, players: {} });
    }
    const room = rooms.get(code);
    if (Object.keys(room.players).length >= maxPlayers) {
      socket.emit('roomFull', { roomId: code, max: maxPlayers }); return;
    }
    const blueCount = Object.values(room.players).filter(p => p.team === 'blue').length;
    const redCount = Object.values(room.players).filter(p => p.team === 'red').length;
    const wantTeam = (preferredTeam === 'blue' || preferredTeam === 'red') ? preferredTeam : '';
    let team = mode === 'pvp' ? (wantTeam || (blueCount <= redCount ? 'blue' : 'red')) : 'blue';
    if (mode === 'pvp') {
      if (team === 'blue' && blueCount >= 5 && redCount < 5) team = 'red';
      else if (team === 'red' && redCount >= 5 && blueCount < 5) team = 'blue';
    }
    socket.join(code); socket.data.roomId = code;
    room.players[socket.id] = {
      id: socket.id, name: String(name || 'Hero').slice(0, 16), role, team,
      x: team === 'blue' ? 180 : 1300, y: 420, hp: 160, maxHp: 160
    };
    io.to(code).emit('roomState', room);
    socket.to(code).emit('playerJoined', { name: room.players[socket.id].name, role });
  });




  socket.on('sendFriendGift', ({ toPlayerId, fromName, gold } = {}) => {
    const target = playersById.get(String(toPlayerId || '').replace(/\D/g, '').slice(0, 9));
    if (!target) return;
    io.to(target.socketId).emit('friendGift', { fromName: String(fromName || 'Friend').slice(0, 16), gold: Math.max(100, Math.min(1000, Number(gold) || 300)) });
  });


  socket.on('heroEmote', ({ roomId, name, emote } = {}) => { const code = String(roomId || socket.data.roomId || 'BAGAN1').toUpperCase().slice(0, 16); io.to(code).emit('heroEmote', { name: String(name || 'Hero').slice(0, 16), emote: String(emote || '👍').slice(0, 4) }); });
  socket.on('coopEvent', ({ roomId, kind, fromName, room } = {}) => {
    const code = String(roomId || socket.data.roomId || 'BAGAN1').toUpperCase().slice(0, 16);
    io.to(code).emit('coopEvent', { kind: String(kind || 'raid'), fromName: String(fromName || 'Friend').slice(0, 16), room: Number(room) || 1 });
  });


  socket.on('pingCheck', (t0) => { socket.emit('pongCheck', t0); });

  socket.on('toggleReady', ({ ready } = {}) => {
    const room = rooms.get(socket.data.roomId);
    if (!room || !room.players[socket.id]) return;
    room.players[socket.id].ready = !!ready;
    io.to(socket.data.roomId).emit('roomState', room);
  });

  socket.on('fillPvpBots', ({ roomId } = {}) => {
    const code = String(roomId || socket.data.roomId || 'BAGAN1').toUpperCase().slice(0, 12);
    const room = rooms.get(code);
    if (!room) return;
    room.mode = 'pvp';
    room.teamSize = 5;
    const cap = 5;
    ['blue', 'red'].forEach((tm) => {
      let cur = Object.values(room.players).filter(p => p.team === tm).length;
      let idx = 1;
      while (cur < cap) {
        const botId = `bot_${tm}_${Date.now()}_${idx++}`;
        const role = HERO_CLASSES[Math.floor(Math.random() * HERO_CLASSES.length)];
        room.players[botId] = {
          id: botId, name: `[AI] ${role}`, role, team: tm, isBot: true,
          x: tm === 'blue' ? 180 + cur * 24 : 1300 - cur * 24, y: 260 + cur * 68, hp: 220, maxHp: 220
        };
        cur++;
      }
    });
    io.to(code).emit('roomState', room);
  });

  socket.on('switchTeam', ({ team } = {}) => {
    const room = rooms.get(socket.data.roomId);
    if (!room || !room.players[socket.id]) return;
    if (team !== 'blue' && team !== 'red') return;
    const _tc = Object.values(room.players).filter(p => p.team === team && !p.isBot && p.id !== socket.id).length;
    if (_tc >= 5) { socket.emit('teamFull', { team }); return; }
    room.players[socket.id].team = team;
    room.players[socket.id].x = team === 'blue' ? 180 : 1300;
    io.to(socket.data.roomId).emit('roomState', room);
  });

  socket.on('move', (payload) => {
    const room = rooms.get(socket.data.roomId);
    if (!room || !room.players[socket.id]) return;
    Object.assign(room.players[socket.id], payload);
    socket.to(socket.data.roomId).emit('playerMoved', { id: socket.id, ...payload });
  });

  socket.on('action', (data) => {
    if (socket.data.roomId) socket.to(socket.data.roomId).emit('playerAction', { id: socket.id, ...data });
  });

  socket.on('pvpHit', ({ targetId, dmg } = {}) => {
    const room = rooms.get(socket.data.roomId);
    if (!room || !room.players[targetId]) return;
    room.players[targetId].hp = Math.max(0, room.players[targetId].hp - Math.max(0, Number(dmg) || 0));
    io.to(socket.data.roomId).emit('roomState', room);
  });


  socket.on('joinChat', ({ roomId = 'BAGAN1', name = 'Hero', role = 'Knight' } = {}) => {
    const code = String(roomId || 'BAGAN1').toUpperCase().slice(0, 16);
    socket.join(code);
    socket.data.chatRoom = code;
    socket.data.playerName = String(name || 'Hero').trim().slice(0, 16);
    socket.data.playerRole = HERO_CLASSES.includes(role) ? role : 'Knight';
  });

  socket.on('chatMessage', ({ name, role, text } = {}) => {
    const clean = String(text || '').trim().slice(0, 120);
    if (!clean) return;
    const room = socket.data.roomId || socket.data.chatRoom || 'BAGAN1';
    const sender = String(name || socket.data.playerName || 'Hero').trim().slice(0, 16);
    const sRole = HERO_CLASSES.includes(role) ? role : (socket.data.playerRole || 'Knight');
    io.to(room).emit('chatMessage', { id: socket.id, name: sender, role: sRole, text: clean, ts: Date.now() });
  });


  socket.on('registerPlayer', ({ playerId, name, role, mode, avatar } = {}) => {
    const pid = String(playerId || '').replace(/\D/g, '').slice(0, 9);
    if (pid.length !== 9) return;
    socket.data.playerId9 = pid;
    playersById.set(pid, {
      playerId: pid,
      name: String(name || 'Hero').trim().slice(0, 16),
      role: HERO_CLASSES.includes(role) ? role : 'Knight',
      mode: mode === 'wifi' ? 'wifi' : 'online',
      avatar: String(avatar || '').slice(0, 18000),
      socketId: socket.id
    });
    broadcastPresence();
  });

  socket.on('sendPlayInvite', ({ toPlayerId, fromId, fromName, roomId } = {}) => {
    const target = playersById.get(String(toPlayerId || '').replace(/\D/g, '').slice(0, 9));
    if (!target) return;
    io.to(target.socketId).emit('playInvite', { fromId, fromName: String(fromName || 'Friend').slice(0, 16), roomId: String(roomId || 'BAGAN1') });
  });

  socket.on('replyPlayInvite', ({ toPlayerId, fromName, accepted, roomId } = {}) => {
    const target = playersById.get(String(toPlayerId || '').replace(/\D/g, '').slice(0, 9));
    if (!target) return;
    io.to(target.socketId).emit('playInviteReply', { fromName: String(fromName || 'Friend').slice(0, 16), accepted: !!accepted, roomId: String(roomId || 'BAGAN1') });
  });

  socket.on('disconnect', () => {
    if (socket.data.playerId9) { playersById.delete(socket.data.playerId9); broadcastPresence(); }
    const code = socket.data.roomId, room = rooms.get(code); if (!room) return;
    const leftName = room.players[socket.id]?.name || 'Friend';
    delete room.players[socket.id];
    io.to(code).emit('playerLeft', { name: leftName });
    io.to(code).emit('roomState', room);
    if (Object.keys(room.players).length === 0) rooms.delete(code);
  });
});

const PORT = process.env.PORT || 3000;

// ---- v25 OWNER LIVE GAME CONFIG & INTRO VIDEO MANAGER ----
const GAME_CONFIG_PATH = path.join(__dirname, 'game_config.json');
const DEFAULT_GAME_CONFIG = {
  version: '25.0',
  updateNotes: '',
  announcement: '',
  introVideoUrl: '',
  goldMult: 1,
  xpMult: 1,
  enemyDmgMult: 1,
  bossHpMult: 1,
  gachaGoldCost: 300,
  gachaRubyCost: 2,
  updatedAt: 0
};
let liveGameConfig = { ...DEFAULT_GAME_CONFIG };
try {
  if (fs.existsSync(GAME_CONFIG_PATH)) {
    liveGameConfig = { ...DEFAULT_GAME_CONFIG, ...JSON.parse(fs.readFileSync(GAME_CONFIG_PATH, 'utf8')) };
  }
} catch (_) {}

app.get('/api/config', (req, res) => {
  res.json({ ok: true, config: liveGameConfig });
});

app.post('/api/config', express.json({ limit: '2mb' }), (req, res) => {
  const { pin, config } = req.body || {};
  if (pin !== OWNER_PIN) return res.status(403).json({ ok: false, error: 'Invalid Owner PIN' });
  liveGameConfig = { ...liveGameConfig, ...(config || {}), updatedAt: Date.now() };
  try { fs.writeFileSync(GAME_CONFIG_PATH, JSON.stringify(liveGameConfig, null, 2)); } catch (_) {}
  io.emit('gameConfigUpdated', { config: liveGameConfig });
  res.json({ ok: true, config: liveGameConfig });
});

app.post('/api/intro', express.json({ limit: '22mb' }), (req, res) => {
  const { pin, videoData } = req.body || {};
  if (pin !== OWNER_PIN) return res.status(403).json({ ok: false, error: 'Invalid Owner PIN' });
  if (!videoData || typeof videoData !== 'string') return res.status(400).json({ ok: false, error: 'Missing videoData' });
  try {
    const m = videoData.match(/^data:video\/(mp4|webm);base64,(.+)$/);
    if (!m) return res.status(400).json({ ok: false, error: 'Unsupported video format (mp4/webm only)' });
    const ext = m[1] === 'webm' ? 'webm' : 'mp4';
    const assetsDir = path.join(__dirname, 'public', 'assets');
    if (!fs.existsSync(assetsDir)) fs.mkdirSync(assetsDir, { recursive: true });
    const fname = `custom_intro_${Date.now()}.${ext}`;
    try {
      for (const oldf of fs.readdirSync(assetsDir)) {
        if (oldf.startsWith('custom_intro_')) { try { fs.unlinkSync(path.join(assetsDir, oldf)); } catch (_) {} }
      }
    } catch (_) {}
    fs.writeFileSync(path.join(assetsDir, fname), Buffer.from(m[2], 'base64'));
    const url = `/assets/${fname}`;
    liveGameConfig = { ...liveGameConfig, introVideoUrl: url, updatedAt: Date.now() };
    fs.writeFileSync(GAME_CONFIG_PATH, JSON.stringify(liveGameConfig, null, 2));
    io.emit('gameConfigUpdated', { config: liveGameConfig });
    res.json({ ok: true, url, config: liveGameConfig });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});


// ---- v26 HEALTH CHECK & SERVER-SIDE OWNER PIN VERIFY ----
app.get('/api/health', (req, res) => {
  res.json({ ok: true, version: (typeof liveGameConfig !== 'undefined' ? liveGameConfig.version : '26.0'), uptime: process.uptime() });
});
app.post('/api/owner/verify', express.json(), (req, res) => {
  const { pin } = req.body || {};
  if (pin !== OWNER_PIN) return res.status(403).json({ ok: false, error: 'Invalid Owner PIN' });
  res.json({ ok: true });
});

server.listen(PORT, '0.0.0.0', () => console.log(`Bagan Hero 2D v5.0 (Co-op + PvP 1v1-5v5) running on :${PORT}`));
