import { useEffect, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { ArrowRight, Plus, UtensilsCrossed } from "lucide-react";
import { api } from "./api";

export type User = {
  id: number;
  name: string;
  username: string;
  active: boolean;
  admin: boolean;
};
export function Logo() {
  return <img src="/KN-LOGO.png" className="logo" alt="" />;
}

export function Auth({ children }: { children: (u: User) => ReactNode }) {
  const [user, set] = useState<User>(),
    [error, warn] = useState(""),
    [busy, lock] = useState(true);
  useEffect(() => {
    api("me")
      .then(set)
      .catch((e) => {
        if (e.message !== "Please sign in") warn(e.message);
      })
      .finally(() => lock(false));
  }, []);
  if (user) return children(user);
  return (
    <main className="entry">
      <motion.form
        initial={{ opacity: 0, y: 25 }}
        animate={{ opacity: 1, y: 0 }}
        onSubmit={async (e) => {
          e.preventDefault();
          lock(true);
          warn("");
          try {
            set(
              await api(
                "login",
                "POST",
                Object.fromEntries(new FormData(e.currentTarget)),
              ),
            );
          } catch (e) {
            warn((e as Error).message);
          } finally {
            lock(false);
          }
        }}
      >
        <motion.div
          initial={{ rotate: -12, scale: 0.8 }}
          animate={{ rotate: 0, scale: 1 }}
          transition={{ type: "spring" }}
        >
          <Logo />
        </motion.div>
        <h1>KN KITCHEN</h1>
        <p>
          <UtensilsCrossed /> Kitchen management
        </p>
        <label>
          Username
          <input
            name="username"
            autoComplete="username"
            required
            placeholder="Enter username"
          />
        </label>
        <label>
          Password
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            required
            placeholder="Enter password"
          />
        </label>
        {error && <div role="alert">{error}</div>}
        <button disabled={busy} className="primary">
          {busy ? "Checking…" : "Sign in"}
          <ArrowRight />
        </button>
      </motion.form>
    </main>
  );
}

export function Accounts() {
  const [list, set] = useState<User[]>([]),
    [edit, pick] = useState<User | null>(),
    [error, warn] = useState(""),
    [busy, lock] = useState(false);
  useEffect(() => {
    api("users")
      .then(set)
      .catch((e) => warn(e.message));
  }, []);
  return (
    <>
      <div className="flex justify-between">
        <h1>Users</h1>
        <button className="primary" onClick={() => pick(null)}>
          <Plus />
          New user
        </button>
      </div>
      {edit !== undefined && (
        <form
          key={edit?.id || 0}
          className="grid sm:grid-cols-2 gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            lock(true);
            warn("");
            const data = Object.fromEntries(new FormData(e.currentTarget));
            try {
              await api(
                edit ? "users/" + edit.id : "users",
                edit ? "PUT" : "POST",
                { ...data, active: data.active !== "off" },
              );
              if (edit?.admin) {
                location.reload();
                return;
              }
              pick(undefined);
              set(await api("users"));
            } catch (e) {
              warn((e as Error).message);
            } finally {
              lock(false);
            }
          }}
        >
          <label>
            Full name
            <input
              name="name"
              defaultValue={edit?.name}
              required
              maxLength={80}
            />
          </label>
          <label>
            Username
            <input
              name="username"
              defaultValue={edit?.username}
              required
              readOnly={edit?.admin}
              minLength={3}
              maxLength={48}
            />
          </label>
          <label>
            {edit ? "New password (leave blank to keep)" : "Password"}
            <input
              type="password"
              name="password"
              autoComplete="new-password"
              required={!edit}
              minLength={10}
              placeholder="At least 10 characters"
            />
          </label>
          {!edit?.admin && (
            <label>
              Access
              <select
                name="active"
                defaultValue={edit?.active === false ? "off" : "on"}
              >
                <option value="on">Active</option>
                <option value="off">Disabled</option>
              </select>
            </label>
          )}
          <div>
            <button type="button" onClick={() => pick(undefined)}>
              Cancel
            </button>
            <button className="primary" disabled={busy}>
              Save user
            </button>
          </div>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      <section className="panel">
        {list.map((u) => (
          <div
            className="flex gap-4 items-center p-4 border-b border-gray-100"
            key={u.id}
          >
            <div className="mr-auto break-all">
              <b>{u.name}</b>
              <small>{u.username}</small>
            </div>
            {u.admin ? "Main admin" : u.active ? "Active" : "Disabled"}
            <button
              onClick={() => {
                pick(u);
                warn("");
              }}
            >
              Edit
            </button>
          </div>
        ))}
      </section>
    </>
  );
}
