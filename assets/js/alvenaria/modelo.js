/* ------------------------------------------------------------
   MODELO — o catálogo do projeto e o estado em memória

   O catálogo vem de assets/dados/alvenaria-catalogo.json e das
   plantas em assets/dados/alvenaria-plantas.json. Os dois saem
   das pranchas da Tecomat e são versionados no git: mudam só
   quando sai revisão nova. O que a obra produz (apontamento,
   responsável, prazo) mora no Supabase.
   ------------------------------------------------------------ */

export const est = {
  /* catálogo */
  skus: [], pavimentos: [], paredes: [], porId: {}, porPavimento: {},
  plantas: {}, pavPorCodigo: {},
  /* divisão em apartamentos, por jogo de pranchas (só o tipo, por
     enquanto): { TP: { apartamentos:[...], paredes:{PRxxx:[...]} } } */
  aptos: {},
  /* feriados: 'AAAA-MM-DD' -> nome (assets/dados/alvenaria-feriados.json) */
  feriados: {},
  /* blocos por pallet, por nome de SKU (assets/dados/alvenaria-pallets.json) */
  pallets: {},
  /* o que veio do banco */
  situacao: {},      /* "PAV__PRxxx" -> último apontamento */
  plano: {},         /* "PAV__PRxxx" -> {id, responsavel, inicio, fim} */
  equipes: [],       /* [{id, nome, empresa, observacao, ativa}] */
  perfis: [],        /* [{id, email, nome, papel, ativo}] */
  papel: "apontador",/* papel de quem está logado: admin, apontador ou gestor */
  meuEmail: "",
  /* tela */
  pav: "TE", aba: "mapa", vista: "planta", zoom: 3, plantaDe: null, inverter: true,
  filtro: "todas", busca: "", aberta: null,
  /* apartamentos escolhidos na aba Material; vazio = pavimento
     inteiro. Atravessa a troca de pavimento: 01A do 1º tipo e do
     2º tipo são o mesmo apartamento em andares diferentes. */
  aptosSel: [],
  /* seleção em lote, só no mosaico. Zera ao trocar de pavimento:
     apontar em peça que não está na tela é pedido de engano. */
  selecionando: false, selecao: {}, loteAberto: false,
  periodoDe: "", periodoAte: "",
  servico: "elevacao",   /* faixa (m), marcacao (1ª fiada, m) ou elevacao (levante, m²) */
  conectado: false, podeGravar: false, aviso: ""
};

export const AVISOS = {
  x: ["Contém bloco cortado (XVAR), sem comprimento definido em projeto. A área prevista está subestimada e o % sai otimista.", "!"],
  g: ["Contém o código CER-VER-9X19X1, que não existe na legenda do projeto. Pendente de confirmação com a Tecomat.", "?"],
  z: ["A tabela de projeto não traz bloco de vedação: não há área para medir. Aponte apenas concluída ou não.", "0"],
  e: ["Pendente de verificação do engenheiro de estruturas (nota de prancha).", "E"]
};

export const ROTULO = {
  ok: "Concluída", andamento: "Em execução", atraso: "Fora do prazo",
  zero: "Não iniciada", semquant: "Sem quantitativo"
};

/* ------------------------------------------------------------
   Os três serviços da alvenaria

   Medem-se em unidades diferentes, e é isso que separa tudo o
   que vem abaixo: elevação sai do quantitativo de blocos das
   elevações da Tecomat, marcação sai do comprimento levantado na
   planilha de cotação. A faixa vem antes da marcação e se mede
   igual a ela, pelo comprimento da parede.
   ------------------------------------------------------------ */
export const SERVICOS = {
  faixa:    { nome: "Faixa",    unidade: "ML", campo: "linear", rotuloExec: "Faixa executada" },
  marcacao: { nome: "Marcação", unidade: "ML", campo: "linear", rotuloExec: "Marcação executada" },
  elevacao: { nome: "Levante",  unidade: "m²", campo: "area",   rotuloExec: "Levante executado" }
};
/* ordem em que acontecem na obra */
export const ORDEM_SERVICOS = ["faixa", "marcacao", "elevacao"];
/* serviço que vem antes; lançar sem ele gera aviso de sequência */
export const ANTERIOR = { marcacao: "faixa", elevacao: "marcacao" };
export function emMetros(s){ return SERVICOS[s] ? SERVICOS[s].unidade === "ML" : false; }
/* serviço de um apontamento; o que veio sem servico é levante */
export function servicoDe(a){ return a && SERVICOS[a.servico] ? a.servico : "elevacao"; }
export function servicoAtual(){ return SERVICOS[est.servico] ? est.servico : "elevacao"; }
export function unidade(s){ return SERVICOS[s || servicoAtual()].unidade; }
export function nomeServico(s){ return SERVICOS[s || servicoAtual()].nome; }

/* dados do projeto com o carimbo da publicação (ver index.html):
   JSON novo não fica preso no cache depois de uma atualização */
function comVersao(caminho){
  return window.vnVersao ? caminho + "?v=" + encodeURIComponent(window.vnVersao) : caminho;
}

export async function carregarCatalogo(){
  const [cat, pl, ap, pal, fer] = await Promise.all([
    fetch(comVersao("assets/dados/alvenaria-catalogo.json")).then(function(r){
      if(!r.ok) throw new Error("catálogo (HTTP " + r.status + ")"); return r.json(); }),
    fetch(comVersao("assets/dados/alvenaria-plantas.json")).then(function(r){
      if(!r.ok) throw new Error("plantas (HTTP " + r.status + ")"); return r.json(); }),
    /* sem o arquivo de apartamentos o sistema funciona igual,
       só não oferece a separação */
    fetch(comVersao("assets/dados/alvenaria-apartamentos.json"))
      .then(function(r){ return r.ok ? r.json() : null; })
      .catch(function(){ return null; }),
    /* também opcional: sem ele a coluna de pallets some */
    fetch(comVersao("assets/dados/alvenaria-pallets.json"))
      .then(function(r){ return r.ok ? r.json() : null; })
      .catch(function(){ return null; }),
    /* sem ele, só os fins de semana saem da conta de dias */
    fetch(comVersao("assets/dados/alvenaria-feriados.json"))
      .then(function(r){ return r.ok ? r.json() : null; })
      .catch(function(){ return null; })
  ]);

  est.skus = cat.skus;
  est.pavimentos = cat.pavimentos;
  est.plantas = pl;
  est.aptos = (ap && ap.jogos) || {};
  est.pallets = (pal && pal.porPallet) || {};
  est.feriados = (fer && fer.feriados) || {};
  est.paredes = [];
  est.porId = {};
  est.porPavimento = {};
  est.pavPorCodigo = {};

  /* Paredes PR e shafts SH. Os shafts ficaram fora de 12/11 a
     10/12/2026; voltaram a pedido do Roberto. */
  const ehParede = function(c){ return /^(PR|SH)/i.test(String(c || "")); };

  for(const p of cat.pavimentos){
    est.pavPorCodigo[p.c] = p;
    const lista = [];
    const jogo = cat.jogos[p.jogo];
    if(jogo){
      for(const w of jogo){
        if(!ehParede(w.c)) continue;
        lista.push({ id: p.c + "__" + w.c, pav: p.c, codigo: w.c, tipo: w.t,
                     espessura: w.e, area: w.a, linear: w.l, blocos: w.n, sku: w.b,
                     avisos: w.f || "", prancha: w.p });
      }
    } else {
      for(const item of (cat.pendentes[p.jogo] || [])){
        const c = typeof item === "string" ? item : item.c;
        const l = typeof item === "string" ? null : item.l;
        if(!ehParede(c)) continue;
        lista.push({ id: p.c + "__" + c, pav: p.c, codigo: c, tipo: c[0] === "S" ? "s" : "p",
                     espessura: null, area: null, linear: l, blocos: null, sku: null,
                     avisos: "", prancha: null });
      }
    }
    const divisao = est.aptos[p.jogo];
    for(const w of lista){
      w.aptos  = (divisao && divisao.paredes[w.codigo]) || [];
      /* parede em cima da divisa: os dois vizinhos; ela conta só no 1º */
      w.divisa = (divisao && divisao.divisas && divisao.divisas[w.codigo]) || null;
    }
    aptoDosShafts(lista, est.plantas[p.jogo]);
    est.porPavimento[p.c] = lista;
    for(const w of lista){ est.paredes.push(w); est.porId[w.id] = w; }
  }
  return est;
}

/* ------------------------------------------------------------
   Apartamento dos shafts

   O croqui de apartamentos só lista as paredes PR. Cada shaft vai
   para o apartamento da parede PR mais próxima na prancha de 1ª
   fiada (distância entre os alvos de toque, em pixels da prancha).
   ------------------------------------------------------------ */
function aptoDosShafts(lista, planta){
  if(!planta || !planta.marcas) return;
  const porCodigo = {};
  for(const w of lista) porCodigo[w.codigo] = w;
  const pr = [], sh = {};
  for(const m of planta.marcas){
    const w = porCodigo[m[0]];
    if(!w) continue;
    const pt = [m[1] * planta.w, m[2] * planta.h];
    if(w.tipo === "s" || /^SH/i.test(w.codigo)){ (sh[w.codigo] || (sh[w.codigo] = [])).push(pt); }
    else if(w.aptos.length) pr.push({ w: w, pt: pt });
  }
  if(!pr.length) return;
  for(const c in sh){
    const w = porCodigo[c];
    if(w.aptos.length) continue;
    let melhor = null, dist = Infinity;
    for(const a of sh[c]) for(const b of pr){
      const d = Math.hypot(a[0] - b.pt[0], a[1] - b.pt[1]);
      if(d < dist){ dist = d; melhor = b.w; }
    }
    if(melhor){ w.aptos = [melhor.aptos[0]]; w.aptoPorPosicao = melhor.codigo; }
  }
}

/* ---------- regras ---------- */

export function hojeISO(){
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0") + "-" + String(d.getDate()).padStart(2,"0");
}

/* ------------------------------------------------------------
   Intervalo de execução

   O apontamento cobre de data_inicio até data. Quem lançou num dia
   só manda as duas iguais; lançamento antigo pode vir sem início, e
   aí vale a própria data.
   ------------------------------------------------------------ */
export function inicioDe(a){
  return (a && (a.data_inicio || a.data)) ? String(a.data_inicio || a.data) : "";
}

/* ------------------------------------------------------------
   Dias de trabalho

   Não contamos dias corridos: só segunda a sexta, fora os feriados
   nacionais, de Pernambuco e de Recife (assets/dados/
   alvenaria-feriados.json; combinado em 07/12/2026). Se a equipe
   trabalhou só no sábado ou num feriado, aquele dia conta: houve
   trabalho, e um lançamento nunca vale zero dia.
   ------------------------------------------------------------ */
export function ehDiaUtil(iso){
  const t = Date.parse(String(iso).slice(0, 10) + "T00:00:00Z");
  if(isNaN(t)) return false;
  const sem = new Date(t).getUTCDay();
  return sem !== 0 && sem !== 6 && !est.feriados[String(iso).slice(0, 10)];
}

const LIMITE_DIAS = 400;   /* trava contra data digitada errada */
function diasUteisDe(ini, fim){
  const de = ini || fim, ate = fim || ini;
  const a = Date.parse(de + "T00:00:00Z"), b = Date.parse(ate + "T00:00:00Z");
  if(isNaN(a) || isNaN(b) || b < a) return [String(ate || de).slice(0, 10)];
  const fora = [];
  const n = Math.min(Math.round((b - a) / 86400000) + 1, LIMITE_DIAS);
  for(let i = 0; i < n; i++){
    const dia = new Date(a + i * 86400000).toISOString().slice(0, 10);
    if(ehDiaUtil(dia)) fora.push(dia);
  }
  return fora.length ? fora : [String(ate).slice(0, 10)];
}

/* quantos dias de trabalho o intervalo cobre, contando as duas pontas */
export function diasDoIntervalo(ini, fim){
  if(!ini && !fim) return 0;
  return diasUteisDe(ini, fim).length;
}

/* marca num conjunto cada dia de trabalho do intervalo, para que
   dois lançamentos que se sobrepõem não contem o mesmo dia duas vezes */
export function marcarDias(destino, ini, fim){
  if(!ini && !fim) return;
  for(const dia of diasUteisDe(ini, fim)) destino[dia] = true;
}

/* "05/11 a 07/11" quando o intervalo tem mais de um dia */
export function periodoCurto(ini, fim){
  const a = ini || fim, b = fim || ini;
  if(!a && !b) return "—";
  return a === b ? dataCurta(b) : dataCurta(a) + " a " + dataCurta(b);
}

/* quanto a peça tem de previsto no serviço: m² no levante,
   metro linear na marcação */
export function previsto(w, s){
  const campo = SERVICOS[s || servicoAtual()].campo;
  const v = w[campo];
  return typeof v === "number" ? v : null;
}
export function temPrevisto(w, s){
  const v = previsto(w, s);
  return typeof v === "number" && v > 0;
}
/* mantido com o nome antigo porque o material e o mosaico falam
   especificamente de área, não do serviço em foco */
export function temArea(w){ return typeof w.area === "number" && w.area > 0; }

export function chaveSituacao(w, s){ return w.id + "__" + (s || servicoAtual()); }

export function percentual(w, s){
  const reg = est.situacao[chaveSituacao(w, s)];
  if(!reg) return 0;
  const n = Number(reg.percentual);
  return isNaN(n) ? 0 : Math.max(0, Math.min(100, n));
}

/* quantidade executada na unidade do serviço */
export function executado(w, s){
  const base = previsto(w, s);
  if(!(typeof base === "number" && base > 0)) return 0;
  return Math.round(base * percentual(w, s)) / 100;
}
/* atalho antigo, só para o que fala de m² */
export function m2Executado(w){
  return temArea(w) ? Math.round(w.area * percentual(w, "elevacao")) / 100 : 0;
}

export function status(w, s){
  const p = percentual(w, s);
  if(p >= 100) return "ok";
  if(!temPrevisto(w, s)) return "semquant";
  const pl = est.plano[w.id];
  if(pl && pl.fim && pl.fim < hojeISO()) return "atraso";
  if(p > 0) return "andamento";
  return "zero";
}

/* ------------------------------------------------------------
   Aviso de sequência

   Faixa → marcação → levante. Serviço lançado com o anterior em 0%
   não é bloqueado (o apontador pode ter esquecido de lançar), mas a
   peça vai para o filtro "Com aviso" até o anterior ser lançado.
   ------------------------------------------------------------ */
export function avisosSequencia(w){
  const fora = [];
  for(const s in ANTERIOR){
    const antes = ANTERIOR[s];
    if(percentual(w, s) > 0 && percentual(w, antes) <= 0)
      fora.push(SERVICOS[s].nome + (s === "elevacao" ? " lançado" : " lançada") + " sem " + SERVICOS[antes].nome.toLowerCase());
  }
  return fora;
}
export function temAviso(w){ return !!w.avisos || avisosSequencia(w).length > 0; }

export function chavePlanta(pavCodigo){
  const p = est.pavPorCodigo[pavCodigo];
  return p ? p.jogo : null;
}

/* paredes do pavimento em foco, já recortadas pelos apartamentos
   escolhidos (vale para indicadores, filtros, planta, mosaico e
   material: a escolha é uma só) */
export function paredesEmFoco(){
  return paredesDosAptos(est.pav, aptosAtivos(est.pav));
}

/* paredes do pavimento em foco que passam pelo filtro e pela busca */
export function visiveis(){
  const lista = paredesEmFoco();
  const q = est.busca.trim().toUpperCase();
  return lista.filter(function(w){
    if(q && w.codigo.indexOf(q) === -1) return false;
    if(est.filtro === "todas") return true;
    if(est.filtro === "avisos") return temAviso(w);
    if(est.filtro === "minhas"){
      const pl = est.plano[w.id];
      return !!(pl && pl.responsavel && meuNome() &&
                pl.responsavel.toLowerCase() === meuNome().toLowerCase());
    }
    return status(w) === est.filtro;
  });
}

let _meuNome = "";
export function meuNome(){ return _meuNome; }
export function definirMeuNome(n){ _meuNome = n || ""; }

/* ---------- seleção em lote ---------- */

export function selecionadas(){
  const fora = [];
  for(const id in est.selecao){ if(est.selecao[id] && est.porId[id]) fora.push(est.porId[id]); }
  return fora.sort(function(a,b){ return a.codigo.localeCompare(b.codigo, "pt-BR"); });
}
export function quantasSelecionadas(){
  let n = 0;
  for(const id in est.selecao){ if(est.selecao[id]) n++; }
  return n;
}
/* marca: número do pino tocado na planta (só para acender aquele) */
export function alternarSelecao(id, marca){
  if(est.selecao[id]) delete est.selecao[id];
  else est.selecao[id] = marca != null && marca !== "" ? String(marca) : true;
}
export function limparSelecao(){ est.selecao = {}; }

/* soma o material das peças escolhidas, separando as que não têm
   quantitativo de projeto — elas não entram na conta e precisam
   aparecer como ressalva, não sumir */
/* metro linear da seleção, para a marcação */
export function linearDe(paredes, servico){
  const s = servico || "marcacao";
  let total = 0, falta = 0, sem = 0;
  for(const w of paredes){
    if(!temPrevisto(w, s)){ sem++; continue; }
    total += w.linear;
    falta += w.linear * Math.max(0, 100 - percentual(w, s)) / 100;
  }
  return { total: total, falta: falta, sem: sem };
}

/* área do levante da seleção, em m²: o par do linearDe */
export function areaDe(paredes){
  let total = 0, falta = 0, sem = 0;
  for(const w of paredes){
    if(!temArea(w)){ sem++; continue; }
    total += w.area;
    falta += w.area * Math.max(0, 100 - percentual(w, "elevacao")) / 100;
  }
  return { total: total, falta: falta, sem: sem };
}

export function materialDe(paredes){
  const previsto = {}, restante = {};
  let area = 0, semQuant = 0;
  for(const w of paredes){
    if(!w.sku){ semQuant++; continue; }
    /* material é do levante: bloco é o que sobe a parede */
    const falta = Math.max(0, 100 - percentual(w, "elevacao")) / 100;
    if(temArea(w)) area += w.area;
    for(const k in w.sku){
      previsto[k] = (previsto[k] || 0) + w.sku[k];
      restante[k] = (restante[k] || 0) + w.sku[k] * falta;
    }
  }
  return { previsto: previsto, restante: restante, area: area, semQuant: semQuant };
}

/* ------------------------------------------------------------
   Apartamentos

   Cada parede PR do tipo está em UM apartamento (w.aptos). A
   parede em cima da divisa — eixo do núcleo do bloco, ou a parede
   única entre os blocos B e C — fica com o apartamento que vem
   antes na sequência 01A, 02A, 01B, 02B, 01C, 02C (o da esquerda
   na planta), e w.divisa guarda os dois vizinhos, para a tela
   avisar quem levou e quem não levou.
   ------------------------------------------------------------ */
export function apartamentosDe(pav){
  const p = est.pavPorCodigo[pav];
  const d = p && est.aptos[p.jogo];
  return (d && d.apartamentos) || [];
}
/* a seleção vale só no pavimento que tem esses apartamentos */
export function aptosAtivos(pav){
  const lista = apartamentosDe(pav);
  return est.aptosSel.filter(function(a){ return lista.indexOf(a) !== -1; });
}
export function alternarApto(a){
  if(!a){ est.aptosSel = []; return; }
  const i = est.aptosSel.indexOf(a);
  if(i === -1) est.aptosSel.push(a); else est.aptosSel.splice(i, 1);
  /* na ordem da planta, não na ordem do clique */
  const ordem = apartamentosDe(est.pav);
  est.aptosSel.sort(function(x, y){ return ordem.indexOf(x) - ordem.indexOf(y); });
}
export function paredesDosAptos(pav, sel){
  const todas = est.porPavimento[pav] || [];
  if(!sel || !sel.length) return todas;
  return todas.filter(function(w){
    return w.aptos.some(function(a){ return sel.indexOf(a) !== -1; });
  });
}
/* Divisas que atravessam a borda da seleção:
   · levadas: estão na seleção e o outro vizinho ficou de fora —
     o material delas sobe com a seleção;
   · deixadas: ficaram com o vizinho de fora — não estão aqui. */
export function divisasDaSelecao(pav, sel){
  const r = { levadas: [], deixadas: [] };
  if(!sel || !sel.length) return r;
  for(const w of (est.porPavimento[pav] || [])){
    if(!w.divisa) continue;
    const dentro = w.divisa.filter(function(a){ return sel.indexOf(a) !== -1; }).length;
    if(dentro !== 1) continue;
    if(sel.indexOf(w.aptos[0]) !== -1) r.levadas.push(w); else r.deixadas.push(w);
  }
  return r;
}

/* ------------------------------------------------------------
   Pallets

   Blocos ÷ blocos por pallet, SEMPRE arredondado para cima, e
   SKU a SKU: um pallet não mistura SKU, então o total de pallets
   é a soma dos pallets de cada SKU, não o total de blocos dividido.
   null = esse SKU não tem número de pallet (família 19, XVAR, tela).
   ------------------------------------------------------------ */
export function porPallet(i){
  const n = est.pallets[est.skus[i]];
  return typeof n === "number" && n > 0 ? n : null;
}
export function palletsDe(qtd, i){
  const n = porPallet(i);
  if(n === null) return null;
  return qtd > 0 ? Math.ceil(qtd / n) : 0;
}
/* total de pallets de vários SKUs; semDado = SKUs com quantidade
   mas sem número de pallet */
export function somaPallets(ids, qtdDe){
  let total = 0; const semDado = [];
  ids.forEach(function(i){
    const q = qtdDe(i), p = palletsDe(q, i);
    if(p === null){ if(q > 0) semDado.push(i); } else total += p;
  });
  return { total: total, semDado: semDado };
}
export function temPallets(){ return Object.keys(est.pallets).length > 0; }

/* Quantitativo de material de um pavimento: o que a aba Material
   mostra e o que a planilha exporta saem desta mesma conta, para
   as duas nunca discordarem. Previsto é o de projeto; assentado é
   estimado (previsto × % de levante apontado em cada parede). */
export function quantitativoMaterial(pav, sel){
  sel = sel || [];
  const todas = paredesDosAptos(pav, sel);
  const lista = todas.filter(function(w){ return w.sku; });
  const previsto = {}, assentado = {};
  for(const w of lista){
    const f = percentual(w, "elevacao") / 100;
    for(const k in w.sku){
      previsto[k] = (previsto[k] || 0) + w.sku[k];
      assentado[k] = (assentado[k] || 0) + w.sku[k] * f;
    }
  }
  const ordem = Object.keys(previsto).map(Number).sort(function(a,b){ return a-b; });
  const ehBloco = function(i){ return String(est.skus[i]).indexOf("TELA") !== 0; };
  return {
    pav: pav, nome: (est.pavPorCodigo[pav] || {}).n || pav, pecas: lista.length,
    aptos: sel.slice(), divisas: divisasDaSelecao(pav, sel),
    ordem: ordem, previsto: previsto, assentado: assentado,
    blocos: ordem.filter(ehBloco), telas: ordem.filter(function(i){ return !ehBloco(i); }),
    linear: linearDe(todas, "marcacao"),
    faixa: linearDe(todas, "faixa"),
    area: areaDe(todas)
  };
}

/* ------------------------------------------------------------
   Produção por equipe num período

   O apontamento guarda o percentual ACUMULADO da parede naquela
   data, não o que foi feito no dia. Somar area_m2 direto conta a
   mesma parede duas vezes: 50% e depois 100% viraria 1,5 parede.

   Aqui cada lançamento rende o INCREMENTO sobre o lançamento
   anterior da mesma peça, e esse incremento é creditado à equipe
   que assinou o lançamento mais novo — que é quem levantou aquele
   pedaço de parede.

   OS DIAS vêm do intervalo, não da data do lançamento. Uma parede
   levantada de segunda a quarta conta três dias, e dois lançamentos
   que pegam o mesmo dia não o contam duas vezes. É isso que faz o
   m²/dia ser RUP de verdade e não produção por lançamento.

   O PERÍODO (de/até) filtra pela data de referência — o dia em que
   o avanço foi medido. Um trecho que começou antes do período entra
   inteiro se terminou dentro dele: o avanço é creditado na medição,
   não rateado dia a dia.
   ------------------------------------------------------------ */
export function producaoPorEquipe(apontamentos, de, ate, servico){
  const alvo = servico || servicoAtual();
  const metros = emMetros(alvo);
  const porPeca = {};
  for(const a of apontamentos){
    if(servicoDe(a) !== alvo) continue;
    const id = a.pavimento + "__" + a.parede;
    /* peça fora do controle (shaft) não aparece no mapa nem aqui */
    if(est.paredes.length && !est.porId[id]) continue;
    (porPeca[id] || (porPeca[id] = [])).push(a);
  }

  const equipes = {}, trechos = [];
  let m2Total = 0, semAreaTotal = 0;
  const diasTotais = {};

  for(const id in porPeca){
    for(const t of trechosDaPeca(porPeca[id], metros)){
      if(de && t.data < de) continue;
      if(ate && t.data > ate) continue;

      const nome = t.equipe || "sem equipe";
      const g = equipes[nome] || (equipes[nome] = { m2:0, dias:{}, pecas:{}, lancamentos:0, semArea:0 });
      g.m2 += t.qtd || 0;
      g.lancamentos++;
      /* todos os dias do intervalo, sem contar duas vezes o dia em
         que dois lançamentos se encontram */
      marcarDias(g.dias, t.inicio, t.data);
      marcarDias(diasTotais, t.inicio, t.data);
      g.pecas[id] = true;
      if(t.qtd === null){ g.semArea++; semAreaTotal++; }
      m2Total += t.qtd || 0;
      trechos.push(Object.assign({ id: id, servico: alvo, nome: nome }, t));
    }
  }
  return { equipes: equipes, m2Total: m2Total, semAreaTotal: semAreaTotal,
           diasTotais: Object.keys(diasTotais).length, trechos: trechos };
}

/* ------------------------------------------------------------
   Os trechos de uma peça: quem fez de quanto a quanto

   Subiu o %      → trecho novo, de quem assinou.
   Baixou o %     → foi correção: o excesso sai dos trechos mais
                    novos. Sem isso, 100% → 0% → 100% contava a
                    parede duas vezes.
   Mesmo %, outra → correção de quem fez: o último trecho passa para
   equipe           a equipe nova, mantendo a data em que foi feito.
                    Relançar sem equipe não tira o crédito de ninguém.

   A soma dos trechos é sempre o executado atual da peça.
   ------------------------------------------------------------ */
function trechosDaPeca(lancamentos, emMetros){
  const lista = lancamentos.slice().sort(function(x,y){
    const d = String(x.data).localeCompare(String(y.data));
    return d !== 0 ? d : String(x.criado_em || "").localeCompare(String(y.criado_em || ""));
  });
  const pilha = [];
  for(const a of lista){
    /* a quantidade é m² no levante e metro linear na marcação */
    const bruto = emMetros ? a.metros_m : a.area_m2;
    const qtd = (bruto === null || bruto === undefined) ? null : Number(bruto);
    const pct = Math.max(0, Math.min(100, Number(a.percentual) || 0));
    const equipe = (a.equipe || "").trim();
    const topo = pilha[pilha.length - 1];
    const atual = topo ? topo.ate : 0;

    if(pct > atual){
      const jaFeito = pilha.reduce(function(s, t){ return s + (t.qtd || 0); }, 0);
      pilha.push({ equipe: equipe, inicio: inicioDe(a), data: String(a.data), de: atual, ate: pct,
                   qtd: qtd === null ? null : Math.max(0, qtd - jaFeito) });
    }else if(pct < atual){
      while(pilha.length && pilha[pilha.length - 1].de >= pct) pilha.pop();
      const t = pilha[pilha.length - 1];
      if(t && t.ate > pct){
        if(t.qtd !== null) t.qtd = t.qtd * (pct - t.de) / (t.ate - t.de);
        t.ate = pct;
      }
    }else if(topo && equipe){
      topo.equipe = equipe;
    }
  }
  return pilha;
}

/* ------------------------------------------------------------
   Por pavimento

   pctPavimento: avanço acumulado do serviço no pavimento, pelo
   último apontamento de cada parede — em quantidade (m/m²) onde há
   quantitativo, pela média das paredes onde não há.

   datasPorPavimento: início = começo do 1º trecho do serviço no
   pavimento; término = último dia apontado, só quando o pavimento
   chegou a 100%; dias = de trabalho, do início ao término (ou a hoje).
   Usa os trechos, e não os lançamentos crus: lançamento desfeito
   numa correção não conta como início.
   ------------------------------------------------------------ */
export function pctPavimento(pav, s){ return pctDe(est.porPavimento[pav] || [], s); }

/* avanço de um conjunto qualquer de paredes no serviço */
export function pctDe(lista, s){
  const comQ = lista.filter(function(w){ return temPrevisto(w, s); });
  if(comQ.length){
    let tot = 0, exe = 0;
    for(const w of comQ){ const b = previsto(w, s); tot += b; exe += b * percentual(w, s) / 100; }
    return { pct: tot > 0 ? exe / tot * 100 : 0, exe: exe, tot: tot, porParedes: false };
  }
  if(!lista.length) return null;
  const soma = lista.reduce(function(a, w){ return a + percentual(w, s); }, 0);
  return { pct: soma / lista.length, exe: null, tot: null, porParedes: true };
}

/* Torre = letra do apartamento (01A e 02A → A). Parede de divisa
   fica na torre do apartamento a que já pertence; parede sem
   apartamento (academia) não tem torre. */
export function torreDe(w){
  const a = w && w.aptos && w.aptos[0];
  return a ? String(a).slice(-1).toUpperCase() : "";
}

/* Datas de um agrupamento de paredes: chave(w) diz o grupo de cada
   parede ("" = fora). Início, último trecho, último lançamento,
   término (só a 100%), dias úteis e o % do grupo. */
export function datasPor(apontamentos, chave){
  const r = {}, paredes = {};
  for(const w of est.paredes){
    const k = chave(w);
    if(k) (paredes[k] = paredes[k] || []).push(w);
  }
  const grupo = function(k, s){
    return (r[k] = r[k] || {})[s] || (r[k][s] = { inicio: "", ultimo: "", ultimoLanc: "" });
  };
  for(const s of ORDEM_SERVICOS){
    for(const t of producaoPorEquipe(apontamentos, "", "", s).trechos){
      const k = chave(est.porId[t.id]);
      if(!k) continue;
      const d = grupo(k, s);
      if(t.inicio && (!d.inicio || t.inicio < d.inicio)) d.inicio = t.inicio;
      if(t.data && (!d.ultimo || t.data > d.ultimo)) d.ultimo = t.data;
    }
  }
  /* último lançamento: qualquer apontamento, inclusive correção
     (que não abre trecho novo) */
  for(const a of apontamentos){
    const w = est.porId[a.pavimento + "__" + a.parede];
    const k = w && chave(w);
    const s = servicoDe(a);
    const d = k && r[k] && r[k][s];
    if(!d) continue;
    const dia = String(a.data || "").slice(0, 10);
    if(dia && (!d.ultimoLanc || dia > d.ultimoLanc)) d.ultimoLanc = dia;
  }
  for(const k in r){
    for(const s in r[k]){
      const d = r[k][s], p = pctDe(paredes[k] || [], s);
      d.pct = p ? p.pct : 0;
      d.porParedes = !!p && p.porParedes;
      d.concluido = !!p && p.pct >= 99.995;
      d.termino = d.concluido ? d.ultimo : "";
      d.dias = diasDoIntervalo(d.inicio, d.termino || hojeISO());
    }
  }
  return r;
}

export function datasPorPavimento(apontamentos){
  return datasPor(apontamentos, function(w){ return w.pav; });
}

/* ------------------------------------------------------------
   Datas de um recorte qualquer

   O mesmo cálculo do datasPor, mas para o conjunto de paredes que
   está na tela — pavimento em foco já recortado pelos apartamentos
   escolhidos. Devolve, por serviço: inicio (data do 1º apontamento),
   ultimo (fim do último trecho), ultimoLanc, termino (só quando o
   recorte inteiro fechou 100% — é a data em que a última parede do
   local foi concluída), dias e pct.
   ------------------------------------------------------------ */
export function datasDe(apontamentos, lista){
  const dentro = {};
  for(const w of (lista || [])) dentro[w.id] = true;
  const r = datasPor(apontamentos, function(w){ return dentro[w.id] ? "sel" : ""; });
  return r.sel || {};
}

/* resumo do recorte: a primeira data de todas, o término do local
   (a última parede a fechar, só se TODOS os serviços com
   quantitativo estiverem 100%) e os dias úteis do vão */
export function resumoDatas(datas){
  let inicio = "", fim = "", concluido = true, algum = false;
  for(const s of ORDEM_SERVICOS){
    const d = datas[s];
    if(!d || !d.inicio){ concluido = false; continue; }
    algum = true;
    if(!inicio || d.inicio < inicio) inicio = d.inicio;
    if(!d.concluido){ concluido = false; continue; }
    if(d.termino && (!fim || d.termino > fim)) fim = d.termino;
  }
  if(!algum) return { inicio: "", termino: "", concluido: false, dias: 0 };
  const termino = concluido ? fim : "";
  return { inicio: inicio, termino: termino, concluido: concluido,
           dias: diasDoIntervalo(inicio, termino || hojeISO()) };
}

/* Por apartamento, dentro de cada pavimento: a chave é "PAV|01A".
   Cada parede PR está em um apartamento só, então agrupar por
   w.aptos[0] dá exatamente o mesmo recorte que os chips do mapa —
   parede de divisa inclusive, que já pertence a um deles. O que não
   tem apartamento (academia, shaft não atribuído) cai em "PAV|—",
   para a soma das linhas fechar com a do pavimento. */
export function datasPorApartamento(apontamentos){
  return datasPor(apontamentos, function(w){
    return w.pav + "|" + ((w.aptos && w.aptos[0]) || "\u2014");
  });
}

/* por torre e, dentro dela, por pavimento: { torres, porPav } */
export function datasPorTorre(apontamentos){
  return {
    torres: datasPor(apontamentos, torreDe),
    porPav: datasPor(apontamentos, function(w){ const t = torreDe(w); return t ? t + "|" + w.pav : ""; })
  };
}

/* produção do período por pavimento e por quem executou, nos dois
   serviços; os dias são os de trabalho dos trechos, sem repetir dia */
export function producaoPorPavimento(apontamentos, de, ate){
  const r = {};
  for(const s of ORDEM_SERVICOS){
    for(const t of producaoPorEquipe(apontamentos, de, ate, s).trechos){
      const pav = est.porId[t.id].pav;
      const P = r[pav] || (r[pav] = { equipes: {}, total: novoGrupo() });
      const g = P.equipes[t.nome] || (P.equipes[t.nome] = novoGrupo());
      [g, P.total].forEach(function(x){
        const q = x[s];
        q.qtd += t.qtd || 0;
        q.pecas[t.id] = true;
        marcarDias(q.dias, t.inicio, t.data);
      });
    }
  }
  return r;
}
function novoGrupo(){
  const g = {};
  for(const s of ORDEM_SERVICOS) g[s] = { qtd: 0, pecas: {}, dias: {} };
  return g;
}

/* Quem pode assinar cada serviço. Serviço sem lista aceita qualquer
   equipe ativa da aba Equipes, mais "Outra (digitar)". A marcação
   ficou presa a Matias e Sebastião de 02/12 a 09/12/2026; desde então
   aceita todas as equipes ativas, como o levante. */
export const EQUIPES_FIXAS = {};

/* nomes para a lista suspensa de "quem executou" */
export function nomesDeEquipe(servico){
  const fixas = EQUIPES_FIXAS[servico];
  if(fixas) return fixas.slice();
  return est.equipes.filter(function(e){ return e.ativa !== false; })
                    .map(function(e){ return e.nome; });
}

/* ------------------------------------------------------------
   Quem está na equipe

   Profissionais e serventes vão num campo de texto só, separados
   por ponto e vírgula, porque é como o apontador escreve no papel:
   "Matias; Severino". O texto dos profissionais É a identidade da
   equipe — o apontamento guarda esse mesmo texto.
   ------------------------------------------------------------ */
export function listaDePessoas(texto){
  const vistos = {}, fora = [];
  for(const parte of String(texto || "").split(";")){
    const n = parte.trim().replace(/\s+/g, " ");
    if(!n) continue;
    const chave = n.toLowerCase();
    if(vistos[chave]) continue;     /* o mesmo nome duas vezes é engano de digitação */
    vistos[chave] = true;
    fora.push(n);
  }
  return fora;
}
/* forma canônica: "  matias ;; severino  " -> "matias; severino" */
export function textoDePessoas(texto){ return listaDePessoas(texto).join("; "); }

export function pessoasDaEquipe(e){
  const prof = listaDePessoas(e && e.nome);
  const serv = listaDePessoas(e && e.serventes);
  return { profissionais: prof, serventes: serv, total: prof.length + serv.length };
}

/* "2 profissionais e 1 servente · 3 pessoas" */
export function composicao(e){
  const p = pessoasDaEquipe(e);
  const partes = [];
  if(p.profissionais.length) partes.push(p.profissionais.length + (p.profissionais.length === 1 ? " profissional" : " profissionais"));
  if(p.serventes.length) partes.push(p.serventes.length + (p.serventes.length === 1 ? " servente" : " serventes"));
  if(!partes.length) return "sem gente cadastrada";
  return partes.join(" e ") + (p.total > 1 ? " · " + p.total + " pessoas" : "");
}

/* ---------- formatação ---------- */

export function nf(v, casas){
  if(v === null || v === undefined) return "—";
  if(casas === undefined) casas = 2;
  return Number(v).toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
}
export function ni(v){
  if(v === null || v === undefined) return "—";
  return Number(v).toLocaleString("pt-BR");
}
export function dataCurta(s){
  return s ? String(s).slice(8,10) + "/" + String(s).slice(5,7) : "—";
}

/* todas as torres do prédio, mesmo as que ainda não começaram */
export function todasAsTorres(){
  const s = {};
  est.paredes.forEach(function(w){ const t = torreDe(w); if(t) s[t] = true; });
  return Object.keys(s).sort();
}
