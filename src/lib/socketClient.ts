import { io, type Socket } from 'socket.io-client';
import { getAccessToken } from './apiClient';
import { env, isBackendConfigured } from './env';

let socket: Socket | null = null;

export function getSocketClient(): Socket | null {
  if (!isBackendConfigured) return null;
  const token = getAccessToken();
  if (!token) return null;

  if (!socket) {
    socket = io(env.apiUrl.replace(/\/$/, ''), {
      auth: { token },
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 8000,
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('cadence:auth-tokens-updated', (event) => {
        const nextToken = (event as CustomEvent<{ accessToken?: string }>).detail?.accessToken;
        if (socket && nextToken) {
          socket.auth = { token: nextToken };
          if (!socket.connected) socket.connect();
        }
      });

      window.addEventListener('cadence:auth-tokens-cleared', () => {
        disconnectSocketClient();
      });
    }
  } else {
    socket.auth = { token };
    if (!socket.connected) {
      socket.connect();
    }
  }

  return socket;
}

export function disconnectSocketClient(): void {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
}
