import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";

export type Item = {
  id: number;
  name: string;
  unit: string;
  rate: string | number;
};
type Line = Item & { qty: string };
export type Doc = {
  id: number;
  status: string;
  created_by_name: string;
  subtotal?: string;
  discount?: string;
  lines: Line[];
  total: string;
  remaining: string;
  advance: string;
  customer: string;
  phone: string;
  address: string;
  event: string;
  venue: string;
  delivery: string;
  reference: string;
  notes: string;
};
export const money = (n: number | string) =>
  "Rs. " + Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });
export const serial = (q: boolean, id: number) =>
  (q ? "QTN-" : "ORD-") + String(id).padStart(4, "0");
const blank = (): Line => ({ id: 0, name: "", unit: "kg", qty: "", rate: "" });
const amount = (l: Line) =>
  Math.round((Math.round(+l.qty * 100) * Math.round(+l.rate * 100)) / 100) /
  100;
const fields = {
  customer: "Customer name",
  phone: "Phone",
  address: "Customer address",
  event: "Event date",
  venue: "Event address",
  delivery: "Delivery date",
  reference: "Reference",
  notes: "Special notes",
};
export function Unit() {
  return (
    <>
      <option>kg</option>
      <option>ltr</option>
    </>
  );
}
export function reminder(d: Doc) {
  return [
    `Dear ${d.customer},`,
    `A friendly reminder from KN KITCHEN about your order ${serial(false, d.id)}.`,
    `Event date: ${d.event} | Delivery date: ${d.delivery}`,
    `Amount received: ${money(d.advance)}`,
    `Remaining balance due: ${money(d.remaining)}`,
    "Please arrange the remaining payment at your convenience. If you have already paid, kindly disregard this reminder. Thank you for choosing KN KITCHEN!",
  ].join("\n");
}
export function Editor({
  initial,
  items,
  q,
  save,
  close,
  busy,
}: {
  initial?: Doc;
  items: Item[];
  q: boolean;
  save: (body: unknown) => void;
  close: () => void;
  busy: boolean;
}) {
  const [lines, set] = useState(
    () =>
      initial?.lines.map((line) => ({
        ...line,
        id: items.find((item) => item.name === line.name)?.id ?? 0,
      })) ?? [blank()],
  );
  const [advance, pay] = useState(initial?.advance ?? "0");
  const [discount, setDiscount] = useState(initial?.discount ?? "");
  const subtotal =
    lines.reduce((s, l) => s + Math.round(amount(l) * 100), 0) / 100;
  const total = Math.round((subtotal - Number(discount)) * 100) / 100;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save({
          ...Object.fromEntries(new FormData(e.currentTarget)),
          lines,
          discount: discount || 0,
          advance: advance || 0,
        });
      }}
    >
      <h2>
        {initial
          ? "Edit " + serial(q, initial.id)
          : q
            ? "New quotation"
            : "New order"}
      </h2>
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 my-5">
        {Object.entries(fields).map(([k, label]) => {
          const optional = ["reference", "notes"].includes(k);
          return (
            <label key={k}>
              {label}
              {optional ? " (optional)" : ""}
              <input
                name={k}
                defaultValue={initial?.[k as keyof typeof fields]}
                required={!optional}
                maxLength={k === "notes" ? 2000 : 300}
                type={
                  ["event", "delivery"].includes(k)
                    ? "date"
                    : k === "phone"
                      ? "tel"
                      : "text"
                }
              />
            </label>
          );
        })}
      </div>
      <h2>Line items</h2>
      {lines.map((l, i) => {
        const change = (p: Partial<Line>) =>
          set(lines.map((a, j) => (j === i ? { ...a, ...p } : a)));
        return (
          <div className="line" key={i}>
            <label>
              Item
              <select
                value={l.id}
                onChange={(e) =>
                  change(
                    items.find((a) => a.id === +e.target.value) || {
                      ...blank(),
                      qty: l.qty,
                    },
                  )
                }
              >
                <option value={0}>Manual item</option>
                {items.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              {!l.id && (
                <input
                  required
                  placeholder="Item name"
                  value={l.name}
                  onChange={(e) => change({ name: e.target.value })}
                />
              )}
            </label>
            <label>
              Qty
              <input
                required
                type="number"
                min=".01"
                max="99999"
                step=".01"
                value={l.qty}
                onChange={(e) => change({ qty: e.target.value })}
              />
            </label>
            <label>
              Unit
              <select
                value={l.unit}
                onChange={(e) => change({ unit: e.target.value })}
              >
                <Unit />
              </select>
            </label>
            <label>
              Rate / unit
              <input
                required
                type="number"
                min=".01"
                max="9999999"
                step=".01"
                value={l.rate}
                onChange={(e) => change({ rate: e.target.value })}
              />
            </label>
            <strong>{money(amount(l))}</strong>
            <button
              type="button"
              title="Remove row"
              disabled={lines.length === 1}
              onClick={() => set(lines.filter((_, j) => i !== j))}
            >
              <Trash2 />
            </button>
          </div>
        );
      })}
      <button
        type="button"
        disabled={lines.length >= 100}
        onClick={() => set([...lines, blank()])}
      >
        <Plus /> Add item
      </button>
      <div className="flex items-center justify-end gap-6 flex-wrap my-5">
        <b>Subtotal {money(subtotal)}</b>
        <label>
          Discount (optional)
          <input
            type="number"
            min="0"
            max={subtotal}
            step=".01"
            value={discount}
            placeholder="0"
            onChange={(e) => setDiscount(e.target.value)}
          />
        </label>
        <b>Total {money(total)}</b>

        <label>
          Advance paid
          <input
            type="number"
            min="0"
            step=".01"
            max={total}
            value={advance}
            onChange={(e) => pay(e.target.value)}
          />
        </label>
        <b>Remaining {money(total - Number(advance))}</b>
      </div>
      <div className="flex justify-end gap-3">
        <button type="button" onClick={close}>
          Cancel
        </button>
        <button disabled={busy} className="primary">
          Save {initial ? "changes" : q ? "quotation" : "order"}
        </button>
      </div>
    </form>
  );
}
export function Bill({ d, q }: { d: Doc; q: boolean }) {
  return (
    <article>
      <img className="watermark" src="/KN-LOGO.png" alt="" />
      <img className="banner" src="/banner.jpeg" alt="KN KITCHEN" />
      <div className="doc-heading">
        <h2>
          {q ? "Quotation" : "Order"} {serial(q, d.id)}
        </h2>
      </div>
      <h3>Customer Information</h3>
      <dl>
        {(Object.keys(fields) as (keyof typeof fields)[]).map((k) => (
          <div key={k}>
            <dt>{fields[k]}</dt>
            <dd>{d[k] || "\u2014"}</dd>
          </div>
        ))}
      </dl>
      <h3>Items Details</h3>
      <table>
        <thead>
          <tr>
            <th>Item</th>
            <th>Qty &amp; Unit</th>
            <th>Rate</th>
            <th>Line Total</th>
          </tr>
        </thead>
        <tbody>
          {d.lines.map((l, i) => (
            <tr key={i}>
              <td>{l.name}</td>
              <td>
                {l.qty} {l.unit}
              </td>
              <td>{money(l.rate)}</td>
              <td>{money(amount(l))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <section className="summary">
        <h3>Amount Summary</h3>
        {Object.entries({
          Subtotal: d.subtotal ?? d.total,
          ...(Number(d.discount) > 0 ? { Discount: d.discount } : {}),
          Total: d.total,
          Advance: d.advance,
          Remaining: d.remaining,
        }).map(([label, n]) => (
          <div key={label}>
            {label}
            <b>{money(n ?? 0)}</b>
          </div>
        ))}
      </section>
      <div className="payment">
        <div>Created by: {d.created_by_name}</div>
        {Number(d.remaining) === 0 ? (
          <>
            <b className="Delivered">FULL PAID</b>
            <p>Thank you for your payment / business!</p>
          </>
        ) : (
          Number(d.advance) > 0 && (
            <>
              <b className="Pending">PARTIAL PAYMENT</b>
              <p>
                Received: {money(d.advance)} | Remaining: {money(d.remaining)}
              </p>
            </>
          )
        )}
      </div>
      <footer>
        <b>Bank: Bank Al Habib</b>
        <span>Acc Title: KN KITCHEN</span>
        <span>IBAN: PK42BAHL1018098102833001</span>
        <span>ACC: 10180981028330012</span>
      </footer>
      <small className="credit">
        Software developed by Asad Mirza | Email: asadmirza.am6@gmail.com |
        Contact: 0345-2777951
      </small>
    </article>
  );
}
