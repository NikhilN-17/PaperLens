import { Router, type IRouter } from "express";

const router: IRouter = Router();

/**
 * GET /api/config
 * Returns public runtime configuration.
 * Google Client ID is intentionally public — it appears in HTML source on
 * any site using Google Sign-In and is NOT a secret.
 */
router.get("/config", (req, res) => {
  const googleClientId = process.env.GOOGLE_CLIENT_ID ?? "";

  // Determine the canonical origin the user is actually accessing.
  // x-forwarded-host is set by the Replit proxy and always reflects the
  // real public domain (dev OR deployed). We prefer it over the static
  // REPLIT_DEV_DOMAIN env var, which is only correct in the dev environment.
  const forwardedHost = (req.headers["x-forwarded-host"] as string ?? "").split(",")[0].trim();
  const replitDomain  = process.env.REPLIT_DEV_DOMAIN ?? "";

  let appOrigin = "";
  if (forwardedHost) {
    // Always trust the forwarded host — it's the domain the browser sees.
    appOrigin = `https://${forwardedHost}`;
  } else if (replitDomain) {
    appOrigin = `https://${replitDomain}`;
  } else if (req.hostname) {
    appOrigin = `${req.protocol}://${req.hostname}`;
  }

  res.json({
    googleClientId: googleClientId || null,
    googleConfigured: !!googleClientId,
    appOrigin,
  });
});

export default router;
