/**
 * Prints the link that opens Null AI as you (`npm run link`). It holds the owner key, so open it in
 * your own browser and do not paste it anywhere else.
 *
 * Compiled into `dist/shared/auth/printOwnerLink.js` so `docker compose exec backend npm run link`
 * works in the production image without devDependencies (`tsx`).
 */
import { loadOrCreateOwnerKey, ownerKeyFile, ownerLink } from '@/shared/auth/ownerKey';

export const formatOwnerLinkMessage = (env: NodeJS.ProcessEnv = process.env): string => {
  const file = ownerKeyFile(env);
  const link = ownerLink(loadOrCreateOwnerKey(file), env);
  return `Open this link once in your browser:\n  ${link}\n(key file: ${file})\n`;
};

export const printOwnerLink = (
  env: NodeJS.ProcessEnv = process.env,
  write: (text: string) => void = (text) => {
    process.stdout.write(text);
  },
): void => {
  write(formatOwnerLinkMessage(env));
};

if (require.main === module) {
  printOwnerLink();
}
