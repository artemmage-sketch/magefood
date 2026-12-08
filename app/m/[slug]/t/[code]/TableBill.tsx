'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Clock, CreditCard, Loader2, Minus, Plus, Receipt, RefreshCw, XCircle } from 'lucide-react';
import s from './table.module.css';

const FN = 'https://btandmkylcamwgcnkjld.supabase.co/functions/v1/table-pay';

type Line = { id: number; name: string; qty: number; unit_price: number; paid_qty: number; reserved_qty: number; available_qty: number };
type Resp = {
  ok?: boolean; error?: string; enabled?: boolean;
  place?: { name: string }; table?: { title: string };
  bill?: { id: number; status: string; total: number; paid_total: number; lines: Line[] } | null;
};

async function api(body: Record<string, unknown>) {
  const r = await fetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return r.json().catch(() => ({ error: 'Немає звʼязку' }));
}

const money = (n: number) => `${(Math.round(n * 100) / 100).toLocaleString('uk-UA', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ₴`;
const fmtQty = (q: number) => (Number.isInteger(q) ? String(q) : q.toFixed(2).replace(/\.?0+$/, ''));

export default function TableBill({ slug, code, fontClass }: { slug: string; code: string; fontClass: string }) {
  const [data, setData] = useState<Resp | null>(null);
  const [pick, setPick] = useState<Record<number, number>>({});
  const [name, setName] = useState('');
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ status: string; amount?: number } | null>(null);
  const polled = useRef(false);

  const load = useCallback(async () => {
    const r: Resp = await api({ action: 'bill', slug, code });
    setData(r);
    // Обране, яке вже недоступне (оплатив інший гість), прибираємо
    if (r.bill) setPick(prev => {
      const next: Record<number, number> = {};
      for (const l of r.bill!.lines) if (prev[l.id]) next[l.id] = Math.min(prev[l.id], l.available_qty);
      return next;
    });
  }, [slug, code]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    const iv = setInterval(load, 10000); // інші гості теж платять
    return () => { clearTimeout(t); clearInterval(iv); };
  }, [load]);

  // Повернення зі сторінки оплати: ?pay=<id> — чекаємо статус
  useEffect(() => {
    if (polled.current) return;
    const id = new URLSearchParams(window.location.search).get('pay');
    if (!id) return;
    polled.current = true;
    let tries = 0;
    const tick = async () => {
      const r = await api({ action: 'status', payment_id: id });
      if (r?.status && ['success', 'failure', 'expired', 'reversed'].includes(r.status)) {
        setResult({ status: r.status, amount: r.amount });
        window.history.replaceState(null, '', window.location.pathname);
        load();
        return;
      }
      if (++tries < 30) setTimeout(tick, 2000);
      else setResult({ status: 'pending' });
    };
    const t0 = setTimeout(() => { setResult({ status: 'checking' }); tick(); }, 0);
    return () => clearTimeout(t0);
  }, [load]);

  const lines = useMemo(() => data?.bill?.lines ?? [], [data]);
  const sum = useMemo(() => Math.round(lines.reduce((t, l) => t + (pick[l.id] || 0) * l.unit_price, 0) * 100) / 100, [lines, pick]);
  const leftTotal = useMemo(() => Math.round(lines.reduce((t, l) => t + l.available_qty * l.unit_price, 0) * 100) / 100, [lines]);
  // Решту страв саме зараз оплачує інший гість (банк обробляє його оплату) — це ще не «оплачено»
  const reservedTotal = useMemo(() => Math.round(lines.reduce((t, l) => t + Math.min(l.reserved_qty, Math.max(0, l.qty - l.paid_qty)) * l.unit_price, 0) * 100) / 100, [lines]);

  const step = (l: Line, d: number) => setPick(prev => {
    const cur = prev[l.id] || 0;
    const unit = Number.isInteger(l.qty) ? 1 : l.available_qty; // вагові позиції — одразу цілою
    const next = Math.max(0, Math.min(l.available_qty, cur + d * unit));
    return { ...prev, [l.id]: next };
  });
  const allPicked = lines.some(l => l.available_qty > 0) && lines.every(l => l.available_qty <= 0 || (pick[l.id] || 0) >= l.available_qty);
  const pickAll = () => setPick(allPicked ? {} : Object.fromEntries(lines.filter(l => l.available_qty > 0).map(l => [l.id, l.available_qty])));

  async function pay() {
    if (!data?.bill || sum <= 0) return;
    setPaying(true); setError('');
    const items = Object.entries(pick).filter(([, q]) => q > 0).map(([id, qty]) => ({ item_id: Number(id), qty }));
    const r = await api({ action: 'pay', slug, code, bill_id: data.bill.id, items, name });
    if (r?.ok && r.page_url) { window.location.href = r.page_url; return; }
    setPaying(false);
    setError(r?.error || 'Не вдалося створити оплату');
    load();
  }

  const header = (
    <header className={s.header}>
      <div className={s.wrap}>
        <p className={s.place}>{data?.place?.name ?? 'Mage Food'}</p>
        <h1 className={s.title}>{data?.table?.title ?? 'Рахунок'}</h1>
      </div>
    </header>
  );

  if (!data) return <main className={`${s.root} ${fontClass}`}>{header}<div className={s.center}><Loader2 className={s.spin} aria-label="Завантаження" /></div></main>;
  if (data.error) return <main className={`${s.root} ${fontClass}`}>{header}<div className={`${s.wrap} ${s.card} ${s.note}`}>{data.error === 'Столик не знайдено' ? 'Цей QR-код більше не діє. Попроси офіціанта.' : data.error}</div></main>;

  return (
    <main className={`${s.root} ${fontClass}`}>
      {header}
      <div className={s.wrap}>
        {result && (
          <div className={`${s.card} ${result.status === 'success' ? s.ok : ['checking', 'pending'].includes(result.status) ? s.info : s.bad}`} role="status">
            {result.status === 'success' && <><CheckCircle2 size={22} aria-hidden /> <span>Оплату {result.amount ? money(result.amount) + ' ' : ''}отримано. Дякуємо!</span></>}
            {result.status === 'checking' && <><Loader2 size={22} className={s.spin} aria-hidden /> <span>Перевіряємо оплату…</span></>}
            {result.status === 'pending' && <><RefreshCw size={22} aria-hidden /> <span>Банк ще обробляє оплату — статус оновиться за хвилину.</span></>}
            {['failure', 'expired', 'reversed'].includes(result.status) && <><XCircle size={22} aria-hidden /> <span>Оплата не пройшла. Можна спробувати ще раз.</span></>}
          </div>
        )}

        {!data.enabled ? (
          <div className={`${s.card} ${s.note}`}>Онлайн-оплата в цьому закладі зараз недоступна. Попроси рахунок в офіціанта.</div>
        ) : !data.bill || !lines.length ? (
          <div className={`${s.card} ${s.note}`}>Рахунку для цього столика ще немає. Коли офіціант пробʼє замовлення, тут зʼявляться страви — онови сторінку.
            <button type="button" className={s.linkBtn} onClick={load}><RefreshCw size={16} aria-hidden /> Оновити</button>
          </div>
        ) : data.bill.status === 'open' && leftTotal <= 0 && reservedTotal > 0 ? (
          <div className={`${s.card} ${s.wait} ${s.note}`} role="status">
            <span className={s.row}><Clock size={22} aria-hidden /> <span>Решту рахунку ({money(reservedTotal)}) саме зараз оплачує інший гість. Якщо він не завершить оплату, страви знову стануть доступні за кілька хвилин.</span></span>
            {data.bill.paid_total > 0 && <span>Вже оплачено <b>{money(data.bill.paid_total)}</b> з {money(data.bill.total)}</span>}
            <button type="button" className={s.linkBtn} onClick={load}><RefreshCw size={16} aria-hidden /> Оновити</button>
          </div>
        ) : data.bill.status !== 'open' || leftTotal <= 0 ? (
          data.bill.status === 'paid' || data.bill.paid_total >= data.bill.total - 0.01 ? (
            <div className={`${s.card} ${s.ok}`}><CheckCircle2 size={22} aria-hidden /> <span>Рахунок оплачено повністю. Дякуємо!</span></div>
          ) : (
            <div className={s.card}><Receipt size={22} aria-hidden /> <span>{data.bill.status === 'cancelled' ? 'Рахунок скасовано.' : 'Рахунок закрито.'} Якщо щось не так — попроси офіціанта.</span></div>
          )
        ) : (
          <>
            <div className={s.summary}>
              <span>Разом за столиком <b>{money(data.bill.total)}</b></span>
              {data.bill.paid_total > 0 && <span>Вже оплачено <b>{money(data.bill.paid_total)}</b></span>}
            </div>
            <button type="button" className={`${s.allBtn} ${allPicked ? s.allBtnOn : ''}`} onClick={pickAll} aria-pressed={allPicked}>
              <CheckCircle2 size={20} aria-hidden />
              {allPicked ? 'Зняти вибір' : `Обрати все · ${money(leftTotal)}`}
            </button>
            <div className={s.listHead}>
              <h2>Або обери свої страви</h2>
            </div>
            <ul className={s.list}>
              {lines.map(l => {
                const chosen = pick[l.id] || 0;
                const done = l.available_qty <= 0;
                return (
                  <li key={l.id} className={`${s.item} ${chosen ? s.itemOn : ''} ${done ? s.itemDone : ''}`}>
                    <div className={s.itemText}>
                      <div className={s.itemName}>{l.name}</div>
                      <div className={s.itemMeta}>
                        {fmtQty(l.qty)} × {money(l.unit_price)}
                        {l.paid_qty > 0 && <span className={s.tagPaid}> · оплачено {fmtQty(l.paid_qty)}</span>}
                        {l.reserved_qty > 0 && !done && <span className={s.tagWait}> · оплачується {fmtQty(l.reserved_qty)}</span>}
                      </div>
                    </div>
                    {done ? (l.paid_qty >= l.qty ? <span className={s.tagPaid}>оплачено</span> : <span className={s.tagWait}>оплачується</span>) : (
                      <div className={s.stepper} role="group" aria-label={`Кількість: ${l.name}`}>
                        <button type="button" onClick={() => step(l, -1)} disabled={!chosen} aria-label="Менше"><Minus size={16} /></button>
                        <span aria-live="polite">{fmtQty(chosen)}</span>
                        <button type="button" onClick={() => step(l, 1)} disabled={chosen >= l.available_qty} aria-label="Більше"><Plus size={16} /></button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            <label className={s.nameField}>
              <span>Твоє імʼя (необовʼязково — щоб офіціант бачив, хто оплатив)</span>
              <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Напр.: Олена" autoComplete="given-name" />
            </label>
          </>
        )}
      </div>

      {data.enabled && data.bill && data.bill.status === 'open' && leftTotal > 0 && (
        <div className={s.bar}>
          <div className={s.wrap}>
            {error && <p className={s.err} role="alert">{error}</p>}
            <button type="button" className={s.payBtn} disabled={sum <= 0 || paying} onClick={pay}>
              {paying ? <Loader2 size={20} className={s.spin} aria-hidden /> : <CreditCard size={20} aria-hidden />}
              {sum > 0 ? `Оплатити ${money(sum)}` : 'Обери страви'}
            </button>
            <p className={s.hint}>Оплата карткою, Apple Pay або Google Pay через monobank. Гроші надходять закладу.</p>
          </div>
        </div>
      )}
    </main>
  );
}
