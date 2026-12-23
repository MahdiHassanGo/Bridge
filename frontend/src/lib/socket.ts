import { io, type Socket } from "socket.io-client";
import { API_BASE_URL } from "@/lib/api";

let socketInstance: Socket | null = null;

/**
 * Return the singleton Socket.IO client pointing at the FastAPI `/socket.io` mount.
 * The caller supplies the JWT token when opening the connection.
 */
export function getNotificationSocket(token: string): Socket {
  if (!socketInstance) {
    socketInstance = io(API_BASE_URL, {
      path: "/socket.io",
      autoConnect: false,
      transports: ["websocket", "polling"],
      auth: { token },
    });
  } else {
    socketInstance.auth = { token };
  }
  return socketInstance;
}

export function disconnectNotificationSocket(): void {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}
