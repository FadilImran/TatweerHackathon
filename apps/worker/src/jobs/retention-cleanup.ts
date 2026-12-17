import { sessions, codes, scans, reports, devices, type Database } from '@riwaq/db';
import { lt, eq, isNull, and } from 'drizzle-orm';
import { S3Client, DeleteObjectCommand } from '@aws-sdk/client-s3';
export async function cleanup(db: Database) {
  const now = new Date();
  await db.delete(sessions).where(lt(sessions.expiresAt, now));
  await db.delete(codes).where(lt(codes.expiresAt, now));
  await db.delete(devices).where(and(isNull(devices.publicKey), lt(devices.expiresAt, now)));
  const s3 = new S3Client({ endpoint: process.env.S3_ENDPOINT, forcePathStyle: !!process.env.S3_ENDPOINT });
  for (const table of [scans, reports]) {
    const expired = await db
      .select({ id: table.id, key: table.storageKey })
      .from(table)
      .where(lt(table.expiresAt, now));
    for (const row of expired) {
      if (row.key) await s3.send(new DeleteObjectCommand({ Bucket: process.env.S3_BUCKET, Key: row.key }));
      await db.delete(table).where(eq(table.id, row.id));
    }
  }
}
