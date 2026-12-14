"use client";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Users,
  LogOut,
  ClipboardList,
  FileText,
  Utensils,
  Plus,
  Search,
  Pencil,
  Trash2,
  Download,
  Clock3,
  Wallet,
  CheckCircle2,
  X,
  CalendarDays,
} from "lucide-react";
import {
  Bill,
  reminder,
  Editor,
  Unit,
  money,
  serial,
  type Doc,
  type Item,
} from "./bill";

import { api } from "./api";
import { Auth, Accounts, Logo, type User } from "./accounts";
const tabs = ["Orders", "Quotations", "Items Catalog", "Users"];
const statuses = ["Pending", "Confirmed", "Delivered", "Cancelled"];
export default function Home() {
  return <Auth>{(user) => <Dashboard user={user} />}</Auth>;
}
function Dashboard({ user }: { user: User }) {
  const [tab, select] = useState(0),
    [items, catalog] = useState<Item[]>([]),
    [orders, setOrders] = useState<Doc[]>([]),
    [quotes, setQuotes] = useState<Doc[]>([]);
  const [open, show] = useState(false),
    [edit, pick] = useState<Item>(),
    [view, preview] = useState<Doc>();
  const [query, search] = useState(""),
    [filter, restrict] = useState(""),
    [busy, lock] = useState(false),
    [toast, say] = useState(""),
    [error, warn] = useState("");
  const q = tab === 1,
    c = tab === 2,
    docs = q ? quotes : orders,
    title = tabs[tab],
    noun = c ? "Item" : q ? "Quotation" : "Order",
    path = c ? "items" : title.toLowerCase();
  async function refresh() {
    const [a, b, d] = await Promise.all(
      ["items", "orders", "quotations"].map((p) => api(p)),
    );
    catalog(a);
    setOrders(b);
    setQuotes(d);
    warn("");
  }
  useEffect(() => {
    refresh().catch((e) => warn(e.message));
  }, []);
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => say(""), 3000);
      return () => clearTimeout(timer);
    }
  }, [toast]);
  const [editing, setEditing] = useState<Doc>();
  async function copyReminder(d: Doc) {
    try {
      await navigator.clipboard.writeText(reminder(d));
      say("WhatsApp reminder copied");
    } catch {
      window.prompt("Copy WhatsApp reminder", reminder(d));
    }
  }
  function close() {
    setEditing(undefined);
    show(false);
    pick(undefined);
  }
  async function update(url: string, method: string, body?: unknown) {
    lock(true);
    try {
      const result = await api(url, method, body);
      close();
      search("");
      restrict("");
      say(
        (c ? noun : serial(q, result?.id || 0)) +
          (method === "DELETE" ? " deleted" : " saved"),
      );
      if (method === "PATCH") say("Status updated");
      await refresh();
    } catch (e) {
      say(String(e));
    } finally {
      lock(false);
    }
  }
  const matches = (s: string) =>
    s.toLowerCase().includes(query.trim().toLowerCase());
  const list = docs.filter(
    (d) =>
      matches([serial(q, d.id), d.customer, d.phone].join(" ")) &&
      (!filter || filter === d.status),
  );
  const active = docs.filter((d) => d.status !== "Cancelled");
  const stats = [
    [ClipboardList, "Total " + title, docs.length],
    [
      Clock3,
      q ? "Issued" : "Pending",
      docs.filter((d) => d.status === (q ? "Issued" : "Pending")).length,
    ],
    [
      q ? Wallet : CheckCircle2,
      q ? "Quoted value" : "Delivered",
      q
        ? money(active.reduce((n, d) => n + Number(d.total), 0))
        : docs.filter((d) => d.status === "Delivered").length,
    ],
    [
      Wallet,
      "Outstanding",
      money(active.reduce((n, d) => n + Number(d.remaining), 0)),
    ],
  ] as const;
  return (
    <>
      <header>
        <div className="wrap flex items-center justify-between flex-wrap">
          <strong className="brand">
            <Logo /> KN KITCHEN
          </strong>
          <nav>
            {[ClipboardList, FileText, Utensils, Users]
              .slice(0, user.admin ? 4 : 3)
              .map((Icon, i) => (
                <button
                  disabled={busy}
                  key={i}
                  className={tab === i ? "current" : ""}
                  onClick={() => {
                    close();
                    select(i);
                    search("");
                    restrict("");
                  }}
                >
                  <Icon />
                  {tabs[i]}
                </button>
              ))}
          </nav>
          <button
            className="logout"
            title="Sign out"
            onClick={async () => {
              try {
                await api("logout", "POST");
                location.reload();
              } catch {
                say("Unable to sign out");
              }
            }}
          >
            <span>{user.name}</span>
            <LogOut />
          </button>
        </div>
      </header>
      <main className="wrap">
        {tab === 3 ? (
          <Accounts />
        ) : (
          <>
            <div className="flex justify-between items-center gap-2">
              <div>
                <h1>{title}</h1>
                <p>
                  {c
                    ? "Manage your menu and default rates."
                    : q
                      ? "Create and review customer quotations."
                      : "Manage catering orders and track payments."}
                </p>
              </div>
              <button
                className="primary"
                onClick={() => (open ? close() : show(true))}
              >
                {open ? (
                  <>
                    <X />
                    Close
                  </>
                ) : (
                  <>
                    <Plus />
                    New {noun}
                  </>
                )}
              </button>
            </div>
            {error && (
              <button
                role="alert"
                onClick={() => refresh().catch((e) => warn(e.message))}
              >
                {error} Retry
              </button>
            )}
            {!c && (
              <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-7">
                {stats.slice(0, q ? 3 : 4).map(([Icon, label, value]) => (
                  <div className="card" key={label}>
                    <i>
                      <Icon />
                    </i>
                    <div>
                      {label}
                      <strong>{value}</strong>
                    </div>
                  </div>
                ))}
              </section>
            )}
            <AnimatePresence>
              {open && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden"
                >
                  {c ? (
                    <form
                      key={edit?.id}
                      onSubmit={(e) => {
                        e.preventDefault();
                        update(
                          edit ? "items/" + edit.id : "items",
                          edit ? "PUT" : "POST",
                          Object.fromEntries(new FormData(e.currentTarget)),
                        );
                      }}
                    >
                      <h2>{edit ? "Edit" : "New"} item</h2>
                      <div className="flex gap-4 flex-wrap items-end mt-4">
                        <label>
                          Name
                          <input
                            required
                            name="name"
                            defaultValue={edit?.name}
                          />
                        </label>
                        <label>
                          Default unit
                          <select name="unit" defaultValue={edit?.unit}>
                            <Unit />
                          </select>
                        </label>
                        <label>
                          Default rate / unit
                          <input
                            required
                            type="number"
                            min=".01"
                            max="9999999"
                            step=".01"
                            name="rate"
                            defaultValue={edit?.rate}
                          />
                        </label>
                        <button disabled={busy} className="primary">
                          Save item
                        </button>
                      </div>
                    </form>
                  ) : (
                    <Editor
                      {...{ items, q, busy, close }}
                      initial={editing}
                      key={editing?.id ?? "new"}
                      save={(body) =>
                        editing
                          ? update(path + "/" + editing.id, "PUT", body)
                          : update(path, "POST", body)
                      }
                    />
                  )}
                </motion.div>
              )}
            </AnimatePresence>
            <section className="panel">
              <div className="flex items-center gap-3 p-5 flex-wrap">
                <h2 className="mr-auto">
                  {c ? "Catalog items" : noun + " list"}
                </h2>
                <div className="relative">
                  <Search className="absolute left-3 top-3" />
                  <input
                    className="pl-10!"
                    placeholder={"Search " + (c ? "items" : path) + "…"}
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                </div>
                {!tab && (
                  <select
                    aria-label="Filter status"
                    value={filter}
                    onChange={(e) => restrict(e.target.value)}
                  >
                    <option value="">All statuses</option>
                    {statuses.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                )}
              </div>
              <div className="overflow-auto">
                <table>
                  <thead>
                    <tr>
                      {(c
                        ? [
                            "Item name",
                            "Default unit",
                            "Rate / unit",
                            "Actions",
                          ]
                        : [
                            noun + " #",
                            "Customer",
                            "Created by",
                            "Event date",
                            "Delivery",
                            "Total",
                            ...(q ? [] : ["Remaining"]),
                            "Status",
                            "Actions",
                          ]
                      ).map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {c
                      ? items
                          .filter((a) => matches(a.name))
                          .map((a) => (
                            <tr key={a.id}>
                              <td>{a.name}</td>
                              <td>{a.unit}</td>
                              <td>{money(a.rate)}</td>
                              <td>
                                <button
                                  title="Edit"
                                  onClick={() => {
                                    pick(a);
                                    show(true);
                                    window.scrollTo(0, 0);
                                  }}
                                >
                                  <Pencil />
                                </button>
                                <button
                                  title="Delete"
                                  disabled={busy}
                                  onClick={() =>
                                    confirm("Delete " + a.name + "?") &&
                                    update("items/" + a.id, "DELETE")
                                  }
                                >
                                  <Trash2 />
                                </button>
                              </td>
                            </tr>
                          ))
                      : list.map((d) => (
                          <tr key={d.id}>
                            <td>
                              <button onClick={() => preview(d)}>
                                {serial(q, d.id)}
                              </button>
                            </td>
                            <td>
                              {d.customer}
                              <small>{d.phone}</small>
                            </td>
                            <td>{d.created_by_name}</td>
                            <td>{d.event}</td>
                            <td>{d.delivery}</td>
                            <td>{money(d.total)}</td>
                            {!q && <td>{money(d.remaining)}</td>}
                            <td>
                              {q ? (
                                d.status
                              ) : (
                                <select
                                  aria-label="Change status"
                                  className={d.status}
                                  disabled={busy}
                                  value={d.status}
                                  onChange={(e) =>
                                    update(
                                      "orders/" +
                                        d.id +
                                        "?status=" +
                                        e.target.value,
                                      "PATCH",
                                    )
                                  }
                                >
                                  {statuses.map((s) => (
                                    <option key={s}>{s}</option>
                                  ))}
                                </select>
                              )}
                            </td>
                            <td>
                              <button
                                disabled={busy}
                                onClick={() => {
                                  setEditing(d);
                                  show(true);
                                  window.scrollTo({
                                    top: 0,
                                    behavior: "smooth",
                                  });
                                }}
                              >
                                <Pencil />
                                Edit
                              </button>
                              {!q && Number(d.remaining) > 0 && (
                                <button onClick={() => copyReminder(d)}>
                                  Copy WhatsApp Reminder
                                </button>
                              )}
                              <a
                                className="download"
                                title="Download PDF"
                                aria-label="Download PDF"
                                href={`/api/${path}/${d.id}/pdf`}
                                download
                              >
                                <Download />
                              </a>
                            </td>
                          </tr>
                        ))}
                  </tbody>
                </table>
              </div>
              {(c ? !items.some((a) => matches(a.name)) : !list.length) && (
                <div className="empty">
                  <i>
                    <CalendarDays />
                  </i>
                  <h2>
                    {query || filter
                      ? "No matches"
                      : "No " + (c ? "items" : path) + " yet"}
                  </h2>
                  <p>
                    {query || filter
                      ? "Try another search or filter."
                      : "Choose New " + noun + " to get started."}
                  </p>
                </div>
              )}
            </section>
          </>
        )}
      </main>
      {toast && <aside role="status">{toast}</aside>}
      {view && (
        <div className="overlay">
          <div>
            <div className="flex justify-between">
              <button onClick={() => preview(undefined)}>
                <X /> Close
              </button>
              <a
                className="primary"
                href={`/api/${path}/${view.id}/pdf`}
                download
              >
                <Download /> Download PDF
              </a>
            </div>
            <Bill d={view} q={q} />
          </div>
        </div>
      )}
    </>
  );
}
