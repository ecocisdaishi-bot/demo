const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const geoip = require('geoip-lite');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

// two waiting lines
const waiting = { bd: [], world: [] };

function getCountry(socket) {
  const fwd = socket.handshake.headers['x-forwarded-for'];
  const ip = fwd ? fwd.split(',')[0].trim() : socket.handshake.address;
  const geo = geoip.lookup(ip);
  return geo ? geo.country : null;
}

function removeFromQueues(socket) {
  waiting.bd = waiting.bd.filter(s => s.id !== socket.id);
  waiting.world = waiting.world.filter(s => s.id !== socket.id);
}

function leaveChat(socket) {
  removeFromQueues(socket);
  if (socket.partner) {
    socket.partner.emit('partner-left');
    socket.partner.partner = null;
    socket.partner = null;
  }
}

io.on('connection', (socket) => {
  socket.partner = null;

  socket.on('start', (mode) => {
    leaveChat(socket);

    // Bangladesh line only for users located in Bangladesh
    if (mode === 'bd' && getCountry(socket) !== 'BD') {
      socket.emit('not-allowed', 'Bangladesh chat is only for users in Bangladesh.');
      return;
    }

    const line = waiting[mode === 'bd' ? 'bd' : 'world'];
    const other = line.shift();

    if (other && other.connected) {
      socket.partner = other;
      other.partner = socket;
      socket.emit('matched');
      other.emit('matched');
    } else {
      line.push(socket);
      socket.emit('waiting');
    }
  });

  socket.on('message', (text) => {
    if (!socket.partner) return;
    if (typeof text !== 'string') return;
    const clean = text.slice(0, 1000);
    socket.partner.emit('message', clean);
  });

  socket.on('typing', () => {
    if (socket.partner) socket.partner.emit('typing');
  });

  socket.on('next', () => {
    leaveChat(socket);
    socket.emit('ended');
  });

  socket.on('disconnect', () => leaveChat(socket));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Running on port ' + PORT));