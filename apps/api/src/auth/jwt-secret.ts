import { ConfigService } from "@nestjs/config";

export function getJwtSecret(config: ConfigService): string {
  const secret = config.get<string>("JWT_SECRET");
  if (!secret || secret.trim().length < 32 || /replace|example|change-me/i.test(secret)) {
    throw new Error("JWT_SECRET must be a unique secret with at least 32 characters; generate one with: openssl rand -base64 48");
  }
  return secret;
}
