import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { eq } from 'drizzle-orm';
import PDFDocument from 'pdfkit';
import { homes, reports, rooms, type Database } from '@riwaq/db';
import { House, bill } from '@riwaq/model';
import { cities } from '@riwaq/climate';
import type { Home, Room } from '@riwaq/shared';
export function pdf(home: Home, entries: { base: Room; plan: Room; side?: number }[]) {
  const city = cities[home.place];
  const base = House.evaluate(entries, 'base', city),
    plan = House.evaluate(entries, 'plan', city);
  const doc = new PDFDocument({ size: 'A4', margin: 52 });
  const chunks: Buffer[] = [];
  const data = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (b) => chunks.push(b));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  doc
    .fillColor('#164e47')
    .fontSize(12)
    .text('RIWAQ     /     HOME COOLING     /     ' + city.name);
  doc.moveDown().fontSize(24).text('Annual cooling estimate');
  doc
    .moveDown()
    .fontSize(15)
    .text(
      'Plan     ' +
        Math.round(plan.total.energy) +
        ' kWh     /     AED ' +
        Math.round(bill(plan.total, home.settings)),
    );
  doc
    .fontSize(12)
    .text(
      'Baseline     ' +
        Math.round(base.total.energy) +
        ' kWh     /     AED ' +
        Math.round(bill(base.total, home.settings)),
    );
  doc.moveDown().text('Estimated savings     ' + Math.round(base.total.energy - plan.total.energy) + ' kWh');
  doc
    .moveDown()
    .fontSize(10)
    .fillColor('#364846')
    .text(
      'The model uses hourly 2024 weather from Open-Meteo (CC BY 4.0). Verify dimensions and rates. Consult a qualified professional for equipment sizing.',
    );
  doc.moveDown().fontSize(13);
  entries.forEach(({ plan: r }, i) => {
    doc
      .text(
        'Room ' +
          (i + 1) +
          '     /     ' +
          r.width +
          ' x ' +
          r.depth +
          ' m     /     ' +
          r.temp +
          ' C     /     ' +
          Math.round(plan.plans[i].energy) +
          ' kWh',
      )
      .moveDown(0.5);
  });
  doc.end();
  return data;
}
export async function render(db: Database, id: string, local = false) {
  const [row] = await db
    .select({ home: homes })
    .from(reports)
    .innerJoin(homes, eq(reports.homeId, homes.id))
    .where(eq(reports.id, id));
  if (!row) return;
  const list = await db.select().from(rooms).where(eq(rooms.homeId, row.home.id)).orderBy(rooms.position);
  if (!list.length) {
    await db.update(reports).set({ status: 'empty' }).where(eq(reports.id, id));
    return;
  }
  const data = await pdf(
    row.home,
    list.map((r) => ({ ...r, side: r.side ?? undefined })),
  );
  if (local) {
    await db
      .update(reports)
      .set({ content: data.toString('base64'), status: 'ready' })
      .where(eq(reports.id, id));
    return;
  }
  const storageKey = 'reports/' + id + '.pdf';
  const s3 = new S3Client({ endpoint: process.env.S3_ENDPOINT, forcePathStyle: !!process.env.S3_ENDPOINT });
  await s3.send(
    new PutObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: storageKey,
      ContentType: 'application/pdf',
      Body: data,
    }),
  );
  await db.update(reports).set({ storageKey, status: 'ready' }).where(eq(reports.id, id));
}
