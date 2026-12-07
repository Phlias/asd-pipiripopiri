const AITHOUSES = [
  { id: "A1", onoma: "Αίθουσα Α1", orofos: 1, xoritikotita: 4,
    exoplismos: ["Πρίζες", "Λευκοπίνακας"], kratimenes: ["10:00", "11:00", "14:00"] },
  { id: "A2", onoma: "Αίθουσα Α2", orofos: 1, xoritikotita: 6,
    exoplismos: ["Πρίζες", "Οθόνη"], kratimenes: ["09:00", "12:00", "13:00"] },
  { id: "B1", onoma: "Αίθουσα Β1", orofos: 2, xoritikotita: 8,
    exoplismos: ["Πρίζες", "Προτζέκτορας", "Λευκοπίνακας"], kratimenes: ["11:00", "15:00", "16:00"] },
  { id: "B2", onoma: "Αίθουσα Β2", orofos: 2, xoritikotita: 2,
    exoplismos: ["Πρίζες"], kratimenes: ["09:00", "10:00"] },
  { id: "G1", onoma: "Αίθουσα Γ1", orofos: 3, xoritikotita: 10,
    exoplismos: ["Πρίζες", "Προτζέκτορας", "Οθόνη"], kratimenes: ["13:00", "14:00", "17:00"] },
  { id: "G2", onoma: "Αίθουσα Γ2", orofos: 3, xoritikotita: 4,
    exoplismos: ["Πρίζες"], kratimenes: ["09:00", "10:00"] }
];

const ORES = ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00",
              "15:00", "16:00", "17:00", "18:00", "19:00", "20:00"];

const ORA_KLEISIMATOS = 21;
const XRONOS_APANTISIS = 5000;
const EMAIL_REGEX = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/* Τύπος κράτησης: private = ολόκληρη η αίθουσα, shared = θέσεις σε κοινή αίθουσα. */
const KEIMENO_TYPOU = { private: "ολόκληρη αίθουσα", shared: "κοινή αίθουσα" };

/* ---------- Κοινές συναρτήσεις ---------- */

function simerinimeromino() {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return d.getFullYear() + "-" + mm + "-" + dd;
}

function oraSeArithmo(ora) {
  return parseInt(ora.slice(0, 2), 10);
}

function morfiOras(arithmos) {
  return String(arithmos).padStart(2, "0") + ":00";
}

function morfiImerominias(iso) {
  const meri = iso.split("-");
  return meri[2] + "/" + meri[1] + "/" + meri[0];
}

function vrisAithousa(id) {
  for (let i = 0; i < AITHOUSES.length; i++) {
    if (AITHOUSES[i].id === id) {
      return AITHOUSES[i];
    }
  }
  return null;
}

function gemismaOron(select) {
  ORES.forEach(function (ora) {
    const option = document.createElement("option");
    option.value = ora;
    option.textContent = ora;
    select.appendChild(option);
  });
}

function egkyrosTypos(timi) {
  return timi === "shared" ? "shared" : "private";
}

/* ---------- Επικοινωνία με τον server ---------- */

/* Επιστρέφει { diathesimos: true, status, dedomena } όταν ο server απαντά με JSON.
   Επιστρέφει { diathesimos: false } όταν δεν απαντά, δεν προλαβαίνει μέσα στον χρόνο
   (xronos σε ms, 0 = χωρίς όριο) ή η απάντηση δεν είναι JSON (π.χ. σελίδα 404 του GitHub Pages). */
async function kalesServer(url, epiloges, xronos) {
  const controller = new AbortController();
  let timer = null;
  if (xronos) {
    timer = setTimeout(function () { controller.abort(); }, xronos);
  }
  try {
    const apantisi = await fetch(url, Object.assign({}, epiloges, { signal: controller.signal }));
    const dedomena = await apantisi.json();
    return { diathesimos: true, status: apantisi.status, dedomena: dedomena };
  } catch (e) {
    return { diathesimos: false };
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
}

function minimaApoServer(dedomena) {
  if (dedomena && typeof dedomena.error === "string") {
    return dedomena.error;
  }
  return "Ο server απάντησε με σφάλμα. Δοκίμασε ξανά.";
}

/* Η λίστα του αρχείου, στην ίδια μορφή με την απάντηση του server.
   Στην επίδειξη μια κρατημένη ώρα σημαίνει ότι η αίθουσα είναι κρατημένη ολόκληρη. */
function aithousesEpideixis(ora) {
  return AITHOUSES.map(function (a) {
    const eleftheri = a.kratimenes.indexOf(ora) === -1;
    return {
      id: a.id,
      onoma: a.onoma,
      orofos: a.orofos,
      xoritikotita: a.xoritikotita,
      exoplismos: a.exoplismos,
      free: eleftheri,
      private: !eleftheri,
      seats_left: eleftheri ? a.xoritikotita : 0
    };
  });
}

/* Στη λειτουργία επίδειξης ελέγχει αν κάποια από τις ώρες της κράτησης είναι κρατημένη. */
function kratimeniStinEpideixi(aithousa, ora, diarkeia) {
  const arxi = oraSeArithmo(ora);
  for (let h = arxi; h < arxi + diarkeia; h++) {
    if (aithousa.kratimenes.indexOf(morfiOras(h)) !== -1) {
      return true;
    }
  }
  return false;
}

/* ---------- Σελίδα index.html ---------- */

function katastasi(aithousa, atoma, typos) {
  if (aithousa.private) {
    return { diathesimi: false, keimeno: "Κατειλημμένη" };
  }
  if (typos === "private" && !aithousa.free) {
    return { diathesimi: false, keimeno: "Υπάρχουν κρατημένες θέσεις" };
  }
  if (atoma > aithousa.xoritikotita) {
    return { diathesimi: false, keimeno: "Δεν χωράει τόσα άτομα" };
  }
  if (typos === "shared" && aithousa.seats_left < atoma) {
    return { diathesimi: false, keimeno: "Δεν υπάρχουν αρκετές θέσεις" };
  }
  return { diathesimi: true, keimeno: "Διαθέσιμη" };
}

function rythmisiSimeiosisEpideixis(epideixi) {
  const yparxousa = document.getElementById("simeiosi-epideixis");
  if (epideixi && !yparxousa) {
    const p = document.createElement("p");
    p.id = "simeiosi-epideixis";
    p.className = "summary";
    p.textContent = "Λειτουργία επίδειξης: ο server δεν απαντά. Εμφανίζονται ψεύτικα δεδομένα " +
      "και καμία κράτηση δεν αποθηκεύεται.";
    document.querySelector("h1").insertAdjacentElement("afterend", p);
  } else if (!epideixi && yparxousa) {
    yparxousa.remove();
  }
}

function arxikiIndex() {
  const koumpiAnazitisis = document.getElementById("anazitisi");
  if (!koumpiAnazitisis) {
    return;
  }

  const inputImerominia = document.getElementById("imerominia");
  const selectOra = document.getElementById("ora");
  const inputAtoma = document.getElementById("atoma");
  const selectTypos = document.getElementById("typos");
  const lista = document.getElementById("lista-aithouson");
  const plithos = document.getElementById("plithos");
  const errorImerominia = document.getElementById("imerominia-error");
  const errorAtoma = document.getElementById("atoma-error");

  /* Αν ξεκινήσει νέα αναζήτηση πριν απαντήσει η προηγούμενη, η παλιά απάντηση αγνοείται. */
  let arithmosAnazitisis = 0;

  function elegxosPedion() {
    let ok = true;

    errorImerominia.textContent = "";
    errorAtoma.textContent = "";
    inputImerominia.removeAttribute("aria-invalid");
    inputAtoma.removeAttribute("aria-invalid");

    if (inputImerominia.value === "") {
      errorImerominia.textContent = "Επίλεξε ημερομηνία.";
      inputImerominia.setAttribute("aria-invalid", "true");
      ok = false;
    } else if (inputImerominia.value < simerinimeromino()) {
      errorImerominia.textContent = "Η ημερομηνία δεν μπορεί να είναι στο παρελθόν.";
      inputImerominia.setAttribute("aria-invalid", "true");
      ok = false;
    }

    const atoma = Number(inputAtoma.value);
    if (!Number.isInteger(atoma) || atoma < 1 || atoma > 10) {
      errorAtoma.textContent = "Δώσε αριθμό ατόμων από 1 έως 10.";
      inputAtoma.setAttribute("aria-invalid", "true");
      ok = false;
    }

    return ok;
  }

  async function fortosiAithouson(imerominia, ora) {
    const url = "/api/rooms?date=" + encodeURIComponent(imerominia) +
      "&time=" + encodeURIComponent(ora);
    const apotelesma = await kalesServer(url, {}, XRONOS_APANTISIS);

    if (!apotelesma.diathesimos) {
      return { epideixi: true, aithouses: aithousesEpideixis(ora) };
    }
    if (apotelesma.status === 200 && Array.isArray(apotelesma.dedomena)) {
      return { epideixi: false, aithouses: apotelesma.dedomena };
    }
    return { epideixi: false, lathos: minimaApoServer(apotelesma.dedomena) };
  }

  function dimiourgiaKartas(aithousa, imerominia, ora, atoma, typos) {
    const st = katastasi(aithousa, atoma, typos);

    const li = document.createElement("li");
    const karta = document.createElement("article");
    karta.className = "room-card";

    const titlos = document.createElement("h3");
    titlos.textContent = aithousa.onoma;
    karta.appendChild(titlos);

    const orofos = document.createElement("p");
    orofos.textContent = "Όροφος: " + aithousa.orofos;
    karta.appendChild(orofos);

    const xor = document.createElement("p");
    xor.textContent = "Χωρητικότητα: " + aithousa.xoritikotita + " άτομα";
    karta.appendChild(xor);

    const theseis = document.createElement("p");
    theseis.textContent = "Ελεύθερες θέσεις: " + aithousa.seats_left + " από " + aithousa.xoritikotita;
    karta.appendChild(theseis);

    const exo = document.createElement("p");
    exo.textContent = "Εξοπλισμός: " + aithousa.exoplismos.join(", ");
    karta.appendChild(exo);

    const badge = document.createElement("p");
    badge.className = "status " + (st.diathesimi ? "status-ok" : "status-bad");
    badge.textContent = st.keimeno;
    karta.appendChild(badge);

    if (st.diathesimi) {
      const syndesmos = document.createElement("a");
      syndesmos.className = "btn";
      syndesmos.href = "kratisi.html?aithousa=" + encodeURIComponent(aithousa.id) +
        "&imerominia=" + encodeURIComponent(imerominia) +
        "&ora=" + encodeURIComponent(ora) +
        "&atoma=" + encodeURIComponent(atoma) +
        "&typos=" + encodeURIComponent(typos);
      syndesmos.appendChild(document.createTextNode("Κράτηση "));
      const krifo = document.createElement("span");
      krifo.className = "sr-only";
      krifo.textContent = aithousa.onoma;
      syndesmos.appendChild(krifo);
      karta.appendChild(syndesmos);
    }

    li.appendChild(karta);
    return li;
  }

  async function anazitisi() {
    arithmosAnazitisis++;
    const miaAnazitisi = arithmosAnazitisis;

    if (!elegxosPedion()) {
      lista.innerHTML = "";
      plithos.textContent = "Διόρθωσε τα σφάλματα στη φόρμα αναζήτησης.";
      if (inputImerominia.getAttribute("aria-invalid") === "true") {
        inputImerominia.focus();
      } else {
        inputAtoma.focus();
      }
      return;
    }

    const imerominia = inputImerominia.value;
    const ora = selectOra.value;
    const atoma = Number(inputAtoma.value);
    const typos = egkyrosTypos(selectTypos.value);

    plithos.textContent = "Αναζήτηση αιθουσών…";
    const apotelesma = await fortosiAithouson(imerominia, ora);
    if (miaAnazitisi !== arithmosAnazitisis) {
      return;
    }

    rythmisiSimeiosisEpideixis(apotelesma.epideixi);
    lista.innerHTML = "";

    if (apotelesma.lathos) {
      plithos.textContent = apotelesma.lathos;
      return;
    }

    let diathesimes = 0;
    apotelesma.aithouses.forEach(function (aithousa) {
      if (katastasi(aithousa, atoma, typos).diathesimi) {
        diathesimes++;
      }
      lista.appendChild(dimiourgiaKartas(aithousa, imerominia, ora, atoma, typos));
    });

    plithos.textContent = "Διαθέσιμες αίθουσες: " + diathesimes + " από " +
      apotelesma.aithouses.length +
      " (" + imerominia + ", " + ora + ", " + atoma + " άτομα, " + KEIMENO_TYPOU[typos] + ").";
  }

  gemismaOron(selectOra);
  inputImerominia.min = simerinimeromino();
  inputImerominia.value = simerinimeromino();
  koumpiAnazitisis.addEventListener("click", anazitisi);
  anazitisi().then(function () {
    plithos.setAttribute("role", "status");
  });
}

/* ---------- Σελίδα kratisi.html ---------- */

function arxikiKratisi() {
  const forma = document.getElementById("forma-kratisis");
  if (!forma) {
    return;
  }

  /* Η σειρά των πεδίων είναι ίδια με τη σειρά στη σελίδα. */
  const pedia = {
    aithousa: document.getElementById("k-aithousa"),
    typos: document.getElementById("k-typos"),
    onoma: document.getElementById("k-onoma"),
    email: document.getElementById("k-email"),
    mitroo: document.getElementById("k-mitroo"),
    imerominia: document.getElementById("k-imerominia"),
    ora: document.getElementById("k-ora"),
    diarkeia: document.getElementById("k-diarkeia"),
    atoma: document.getElementById("k-atoma")
  };
  const onomataPedion = Object.keys(pedia);

  const minimaForma = document.getElementById("minima-forma");
  const minimaServer = document.getElementById("minima-server");
  const sinopsi = document.getElementById("sinopsi");
  const epivevaiosi = document.getElementById("epivevaiosi");
  const titlosEpivevaiosis = document.getElementById("epivevaiosi-titlos");
  const keimenoEpivevaiosis = document.getElementById("epivevaiosi-keimeno");

  /* Όσο περιμένουμε τον server, δεν δεχόμαστε δεύτερη υποβολή. */
  let stelnetai = false;

  function thesLathos(pedio, keimeno) {
    document.getElementById(pedio.id + "-error").textContent = keimeno;
    pedio.setAttribute("aria-invalid", "true");
  }

  function katharismosLathon() {
    onomataPedion.forEach(function (onoma) {
      const pedio = pedia[onoma];
      pedio.removeAttribute("aria-invalid");
      document.getElementById(pedio.id + "-error").textContent = "";
    });
    minimaForma.textContent = "";
  }

  function gemismaAithouson() {
    const keni = document.createElement("option");
    keni.value = "";
    keni.textContent = "Επίλεξε αίθουσα";
    pedia.aithousa.appendChild(keni);

    AITHOUSES.forEach(function (aithousa) {
      const option = document.createElement("option");
      option.value = aithousa.id;
      option.textContent = aithousa.onoma;
      pedia.aithousa.appendChild(option);
    });
  }

  function emfanisiSinopsis() {
    const aithousa = vrisAithousa(pedia.aithousa.value);
    sinopsi.innerHTML = "";

    if (!aithousa) {
      const p = document.createElement("p");
      p.textContent = "Δεν έχεις επιλέξει αίθουσα.";
      sinopsi.appendChild(p);
      return;
    }

    const onoma = document.createElement("p");
    const krifo = document.createElement("strong");
    krifo.textContent = aithousa.onoma;
    onoma.appendChild(krifo);
    sinopsi.appendChild(onoma);

    const orofos = document.createElement("p");
    orofos.textContent = "Όροφος: " + aithousa.orofos;
    sinopsi.appendChild(orofos);

    const xor = document.createElement("p");
    xor.textContent = "Χωρητικότητα: " + aithousa.xoritikotita + " άτομα";
    sinopsi.appendChild(xor);

    const exo = document.createElement("p");
    exo.textContent = "Εξοπλισμός: " + aithousa.exoplismos.join(", ");
    sinopsi.appendChild(exo);
  }

  function proepilogiApoSyndesmo() {
    const params = new URLSearchParams(window.location.search);

    const aithousa = params.get("aithousa");
    if (vrisAithousa(aithousa)) {
      pedia.aithousa.value = aithousa;
    }

    const ora = params.get("ora");
    if (ORES.indexOf(ora) !== -1) {
      pedia.ora.value = ora;
    }

    const atoma = Number(params.get("atoma"));
    if (Number.isInteger(atoma) && atoma >= 1 && atoma <= 10) {
      pedia.atoma.value = atoma;
    }

    const typos = params.get("typos");
    if (typos === "private" || typos === "shared") {
      pedia.typos.value = typos;
    }

    const imerominia = params.get("imerominia") || "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(imerominia) && imerominia >= simerinimeromino()) {
      pedia.imerominia.value = imerominia;
    }
  }

  /* Ελέγχει τα πεδία. Η διαθεσιμότητα της αίθουσας ελέγχεται από τον server. */
  function elegxos() {
    katharismosLathon();

    const aithousa = vrisAithousa(pedia.aithousa.value);
    if (!aithousa) {
      thesLathos(pedia.aithousa, "Επίλεξε αίθουσα.");
    }

    const onoma = pedia.onoma.value.trim();
    if (onoma === "") {
      thesLathos(pedia.onoma, "Γράψε το ονοματεπώνυμό σου.");
    } else if (!/^\S+(\s+\S+)+$/.test(onoma)) {
      thesLathos(pedia.onoma, "Γράψε και το όνομα και το επώνυμο.");
    }

    const email = pedia.email.value.trim();
    if (email === "") {
      thesLathos(pedia.email, "Γράψε το email σου.");
    } else if (email.length > 254 || !EMAIL_REGEX.test(email)) {
      thesLathos(pedia.email, "Το email δεν είναι έγκυρο.");
    }

    const mitroo = pedia.mitroo.value.trim();
    if (mitroo === "") {
      thesLathos(pedia.mitroo, "Γράψε τον αριθμό μητρώου.");
    } else if (!/^\d+$/.test(mitroo)) {
      thesLathos(pedia.mitroo, "Ο αριθμός μητρώου περιέχει μόνο ψηφία.");
    }

    const imerominia = pedia.imerominia.value;
    const simera = simerinimeromino();
    if (imerominia === "") {
      thesLathos(pedia.imerominia, "Επίλεξε ημερομηνία.");
    } else if (imerominia < simera) {
      thesLathos(pedia.imerominia, "Η ημερομηνία δεν μπορεί να είναι στο παρελθόν.");
    }

    const ora = pedia.ora.value;
    const diarkeia = Number(pedia.diarkeia.value);
    if (!pedia.imerominia.hasAttribute("aria-invalid") &&
        imerominia === simera &&
        oraSeArithmo(ora) <= new Date().getHours()) {
      thesLathos(pedia.ora, "Αυτή η ώρα έχει ήδη περάσει. Επίλεξε μεταγενέστερη ώρα.");
    }
    if (!pedia.ora.hasAttribute("aria-invalid") &&
        oraSeArithmo(ora) + diarkeia > ORA_KLEISIMATOS) {
      thesLathos(pedia.ora, "Η αίθουσα κλείνει στις 21:00. Άλλαξε την ώρα ή τη διάρκεια.");
    }

    const atoma = Number(pedia.atoma.value);
    if (!Number.isInteger(atoma) || atoma < 1 || atoma > 10) {
      thesLathos(pedia.atoma, "Δώσε αριθμό ατόμων από 1 έως 10.");
    } else if (aithousa && atoma > aithousa.xoritikotita) {
      thesLathos(pedia.atoma, "Η αίθουσα χωράει έως " + aithousa.xoritikotita + " άτομα.");
    }

    for (let i = 0; i < onomataPedion.length; i++) {
      if (pedia[onomataPedion[i]].hasAttribute("aria-invalid")) {
        return pedia[onomataPedion[i]];
      }
    }
    return null;
  }

  function emfanisiEpivevaiosis(kodikos, epideixi) {
    const aithousa = vrisAithousa(pedia.aithousa.value);
    const ora = pedia.ora.value;
    const diarkeia = Number(pedia.diarkeia.value);
    const telos = morfiOras(oraSeArithmo(ora) + diarkeia);
    const typos = egkyrosTypos(pedia.typos.value);

    const perigrafi =
      aithousa.onoma + ", " + morfiImerominias(pedia.imerominia.value) +
      ", από " + ora + " έως " + telos +
      " (" + diarkeia + (diarkeia === 1 ? " ώρα" : " ώρες") + "), " +
      pedia.atoma.value + (Number(pedia.atoma.value) === 1 ? " άτομο" : " άτομα") +
      ", " + KEIMENO_TYPOU[typos] +
      ". Στο όνομα: " + pedia.onoma.value.trim() +
      " (αριθμός μητρώου " + pedia.mitroo.value.trim() + ").";

    if (epideixi) {
      titlosEpivevaiosis.textContent = "Η κράτηση ολοκληρώθηκε (λειτουργία επίδειξης)";
      keimenoEpivevaiosis.textContent = perigrafi +
        " Ο server δεν απαντά, επομένως η κράτηση δεν αποθηκεύτηκε.";
    } else {
      titlosEpivevaiosis.textContent = "Η κράτηση καταχωρήθηκε";
      keimenoEpivevaiosis.textContent = "Κωδικός κράτησης: " + kodikos + ". " + perigrafi;
    }

    minimaServer.textContent = "";
    forma.hidden = true;
    epivevaiosi.hidden = false;
    titlosEpivevaiosis.focus();
  }

  /* Ο server δεν απάντησε: ελέγχουμε τη διαθεσιμότητα με τα ψεύτικα δεδομένα του αρχείου. */
  function oloklirosiEpideixis() {
    const aithousa = vrisAithousa(pedia.aithousa.value);
    const diarkeia = Number(pedia.diarkeia.value);

    if (kratimeniStinEpideixi(aithousa, pedia.ora.value, diarkeia)) {
      minimaServer.textContent = "";
      thesLathos(pedia.ora, "Η αίθουσα δεν είναι διαθέσιμη (Κατειλημμένη). " +
        "Άλλαξε την ώρα ή τη διάρκεια.");
      minimaForma.textContent = "Η κράτηση δεν ολοκληρώθηκε. Διόρθωσε τα πεδία με σφάλμα.";
      pedia.ora.focus();
      return;
    }

    emfanisiEpivevaiosis(null, true);
  }

  forma.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (stelnetai) {
      return;
    }

    minimaServer.textContent = "";
    const proto = elegxos();
    if (proto) {
      minimaForma.textContent = "Η κράτηση δεν ολοκληρώθηκε. Διόρθωσε τα πεδία με σφάλμα.";
      proto.focus();
      return;
    }

    stelnetai = true;
    minimaServer.textContent = "Γίνεται αποστολή…";

    try {
      const apotelesma = await kalesServer("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          room: pedia.aithousa.value,
          date: pedia.imerominia.value,
          time: pedia.ora.value,
          name: pedia.onoma.value.trim(),
          email: pedia.email.value.trim(),
          people: Number(pedia.atoma.value),
          mode: egkyrosTypos(pedia.typos.value)
        })
      }, 0);

      if (!apotelesma.diathesimos) {
        oloklirosiEpideixis();
      } else if (apotelesma.status === 201 && apotelesma.dedomena &&
                 typeof apotelesma.dedomena.code === "string") {
        emfanisiEpivevaiosis(apotelesma.dedomena.code, false);
      } else {
        minimaServer.textContent = minimaApoServer(apotelesma.dedomena);
      }
    } finally {
      stelnetai = false;
    }
  });

  pedia.aithousa.addEventListener("change", emfanisiSinopsis);

  gemismaAithouson();
  gemismaOron(pedia.ora);
  pedia.imerominia.min = simerinimeromino();
  pedia.imerominia.value = simerinimeromino();
  proepilogiApoSyndesmo();
  emfanisiSinopsis();
}

arxikiIndex();
arxikiKratisi();