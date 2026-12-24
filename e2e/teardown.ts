import { rm } from 'node:fs/promises';

export default () => rm(process.env.MAIL_OUTBOX_DIR!, { recursive: true, force: true });
