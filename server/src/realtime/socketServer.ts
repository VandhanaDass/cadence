import type { Server as HttpServer } from 'node:http';
import jwt from 'jsonwebtoken';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { env } from '../config/env.js';
import { getRoomsCollection, getWatchPartiesCollection } from '../database/mongo.js';

interface SocketAuthPayload {
  sub?: string;
  type?: string;
}

interface PresenceEntry {
  userId: string;
  joinedAt: string;
  isListening: boolean;
  trackTitle: string | null;
}

let ioInstance: SocketIOServer | null = null;
const roomPresence = new Map<string, Map<string, PresenceEntry>>();

export function getSocketServer(): SocketIOServer | null {
  return ioInstance;
}

export function emitToRoom(roomId: string, event: string, payload: unknown): void {
  ioInstance?.to(`room:${roomId}`).emit(event, payload);
}

export function emitToWatchParty(partyId: string, event: string, payload: unknown): void {
  ioInstance?.to(`watch:${partyId}`).emit(event, payload);
}

export function emitToUser(userId: string, event: string, payload: unknown): void {
  ioInstance?.to(`user:${userId}`).emit(event, payload);
}

function broadcastPresence(roomId: string): void {
  const members = roomPresence.get(roomId);
  const entries = members ? Array.from(members.values()) : [];
  emitToRoom(roomId, 'presence:state', {
    roomId,
    onlineUserIds: entries.map((e) => e.userId),
    listeningUserIds: entries.filter((e) => e.isListening).map((e) => e.userId),
    entries,
  });
}

export function initSocketServer(httpServer: HttpServer): SocketIOServer {
  const allowedOrigins = env.CORS_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error('Origin not allowed by Socket.IO CORS policy.'));
      },
      credentials: true,
    },
  });

  io.use((socket, next) => {
    const token =
      typeof socket.handshake.auth?.token === 'string'
        ? socket.handshake.auth.token
        : typeof socket.handshake.headers.authorization === 'string' &&
            socket.handshake.headers.authorization.startsWith('Bearer ')
          ? socket.handshake.headers.authorization.slice('Bearer '.length).trim()
          : '';

    if (!token) {
      next(new Error('Authentication required'));
      return;
    }

    try {
      const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as SocketAuthPayload;
      if (!decoded.sub || decoded.type !== 'access') {
        next(new Error('Invalid access token'));
        return;
      }
      socket.data.userId = decoded.sub;
      next();
    } catch {
      next(new Error('Invalid or expired access token'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const userId = String(socket.data.userId);
    void socket.join(`user:${userId}`);

    socket.on('room:join', async (payload: { roomId?: string }, ack?: (res: unknown) => void) => {
      try {
        const roomId = typeof payload?.roomId === 'string' ? payload.roomId.trim() : '';
        if (!roomId) {
          ack?.({ ok: false, error: 'roomId is required' });
          return;
        }
        const room = await getRoomsCollection().findOne({ _id: roomId, isActive: true });
        if (!room) {
          ack?.({ ok: false, error: 'Room not found or closed' });
          return;
        }
        const isMember = room.hostId === userId || room.members.some((m) => m.userId === userId);
        if (!room.isPublic && !isMember) {
          ack?.({ ok: false, error: 'Not authorized to join private room' });
          return;
        }

        await socket.join(`room:${roomId}`);
        if (!roomPresence.has(roomId)) roomPresence.set(roomId, new Map());
        roomPresence.get(roomId)!.set(userId, {
          userId,
          joinedAt: new Date().toISOString(),
          isListening: false,
          trackTitle: null,
        });
        broadcastPresence(roomId);
        ack?.({ ok: true });
      } catch {
        ack?.({ ok: false, error: 'Failed to join room' });
      }
    });

    socket.on('room:leave', (payload: { roomId?: string }) => {
      const roomId = typeof payload?.roomId === 'string' ? payload.roomId.trim() : '';
      if (!roomId) return;
      void socket.leave(`room:${roomId}`);
      roomPresence.get(roomId)?.delete(userId);
      broadcastPresence(roomId);
    });

    socket.on(
      'presence:update',
      (payload: { roomId?: string; isListening?: boolean; trackTitle?: string | null }) => {
        const roomId = typeof payload?.roomId === 'string' ? payload.roomId.trim() : '';
        if (!roomId || !socket.rooms.has(`room:${roomId}`)) return;
        const map = roomPresence.get(roomId);
        if (!map) return;
        const existing = map.get(userId);
        map.set(userId, {
          userId,
          joinedAt: existing?.joinedAt ?? new Date().toISOString(),
          isListening: Boolean(payload.isListening),
          trackTitle: payload.trackTitle ?? null,
        });
        broadcastPresence(roomId);
      }
    );

    socket.on('room:reaction', (payload: { roomId?: string; emoji?: string; senderName?: string }) => {
      const roomId = typeof payload?.roomId === 'string' ? payload.roomId.trim() : '';
      const emoji = typeof payload?.emoji === 'string' ? payload.emoji.slice(0, 16) : '';
      if (!roomId || !emoji || !socket.rooms.has(`room:${roomId}`)) return;
      emitToRoom(roomId, 'room:reaction', {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        roomId,
        userId,
        senderName: typeof payload.senderName === 'string' ? payload.senderName : 'Listener',
        emoji,
        createdAt: new Date().toISOString(),
      });
    });

    socket.on('watch:join', async (payload: { partyId?: string }, ack?: (res: unknown) => void) => {
      try {
        const partyId = typeof payload?.partyId === 'string' ? payload.partyId.trim() : '';
        if (!partyId) {
          ack?.({ ok: false, error: 'partyId is required' });
          return;
        }
        const party = await getWatchPartiesCollection().findOne({ _id: partyId, isActive: true });
        if (!party) {
          ack?.({ ok: false, error: 'Watch party not found or ended' });
          return;
        }
        const isMember = party.hostId === userId || party.members.some((m) => m.userId === userId);
        if (!party.isPublic && !isMember) {
          ack?.({ ok: false, error: 'Not authorized to join private watch party' });
          return;
        }
        await socket.join(`watch:${partyId}`);
        ack?.({ ok: true });
      } catch {
        ack?.({ ok: false, error: 'Failed to join watch party' });
      }
    });

    socket.on('watch:leave', (payload: { partyId?: string }) => {
      const partyId = typeof payload?.partyId === 'string' ? payload.partyId.trim() : '';
      if (!partyId) return;
      void socket.leave(`watch:${partyId}`);
    });

    socket.on('disconnect', () => {
      for (const [roomId, members] of roomPresence.entries()) {
        if (members.delete(userId)) {
          broadcastPresence(roomId);
        }
      }
    });
  });

  ioInstance = io;
  return io;
}
