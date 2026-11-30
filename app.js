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
    exoplismos: ["Πρίζες"], kratimenes: ["09:00", "10:00"] },
];

const ORES = ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00",
              "15:00", "16:00", "17:00", "18:00", "19:00", "20:00"];

const inputImerominia = document.getElementById("imerominia");
const selectOra = document.getElementById("ora");
const inputAtoma = document.getElementById("atoma");
const koumpiAnazitisis = document.getElementById("anazitisi");
const lista = document.getElementById("lista-aithouson");
const plithos = document.getElementById("plithos");
const errorImerominia = document.getElementById("imerominia-error");
const errorAtoma = document.getElementById("atoma-error");

function simerinimeromino() {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return d.getFullYear() + "-" + mm + "-" + dd;
}

function gemismaOron() {
  ORES.forEach(function (ora) {
    const option = document.createElement("option");
    option.value = ora;
    option.textContent = ora;
    selectOra.appendChild(option);
  });
}

function katastasi(aithousa, ora, atoma) {
  if (atoma > aithousa.xoritikotita) {
    return { diathesimi: false, keimeno: "Δεν χωράει τόσα άτομα" };
  }
  if (aithousa.kratimenes.indexOf(ora) !== -1) {
    return { diathesimi: false, keimeno: "Κατειλημμένη" };
  }
  return { diathesimi: true, keimeno: "Διαθέσιμη" };
}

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

function dimiourgiaKartas(aithousa, imerominia, ora, atoma) {
  const st = katastasi(aithousa, ora, atoma);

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
      "&atoma=" + encodeURIComponent(atoma);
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

function anazitisi() {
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

  lista.innerHTML = "";
  let diathesimes = 0;

  AITHOUSES.forEach(function (aithousa) {
    if (katastasi(aithousa, ora, atoma).diathesimi) {
      diathesimes++;
    }
    lista.appendChild(dimiourgiaKartas(aithousa, imerominia, ora, atoma));
  });

  plithos.textContent = "Διαθέσιμες αίθουσες: " + diathesimes + " από " + AITHOUSES.length +
    " (" + imerominia + ", " + ora + ", " + atoma + " άτομα).";
}

if (koumpiAnazitisis) {
  gemismaOron();
  inputImerominia.min = simerinimeromino();
  inputImerominia.value = simerinimeromino();
  koumpiAnazitisis.addEventListener("click", anazitisi);
  anazitisi();
  plithos.setAttribute("role", "status");
}
