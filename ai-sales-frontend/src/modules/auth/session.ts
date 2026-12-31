export interface SessionUser {
  username: string;
  name: string;
  role: "admin" | "test";
}

const KEY = "agentflow-session";

interface Session {
  token: string;
  user: SessionUser;
}

function read(): Session | null {
  try {
    const session = JSON.parse(localStorage.getItem(KEY) || "null");
    return session?.token && session?.user ? session : null;
  } catch {
    return null;
  }
}

export const getToken = () => read()?.token;
export const getUser = () => read()?.user;

/** The test user only sees the demo campaign. The server enforces this; here we hide what it refuses. */
export const isTestUser = () => getUser()?.role === "test";

export const saveSession = (session: Session) => localStorage.setItem(KEY, JSON.stringify(session));

/** Reloads the page so nothing loaded for the previous user stays in memory. */
export function endSession(): void {
  localStorage.removeItem(KEY);
  window.location.replace("/login");
}
