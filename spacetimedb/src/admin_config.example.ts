// Copy this file to admin_config.ts for a deployment build.
// Never commit the real file. Store only salted password verifiers and
// SHA-256 hashes of the two authorized, normalized email addresses.
export const ADMIN_PASSWORD_VERIFIER = "replace-with-salted-verifier";
export const ADMIN_EMAIL_HASHES = [
  "replace-with-first-email-sha256",
  "replace-with-second-email-sha256",
] as const;
