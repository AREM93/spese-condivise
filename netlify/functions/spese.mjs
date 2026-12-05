// API del database online: /api/spese  (GET, POST, PUT, DELETE)
// Dati salvati su Netlify Blobs, store "spese".
//
// NOTA: questo file e' stato RICOSTRUITO (l'originale non era scaricabile dal
// sito pubblicato). Per non perdere i dati gia' salvati, la lettura e la
// modifica sono tolleranti verso entrambi i formati possibili dello store:
//   - una chiave per spesa (valore = oggetto spesa con "id"), oppure
//   - una o piu' chiavi che contengono un array di spese.
// Le nuove spese vengono salvate una per chiave (chiave = id).
import { getStore } from "@netlify/blobs";

const STORE = "spese";
const PAGANTI = ["Adriano", "Giulia"];
// spesa = condivisa al 50% (default) · anticipo = non condivisa · saldo = rimborso del debito
const TIPI = ["spesa", "anticipo", "saldo"];

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

// Legge tutto lo store e restituisce { items, arrays } dove arrays mappa
// chiave -> array (formato "una chiave con l'elenco").
async function readAll(store) {
  const { blobs } = await store.list();
  const byId = new Map();
  const arrays = new Map();
  for (const { key } of blobs) {
    const val = await store.get(key, { type: "json", consistency: "strong" });
    if (Array.isArray(val)) {
      arrays.set(key, val);
      for (const s of val) if (s && s.id && !byId.has(s.id)) byId.set(s.id, { ...s, _key: key });
    } else if (val && typeof val === "object" && val.id) {
      byId.set(val.id, { ...val, _key: key, _single: true });
    }
  }
  return { items: [...byId.values()], arrays };
}

const clean = ({ _key, _single, ...s }) => s;

function validate(body) {
  const pagante = body.pagante;
  const importo = Math.round(Number(body.importo) * 100) / 100;
  const descrizione = String(body.descrizione ?? "").trim();
  const tipo = body.tipo == null || body.tipo === "" ? "spesa" : body.tipo;
  if (!TIPI.includes(tipo)) return { error: "Tipo non valido" };
  if (!PAGANTI.includes(pagante)) return { error: "Pagante non valido" };
  if (!Number.isFinite(importo) || importo <= 0) return { error: "Importo non valido" };
  if (!descrizione || descrizione.length > 100) return { error: "Descrizione non valida (1-100 caratteri)" };
  return { value: { tipo, pagante, importo, descrizione } };
}

export default async (req) => {
  const store = getStore({ name: STORE, consistency: "strong" });
  const url = new URL(req.url);

  try {
    if (req.method === "GET") {
      const { items } = await readAll(store);
      items.sort((a, b) => new Date(b.data) - new Date(a.data));
      return json(items.map(clean));
    }

    if (req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      const v = validate(body);
      if (v.error) return json({ error: v.error }, 400);
      const spesa = { id: crypto.randomUUID(), ...v.value, data: new Date().toISOString() };
      await store.setJSON(spesa.id, spesa);
      return json(spesa, 201);
    }

    if (req.method === "PUT") {
      const body = await req.json().catch(() => ({}));
      if (!body.id) return json({ error: "id mancante" }, 400);
      const v = validate(body);
      if (v.error) return json({ error: v.error }, 400);
      const { items, arrays } = await readAll(store);
      const cur = items.find((s) => s.id === body.id);
      if (!cur) return json({ error: "Spesa non trovata" }, 404);
      const updated = { ...clean(cur), ...v.value };
      if (cur._single) {
        await store.setJSON(cur._key, updated);
      } else {
        const arr = arrays.get(cur._key).map((s) => (s.id === body.id ? updated : s));
        await store.setJSON(cur._key, arr);
      }
      return json(updated);
    }

    if (req.method === "DELETE") {
      const id = url.searchParams.get("id");
      if (!id) return json({ error: "id mancante" }, 400);
      const { items, arrays } = await readAll(store);
      const cur = items.find((s) => s.id === id);
      if (!cur) return json({ error: "Spesa non trovata" }, 404);
      if (cur._single) {
        await store.delete(cur._key);
      } else {
        await store.setJSON(cur._key, arrays.get(cur._key).filter((s) => s.id !== id));
      }
      return json({ ok: true });
    }

    return json({ error: "Metodo non consentito" }, 405);
  } catch (err) {
    console.error(err);
    return json({ error: "Errore del server: " + (err && err.message) }, 500);
  }
};

export const config = { path: "/api/spese" };
