/* ============================================================
   Spese Condivise — Adriano & Giulia
   App statica (vanilla JS) con backend Supabase.
   ============================================================ */

(() => {
  "use strict";

  const CFG = window.APP_CONFIG || {};
  const NAMES = { ADRIANO: "Adriano", GIULIA: "Giulia" };
  const LS_AUTH = "sc_auth_ok";
  const LS_CACHE = "sc_cache_spese";
  const LS_LOCAL = "sc_local_spese"; // archivio quando Supabase non e' configurato

  // -------------------- Stato --------------------
  let supa = null;
  let spese = [];           // tutte le spese, ordinate dalla piu' recente
  let editingId = null;     // id spesa in modifica (o null se nuova)
  let chartCumulative = null;
  let chartTotals = null;
  let realtimeChannel = null;
  let storageMode = "local"; // "supabase" (cloud condiviso) | "local" (solo questo dispositivo)

  // -------------------- Utility DOM --------------------
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  // -------------------- Formattazione --------------------
  const fmtEuro = (n) =>
    new Intl.NumberFormat("it-IT", {
      style: "currency",
      currency: "EUR",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Number(n) || 0);

  const fmtData = (iso) => {
    const d = new Date(iso);
    if (isNaN(d)) return "";
    return new Intl.DateTimeFormat("it-IT", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(d);
  };

  // -------------------- Toast --------------------
  let toastTimer = null;
  function toast(msg, type = "info") {
    const el = $("#toast");
    el.textContent = msg;
    el.className = "toast toast--" + type;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.hidden = true), 2600);
  }

  // Traduce un errore (Supabase o generico) in un messaggio utile.
  function describeError(err) {
    if (!err) return "Errore sconosciuto.";
    if (err.__config) return err.message; // errore di configurazione nostro
    const msg = (err.message || "").toLowerCase();
    const code = err.code || "";

    if (msg.includes("failed to fetch") || msg.includes("networkerror"))
      return "Impossibile contattare il server. Controlla la connessione e riprova.";
    if (code === "42P01" || msg.includes("does not exist") || msg.includes("relation"))
      return "Tabella \"spese\" non trovata: esegui lo script SQL su Supabase (vedi README).";
    if (code === "42501" || msg.includes("row-level security") || msg.includes("violates row-level"))
      return "Bloccato dalle policy RLS: crea le policy di lettura/scrittura su Supabase (vedi README).";
    if (msg.includes("jwt") || msg.includes("api key") || msg.includes("invalid") && msg.includes("key"))
      return "Anon key non valida: ricontrolla SUPABASE_ANON_KEY in js/config.js.";
    if (err.details || err.hint)
      return `${err.message || "Errore"} — ${err.details || err.hint}`;
    return err.message || "Errore nel salvataggio. Riprova.";
  }

  /* ============================================================
     LOGIN (protezione leggera lato client)
     ============================================================ */
  function initLogin() {
    const form = $("#login-form");
    const input = $("#login-password");
    const err = $("#login-error");

    if (sessionStorage.getItem(LS_AUTH) === "1") {
      unlockApp();
      return;
    }

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (input.value === CFG.APP_PASSWORD) {
        sessionStorage.setItem(LS_AUTH, "1");
        err.hidden = true;
        unlockApp();
      } else {
        err.hidden = false;
        input.value = "";
        input.focus();
      }
    });
  }

  function unlockApp() {
    $("#screen-login").classList.remove("active");
    $("#screen-login").hidden = true;
    $("#app").hidden = false;
    startApp();
  }

  /* ============================================================
     SUPABASE
     ============================================================ */
  let configProblem = null; // messaggio se la configurazione non va
  let loadError = null;     // messaggio se il caricamento dati fallisce

  function initSupabase() {
    const ok =
      CFG.SUPABASE_URL &&
      CFG.SUPABASE_ANON_KEY &&
      !CFG.SUPABASE_URL.includes("INSERISCI") &&
      !CFG.SUPABASE_ANON_KEY.includes("INSERISCI");

    // Supabase non configurato: nessun errore, si usera' la modalita' locale.
    if (!ok) return false;
    if (!window.supabase) {
      configProblem = "⚠️ Libreria Supabase non caricata: ricarica la pagina.";
      return false;
    }
    try {
      supa = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
    } catch (e) {
      configProblem = "⚠️ SUPABASE_URL non valido in js/config.js (" + (e.message || e) + ").";
      return false;
    }
    configProblem = null;
    return true;
  }

  // Sceglie il backend di archiviazione:
  //   1) Supabase se configurato esplicitamente in config.js
  //   2) altrimenti API online su Netlify Blobs (default: database condiviso)
  // Se l'API non e' raggiungibile (es. non sei su Netlify), loadSpese()
  // passera' automaticamente alla modalita' locale.
  function initStorage() {
    if (initSupabase()) {
      storageMode = "supabase";
    } else {
      storageMode = "api";
      configProblem = null;
    }
  }

  // L'errore indica che l'API online non esiste qui (rete fallita o rotta 404)?
  function isApiMissing(err) {
    return !err || !err.httpStatus || err.httpStatus === 404;
  }

  /* ============================================================
     STRATO DI ARCHIVIAZIONE
     Tre backend intercambiabili:
       - "api":      database ONLINE su Netlify Blobs (Netlify Functions),
                     condiviso tra tutti i dispositivi. NESSUN servizio esterno.
       - "supabase": database cloud Supabase (opzionale, se configurato).
       - "local":    localStorage, solo su questo dispositivo (fallback).
     Si sceglie automaticamente in startApp().
     ============================================================ */
  const API_URL = "/api/spese"; // endpoint della Netlify Function

  function newId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "loc-" + Date.now().toString(36) + "-" + Math.random().toString(16).slice(2);
  }
  function localRead() {
    try { return JSON.parse(localStorage.getItem(LS_LOCAL)) || []; } catch (_) { return []; }
  }
  function localWrite(rows) {
    localStorage.setItem(LS_LOCAL, JSON.stringify(rows));
  }

  // Estrae il messaggio d'errore da una risposta dell'API.
  async function apiFail(res) {
    let msg = "HTTP " + res.status;
    try { const j = await res.json(); if (j && j.error) msg = j.error; } catch (_) {}
    const e = new Error(msg);
    e.httpStatus = res.status;
    return e;
  }

  async function storeLoad() {
    if (storageMode === "api") {
      const res = await fetch(API_URL, { headers: { accept: "application/json" } });
      if (!res.ok) throw await apiFail(res);
      return await res.json();
    }
    if (storageMode === "local") {
      return localRead().sort((a, b) => new Date(b.data) - new Date(a.data));
    }
    const { data, error } = await supa
      .from("spese").select("*").order("data", { ascending: false });
    if (error) throw error;
    return data || [];
  }
  async function storeInsert(payload) {
    if (storageMode === "api") {
      const res = await fetch(API_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw await apiFail(res);
      return;
    }
    if (storageMode === "local") {
      const rows = localRead();
      rows.push(Object.assign({ id: newId(), data: new Date().toISOString() }, payload));
      localWrite(rows);
      return;
    }
    const { error } = await supa.from("spese").insert([payload]);
    if (error) throw error;
  }
  async function storeUpdate(id, payload) {
    if (storageMode === "api") {
      const res = await fetch(API_URL, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(Object.assign({ id }, payload)),
      });
      if (!res.ok) throw await apiFail(res);
      return;
    }
    if (storageMode === "local") {
      const rows = localRead();
      const r = rows.find((x) => x.id === id);
      if (r) Object.assign(r, payload);
      localWrite(rows);
      return;
    }
    const { error } = await supa.from("spese").update(payload).eq("id", id);
    if (error) throw error;
  }
  async function storeDelete(id) {
    if (storageMode === "api") {
      const res = await fetch(API_URL + "?id=" + encodeURIComponent(id), { method: "DELETE" });
      if (!res.ok) throw await apiFail(res);
      return;
    }
    if (storageMode === "local") {
      localWrite(localRead().filter((x) => x.id !== id));
      return;
    }
    const { error } = await supa.from("spese").delete().eq("id", id);
    if (error) throw error;
  }

  let triedApiFallback = false;

  async function loadSpese() {
    try {
      spese = await storeLoad();
      loadError = null;
      if (storageMode !== "local") localStorage.setItem(LS_CACHE, JSON.stringify(spese));
    } catch (error) {
      // L'API online non c'e' (non sei su Netlify): passa al locale una volta sola.
      if (storageMode === "api" && !triedApiFallback && isApiMissing(error)) {
        triedApiFallback = true;
        storageMode = "local";
        console.warn("API online non disponibile: uso la modalità locale.");
        return loadSpese();
      }
      console.error("Errore caricamento spese:", error);
      loadError = describeError(error);
      toast(loadError, "error");
      const cached = localStorage.getItem(LS_CACHE);
      if (cached) {
        try { spese = JSON.parse(cached); } catch (_) { spese = []; }
      }
    }
    renderAll();
  }

  function subscribeRealtime() {
    if (!supa || realtimeChannel) return;
    realtimeChannel = supa
      .channel("spese-changes")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "spese" },
        () => loadSpese()
      )
      .subscribe();
  }

  /* ============================================================
     CALCOLO SALDI
     ============================================================ */
  function computeBalances() {
    let totA = 0, totG = 0;
    for (const s of spese) {
      const imp = Number(s.importo) || 0;
      if (s.pagante === NAMES.ADRIANO) totA += imp;
      else if (s.pagante === NAMES.GIULIA) totG += imp;
    }
    // Ogni spesa e' condivisa al 50%.
    // Credito di ciascuno = (quanto ha anticipato) - (sua quota = meta' del totale).
    const totale = totA + totG;
    const quota = totale / 2;
    const saldoA = totA - quota; // >0 credito, <0 debito
    const saldoG = totG - quota;
    return { totA, totG, saldoA, saldoG };
  }

  /* ============================================================
     RENDER
     ============================================================ */
  function renderAll() {
    const note = $("#storage-note");
    if (note) {
      if (storageMode === "local") {
        note.textContent =
          "📱 Modalità locale: le spese sono salvate solo su questo dispositivo. " +
          "Pubblica l'app su Netlify per avere il database online condiviso.";
        note.className = "storage-note storage-note--local";
        note.hidden = false;
      } else if (storageMode === "api") {
        note.textContent = "☁️ Database online condiviso (spazio Netlify).";
        note.className = "storage-note storage-note--online";
        note.hidden = false;
      } else {
        note.hidden = true; // supabase
      }
    }
    renderBalances();
    renderRecent();
    renderHistory();
    renderCharts();
  }

  function renderBalances() {
    const { saldoA, saldoG } = computeBalances();

    setBalanceCard("#balance-adriano", saldoA);
    setBalanceCard("#balance-giulia", saldoG);

    const banner = $("#result-banner");
    const diff = Math.abs(saldoA); // = meta' della differenza dei totali
    // Mostra prima eventuali problemi di configurazione / connessione.
    if (configProblem || loadError) {
      banner.textContent = configProblem || loadError;
      banner.className = "result-banner result-banner--debt";
      return;
    }
    if (spese.length === 0) {
      banner.textContent = "Nessuna spesa: siete in pari.";
      banner.className = "result-banner result-banner--even";
    } else if (diff < 0.005) {
      banner.textContent = "Siete in pari 🎉";
      banner.className = "result-banner result-banner--even";
    } else if (saldoA > 0) {
      banner.textContent = `Giulia deve dare ${fmtEuro(diff)} ad Adriano`;
      banner.className = "result-banner result-banner--debt";
    } else {
      banner.textContent = `Adriano deve dare ${fmtEuro(diff)} a Giulia`;
      banner.className = "result-banner result-banner--debt";
    }
  }

  function setBalanceCard(sel, saldo) {
    const card = $(sel);
    const valEl = $(".balance-card__value", card);
    const labEl = $(".balance-card__label", card);
    valEl.textContent = fmtEuro(saldo);
    card.classList.remove("is-credit", "is-debt", "is-even");
    if (Math.abs(saldo) < 0.005) {
      card.classList.add("is-even");
      labEl.textContent = "in pari";
    } else if (saldo > 0) {
      card.classList.add("is-credit");
      labEl.textContent = "a credito";
    } else {
      card.classList.add("is-debt");
      labEl.textContent = "a debito";
    }
  }

  function expenseRow(s, withActions) {
    const li = document.createElement("li");
    li.className = "expense";
    li.dataset.pagante = s.pagante;

    const avatar = document.createElement("div");
    avatar.className = "expense__avatar";
    avatar.textContent = (s.pagante || "?").charAt(0);

    const main = document.createElement("div");
    main.className = "expense__main";
    const desc = document.createElement("div");
    desc.className = "expense__desc";
    desc.textContent = s.descrizione || "(senza descrizione)";
    const meta = document.createElement("div");
    meta.className = "expense__meta";
    meta.textContent = `${s.pagante} · ${fmtData(s.data)}`;
    main.appendChild(desc);
    main.appendChild(meta);

    const amount = document.createElement("div");
    amount.className = "expense__amount";
    amount.textContent = fmtEuro(s.importo);

    li.appendChild(avatar);
    li.appendChild(main);
    li.appendChild(amount);

    if (withActions) {
      const actions = document.createElement("div");
      actions.className = "expense__actions";

      const edit = document.createElement("button");
      edit.className = "icon-btn";
      edit.title = "Modifica";
      edit.textContent = "✏️";
      edit.addEventListener("click", () => openModal(s));

      const del = document.createElement("button");
      del.className = "icon-btn icon-btn--danger";
      del.title = "Elimina";
      del.textContent = "🗑️";
      del.addEventListener("click", () => deleteSpesa(s));

      actions.appendChild(edit);
      actions.appendChild(del);
      li.appendChild(actions);
    }
    return li;
  }

  function renderRecent() {
    const list = $("#recent-list");
    const empty = $("#recent-empty");
    list.innerHTML = "";
    const recent = spese.slice(0, 3);
    if (recent.length === 0) {
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    recent.forEach((s) => list.appendChild(expenseRow(s, false)));
  }

  function renderHistory() {
    const list = $("#history-list");
    const empty = $("#history-empty");
    list.innerHTML = "";
    if (spese.length === 0) {
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    spese.forEach((s) => list.appendChild(expenseRow(s, true)));
  }

  /* ============================================================
     GRAFICI (Chart.js)
     ============================================================ */
  const COLOR_A = "#4f46e5"; // indaco — Adriano
  const COLOR_G = "#ec4899"; // rosa  — Giulia

  function renderCharts() {
    const empty = $("#charts-empty");
    if (spese.length === 0) {
      empty.hidden = false;
      if (chartCumulative) { chartCumulative.destroy(); chartCumulative = null; }
      if (chartTotals) { chartTotals.destroy(); chartTotals = null; }
      return;
    }
    empty.hidden = true;
    renderCumulativeChart();
    renderTotalsChart();
  }

  function renderCumulativeChart() {
    // Ordine cronologico crescente
    const ordered = [...spese].sort((a, b) => new Date(a.data) - new Date(b.data));
    const labels = [];
    const dataA = [];
    const dataG = [];
    let cumA = 0, cumG = 0;
    for (const s of ordered) {
      const imp = Number(s.importo) || 0;
      if (s.pagante === NAMES.ADRIANO) cumA += imp;
      else if (s.pagante === NAMES.GIULIA) cumG += imp;
      labels.push(fmtData(s.data));
      dataA.push(cumA);
      dataG.push(cumG);
    }

    const ctx = $("#chart-cumulative");
    if (chartCumulative) chartCumulative.destroy();
    chartCumulative = new Chart(ctx, {
      type: "line",
      data: {
        labels,
        datasets: [
          {
            label: "Adriano",
            data: dataA,
            borderColor: COLOR_A,
            backgroundColor: COLOR_A + "22",
            fill: true,
            tension: 0.25,
          },
          {
            label: "Giulia",
            data: dataG,
            borderColor: COLOR_G,
            backgroundColor: COLOR_G + "22",
            fill: true,
            tension: 0.25,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { position: "bottom" },
          tooltip: {
            callbacks: { label: (c) => `${c.dataset.label}: ${fmtEuro(c.parsed.y)}` },
          },
        },
        scales: {
          y: { ticks: { callback: (v) => fmtEuro(v) } },
          x: { ticks: { maxTicksLimit: 6, autoSkip: true } },
        },
      },
    });
  }

  function renderTotalsChart() {
    const { totA, totG } = computeBalances();
    const ctx = $("#chart-totals");
    if (chartTotals) chartTotals.destroy();
    chartTotals = new Chart(ctx, {
      type: "bar",
      data: {
        labels: ["Adriano", "Giulia"],
        datasets: [
          {
            label: "Totale anticipato",
            data: [totA, totG],
            backgroundColor: [COLOR_A, COLOR_G],
            borderRadius: 8,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (c) => fmtEuro(c.parsed.y) } },
        },
        scales: { y: { beginAtZero: true, ticks: { callback: (v) => fmtEuro(v) } } },
      },
    });
  }

  /* ============================================================
     MODALE AGGIUNGI / MODIFICA
     ============================================================ */
  const modal = () => $("#modal");

  function openModal(spesa = null) {
    editingId = spesa ? spesa.id : null;
    $("#modal-title").textContent = spesa ? "Modifica spesa" : "Nuova spesa";
    $("#f-submit").textContent = spesa ? "Salva" : "OK";

    $("#f-pagante").value = spesa ? spesa.pagante : "";
    $("#f-importo").value = spesa ? spesa.importo : "";
    $("#f-descrizione").value = spesa ? spesa.descrizione : "";
    updateCharCount();
    $("#form-error").hidden = true;

    modal().hidden = false;
    requestAnimationFrame(() => modal().classList.add("open"));
  }

  function closeModal() {
    modal().classList.remove("open");
    setTimeout(() => (modal().hidden = true), 200);
    editingId = null;
  }

  function updateCharCount() {
    $("#char-count").textContent = String($("#f-descrizione").value.length);
  }

  function validateForm() {
    const pagante = $("#f-pagante").value;
    const importo = parseFloat($("#f-importo").value);
    const descrizione = $("#f-descrizione").value.trim();

    if (pagante !== NAMES.ADRIANO && pagante !== NAMES.GIULIA)
      return { ok: false, msg: "Seleziona chi ha messo la quota." };
    if (!(importo > 0))
      return { ok: false, msg: "Inserisci un importo maggiore di zero." };
    if (descrizione.length === 0)
      return { ok: false, msg: "Inserisci una descrizione." };
    if (descrizione.length > 100)
      return { ok: false, msg: "La descrizione supera i 100 caratteri." };

    return {
      ok: true,
      payload: { pagante, importo: Math.round(importo * 100) / 100, descrizione },
    };
  }

  async function submitForm(e) {
    e.preventDefault();
    const res = validateForm();
    const errEl = $("#form-error");
    if (!res.ok) {
      errEl.textContent = res.msg;
      errEl.hidden = false;
      return;
    }
    errEl.hidden = true;

    const btn = $("#f-submit");
    btn.disabled = true;
    const prevTxt = btn.textContent;
    btn.textContent = "Salvataggio…";

    try {
      if (editingId) {
        await storeUpdate(editingId, res.payload);
      } else {
        await storeInsert(res.payload);
      }

      closeModal();
      toast(editingId ? "Spesa aggiornata" : "Spesa aggiunta", "success");
      await loadSpese();
      goTo("home");
    } catch (err) {
      console.error("Errore salvataggio spesa:", err);
      errEl.textContent = describeError(err);
      errEl.hidden = false;
    } finally {
      btn.disabled = false;
      btn.textContent = prevTxt;
    }
  }

  async function deleteSpesa(spesa) {
    if (!confirm(`Eliminare la spesa "${spesa.descrizione}" (${fmtEuro(spesa.importo)})?`))
      return;
    try {
      await storeDelete(spesa.id);
      toast("Spesa eliminata", "success");
      await loadSpese();
    } catch (err) {
      console.error("Errore eliminazione spesa:", err);
      toast(describeError(err), "error");
    }
  }

  /* ============================================================
     NAVIGAZIONE TRA SCHERMATE
     ============================================================ */
  function goTo(screen) {
    $$(".app .screen").forEach((s) => s.classList.remove("active"));
    $("#screen-" + screen).classList.add("active");
    $$(".tabbar__btn").forEach((b) =>
      b.classList.toggle("active", b.dataset.screen === screen)
    );
    // ridisegna i grafici quando la schermata diventa visibile
    if (screen === "charts") renderCharts();
    window.scrollTo(0, 0);
  }

  /* ============================================================
     INIT
     ============================================================ */
  function bindEvents() {
    $("#btn-add").addEventListener("click", () => openModal());
    $("#expense-form").addEventListener("submit", submitForm);
    $("#f-descrizione").addEventListener("input", updateCharCount);
    $$("[data-close]").forEach((el) => el.addEventListener("click", closeModal));
    $$(".tabbar__btn").forEach((b) =>
      b.addEventListener("click", () => goTo(b.dataset.screen))
    );
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !modal().hidden) closeModal();
    });
  }

  function startApp() {
    bindEvents();
    initStorage();
    // Mostra subito la cache (se presente) mentre arrivano i dati freschi online.
    if (storageMode !== "local") {
      const cached = localStorage.getItem(LS_CACHE);
      if (cached) {
        try { spese = JSON.parse(cached); renderAll(); } catch (_) {}
      }
    }
    loadSpese();
    if (storageMode === "supabase") subscribeRealtime();
  }

  // Avvio
  document.addEventListener("DOMContentLoaded", initLogin);
})();
