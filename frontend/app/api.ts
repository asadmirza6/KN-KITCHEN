export async function api(path: string, method = "GET", body?: unknown) {
  const res = await fetch("/api/" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.status === 401 && !["login", "me"].includes(path)) location.reload();
  if (!res.ok) {
    const detail = (await res.json().catch(() => ({})))?.detail;
    throw Error(
      Array.isArray(detail)
        ? detail[0].loc.slice(1).join(" ") + " — " + detail[0].msg
        : detail || "Cannot reach kitchen API. Check the backend.",
    );
  }
  return res.json();
}
