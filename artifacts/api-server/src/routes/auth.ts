import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import { RegisterBody, LoginBody } from "@workspace/api-zod";
import { hashPassword, comparePassword, generateToken, generateGuestToken } from "../lib/auth";
import { requireAuth } from "../middlewares/requireAuth";
import { OAuth2Client } from "google-auth-library";

const router: IRouter = Router();

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID ?? "";
const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID);

// Helper: safe user response
function userResponse(user: typeof usersTable.$inferSelect) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    profilePicture: user.profilePicture ?? null,
    authProvider: user.authProvider,
    createdAt: user.createdAt,
  };
}

// ── Email / password register ─────────────────────────────────────────────
router.post("/auth/register", async (req, res): Promise<void> => {
  const parsed = RegisterBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { name, email, password } = parsed.data;

  const existing = await db.select().from(usersTable).where(eq(usersTable.email, email));
  if (existing.length > 0) {
    res.status(409).json({ error: "User with this email already exists" });
    return;
  }

  const passwordHash = await hashPassword(password);
  const [user] = await db
    .insert(usersTable)
    .values({ name, email, passwordHash, authProvider: "email" })
    .returning();

  const token = generateToken(user.id, user.email);
  res.status(201).json({ token, user: userResponse(user) });
});

// ── Email / password login ────────────────────────────────────────────────
router.post("/auth/login", async (req, res): Promise<void> => {
  const parsed = LoginBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { email, password } = parsed.data;

  const [user] = await db.select().from(usersTable).where(eq(usersTable.email, email));
  if (!user || !user.passwordHash) {
    res.status(401).json({ error: "Invalid email or password" });
    return;
  }

  const valid = await comparePassword(password, user.passwordHash);
  if (!valid) {
    res.status(401).json({ error: "Invalid email or password" });
    return;
  }

  const token = generateToken(user.id, user.email);
  res.json({ token, user: userResponse(user) });
});

// ── Google OAuth login / register ─────────────────────────────────────────
router.post("/auth/google", async (req, res): Promise<void> => {
  const { credential } = req.body as { credential?: string };

  if (!credential) {
    res.status(400).json({ error: "Missing Google credential" });
    return;
  }

  if (!GOOGLE_CLIENT_ID) {
    res.status(503).json({ error: "Google authentication is not configured on this server" });
    return;
  }

  let payload: { sub: string; email: string; name: string; picture?: string } | undefined;
  try {
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: GOOGLE_CLIENT_ID,
    });
    const p = ticket.getPayload();
    if (!p?.email) throw new Error("No email in token");
    payload = {
      sub: p.sub,
      email: p.email,
      name: p.name ?? p.email.split("@")[0],
      picture: p.picture,
    };
  } catch (err: any) {
    res.status(401).json({ error: "Invalid Google token: " + (err?.message ?? "unknown error") });
    return;
  }

  // Find or create user — prevent duplicate accounts by email
  let [user] = await db.select().from(usersTable).where(eq(usersTable.email, payload.email));

  if (!user) {
    // New user — create via Google
    [user] = await db
      .insert(usersTable)
      .values({
        name: payload.name,
        email: payload.email,
        profilePicture: payload.picture ?? null,
        authProvider: "google",
        passwordHash: null,
      })
      .returning();
  } else {
    // Existing user — update profile picture if missing
    if (!user.profilePicture && payload.picture) {
      [user] = await db
        .update(usersTable)
        .set({ profilePicture: payload.picture })
        .where(eq(usersTable.id, user.id))
        .returning();
    }
  }

  const token = generateToken(user.id, user.email);
  res.json({ token, user: userResponse(user) });
});

// ── Guest session ─────────────────────────────────────────────────────────
// Creates a persistent anonymous user keyed by a client-generated UUID.
// Returns a 30-day JWT so the guest can upload and analyse without signing up.
router.post("/auth/guest", async (req, res): Promise<void> => {
  const { guestKey } = (req.body ?? {}) as { guestKey?: string };
  if (!guestKey || typeof guestKey !== "string" || guestKey.length > 64) {
    res.status(400).json({ error: "Missing or invalid guestKey" });
    return;
  }

  const guestEmail = `guest-${guestKey}@paperlens.guest`;

  // Upsert: INSERT ... ON CONFLICT DO NOTHING ensures concurrent requests
  // (e.g. two canvas iframes starting simultaneously) never cause a 500.
  await db
    .insert(usersTable)
    .values({ name: "Guest", email: guestEmail, passwordHash: null, authProvider: "guest" })
    .onConflictDoNothing();

  const [user] = await db.select().from(usersTable).where(eq(usersTable.email, guestEmail));
  if (!user) {
    res.status(500).json({ error: "Failed to create guest session" });
    return;
  }

  const token = generateGuestToken(user.id, user.email);
  res.json({ token, user: userResponse(user) });
});

// ── Get current user ──────────────────────────────────────────────────────
router.get("/auth/me", requireAuth, async (req, res): Promise<void> => {
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, req.userId!));
  if (!user) {
    res.status(401).json({ error: "User not found" });
    return;
  }
  res.json(userResponse(user));
});

export default router;
