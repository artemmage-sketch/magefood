// Рахунок столика: гість сканує QR на столику, обирає свої страви й платить через monobank закладу.
// www.magefood.com.ua/m/{slug}/t/{code} — code з QR (секретний, щоб не можна було відкрити чужий столик).
import type { Metadata } from 'next';
import { menuFonts } from '../../fonts';
import TableBill from './TableBill';

export const metadata: Metadata = {
  title: 'Рахунок столика — Mage Food',
  robots: { index: false, follow: false },
  icons: { icon: '/mage-food-app.png', apple: '/mage-food-app.png' },
};

export default async function TablePage({ params }: { params: Promise<{ slug: string; code: string }> }) {
  const { slug, code } = await params;
  return <TableBill slug={slug} code={code} fontClass={menuFonts} />;
}
