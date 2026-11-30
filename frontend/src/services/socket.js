import { io } from 'socket.io-client';

class SocketService {
  constructor() {
    this.socket = null;
  }

  connect() {
    if (!this.socket) {
      this.socket = io('/', {
        auth: {
          token: localStorage.getItem('zhh_token')
        },
        transports: ['websocket', 'polling'],
        reconnectionAttempts: 5,
        reconnectionDelay: 1000
      });

      this.socket.on('connect', () => {
        // console.log('Connected to Zero Hunger Hub Socket.IO server:', this.socket.id);
      });
    }
    return this.socket;
  }

  joinUser(userId) {
    if (this.socket && userId) {
      this.socket.emit('join:user', userId);
    }
  }

  joinRole(role) {
    if (this.socket && role) {
      this.socket.emit('join:role', role);
    }
  }

  joinTracking(assignmentId) {
    if (this.socket && assignmentId) {
      this.socket.emit('join:tracking', assignmentId);
    }
  }

  on(event, callback) {
    if (this.socket) {
      this.socket.on(event, callback);
    }
  }

  off(event, callback) {
    if (this.socket) {
      this.socket.off(event, callback);
    }
  }

  subscribe(event, callback) {
    this.on(event, callback);
    return () => this.off(event, callback);
  }

  emit(event, data) {
    if (this.socket) {
      this.socket.emit(event, data);
    }
  }

  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }
}

export const socketService = new SocketService();
