/* Cartazeiro Celular
 * Anota os preços que mudaram (lista do dia) e manda para o Cartazeiro do PC
 * pelo QR Code. Tudo fica salvo no próprio celular.
 * Os campos de cada etiqueta são os mesmos do programa de PC.
 *
 * Dois modos, como no PC: cartazes normais e Clube Novo. Cada um tem a sua lista.
 */
"use strict";

// ------------------------------------------------------------------ dados
const A4_EM_PE = "A4 / A3 Vertical (1 por folha)", A4_DEITADO = "A4 / A3 Horizontal (1 por folha)";
const CLUBE_A6 = "Clube Novo A6 (6 por A4)", CLUBE_A5 = "Clube Novo A5 (2 por A4)", CLUBE_A4 = "Clube Novo A4 (1 por folha)";
const FORMATOS = {
  normal: [["A6 Vertical (6 por A4)", "A6", "6 por folha"], ["A5 Vertical (2 por A4)", "A5", "2 por folha"],
    [A4_EM_PE, "A4 em pé", "1 por folha"], [A4_DEITADO, "A4 deitado", "1 por folha"]],
  clube: [[CLUBE_A6, "A6", "6 por folha"], [CLUBE_A5, "A5", "2 por folha"], [CLUBE_A4, "A4", "1 por folha"]],
};
const TIPOS = {
  normal: [["normal", "Normal"], ["depor", "De / Por"], ["rebaixa", "Rebaixa"], ["fardo", "Fardo"]],
  clube: [["depor", "Normal × Clube"], ["clube", "Só o Clube"], ["combo", "Combo"]],
};
const FORMATOS_FARDO = [A4_EM_PE, A4_DEITADO];
const FORMATOS_SEM_EXTRAS = ["A6 Vertical (6 por A4)"];
const EMBALAGENS = ["CAIXA", "FARDO", "PACOTE", "FARDINHO", "DISPLAY", "SACO", "BANDEJA"];
const CABECALHOS = ["LEVE 2 PAGUE 1", "LEVE 3 PAGUE 2", "OFERTA", "SÓ HOJE", "IMPERDÍVEL",
  "PREÇO BAIXO", "QUEIMA DE ESTOQUE", "LANÇAMENTO"];
const curto = (formato) => ([...FORMATOS.normal, ...FORMATOS.clube].find((f) => f[0] === formato) || ["", "A6"])[1];

function ler(chave, padrao) {
  try {
    const v = localStorage.getItem(chave);
    return v ? JSON.parse(v) : padrao;
  } catch (e) { return padrao; }
}
function gravar(chave, valor) {
  try { localStorage.setItem(chave, JSON.stringify(valor)); return true; }
  catch (e) { aviso("Não consegui salvar no celular: " + e.message); return false; }
}

// a lista normal continua na mesma chave das versões antigas (nada se perde ao atualizar)
const CHAVE_LISTA = { normal: "cz_lista", clube: "cz_lista_clube" };
const listas = { normal: ler(CHAVE_LISTA.normal, []), clube: ler(CHAVE_LISTA.clube, []) };
let produtos = ler("cz_produtos", []);
let config = Object.assign({ formato: FORMATOS.normal[0][0], formatoClube: CLUBE_A6, estilo: "tarja", modo: "normal", tema: "" },
  ler("cz_config", {}));
if (config.modo !== "clube") config.modo = "normal";
const clube = () => config.modo === "clube";
const lista = () => listas[config.modo];

const salvarLista = (modo = config.modo) => gravar(CHAVE_LISTA[modo], listas[modo]);
const salvarProdutos = () => { indice = null; return gravar("cz_produtos", produtos); };
const salvarConfig = () => gravar("cz_config", config);

// pede ao Chrome para não apagar os dados quando faltar espaço
try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}

// ------------------------------------------------------------------ utilidades
const $ = (id) => document.getElementById(id);
const soDigitos = (t) => String(t || "").replace(/\D/g, "");
const novoId = () => (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, "") : String(Math.random()).slice(2)).slice(0, 8);
const agora = () => {
  const d = new Date(), z = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`;
};
const maiusculo = (t) => String(t || "").replace(/\s+/g, " ").trim().toUpperCase();
const escapar = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Mesmo jeito do PC: o ÚLTIMO separador é o decimal ("1.548,00" -> "1548,00"). */
function normalizarPreco(bruto) {
  let t = String(bruto || "").replace(/\s|R\$/g, "");
  if (!/\d/.test(t)) return "";
  const corte = Math.max(t.lastIndexOf(","), t.lastIndexOf("."));
  let inteiro = corte === -1 ? t : t.slice(0, corte);
  let cent = corte === -1 ? "00" : t.slice(corte + 1);
  inteiro = inteiro.replace(/\D/g, "").replace(/^0+/, "") || "0";
  cent = (cent.replace(/\D/g, "").slice(0, 2) + "00").slice(0, 2);
  return `${inteiro},${cent}`;
}
const precoNum = (t) => parseFloat(normalizarPreco(t).replace(",", ".")) || 0;
const numPreco = (n) => n.toFixed(2).replace(".", ",");

function eanValido(ean) {
  ean = soDigitos(ean);
  if (ean.length !== 13 && ean.length !== 8) return false;
  const corpo = ean.slice(0, -1).split("").map(Number);
  const pesos = ean.length === 13 ? (i) => (i % 2 ? 3 : 1) : (i) => (i % 2 ? 1 : 3);
  const soma = corpo.reduce((s, d, i) => s + d * pesos(i), 0);
  return (10 - (soma % 10)) % 10 === Number(ean.slice(-1));
}

/**
 * Etiqueta de rebaixa (validade) do sistema da loja: EAN-13 "90" + loja + "00" +
 * número da promoção (ex.: 9038002711823). Só serve no caixa: não tem o produto
 * nem o preço dentro, então não dá para fazer cartaz com ele.
 */
function eEtiquetaRebaixa(codigo) {
  const d = soDigitos(codigo);
  return d.length === 13 && /^90\d\d00/.test(d) && eanValido(d);
}
const AVISO_REBAIXA = "Esse é o código da etiqueta de rebaixa (só serve no caixa). Bipe o código de barras da embalagem do produto.";

/** Código interno impresso como EAN-13 cheio de zeros (0000000001724) vira 1724. */
function limparCodigoLido(codigo) {
  const d = soDigitos(codigo);
  if (d.length === 13 && d.startsWith("00000")) return d.replace(/^0+/, "");
  return d;
}
const icone = (nome) => `<svg class="ic"><use href="#i-${nome}"/></svg>`;
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/** Aviso no alto da tela. Com `acao`, mostra um botão (ex.: Desfazer) e fica mais tempo. */
let timerToast;
function aviso(texto, ms = 2600, acao = null) {
  $("toast-texto").textContent = texto;
  $("toast-acao").classList.toggle("oculto", !acao);
  if (acao) {
    $("toast-acao").textContent = acao.nome;
    $("toast-acao").onclick = () => { $("toast").classList.add("oculto"); acao.fazer(); };
  }
  $("toast").classList.remove("oculto");
  clearTimeout(timerToast);
  timerToast = setTimeout(() => $("toast").classList.add("oculto"), acao ? 7000 : ms);
}

// ------------------------------------------------------------------ cadastro de produtos
// O cadastro pode ter milhares de produtos (relatório do sistema importado no
// PC), então a busca usa índices em vez de olhar um por um.
let indice = null;
const chavePlu = (plu) => soDigitos(plu).replace(/^0+/, "");
function indices() {
  if (!indice) {
    indice = { ean: new Map(), plu: new Map(), desc: new Map() };
    for (const p of produtos) indexar(p);
  }
  return indice;
}
function indexar(p) {
  if (!indice) return;
  if (p.ean && !indice.ean.has(p.ean)) indice.ean.set(p.ean, p);
  const k = chavePlu(p.plu);
  if (k && !indice.plu.has(k)) indice.plu.set(k, p);
  if (p.desc && !indice.desc.has(p.desc)) indice.desc.set(p.desc, p);
}
function porEan(ean) { ean = soDigitos(ean); return ean ? indices().ean.get(ean) || null : null; }
function porPlu(plu) { plu = chavePlu(plu); return plu ? indices().plu.get(plu) || null : null; }
function porDesc(desc) { desc = maiusculo(desc); return indices().desc.get(desc) || null; }

// ------------------------------------------------------------------ cadastro da loja
// O cadastro fica guardado na ponte e é o mesmo no PC e em todos os celulares.
// O celular entra nele na primeira vez que manda a lista pelo QR do PC (a
// ponte devolve a chave da loja). Depois disso sincroniza sozinho: ao abrir o
// app, ao voltar a internet e logo depois de cadastrar ou acertar um produto.
let loja = Object.assign({ ponte: "", chave: "", desde: 0, enviados: {}, quando: "", erro: "" }, ler("cz_loja", {}));
const salvarLoja = () => gravar("cz_loja", loja);
// v13: o celular passou a completar o EAN/PLU que faltava (antes ignorava se a
// data fosse igual, como nos produtos do relatório). Pega o cadastro todo uma vez.
if (loja.chave && loja.revisao !== 13) { loja.desde = 0; loja.revisao = 13; salvarLoja(); }
let sincronizando = false, timerLoja = null, ultimaSinc = 0;

function chaveProduto(p) {
  let ean = soDigitos(p.ean);
  if (eEtiquetaRebaixa(ean)) ean = "";
  if (ean) return "e" + ean;
  const plu = chavePlu(p.plu);
  return plu ? "p" + plu : "";
}
function marcarEnviados(lista_p) {
  for (const p of lista_p) { const k = chaveProduto(p); if (k) loja.enviados[k] = p.atualizado || ""; }
}
function pendentesLoja() {
  const porChave = new Map();
  for (const p of produtos) {
    const k = chaveProduto(p);
    if (!k || !p.desc) continue;
    const outro = porChave.get(k);
    if (!outro || (p.atualizado || "") > (outro.atualizado || "")) porChave.set(k, p);
  }
  const saida = [];
  for (const [k, p] of porChave) {
    if (loja.enviados[k] !== (p.atualizado || "")) {
      saida.push({ ean: eEtiquetaRebaixa(p.ean) ? "" : soDigitos(p.ean), plu: soDigitos(p.plu), desc: p.desc,
        un: p.un || "", atualizado: p.atualizado || "" });
    }
  }
  return saida;
}
function mostrarLoja() {
  let texto, falha = false;
  if (!loja.chave) texto = "Para ter aqui os mesmos produtos do PC, envie uma lista pelo QR uma vez.";
  else if (sincronizando) texto = "Atualizando os produtos da loja…";
  else if (loja.erro) { texto = `Cadastro da loja: ${loja.erro}`; falha = true; }
  else texto = `${plural(produtos.length, "produto", "produtos")}${loja.quando ? ` · atualizado às ${loja.quando}` : ""}`;
  $("estado-loja").classList.toggle("falha", falha);
  $("estado-loja").querySelector("span").textContent = texto;
  $("sincronizar").classList.toggle("oculto", !loja.chave || sincronizando);
}
$("sincronizar").addEventListener("click", () => sincronizarLoja(true));

async function pedirLoja(caminho, opcoes) {
  const r = await fetch(`${loja.ponte}/cadastro/${loja.chave}${caminho}`, opcoes);
  const dados = await r.json().catch(() => ({}));
  if (r.status === 404 || (r.status === 400 && /Endereço/.test(dados.erro || ""))) throw new Error("a ponte ainda não tem o cadastro da loja (atualize o Worker).");
  if (!r.ok) throw new Error(dados.erro || `a ponte respondeu ${r.status}`);
  return dados;
}

async function sincronizarLoja(pediu = false) {
  if (!loja.chave || !loja.ponte || sincronizando) return;
  if (!navigator.onLine) { loja.erro = "sem internet, sincroniza quando voltar."; mostrarLoja(); return; }
  sincronizando = true; mostrarLoja();
  let novos = 0;
  try {
    // 1) pega o que mudou nos outros aparelhos
    for (let vez = 0; vez < 50; vez++) {
      const d = await pedirLoja(`?desde=${loja.desde || 0}`);
      const vindos = (d.produtos || []).filter((p) => !eEtiquetaRebaixa(p.ean));
      if (vindos.length) { novos += mesclarProdutos(vindos); marcarEnviados(vindos); }
      loja.desde = d.ate || loja.desde;
      salvarLoja();
      if (!d.mais) break;
    }
    // 2) manda o que mudou aqui
    const envio = pendentesLoja();
    for (let i = 0; i < envio.length; i += 1000) {
      const parte = envio.slice(i, i + 1000);
      await pedirLoja("", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ produtos: parte }) });
      marcarEnviados(parte);
      salvarLoja();
    }
    loja.quando = agora().slice(11);
    loja.erro = "";
    if (novos && pediu !== "silencio") aviso(novos > 1 ? `Chegaram ${novos} produtos do cadastro da loja` : "Chegou 1 produto do cadastro da loja");
  } catch (e) {
    const semRede = !navigator.onLine || /fetch|network|Failed/i.test(e.message);
    loja.erro = semRede ? "sem internet, sincroniza quando voltar." : e.message;
  } finally {
    sincronizando = false;
    ultimaSinc = Date.now();
    salvarLoja();
    mostrarLoja();
    if (novos && !$("tela-produtos").classList.contains("oculto")) desenharProdutos();
    if (novos) sugerirNomes();
  }
}
/** Mexeu no cadastro: sincroniza daqui a pouco (junta várias mudanças numa vez). */
function agendarLoja() {
  if (!loja.chave) return;
  clearTimeout(timerLoja);
  timerLoja = setTimeout(() => sincronizarLoja("silencio"), 4000);
}
window.addEventListener("online", () => sincronizarLoja("silencio"));
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && Date.now() - ultimaSinc > 2 * 60 * 1000) sincronizarLoja("silencio");
});

function registrarProduto(ean, plu, desc) {
  ean = soDigitos(ean); plu = soDigitos(plu); desc = maiusculo(desc);
  if (!(ean || plu) || !desc) return;
  let p = (ean && porEan(ean)) || (plu && porPlu(plu));
  if (!p) { p = { id: novoId() }; produtos.push(p); }
  if (ean) p.ean = ean;
  if (plu) p.plu = plu;
  p.desc = desc;
  p.atualizado = agora();
  salvarProdutos();
  agendarLoja();
}

/** Junta o cadastro que veio do PC com o do celular (fica o mais recente). */
function mesclarProdutos(vindos) {
  let novos = 0;
  for (const v of vindos || []) {
    if (!v || !v.desc || !(v.ean || v.plu)) continue;
    const meu = (v.ean && porEan(v.ean)) || (v.plu && porPlu(v.plu));
    if (!meu) {
      const novo = { id: v.id || novoId(), ean: soDigitos(v.ean), plu: soDigitos(v.plu), desc: v.desc,
        un: v.un || "", atualizado: v.atualizado || "" };
      produtos.push(novo);
      indexar(novo);
      novos++;
    } else {
      const ean = soDigitos(v.ean), plu = soDigitos(v.plu);
      if ((v.atualizado || "") > (meu.atualizado || "")) {
        Object.assign(meu, { desc: v.desc, atualizado: v.atualizado });
        if (v.un) meu.un = v.un;
        if (ean) meu.ean = ean;
        if (plu) meu.plu = plu;
      } else {
        // mais antigo ou da mesma data (o relatório do sistema vem sem data):
        // o nome daqui fica, mas o código que faltava entra
        if (ean && !meu.ean) meu.ean = ean;
        if (plu && !meu.plu) meu.plu = plu;
        if (v.un && !meu.un) meu.un = v.un;
      }
      indexar(meu);
    }
  }
  salvarProdutos();
  return novos;
}

// ------------------------------------------------------------------ telas
// O botão "voltar" do Android fecha a câmera ou a folha que estiver aberta;
// se não tiver nenhuma, volta para a tela de antes (em vez de fechar o app).
const TELAS = ["tela-lista", "tela-produtos", "tela-form", "tela-enviar"];
let telaAtual = "tela-lista", depoisDeVoltar = null;

function mostrar(tela, empilhar = true) {
  telaAtual = tela;
  TELAS.forEach((t) => $(t).classList.toggle("oculto", t !== tela));
  const comBarra = tela === "tela-lista" || tela === "tela-produtos";
  $("barra").classList.toggle("oculto", !comBarra);
  $("aba-lista").toggleAttribute("aria-current", false); $("aba-produtos").toggleAttribute("aria-current", false);
  if (comBarra) $(tela === "tela-lista" ? "aba-lista" : "aba-produtos").setAttribute("aria-current", "page");
  if (tela === "tela-lista") desenharLista();
  if (tela === "tela-produtos") { desenharProdutos(); mostrarLoja(); }
  desenharEnvio();
  window.scrollTo(0, 0);
  if (empilhar) history.pushState({ tela }, "");
}
/** Volta uma tela (ou fecha a folha/câmera) e só depois faz o que falta. */
function voltar(depois = null) { depoisDeVoltar = depois; history.back(); }

window.addEventListener("popstate", (e) => {
  const depois = depoisDeVoltar;
  depoisDeVoltar = null;
  if (!$("camera").classList.contains("oculto")) desligarCamera();
  else if (!$("fundo").classList.contains("oculto")) $("fundo").classList.add("oculto");
  else mostrar((e.state && e.state.tela) || "tela-lista", false);
  if (depois) depois();
});
document.querySelectorAll("[data-voltar]").forEach((b) => b.addEventListener("click", () => voltar()));

/** Abre a folha que sobe de baixo com o HTML pedido. */
function abrirFolha(titulo, html) {
  $("folha").innerHTML = html;
  $("folha").setAttribute("aria-label", titulo);
  $("fundo").classList.remove("oculto");
  $("folha").focus();
  history.pushState({ tela: telaAtual, folha: true }, "");
}
$("fundo").addEventListener("click", (e) => { if (e.target.id === "fundo") voltar(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("fundo").classList.contains("oculto")) voltar(); });

// ------------------------------------------------------------------ tema e modo
const marca = (modo) => modo === "clube" ? `<img class="marca-app" src="icones/clube.png" alt="">`
  : `<span class="marca-app" aria-hidden="true"><i>OFERTA</i><span>7,58</span></span>`;

function aplicarAparencia() {
  const raiz = document.documentElement;
  const escuro = config.tema ? config.tema === "escuro" : matchMedia("(prefers-color-scheme: dark)").matches;
  raiz.dataset.tema = escuro ? "escuro" : "claro";
  raiz.dataset.modo = config.modo;
  document.querySelector("meta[name=theme-color]").content = escuro ? "#0C1426" : "#FFFFFF";
  $("trocar-tema").innerHTML = icone(escuro ? "sol" : "lua");
  $("trocar-tema").setAttribute("aria-label", escuro ? "Usar tema claro" : "Usar tema escuro");
  $("marca-topo").innerHTML = $("marca-vazio").innerHTML = marca(config.modo);
  $("nome-modo").textContent = clube() ? "Clube Novo" : "Cartazes normais";
}
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", aplicarAparencia);
$("trocar-tema").addEventListener("click", () => {
  config.tema = document.documentElement.dataset.tema === "escuro" ? "claro" : "escuro";
  salvarConfig(); aplicarAparencia();
});

function mudarModo(modo) {
  if (modo === config.modo) return;
  config.modo = modo;
  salvarConfig(); aplicarAparencia(); prepararModo(); desenharLista(); desenharEnvio();
}
$("trocar-modo").addEventListener("click", () => {
  const opcao = (modo, nome, texto) => `<button class="opcao" data-modo-novo="${modo}" aria-pressed="${config.modo === modo}">
    ${marca(modo)}<span class="t">${nome}<small>${texto} · ${listas[modo].length} na lista</small></span>${config.modo === modo ? icone("check") : ""}</button>`;
  abrirFolha("Tipo de cartaz", `<h2>Qual cartaz você vai fazer?</h2>
    ${opcao("normal", "Cartazes normais", "De / Por, rebaixa, fardo")}
    ${opcao("clube", "Clube Novo", "Preço do Clube, combo")}`);
});
$("folha").addEventListener("click", (e) => {
  const b = e.target.closest("[data-modo-novo]");
  if (b) voltar(() => mudarModo(b.dataset.modoNovo));
});

// ------------------------------------------------------------------ lista do dia
/** A linha de detalhe embaixo do nome, no mesmo jeito do PC. */
function detalhe(it) {
  const p = [curto(it.formato)];
  if (it.clube) {
    if (it.kit) p.push(`Combo de ${plural(it.kit.length, "produto", "produtos")}`);
    else if (it.combo) p.push(`Combo ${it.combo} un`, `cada R$ ${it.cada}`);
    else if (it.desconto) p.push(`${it.desconto.replace(".", ",")}% de desconto`);
    else p.push(it.de ? "Normal × Clube" : "Só o Clube");
    if (it.limite) p.push(`limite ${it.limite} por CPF`);
  } else {
    if (it.e_fardo) p.push(`${it.embalagem || "CAIXA"} ${it.qtd_fardo} ${it.un}`);
    if (it.e_rebaixa) p.push(`Rebaixa ${it.val.slice(0, 5)}`);
    if (it.com_validade) p.push(`Validade ${it.val.slice(0, 5)}`);
    if (it.cabecalho) p.push(it.cabecalho);
    if (it.promo_validade && it.promo_ate) p.push(`Promoção até ${it.promo_ate.slice(0, 5)}`);
  }
  if (it.plu) p.push("PLU " + it.plu); else if (it.ean) p.push(it.ean);
  const n = parseInt(it.quantidade) || 1;
  if (n > 1) p.push(`${n} cópias`);
  return p.join(" · ");
}
function precoDaLinha(it) {
  if (it.e_fardo) return `R$ ${escapar(it.preco_unit)}<small>total ${escapar(it.por)}</small>`;
  return `R$ ${escapar(it.por)}${it.de ? (it.combo ? `<small>1 un ${escapar(it.de)}</small>` : `<s>${escapar(it.de)}</s>`) : ""}`;
}

function desenharLista() {
  const l = lista();
  $("vazio").classList.toggle("oculto", l.length > 0);
  $("vazio-texto").textContent = clube() ? "Toque no + para fazer um cartaz do Clube." : "Toque no + e bipe o produto com a câmera.";
  $("cab-lista").classList.toggle("oculto", l.length === 0);
  const copias = l.reduce((s, i) => s + (parseInt(i.quantidade) || 1), 0);
  $("resumo").textContent = `· ${l.length}${copias > l.length ? ` (${copias} cópias)` : ""}`;
  $("lista").innerHTML = l.map((it) => `<button class="item" data-abrir="${escapar(it.id)}">
    <span class="txt"><span class="nome" style="display:block">${escapar(it.desc_cartaz || it.desc)}</span>
    <span class="det" style="display:block">${escapar(detalhe(it))}</span></span>
    <span class="preco">${precoDaLinha(it)}</span></button>`).join("");
}
function desenharEnvio() {
  const c = listas.clube.length, n = listas.normal.length + c;
  $("envio").classList.toggle("oculto", telaAtual !== "tela-lista" || n === 0);
  $("ir-enviar").textContent = c && n > c ? `Enviar ${n - c} + ${c} do Clube` : `Enviar ${n} para o PC`;
}

$("lista").addEventListener("click", (e) => {
  const b = e.target.closest("[data-abrir]");
  if (b) abrirForm(b.dataset.abrir);
});
/** Troca a lista do modo atual e deixa um "Desfazer" à mão. */
function trocarLista(nova, texto) {
  const modo = config.modo, antes = listas[modo];
  listas[modo] = nova; salvarLista(modo); desenharLista(); desenharEnvio();
  aviso(texto, 0, { nome: "Desfazer", fazer: () => {
    // o que foi adicionado depois de apagar continua na lista
    listas[modo] = [...antes, ...listas[modo].filter((i) => !antes.some((a) => a.id === i.id))];
    salvarLista(modo); desenharLista(); desenharEnvio();
  } });
}
$("limpar").addEventListener("click", () => trocarLista([], `Lista limpa (${plural(lista().length, "etiqueta", "etiquetas")})`));
$("novo").addEventListener("click", () => abrirForm(null));
$("aba-lista").addEventListener("click", () => { if (telaAtual !== "tela-lista") voltar(); });
$("aba-produtos").addEventListener("click", () => { if (telaAtual !== "tela-produtos") mostrar("tela-produtos"); });
$("ir-enviar").addEventListener("click", () => { prepararEnvio(); mostrar("tela-enviar"); });

// ------------------------------------------------------------------ formulário
let editandoId = null, tipo = "normal", formato = config.formato, clubePct = false, comboKit = false;
let kitItens = [], tituloSugerido = "";
// o tipo usado por último em cada modo (o celular sempre começou no De / Por)
const ultimoTipo = { normal: "depor", clube: "depor" };

const ehFardo = () => !clube() && tipo === "fardo";
const ehRebaixa = () => !clube() && tipo === "rebaixa";
const ehCombo = () => clube() && tipo === "combo";
const ehKit = () => ehCombo() && comboKit;
const formatoPreferido = () => clube() ? config.formatoClube : config.formato;

function segmentos(id, opcoes, aoTocar) {
  $(id).innerHTML = opcoes.map(([v, t, dica]) => `<button type="button" class="segmento" data-v="${escapar(v)}"${dica ? ` title="${dica}"` : ""}>${t}</button>`).join("");
  $(id).onclick = (e) => { const b = e.target.closest(".segmento"); if (b && !b.disabled) aoTocar(b.dataset.v); };
}
const marcarSegmento = (id, valor) => $(id).querySelectorAll(".segmento").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === valor)));

/** Troca o que muda entre os cartazes normais e o Clube: tipos, tamanhos e a ordem. */
function prepararModo() {
  segmentos("seg-tipo", TIPOS[config.modo], mudarTipo);
  segmentos("seg-formato", FORMATOS[config.modo], mudarFormato);
  $(clube() ? "lugar-tipo-clube" : "lugar-tipo-normal").appendChild($("bloco-tipo"));
  $("lugar-tipo-clube").classList.toggle("oculto", !clube());
  $("lugar-tipo-normal").classList.toggle("oculto", clube());
}
segmentos("seg-combo", [["mesmo", "Mesmo produto"], ["varios", "Produtos diferentes"]], (v) => {
  comboKit = v === "varios";
  if (!comboKit && $("f-desc").value === tituloSugerido) $("f-desc").value = "";
  tituloSugerido = "";
  acertarFormato(); atualizarForm();
});
segmentos("seg-pct", [["rs", "R$"], ["pct", "%"]], (v) => { clubePct = v === "pct"; $("f-por").value = ""; atualizarForm(); });

/** Alguns tipos só existem em certos tamanhos (as mesmas regras do PC). */
function acertarFormato() {
  if (ehFardo() && !FORMATOS_FARDO.includes(formato)) formato = A4_EM_PE;
  else if (clube() && tipo === "clube") formato = CLUBE_A4;
  else if (ehKit() && formato === CLUBE_A6) formato = CLUBE_A5;
}
function mudarTipo(novo) {
  if (novo === tipo) return;
  formato = formatoPreferido();
  tipo = novo;
  if (novo === "normal" || novo === "depor") ultimoTipo[config.modo] = novo;
  acertarFormato(); atualizarForm();
}
function mudarFormato(novo) {
  formato = novo;
  config[clube() ? "formatoClube" : "formato"] = novo; salvarConfig();
  if (ehFardo() && !FORMATOS_FARDO.includes(novo)) tipo = "normal";
  if (clube() && tipo === "clube" && novo !== CLUBE_A4) tipo = "depor";
  atualizarForm();
}

EMBALAGENS.forEach((e) => $("f-embalagem").add(new Option(e, e)));
CABECALHOS.forEach((c) => $("lista-cab").appendChild(new Option(c)));
for (const id of ["f-desc", "f-cab", "f-comp", "f-un", "f-un-fardo", "f-kit"]) {
  $(id).addEventListener("input", (e) => {
    const el = e.target, pos = el.selectionStart, up = el.value.toUpperCase();
    if (up !== el.value) { el.value = up; try { el.setSelectionRange(pos, pos); } catch (x) {} }
  });
}

// − número + (cópias, unidades no combo, quantidade do fardo)
function ligarContador(caixa) {
  const campo = caixa.querySelector("input"), min = +caixa.dataset.min, max = +caixa.dataset.max, nome = caixa.dataset.nome || "unidade";
  const botao = (d) => {
    const b = document.createElement("button");
    b.type = "button"; b.innerHTML = icone(d > 0 ? "mais" : "menos"); b.setAttribute("aria-label", `${d > 0 ? "Mais" : "Menos"} uma ${nome}`);
    b.addEventListener("click", () => {
      campo.value = Math.min(max, Math.max(min, (parseInt(campo.value) || min) + d));
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    return b;
  };
  caixa.prepend(botao(-1)); caixa.append(botao(1));
}
document.querySelectorAll(".contador").forEach(ligarContador);

const paraInput = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const inputParaBr = (v) => { if (!v) return ""; const [a, m, d] = v.split("-"); return `${d}/${m}/${a}`; };
const brParaInput = (v) => { if (!v) return ""; const [d, m, a] = v.split("/"); return `${a}-${m}-${d}`; };

// --- contas do Clube (as mesmas do PC, em centavos para não errar arredondamento) ---
const centavos = (t) => Math.round(precoNum(t) * 100);
const deCentavos = (c) => numPreco(c / 100);
const dividir = (a, b) => Math.floor((2 * a + b) / (2 * b)); // arredonda 0,5 para cima

function contaDesconto(normal, pctTxt) {
  const de = normalizarPreco(normal);
  if (centavos(de) <= 0) return { erro: "Informe o preço normal (o desconto é em cima dele).", campo: "f-de" };
  const bruto = String(pctTxt).replace("%", "").replace(",", ".").trim();
  if (!/^\d+(\.\d{1,4})?$/.test(bruto)) return { erro: "Digite o desconto em % (ex.: 20).", campo: "f-por" };
  const pct = Math.round(parseFloat(bruto) * 10000);
  if (!(pct > 0 && pct < 1000000)) return { erro: "O desconto precisa ficar entre 1% e 99%.", campo: "f-por" };
  const por = dividir(centavos(de) * (1000000 - pct), 1000000), txt = String(pct / 10000);
  return { de, por: deCentavos(por), pct: txt,
    texto: `No Clube fica R$ ${deCentavos(por)} (${txt.replace(".", ",")}% de R$ ${de} = R$ ${deCentavos(centavos(de) - por)} a menos)` };
}
function contaCombo(normal, combo, qtdTxt) {
  const de = normalizarPreco(normal), por = normalizarPreco(combo), qtd = parseInt(qtdTxt) || 0;
  if (centavos(de) <= 0) return { erro: "Informe o preço normal da unidade.", campo: "f-de" };
  if (centavos(por) <= 0) return { erro: "Informe o preço do combo (ex.: 23,97).", campo: "f-por" };
  if (qtd < 2 || qtd > 99) return { erro: "O combo precisa ter de 2 a 99 unidades.", campo: "f-qtd-combo" };
  const cada = dividir(centavos(por), qtd);
  if (cada >= centavos(de)) return { erro: `No combo cada unidade sai por R$ ${deCentavos(cada)}: não fica mais barato que o normal (R$ ${de}).`, campo: "f-por" };
  return { de, por, qtd, cada: deCentavos(cada),
    texto: `Cada unidade sai por R$ ${deCentavos(cada)} · o cliente economiza R$ ${deCentavos(centavos(de) * qtd - centavos(por))} no combo` };
}
function mostrarConta() {
  const cheio = $("f-de").value && $("f-por").value;
  const c = !cheio ? {} : ehCombo() && !comboKit ? contaCombo($("f-de").value, $("f-por").value, $("f-qtd-combo").value)
    : clube() && tipo === "depor" && clubePct ? contaDesconto($("f-de").value, $("f-por").value) : {};
  $("conta").textContent = c.texto || c.erro || "";
  $("conta").className = "dica" + (c.erro ? " alerta" : "");
}

/** Mostra só os campos que valem para o cartaz escolhido. */
function atualizarForm() {
  const ver = (id, sim) => $(id).classList.toggle("oculto", !sim);
  const modoClube = clube(), fardo = ehFardo(), rebaixa = ehRebaixa(), combo = ehCombo(), kit = ehKit();
  const depor = tipo === "depor" || (rebaixa && $("f-rebaixa-depor").checked);
  marcarSegmento("seg-tipo", tipo); marcarSegmento("seg-formato", formato);
  marcarSegmento("seg-combo", comboKit ? "varios" : "mesmo"); marcarSegmento("seg-pct", clubePct ? "pct" : "rs");
  $("seg-formato").querySelectorAll(".segmento").forEach((b) => { b.disabled = kit && b.dataset.v === CLUBE_A6; });
  $("dica-formato").textContent = kit ? "Combo de produtos diferentes não sai em A6: as letras ficam pequenas." : fardo ? "O cartaz de fardo só sai em A4." : "";

  // rebaixa: sem código e sem PLU (no caixa vale a etiqueta de rebaixa)
  ver("seg-combo", combo); ver("bloco-codigos", !rebaixa && !kit); ver("bloco-kit", kit); ver("nota-rebaixa", rebaixa);
  if (rebaixa) { $("f-ean").value = ""; $("f-plu").value = ""; $("aviso-codigo").textContent = ""; }
  $("rot-desc").textContent = kit ? "Título do cartaz" : "Descrição";
  $("f-desc").placeholder = kit ? "Ex.: COMBO DOWNY" : "Ex.: BISC MAIZENA 312G";

  ver("bloco-precos", !fardo); ver("bloco-fardo", fardo);
  ver("campo-de", depor || (combo && !kit)); ver("campo-un", !kit);
  ver("linha-pct", modoClube && tipo === "depor"); ver("linha-combo", combo); ver("campo-qtd-combo", !kit);
  const pct = modoClube && tipo === "depor" && clubePct;
  $("rot-de").textContent = combo ? "1 unidade (R$)" : modoClube ? "Normal (R$)" : "De (R$)";
  $("rot-por").textContent = combo ? "Combo (R$)" : pct ? "Desconto (%)" : modoClube ? "Clube (R$)" : depor ? "Por (R$)" : "Preço (R$)";
  $("f-de").placeholder = combo ? "9,99" : "5,58";
  $("f-por").placeholder = combo ? "23,97" : pct ? "20" : "4,98";
  mostrarConta();

  ver("liga-rebaixa-depor", rebaixa);
  const podeVal = !modoClube && !rebaixa && !fardo, comVal = podeVal && $("f-tem-val").checked;
  $(rebaixa ? "bloco-precos" : "lugar-val").appendChild($("bloco-validade"));
  ver("bloco-validade", rebaixa || comVal); ver("lugar-val", comVal);

  const extras = !modoClube && !FORMATOS_SEM_EXTRAS.includes(formato), podePromo = !modoClube && !rebaixa && !comVal;
  ver("grupo-val", podeVal); ver("grupo-cab", extras); ver("grupo-comp", extras); ver("grupo-promo", podePromo);
  ver("mais", podeVal || extras || podePromo);
  ver("linha-cab", $("f-tem-cab").checked); ver("linha-comp", $("f-tem-comp").checked);
  const ligaPromo = podePromo && $("f-tem-promo").checked;
  ver("linha-promo", ligaPromo);
  if (ligaPromo && !$("f-promo-de").value && !$("f-promo-ate").value) {
    $("f-promo-de").value = paraInput(new Date()); $("f-promo-ate").value = paraInput(new Date(Date.now() + 2 * 864e5));
  }
  const grupos = [[podeVal, comVal, "validade"], [extras, $("f-tem-cab").checked, "cabeçalho"], [extras, $("f-tem-comp").checked, "complemento"], [podePromo, ligaPromo, "promoção"]].filter((g) => g[0]);
  const ligados = grupos.filter((g) => g[1]);
  const nomes = (ligados.length ? ligados : grupos).map((g) => g[2]).join(", ");
  $("resumo-mais").textContent = (ligados.length ? "Ligado: " + nomes : nomes.charAt(0).toUpperCase() + nomes.slice(1));

  ver("campo-total", $("f-total-manual").checked); ver("total-fardo", !$("f-total-manual").checked);
  const unit = centavos($("f-unit").value), qtd = parseInt($("f-qtd-fardo").value) || 1;
  $("total-fardo").textContent = unit > 0 ? `Preço total: R$ ${deCentavos(unit * qtd)} (${qtd} × R$ ${deCentavos(unit)})` : "O preço total é calculado sozinho.";
  desenharPalavras(); sugerirNomes();
}
["f-tem-promo", "f-tem-val", "f-rebaixa-depor"].forEach((id) => $(id).addEventListener("change", atualizarForm));
["f-tem-cab", "f-tem-comp", "f-total-manual"].forEach((id) => $(id).addEventListener("change", (e) => {
  atualizarForm();
  if (e.target.checked) $({ "f-tem-cab": "f-cab", "f-tem-comp": "f-comp", "f-total-manual": "f-total" }[id]).focus();
}));
["f-unit", "f-qtd-fardo"].forEach((id) => $(id).addEventListener("input", atualizarForm));
["f-de", "f-por", "f-qtd-combo"].forEach((id) => $(id).addEventListener("input", mostrarConta));
$("f-estilo").addEventListener("change", () => { config.estilo = $("f-estilo").value; salvarConfig(); });
function abrirMais(sim) { $("corpo-mais").classList.toggle("oculto", !sim); $("abrir-mais").setAttribute("aria-expanded", String(sim)); }
$("abrir-mais").addEventListener("click", () => abrirMais($("corpo-mais").classList.contains("oculto")));
// campo com erro volta ao normal assim que a pessoa mexe nele
$("form").addEventListener("input", (e) => { if (e.target.classList.contains("erro")) { e.target.classList.remove("erro"); $("msg-form").textContent = ""; } });

// --- sugestões de nome: poucas, e só as que batem com o que já foi digitado ---
function sugerirNomes() {
  const t = maiusculo($("f-desc").value), achados = [];
  if (t.length >= 2 && document.activeElement === $("f-desc") && !ehRebaixa() && !ehKit()) {
    for (const p of produtos) {
      if (p.desc && p.desc.includes(t) && p.desc !== t && !achados.includes(p.desc)) {
        achados.push(p.desc);
        if (achados.length >= 5) break;
      }
    }
  }
  $("sugestoes").innerHTML = achados.map((d) => `<button type="button" data-nome="${escapar(d)}">${escapar(d)}</button>`).join("");
  $("sugestoes").classList.toggle("oculto", !achados.length);
}
$("f-desc").addEventListener("input", sugerirNomes);
$("f-desc").addEventListener("blur", () => setTimeout(sugerirNomes, 200)); // dá tempo do toque na sugestão
function codigosPeloNome() {
  if (ehRebaixa() || ehKit()) return;
  const p = porDesc($("f-desc").value);
  if (p) { if (p.ean && !$("f-ean").value) $("f-ean").value = p.ean; if (p.plu && !$("f-plu").value) $("f-plu").value = p.plu; }
}
$("f-desc").addEventListener("change", codigosPeloNome);
$("sugestoes").addEventListener("click", (e) => {
  const b = e.target.closest("[data-nome]");
  if (!b) return;
  $("f-desc").value = b.dataset.nome; $("f-desc").blur();
  codigosPeloNome(); desenharPalavras(); focarPreco();
});

// --- palavras da descrição: tocou, a palavra sai do cartaz (sabor, tamanho...) ---
// O cadastro continua com o nome completo; só o cartaz sai com o nome curto.
// O cartaz do Clube não tem isso (igual ao PC).
let palavrasFora = new Set();
const palavrasDe = (t) => { const m = maiusculo(t); return m ? m.split(" ") : []; };
function textoCartaz() {
  const palavras = palavrasDe($("f-desc").value);
  if (clube() || palavras.length < 2 || !palavras.some((p) => palavrasFora.has(p))) return "";
  return palavras.filter((p) => !palavrasFora.has(p)).join(" ");
}
function desenharPalavras() {
  const palavras = palavrasDe($("f-desc").value);
  palavrasFora = new Set([...palavrasFora].filter((p) => palavras.includes(p)));
  $("bloco-palavras").classList.toggle("oculto", clube() || palavras.length < 2);
  $("palavras").innerHTML = palavras.map((p) =>
    `<button type="button" class="palavra" data-palavra="${escapar(p)}" aria-pressed="${palavrasFora.has(p)}">${escapar(p)}</button>`).join("");
  const cartaz = textoCartaz();
  $("previa-palavras").textContent = cartaz ? `Vai sair no cartaz: ${cartaz}` : "Toque numa palavra para tirar do cartaz.";
}
$("palavras").addEventListener("click", (e) => {
  const b = e.target.closest(".palavra");
  if (!b) return;
  const p = b.dataset.palavra;
  if (palavrasFora.has(p)) palavrasFora.delete(p); else palavrasFora.add(p);
  desenharPalavras();
});
$("f-desc").addEventListener("input", desenharPalavras);

// --- combo de produtos diferentes ---
const UNIDADES = ["C/", "COM", "CX", "FD", "G", "GR", "KG", "L", "LT", "ML", "PCT", "UN", "UND"];
/** Título sugerido, igual ao PC: "COMBO " + a palavra (marca) que aparece em todos. */
function tituloDoKit(itens) {
  const nomes = itens.map((i) => palavrasDe(i.nome)).filter((n) => n.length);
  if (!nomes.length) return "COMBO";
  const comum = nomes[0].slice(1).find((p) => p.length >= 3 && !/\d/.test(p) && !UNIDADES.includes(p) && nomes.slice(1).every((n) => n.includes(p)));
  if (comum) return "COMBO " + comum;
  return nomes.every((n) => n[0] === nomes[0][0]) ? "COMBO " + nomes[0][0] : "COMBO";
}
function sugerirTitulo() {
  const novo = kitItens.length ? tituloDoKit(kitItens) : "";
  if (!$("f-desc").value || $("f-desc").value === tituloSugerido) $("f-desc").value = novo; // não passa por cima do que a pessoa escreveu
  tituloSugerido = novo;
}
function desenharKit() {
  $("kit").innerHTML = kitItens.map((k, n) => `<div class="kit-item" data-n="${n}">
    <input class="nome" value="${escapar(k.nome)}" aria-label="Nome no cartaz" autocapitalize="characters">
    <button type="button" class="btn-icone" data-tirar aria-label="Tirar ${escapar(k.nome)} do combo">${icone("fechar")}</button>
    <small>${escapar(k.plu ? "PLU " + k.plu : k.ean || "sem código")}</small>
    <div class="contador" data-min="1" data-max="99"><input class="qtd" inputmode="numeric" value="${escapar(k.qtd)}" aria-label="Quantidade"></div></div>`).join("");
  $("kit").querySelectorAll(".contador").forEach(ligarContador);
}
$("kit").addEventListener("input", (e) => {
  const k = kitItens[e.target.closest(".kit-item").dataset.n];
  if (e.target.classList.contains("qtd")) k.qtd = String(Math.max(1, parseInt(e.target.value) || 1));
  else { k.nome = maiusculo(e.target.value); sugerirTitulo(); }
});
$("kit").addEventListener("click", (e) => {
  if (!e.target.closest("[data-tirar]")) return;
  kitItens.splice(e.target.closest(".kit-item").dataset.n, 1);
  desenharKit(); sugerirTitulo();
});
function porNoKit(texto) {
  const t = maiusculo(texto), erro = $("erro-kit");
  erro.textContent = "";
  if (!t) return;
  let novo = { qtd: "1", nome: t, plu: "", ean: "" };
  if (/^\d+$/.test(t)) {
    const p = porEan(t) || porPlu(t);
    if (!p && eEtiquetaRebaixa(t)) { erro.textContent = AVISO_REBAIXA; return; }
    if (!p) { erro.textContent = `O código ${t} não está no cadastro. Digite o nome do produto.`; $("f-kit").value = ""; $("f-kit").focus(); return; }
    novo = { qtd: "1", nome: maiusculo(p.desc), plu: soDigitos(p.plu), ean: soDigitos(p.ean) };
  }
  kitItens.push(novo);
  $("f-kit").value = "";
  desenharKit(); sugerirTitulo();
}
$("por-kit").addEventListener("click", () => porNoKit($("f-kit").value));
$("f-kit").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); porNoKit(e.target.value); } });
$("ler-kit").addEventListener("click", () => abrirCamera("barras", (codigo) => porNoKit(limparCodigoLido(codigo))));

// --- abrir, preencher e limpar ---
function limparForm() {
  for (const id of ["f-ean", "f-plu", "f-desc", "f-cab", "f-comp", "f-de", "f-por", "f-unit", "f-total", "f-val", "f-limite", "f-kit", "f-promo-de", "f-promo-ate"]) $(id).value = "";
  $("f-un").value = "1 UN"; $("f-un-fardo").value = "UN"; $("f-qtd-fardo").value = "12"; $("f-qtd").value = "1";
  $("f-qtd-combo").value = "3"; $("f-embalagem").value = "CAIXA"; $("f-estoque").checked = true;
  for (const id of ["f-tem-cab", "f-tem-comp", "f-total-manual", "f-tem-val", "f-tem-promo", "f-rebaixa-depor"]) $(id).checked = false;
  $("f-estilo").value = config.estilo || "tarja";
  document.querySelectorAll(".entrada.erro").forEach((el) => el.classList.remove("erro"));
  $("aviso-codigo").textContent = ""; $("msg-form").textContent = ""; $("erro-kit").textContent = "";
  palavrasFora = new Set(); kitItens = []; tituloSugerido = "";
  desenharKit(); abrirMais(false);
}

function preencherForm(it) {
  formato = it.formato;
  $("f-ean").value = it.ean || ""; $("f-plu").value = it.plu || ""; $("f-desc").value = it.desc || "";
  $("f-de").value = it.de || ""; $("f-por").value = it.por || ""; $("f-un").value = it.un || "1 UN"; $("f-qtd").value = it.quantidade || 1;
  if (it.clube) {
    tipo = it.kit || it.combo ? "combo" : it.de ? "depor" : "clube";
    comboKit = !!it.kit; kitItens = (it.kit || []).map((k) => ({ ...k }));
    if (comboKit) { tituloSugerido = tituloDoKit(kitItens); desenharKit(); }
    clubePct = !!it.desconto;
    if (clubePct) $("f-por").value = it.desconto.replace(".", ",");
    $("f-qtd-combo").value = it.combo || 3; $("f-limite").value = it.limite || "";
    return;
  }
  tipo = it.e_fardo ? "fardo" : it.e_rebaixa ? "rebaixa" : it.de ? "depor" : "normal";
  $("f-rebaixa-depor").checked = !!(it.e_rebaixa && it.de);
  if (it.desc_cartaz) {
    const ficam = palavrasDe(it.desc_cartaz);
    palavrasFora = new Set(palavrasDe(it.desc).filter((p) => !ficam.includes(p)));
  }
  if (it.e_fardo) {
    const emb = it.embalagem || "CAIXA";
    if (!EMBALAGENS.includes(emb)) $("f-embalagem").add(new Option(emb, emb));
    $("f-embalagem").value = emb; $("f-qtd-fardo").value = it.qtd_fardo || 12; $("f-un-fardo").value = it.un || "UN"; $("f-unit").value = it.preco_unit || "";
    if (deCentavos(centavos(it.preco_unit) * (parseInt(it.qtd_fardo) || 1)) !== it.por) { $("f-total-manual").checked = true; $("f-total").value = it.por; }
  }
  $("f-val").value = brParaInput(it.val); $("f-tem-val").checked = !!it.com_validade && !it.e_rebaixa;
  $("f-tem-cab").checked = !!it.cabecalho; $("f-cab").value = it.cabecalho || ""; $("f-estilo").value = it.estilo_cabecalho || "tarja";
  $("f-tem-comp").checked = !!it.complemento; $("f-comp").value = it.complemento || "";
  $("f-tem-promo").checked = !!it.promo_validade; $("f-promo-de").value = brParaInput(it.promo_de); $("f-promo-ate").value = brParaInput(it.promo_ate);
  $("f-estoque").checked = it.promo_estoque !== false;
  abrirMais(!!(it.com_validade || it.cabecalho || it.complemento || it.promo_validade));
}

/** id: edita essa etiqueta; produto: etiqueta nova já com o produto. */
function abrirForm(id, produto = null) {
  limparForm();
  const it = id ? lista().find((i) => i.id === id) : null;
  editandoId = it ? id : null;
  tipo = ultimoTipo[config.modo]; formato = formatoPreferido(); clubePct = false; comboKit = false;
  if (it) preencherForm(it);
  if (produto) { $("f-ean").value = produto.ean || ""; $("f-plu").value = produto.plu || ""; $("f-desc").value = produto.desc; unidadeDoProduto(produto); }
  $("titulo-form").textContent = it ? "Editar etiqueta" : clube() ? "Nova etiqueta do Clube" : "Nova etiqueta";
  $("salvar").textContent = it ? "Salvar" : "Adicionar à lista";
  $("apagar-item").classList.toggle("oculto", !it);
  atualizarForm();
  mostrar("tela-form");
  if (produto) focarPreco();
}
$("apagar-item").addEventListener("click", () => {
  const it = lista().find((i) => i.id === editandoId);
  voltar(() => { if (it) trocarLista(lista().filter((i) => i !== it), `${it.desc_cartaz || it.desc} saiu da lista`); });
});

/** Produto vendido no quilo já vem com "1 KG" (e volta para "1 UN" se for unidade). */
function unidadeDoProduto(p) {
  const un = (p.un || "").toUpperCase();
  if ((un === "KG" || un === "UN") && ["", "1 UN", "1 KG"].includes(maiusculo($("f-un").value))) $("f-un").value = "1 " + un;
}
function buscarCodigo(qual) {
  const dizer = (texto, classe = "") => { $("aviso-codigo").textContent = texto; $("aviso-codigo").className = "dica " + classe; };
  const valor = soDigitos($(qual === "ean" ? "f-ean" : "f-plu").value);
  if (!valor) { dizer(""); return null; }
  if (qual === "ean" && eEtiquetaRebaixa(valor) && !porEan(valor)) {
    $("f-ean").value = "";
    dizer(AVISO_REBAIXA, "alerta");
    return null;
  }
  const p = qual === "ean" ? porEan(valor) : porPlu(valor);
  if (p) {
    if (p.ean && !$("f-ean").value) $("f-ean").value = p.ean;
    if (p.plu && !$("f-plu").value) $("f-plu").value = p.plu;
    $("f-desc").value = p.desc;
    desenharPalavras(); unidadeDoProduto(p);
    dizer("✓ Produto do cadastro", "ok");
  } else if (qual === "ean" && (valor.length === 13 || valor.length === 8) && !eanValido(valor)) {
    dizer("Esse código parece ter um número errado. Confira.", "alerta");
  } else dizer(qual === "ean" ? "Produto novo: escreva a descrição." : "");
  return p;
}
$("f-ean").addEventListener("change", () => buscarCodigo("ean"));
$("f-plu").addEventListener("change", () => buscarCodigo("plu"));

function focarPreco() {
  const alvo = ehFardo() ? "f-unit" : $("campo-de").classList.contains("oculto") ? "f-por" : "f-de";
  setTimeout(() => $(alvo).focus(), 50);
}
$("ler-ean").addEventListener("click", () => {
  abrirCamera("barras", (codigo) => {
    // bipou outro produto: os códigos e o nome do anterior não podem sobrar
    $("f-plu").value = ""; $("f-desc").value = ""; palavrasFora = new Set();
    $("f-ean").value = limparCodigoLido(codigo);
    const p = buscarCodigo("ean");
    desenharPalavras();
    if (p) focarPreco(); else setTimeout(() => $("f-desc").focus(), 50);
  });
});

// --- ler e salvar ---
function erro(id, texto) {
  $("msg-form").textContent = texto;
  if (id) { $(id).classList.add("erro"); $(id).focus(); $(id).scrollIntoView({ block: "center" }); }
  return null;
}
const copiasDoForm = () => Math.min(999, Math.max(1, parseInt($("f-qtd").value) || 1));

function lerForm() {
  document.querySelectorAll(".entrada.erro").forEach((el) => el.classList.remove("erro"));
  $("msg-form").textContent = "";
  if (ehKit()) return lerKit();
  const desc = maiusculo($("f-desc").value);
  if (!desc) return erro("f-desc", "Escreva a descrição do produto.");
  if (!ehRebaixa() && eEtiquetaRebaixa($("f-ean").value) && !porEan($("f-ean").value)) {
    $("f-ean").value = "";
    return erro("f-ean", "Esse é o código da etiqueta de rebaixa (só serve no caixa). Bipe o código da embalagem.");
  }
  return clube() ? lerClube(desc) : lerNormal(desc);
}

/** Os campos que toda etiqueta do Clube tem, iguais aos que o PC grava. */
const baseClube = (desc) => ({ desc, desc_cartaz: "", clube: true, formato, ean: soDigitos($("f-ean").value), plu: soDigitos($("f-plu").value),
  val: "", e_rebaixa: false, com_validade: false, e_fardo: false, promo_validade: false, papel: "oferta", quantidade: copiasDoForm(), sel: true });
function lerLimite() {
  const t = soDigitos($("f-limite").value);
  if (t && +t < 1) { erro("f-limite", "O limite por CPF vai de 1 a 99 (ou deixe vazio)."); return null; }
  return t ? String(+t) : "";
}
function lerKit() {
  const kit = kitItens.filter((k) => k.nome).map((k) => ({ ...k }));
  if (kit.length < 2) return erro("f-kit", "Coloque pelo menos 2 produtos no combo.");
  const desc = maiusculo($("f-desc").value);
  if (!desc) return erro("f-desc", "Escreva o título do cartaz.");
  const por = normalizarPreco($("f-por").value);
  if (centavos(por) <= 0) return erro("f-por", "Informe o preço do combo (ex.: 20,00).");
  const limite = lerLimite();
  if (limite === null) return null;
  return Object.assign(baseClube(desc), { kit, limite, ean: "", plu: "", de: "", por, un: "" });
}
function lerClube(desc) {
  const item = Object.assign(baseClube(desc), { un: maiusculo($("f-un").value) || "1 UN" });
  if (tipo === "combo") {
    const c = contaCombo($("f-de").value, $("f-por").value, $("f-qtd-combo").value);
    if (c.erro) return erro(c.campo, c.erro);
    const limite = lerLimite();
    if (limite === null) return null;
    return Object.assign(item, { combo: c.qtd, cada: c.cada, limite, de: c.de, por: c.por });
  }
  if (tipo === "depor" && clubePct) {
    const c = contaDesconto($("f-de").value, $("f-por").value);
    if (c.erro) return erro(c.campo, c.erro);
    return Object.assign(item, { desconto: c.pct, de: c.de, por: c.por });
  }
  let de = "";
  if (tipo === "depor") {
    de = normalizarPreco($("f-de").value);
    if (centavos(de) <= 0) return erro("f-de", "Informe o preço normal (o cartaz mostra o normal e o do Clube).");
  }
  const por = normalizarPreco($("f-por").value);
  if (centavos(por) <= 0) return erro("f-por", "Informe o preço do Clube (ex.: 67,80).");
  if (de && centavos(de) <= centavos(por)) return erro("f-por", "O preço do Clube precisa ser menor que o normal.");
  return Object.assign(item, { de, por });
}

function lerNormal(desc) {
  if (palavrasDe(desc).every((p) => palavrasFora.has(p))) return erro("f-desc", "Deixe pelo menos uma palavra no cartaz.");
  const fardo = ehFardo(), rebaixa = ehRebaixa(), extras = !FORMATOS_SEM_EXTRAS.includes(formato);
  const comValidade = !rebaixa && !fardo && $("f-tem-val").checked;
  const ligaPromo = !rebaixa && !comValidade && $("f-tem-promo").checked;
  if (ligaPromo && !$("f-promo-de").value && !$("f-promo-ate").value) { abrirMais(true); return erro("f-promo-ate", "Escolha a data da promoção (ou desligue essa opção)."); }
  const item = {
    desc, desc_cartaz: textoCartaz(), ean: rebaixa ? "" : soDigitos($("f-ean").value), plu: rebaixa ? "" : soDigitos($("f-plu").value), formato,
    cabecalho: extras && $("f-tem-cab").checked ? maiusculo($("f-cab").value) : "",
    complemento: extras && $("f-tem-comp").checked ? maiusculo($("f-comp").value) : "",
    estilo_cabecalho: $("f-estilo").value || "tarja", quantidade: copiasDoForm(), sel: true,
    promo_validade: ligaPromo,
    promo_de: ligaPromo ? inputParaBr($("f-promo-de").value) : "",
    promo_ate: ligaPromo ? inputParaBr($("f-promo-ate").value) : "",
    promo_estoque: $("f-estoque").checked,
  };
  if (fardo) {
    const unit = normalizarPreco($("f-unit").value);
    if (centavos(unit) <= 0) return erro("f-unit", "Informe o preço da unidade (ex.: 3,49).");
    const qtd = Math.max(1, parseInt($("f-qtd-fardo").value) || 1);
    let total = deCentavos(centavos(unit) * qtd);
    if ($("f-total-manual").checked) {
      total = normalizarPreco($("f-total").value);
      if (centavos(total) <= 0) return erro("f-total", "Informe o preço total.");
    }
    return Object.assign(item, { de: "", por: total, preco_unit: unit, un: maiusculo($("f-un-fardo").value) || "UN",
      val: "", e_rebaixa: false, com_validade: false, e_fardo: true, qtd_fardo: qtd, embalagem: $("f-embalagem").value });
  }
  let de = "";
  const querDe = tipo === "depor" || (rebaixa && $("f-rebaixa-depor").checked);
  if (querDe) {
    de = normalizarPreco($("f-de").value);
    if (centavos(de) <= 0) return erro("f-de", rebaixa ? "Informe o preço antigo (ou desligue essa opção)." : "Informe o preço DE (ou escolha o tipo Normal).");
  }
  const por = normalizarPreco($("f-por").value);
  if (centavos(por) <= 0) return erro("f-por", "Informe um preço válido (ex.: 4,98).");
  if (querDe && centavos(de) <= centavos(por)) return erro("f-de", "O preço DE precisa ser maior que o POR.");
  if ((rebaixa || comValidade) && !$("f-val").value) { if (comValidade) abrirMais(true); return erro("f-val", "Escolha a data de validade."); }
  return Object.assign(item, { de, por, un: maiusculo($("f-un").value),
    val: rebaixa || comValidade ? inputParaBr($("f-val").value) : "", e_rebaixa: rebaixa, com_validade: comValidade, e_fardo: false });
}

$("salvar").addEventListener("click", () => {
  const item = lerForm();
  if (!item) return;
  if (item.kit) item.kit.forEach((k) => { if (!porEan(k.ean) && !porPlu(k.plu)) registrarProduto(k.ean, k.plu, k.nome); });
  else registrarProduto(item.ean, item.plu, item.desc);
  const l = lista(), i = editandoId ? l.findIndex((x) => x.id === editandoId) : -1;
  item.id = editandoId || novoId();
  if (i >= 0) l[i] = item; else l.push(item);
  salvarLista();
  if (editandoId) { voltar(() => aviso("✓ Etiqueta salva")); return; }
  aviso(`✓ Entrou na lista (${l.length})`);
  // continua no formulário para o próximo produto, já pronto para bipar
  if (document.activeElement) document.activeElement.blur();
  limparForm(); atualizarForm();
  window.scrollTo(0, 0);
});

// ------------------------------------------------------------------ produtos
function desenharProdutos() {
  const filtro = maiusculo($("busca").value), MAXIMO = 100; // com milhares de produtos, mostra só os primeiros; a busca acha o resto
  const achados = produtos
    .filter((p) => !filtro || `${p.ean || ""} ${p.plu || ""} ${p.desc || ""}`.toUpperCase().includes(filtro))
    .sort((a, b) => (a.desc || "").localeCompare(b.desc || ""));
  $("produtos").innerHTML = achados.slice(0, MAXIMO).map((p) => `<button class="item" data-produto="${escapar(p.id)}">
    <span class="txt"><span class="nome" style="display:block">${escapar(p.desc)}</span>
    <span class="det" style="display:block">${escapar([p.plu ? "PLU " + p.plu : "", p.ean].filter(Boolean).join(" · "))}</span></span></button>`).join("");
  $("produtos-nota").textContent = !produtos.length ? "Todo produto que você põe na lista fica guardado aqui."
    : !achados.length ? "Nenhum produto com esse nome ou código."
    : achados.length > MAXIMO ? `Mostrando ${MAXIMO} de ${achados.length}. Use a busca para achar o resto.` : "";
}
$("busca").addEventListener("input", desenharProdutos);
$("produtos").addEventListener("click", (e) => {
  const b = e.target.closest("[data-produto]"), p = b && produtos.find((q) => q.id === b.dataset.produto);
  if (!p) return;
  abrirFolha("Produto", `<h2>${escapar(p.desc)}</h2>
    <p class="det">${escapar([p.plu ? "PLU " + p.plu : "", p.ean].filter(Boolean).join(" · "))}</p>
    <button class="btn primario" id="p-etiqueta">Fazer etiqueta</button>
    <div class="campo"><label for="p-nome">Nome no cadastro</label><input class="entrada" id="p-nome" value="${escapar(p.desc)}" autocapitalize="characters" autocomplete="off"></div>
    <button class="btn" id="p-salvar">Salvar nome</button>
    <button class="btn perigo" id="p-apagar">Apagar deste celular</button>`);
  $("p-etiqueta").onclick = () => voltar(() => abrirForm(null, p));
  $("p-salvar").onclick = () => {
    const novo = maiusculo($("p-nome").value);
    if (!novo) { $("p-nome").focus(); return; }
    if (novo !== p.desc) { p.desc = novo; p.atualizado = agora(); salvarProdutos(); agendarLoja(); }
    voltar(() => { desenharProdutos(); aviso("✓ Nome salvo"); });
  };
  $("p-apagar").onclick = () => voltar(() => {
    produtos = produtos.filter((q) => q !== p); salvarProdutos(); desenharProdutos();
    aviso(`${p.desc} foi apagado`, 0, { nome: "Desfazer", fazer: () => { produtos.push(p); salvarProdutos(); desenharProdutos(); } });
  });
});

// ------------------------------------------------------------------ envio para o PC
function prepararEnvio() {
  $("resultado-envio").innerHTML = "";
  const n = listas.normal.length, c = listas.clube.length;
  const linha = (nome, q) => q ? `<div><span>${nome}</span><b>${q}</b></div>` : "";
  $("vao").innerHTML = linha("Cartazes normais", n) + linha("Clube Novo", c);
  $("vao").classList.toggle("oculto", !n && !c);
}

/**
 * O QR do PC tem o formato: CARTAZEIRO1|https://endereco-da-ponte|codigo-da-sessao
 * Quando o endereço termina com "/", o PC está avisando que sabe receber
 * etiquetas do Clube Novo. (Os PCs antigos mandam sem a barra e transformariam
 * o cartaz do Clube num A6 comum; os celulares antigos ignoram a barra.)
 */
function lerQrDoPc(texto) {
  const partes = String(texto).trim().split("|");
  if (partes.length !== 3 || partes[0] !== "CARTAZEIRO1") return null;
  const [, ponte, sessao] = partes;
  if (!/^https?:\/\//.test(ponte) || !/^[A-Za-z0-9_-]{16,64}$/.test(sessao)) return null;
  return { ponte: ponte.replace(/\/+$/, ""), sessao, aceitaClube: ponte.endsWith("/") };
}

async function enviar(destino) {
  const caixa = $("resultado-envio");
  const mostrarResultado = (classe, titulo, linhas = [], extra = "") => {
    caixa.innerHTML = `<div class="resultado ${classe}"><b>${escapar(titulo)}</b>${linhas.map((l) => `<p>${escapar(l)}</p>`).join("")}${extra}</div>`;
    caixa.scrollIntoView({ block: "nearest" });
  };
  const vai = { normal: [...listas.normal], clube: destino.aceitaClube ? [...listas.clube] : [] };
  const ficaram = listas.clube.length - vai.clube.length;
  const avisoClube = ficaram ? [`${ficaram === 1 ? "A etiqueta do Clube Novo ficou" : `As ${ficaram} etiquetas do Clube Novo ficaram`} no celular: o Cartazeiro desse PC ainda não recebe o Clube. Atualize o programa do PC.`] : [];
  $("ler-qr").disabled = true;
  mostrarResultado("", "Enviando…");
  try {
    const r = await fetch(`${destino.ponte}/sessao/${destino.sessao}/celular`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // só vão os produtos cadastrados ou acertados no celular (os que vieram
      // do PC já estão lá; mandar o cadastro inteiro de volta seria pesado)
      body: JSON.stringify({ itens: [...vai.normal, ...vai.clube], produtos: produtos.filter((p) => p.atualizado), enviado: agora(), versao: 1 }),
    });
    const dados = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(dados.erro || `a ponte respondeu ${r.status}`);
    const novos = mesclarProdutos(dados.produtos_pc);
    marcarEnviados(dados.produtos_pc || []);
    const chaveBoa = dados.loja && /^[A-Za-z0-9_-]{24,64}$/.test(dados.loja), entrouNaLoja = chaveBoa && dados.loja !== loja.chave;
    if (chaveBoa) {
      if (entrouNaLoja) loja = { ponte: destino.ponte, chave: dados.loja, desde: 0, enviados: {}, quando: "", erro: "", revisao: 13 };
      else loja.ponte = destino.ponte;
      salvarLoja();
      sincronizarLoja();
    }
    const n = vai.normal.length + vai.clube.length;
    const linhas = [...avisoClube];
    if (novos) linhas.push(`${novos === 1 ? "Veio 1 produto novo" : `Vieram ${novos} produtos novos`} do cadastro do PC.`);
    if (entrouNaLoja) linhas.push("Este celular agora usa o cadastro da loja: os produtos ficam iguais no PC e nos outros celulares.");
    mostrarResultado(n || !ficaram ? "ok" : "falha", n ? `✓ ${plural(n, "etiqueta enviada", "etiquetas enviadas")} para o PC` : ficaram ? "Nenhuma etiqueta foi enviada" : "✓ Produtos trocados com o PC",
      linhas, n ? `<button class="btn" id="limpar-depois">Limpar as etiquetas enviadas</button>` : "");
    if (n) $("limpar-depois").addEventListener("click", () => {
      for (const modo of ["normal", "clube"]) {
        const ids = new Set(vai[modo].map((i) => i.id));
        listas[modo] = listas[modo].filter((i) => !ids.has(i.id)); salvarLista(modo);
      }
      voltar(() => aviso("Etiquetas enviadas saíram da lista"));
    });
  } catch (e) {
    const semRede = !navigator.onLine || /fetch|network|Failed/i.test(e.message);
    mostrarResultado("falha", "Não deu para enviar", [semRede ? "Confira a internet do celular." : e.message, "A lista continua salva aqui. Tente de novo."]);
  } finally { $("ler-qr").disabled = false; }
}

$("ler-qr").addEventListener("click", () => {
  abrirCamera("qr", (texto) => {
    const destino = lerQrDoPc(texto);
    if (!destino) { aviso("Esse QR não é do Cartazeiro do PC."); return; }
    enviar(destino);
  });
});

// ------------------------------------------------------------------ câmera
let fluxo = null, rodando = false, aoLer = null, abrindo = false;

async function abrirCamera(modo, callback) {
  // enquanto uma abertura não termina, outro toque no botão não faz nada
  if (abrindo || rodando) return;
  abrindo = true;
  try { await ligarCamera(modo, callback); } finally { abrindo = false; }
}
async function ligarCamera(modo, callback) {
  const telaDoPedido = telaAtual;
  if (!("BarcodeDetector" in window)) {
    aviso("Este navegador não lê códigos pela câmera. Use o Google Chrome atualizado.", 4500);
    return;
  }
  let formatos = modo === "qr" ? ["qr_code"] : ["ean_13", "ean_8", "code_128", "code_39", "upc_a", "upc_e", "itf"];
  try {
    const suportados = await BarcodeDetector.getSupportedFormats();
    formatos = formatos.filter((f) => suportados.includes(f));
  } catch (e) {}
  const detector = new BarcodeDetector({ formats: formatos });

  const cam = $("camera");
  cam.classList.toggle("qr", modo === "qr");
  $("camera-texto").textContent = modo === "qr" ? "Aponte para o QR Code na tela do PC" : "Aponte para o código de barras";
  try {
    fluxo = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false,
    });
  } catch (e) {
    aviso("Não consegui abrir a câmera. Libere a permissão da câmera para este app.", 4500);
    return;
  }
  // saiu da tela enquanto o celular pedia a permissão: não abre mais
  if (telaAtual !== telaDoPedido || !$("fundo").classList.contains("oculto")) { desligarCamera(); return; }
  const video = $("video");
  video.srcObject = fluxo;
  video.play().catch(() => {});
  cam.classList.remove("oculto");
  history.pushState({ tela: telaAtual, camera: true }, "");
  aoLer = callback;
  rodando = true;

  const trilha = fluxo.getVideoTracks()[0];
  const caps = trilha.getCapabilities ? trilha.getCapabilities() : {};
  $("lanterna").classList.toggle("oculto", !caps.torch);
  let ultima = "", repeticoes = 0;
  const esteFluxo = fluxo;

  const procurar = async () => {
    if (!rodando || fluxo !== esteFluxo) return;
    try {
      const achados = await detector.detect(video);
      if (!rodando || fluxo !== esteFluxo) return; // fechou enquanto lia
      if (achados.length) {
        const valor = achados[0].rawValue;
        // código de barras: só aceita depois de ler igual 2 vezes (evita leitura errada)
        repeticoes = valor === ultima ? repeticoes + 1 : 1;
        ultima = valor;
        if (modo === "qr" || repeticoes >= 2) {
          if (navigator.vibrate) navigator.vibrate(60);
          const cb = aoLer;
          voltar(() => cb(valor));
          return;
        }
      }
    } catch (e) {}
    setTimeout(procurar, 120);
  };
  procurar();
}

function desligarCamera() {
  rodando = false;
  if (fluxo) fluxo.getTracks().forEach((t) => t.stop());
  fluxo = null;
  $("camera").classList.add("oculto");
}
$("fechar-camera").addEventListener("click", () => voltar());
let lanternaLigada = false;
$("lanterna").addEventListener("click", async () => {
  if (!fluxo) return;
  lanternaLigada = !lanternaLigada;
  try { await fluxo.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: lanternaLigada }] }); } catch (e) {}
});

// ------------------------------------------------------------------ convite da loja
// O QR "Ainda não tem o Cartazeiro no celular?" do PC abre o app com
// #loja=<chave>&ponte=<endereço>. Fica depois do "#" para não ir para o
// servidor do site. O celular já entra no cadastro da loja e puxa os produtos.
function lerConviteDaLoja() {
  if (!location.hash || location.hash.length < 10) return false;
  const p = new URLSearchParams(location.hash.slice(1));
  const chave = p.get("loja") || "";
  const ponte = (p.get("ponte") || "").replace(/\/+$/, "");
  // tira da barra de endereço (não fica no histórico nem vai junto se copiarem o link)
  history.replaceState(null, "", location.pathname + location.search);
  if (!/^[A-Za-z0-9_-]{24,64}$/.test(chave) || !/^https?:\/\/[^\s/]+/.test(ponte)) return false;
  if (chave === loja.chave && ponte === loja.ponte) return false;
  loja = { ponte, chave, desde: 0, enviados: {}, quando: "", erro: "" };
  salvarLoja();
  return true;
}

// ------------------------------------------------------------------ início
const entrouPeloConvite = lerConviteDaLoja();
history.replaceState(null, "");
aplicarAparencia();
prepararModo();
mostrar("tela-lista", false);
mostrarLoja();
if (entrouPeloConvite) {
  aviso("Este celular entrou no cadastro da loja. Puxando os produtos…");
  sincronizarLoja(true);
} else {
  setTimeout(() => sincronizarLoja("silencio"), 1500);
}
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((r) => r.update()).catch(() => {}));
}
