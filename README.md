# Spese Condivise — Adriano & Giulia

Web app (PWA) per monitorare le spese condivise tra **Adriano** e **Giulia**.
Tiene traccia di chi ha anticipato la quota di una spesa e calcola in automatico
chi è in **debito** o in **credito**, partendo dal presupposto che ogni spesa sia
divisa al 50%.

- **Frontend**: HTML + CSS + JavaScript vanilla (nessun framework).
- **Database online condiviso**: **Netlify Blobs** tramite una **Netlify Function**.
  I dati stanno sullo spazio Netlify, **senza servizi esterni** e senza database
  da configurare. Adriano e Giulia vedono gli stessi dati da dispositivi diversi.
- **Hosting**: [Netlify](https://netlify.com).
- **PWA**: si aggiunge alla home dell'iPad/iPhone e si apre da un'icona.
- **Accesso protetto** da password: `1993` (protezione leggera, vedi sotto).

> ### Funziona subito, senza configurare nulla
> Appena pubblichi la cartella su Netlify, il database online è **già attivo**
> (Netlify Blobs). Non devi creare account su altri servizi, né inserire chiavi.
> Un badge **verde** nella Home conferma: *"Database online condiviso (spazio Netlify)"*.
>
> Se apri l'app **fuori da Netlify** (es. doppio clic sul file, o un host senza
> functions), l'app non dà errore: passa automaticamente alla **modalità locale**
> (salva sul dispositivo) e mostra un badge **arancione**.

---

## Contenuto della cartella

```
SHAREDPAYMENTS/
├── index.html              # pagina unica con tutte le schermate
├── manifest.json           # manifest PWA
├── service-worker.js       # cache app shell (avvio offline)
├── netlify.toml            # configurazione Netlify (functions + publish)
├── package.json            # dipendenza @netlify/blobs
├── node_modules/           # @netlify/blobs (necessario per il deploy drag&drop)
├── netlify/
│   └── functions/
│       └── spese.mjs       # API del database online (GET/POST/PUT/DELETE)
├── css/styles.css
├── js/
│   ├── config.js           # (opzionale) chiavi Supabase se vuoi usarlo al posto di Blobs
│   └── app.js              # logica dell'app
├── vendor/                 # librerie (Chart.js) servite in locale
├── icons/                  # icone PWA
└── README.md
```

---

## Come pubblicare su Netlify

### Opzione A — Drag & drop (la più semplice)
1. Vai su [app.netlify.com](https://app.netlify.com) e accedi.
2. Sezione **Sites** → **trascina l'intera cartella `SHAREDPAYMENTS`** (compresa
   la cartella `node_modules`, che è piccola, ~150 KB) nell'area di rilascio.
3. Netlify pubblica il sito **e la function**: il database online è subito attivo.
   Ti dà un URL tipo `https://nome-random.netlify.app`
   (da **Site settings → Change site name** puoi personalizzarlo).

> ⚠️ Importante: includi `node_modules` nella cartella che trascini. Serve a
> Netlify per impacchettare la function con la libreria `@netlify/blobs`.

### Opzione B — Collegando un repository Git (consigliata se usi GitHub)
1. Carica questa cartella in un repository (puoi **non** committare `node_modules`).
2. Su Netlify: **Add new site → Import an existing project**, scegli il repo.
3. Build command: *(vuoto)* — Publish directory: `.` — **Deploy**.
   Netlify esegue da sé `npm install` e impacchetta la function.

Il file `netlify.toml` è già configurato: niente da impostare a mano.

---

## Aggiungere l'app alla home dell'iPad / iPhone

1. Apri l'URL Netlify in **Safari**.
2. Tocca **Condividi** (quadrato con freccia verso l'alto) → **"Aggiungi a Home"**.
3. Apparirà l'icona **A&G**: aprendola, l'app parte a tutto schermo.
4. Inserisci la password (`1993`) e inizia ad aggiungere le spese.

Ripeti sull'iPad/iPhone dell'altra persona: vedrete **gli stessi dati**, perché
sono salvati online sullo spazio Netlify.

---

## Come funziona il database online (Netlify Blobs)

- La function [`netlify/functions/spese.mjs`](netlify/functions/spese.mjs) espone
  l'endpoint **`/api/spese`** con i metodi `GET` (elenco), `POST` (aggiunta),
  `PUT` (modifica), `DELETE` (eliminazione).
- I dati sono salvati in un **blob store** chiamato `spese` (un'area di archiviazione
  che Netlify mette a disposizione gratuitamente per ogni sito, **senza setup**).
- Il frontend chiama `/api/spese` con `fetch`. Nessuna chiave o segreto nel browser.

Ogni voce ha: `id`, `tipo`, `pagante` ("Adriano"/"Giulia"), `importo`, `descrizione`
(max 100 caratteri), `data`.

### Tipi di movimento
Ogni voce ha un campo `tipo` (le voci vecchie senza `tipo` valgono come `spesa`):

| Tipo | Quando usarlo | Effetto sul saldo |
|------|---------------|-------------------|
| 🛒 **Spesa condivisa** (`spesa`) | Spesa di coppia, divisa al 50% | L'altro deve **metà** dell'importo |
| 💸 **Anticipo** (`anticipo`) | Uno paga una cosa **solo per l'altro** | L'altro deve **tutto** l'importo |
| 🤝 **Saldo debito** (`saldo`) | Chi è in debito restituisce soldi (in tutto o in parte) | Il debito si riduce dell'**intero** importo |

Il pulsante **🤝 Salda debito** in Home compare solo quando c'è un debito: apre il
modulo già compilato con chi deve pagare e l'importo totale, che si può ridurre per
un saldo parziale (il modulo mostra il debito residuo). I grafici considerano solo
le spese condivise.

### Calcolo del saldo
Si sommano gli anticipi di ciascuno; ogni spesa è divisa al 50%, quindi la quota
di una persona è metà del totale. Chi ha anticipato di più è **in credito** di
**metà della differenza** tra i due totali.
**Esempio**: Adriano 200 €, Giulia 100 € → **Giulia deve dare 50,00 € ad Adriano**.

---

## (Opzionale) Usare Supabase invece di Netlify Blobs

Non è necessario. Ma se preferisci un database Postgres con interfaccia visuale,
puoi inserire URL e anon key in [`js/config.js`](js/config.js): in quel caso l'app
userà Supabase **al posto** di Netlify Blobs. Lo script SQL per creare la tabella
`spese` e le policy RLS:

```sql
create table if not exists public.spese (
  id          uuid primary key default gen_random_uuid(),
  pagante     text not null check (pagante in ('Adriano', 'Giulia')),
  importo     numeric(10, 2) not null check (importo > 0),
  descrizione text not null check (char_length(descrizione) <= 100),
  data        timestamptz not null default now(),
  tipo        text not null default 'spesa' check (tipo in ('spesa', 'anticipo', 'saldo'))
);
alter table public.spese enable row level security;
create policy "Lettura pubblica"      on public.spese for select using (true);
create policy "Inserimento pubblico"  on public.spese for insert with check (true);
create policy "Modifica pubblica"     on public.spese for update using (true) with check (true);
create policy "Eliminazione pubblica" on public.spese for delete using (true);
```

---

## Risoluzione problemi

| Cosa vedi | Significato | Soluzione |
|-----------|-------------|-----------|
| Badge **verde** "Database online" | Tutto ok, dati condivisi su Netlify | — |
| Badge **arancione** "Modalità locale" | Non sei su Netlify (o la function non è stata pubblicata) | Pubblica su Netlify includendo `netlify/functions` e `node_modules` |
| *Impossibile contattare il server* | Connessione assente | Controlla la rete e ricarica |

**Ho ripubblicato ma vedo ancora i vecchi dati/versione**: è la cache del browser
o dell'icona sulla home. Ricarica la pagina; se hai aggiunto l'app alla Home,
rimuovi l'icona e ri-aggiungila. Il service worker usa la strategia *network-first*,
quindi online prende sempre l'ultima versione.

Per l'errore tecnico completo, apri la **Console** del browser (desktop: F12).

---

## Nota sulla sicurezza

La password `1993` è una **barriera leggera lato client**: evita aperture
accidentali, **non** è sicurezza forte (chi ispeziona il codice può leggerla).
L'endpoint `/api/spese` è pubblico: chiunque conosca l'URL del sito può leggere o
scrivere le spese. Per un'app personale tra due persone è accettabile; per una
sicurezza maggiore servirebbe un'autenticazione vera.

---

## Riepilogo dei passaggi manuali

| # | Azione | Dove |
|---|--------|------|
| 1 | Creare un account Netlify | netlify.com |
| 2 | Trascinare la cartella `SHAREDPAYMENTS` (con `node_modules`) su Netlify | Netlify |
| 3 | Aprire l'URL in Safari e "Aggiungi a Home" | iPad / iPhone |
| 4 | Ripetere il passo 3 sull'altro dispositivo | iPad / iPhone |

Nessun account su database esterni, nessuna chiave da inserire. 🎉
