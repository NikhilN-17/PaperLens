import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";

const JWT_SECRET = process.env.SESSION_SECRET ?? "questioniq-secret-key";
const JWT_EXPIRY = "7d";
const GUEST_JWT_EXPIRY = "30d";

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export function comparePassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function generateToken(userId: number, email: string): string {
  return jwt.sign({ userId, email }, JWT_SECRET, { expiresIn: JWT_EXPIRY });
}

export function generateGuestToken(userId: number, email: string): string {
  return jwt.sign({ userId, email }, JWT_SECRET, { expiresIn: GUEST_JWT_EXPIRY });
}

export function verifyToken(token: string): { userId: number; email: string } {
  const payload = jwt.verify(token, JWT_SECRET) as { userId: number; email: string };
  return payload;
}
