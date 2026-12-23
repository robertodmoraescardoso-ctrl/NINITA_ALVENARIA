import { $, aviso, esc, fecharModal } from "../ui.js";
import { abrirFicha, definirRepintar, excluirApontamento, fecharFicha, registrarApontamento,
         salvarPlanejamento } from "./ficha.js";
import { abrirApontarLote, abrirMaterialLote, abrirPlanejarLote, definirRepintarLote,
         desenharBarraLote, registrarLote, salvarPlanoLote } from "./lote.js";
import { alternarApto, alternarSelecao, carregarCatalogo, composicao, definirMeuNome, diasDoIntervalo, est,
         hojeISO, limparSelecao, listaDePessoas, previsto, percentual, quantasSelecionadas,
         temArea, temPrevisto, textoDePessoas, unidade, visiveis } from "./modelo.js";
import { CHAVE_SB, URL_SB, apagarEquipe, apagarPerfil, cfgLocal, conectar, entrar, gravarEquipe,
         gravarPerfil, guardarCfgLocal, lerEquipes, lerPerfis, lerPlano, lerSituacao,
         pedirRecuperacao, problemaConfig, sair, sessaoAtual, trocarSenha, usuario } from "./nuvem.js";
import { recarregarConsumo } from "./consumo.js";
import { lancamentosLidos, definirPeriodo, desenharAptosMapa, desenharDatasLocal, desenharEquipes, desenharFiltros, desenharIndicadores, desenharMaterial,
         garantirLancamentos, invalidarLancamentos,
         desenharPavimentos, desenharPerfis, desenharPrazos, desenharProducao } from "./paineis.js";
import { alternarInversao, aplicarZoom, desenharMosaico, desenharPlanta, irAtePeca, mudarZoom, pintarPinos } from "./vistas.js";
import { exportarEquipes, exportarMaterial } from "./exportar.js";
import { desenharEstoque } from "./estoque.js";
import { desenharPerdas } from "./perdas.js";
import { alternarDatasPav, desenharRelatorio, imprimirRelatorio, recarregarRelatorio, exportarDoRelatorio } from "./relatorio.js";
import { analisarImportacao, desenharImportar, gravarImportacao, limparTela, marcarLinha, marcarTodasLinhas } from "./importar.js";

/* ------------------------------------------------------------
   ALVENARIA DE VEDAÇÃO — ponto de partida

   Ordem: catálogo (vem do repositório, sempre funciona) → ligação
   com o Supabase → login → apontamentos. A planta aparece mesmo
   que a nuvem falhe; só o lançamento fica desligado, com aviso.
   ------------------------------------------------------------ */

window.vnCarregado = true;

/* o link de recuperação de senha volta com o resultado no endereço
   (#...type=recovery ou #error=...). Lido aqui, antes de o Supabase
   tratar e limpar o endereço. */
const LINK_EMAIL = (function(){
  const h = new URLSearchParams(String(location.hash || "").replace(/^#/, ""));
  return {
    recuperar: h.get("type") === "recovery",
    erro: h.get("error_code") || h.get("error") || ""
  };
})();
function limparEndereco(){
  try{ history.replaceState(null, "", location.pathname + location.search); }catch(e){}
}

function travar(){ document.body.classList.add("bloqueado"); }
function destravar(){
  document.body.classList.remove("bloqueado");
  document.body.classList.add("liberado");
  /* a planta foi montada atrás da tela de login, quando o container
     ainda podia ter largura zero: refaz a conta agora que ela aparece */
  requestAnimationFrame(function(){ if(est.vista === "planta") aplicarZoom(); });
}

/* ---------- telas de entrada (mesmo visual do sistema de serviços) ---------- */
function logoSrc(){
  const el = document.querySelector(".carimbo__logo");
  return el ? el.src : "";
}
function telaConfiguracao(mensagem){
  travar();
  $("#modais").innerHTML =
  '<div class="cortina portao"><div class="portao__caixa">' +
    '<img class="portao__logo" src="' + logoSrc() + '" alt="Villa Ninita">' +
    "<h2>Ligar à nuvem</h2>" +
    '<p class="portao__ajuda">Cole os dois valores do projeto Supabase desta obra, ' +
      "que ficam em Project Settings. Isso é pedido uma única vez neste aparelho.</p>" +
    (mensagem ? '<div class="portao__erro">' + esc(mensagem) + "</div>" : "") +
    '<label class="portao__r" for="cfgUrl">Project URL</label>' +
    '<input class="portao__campo" type="text" id="cfgUrl" inputmode="url" autocapitalize="off" ' +
      'placeholder="https://xxxxxxxx.supabase.co" value="' + esc(String(URL_SB).indexOf("COLE") === 0 ? "" : URL_SB) + '">' +
    '<label class="portao__r" for="cfgChave">Publishable key</label>' +
    '<input class="portao__campo" type="text" id="cfgChave" autocapitalize="off" placeholder="sb_publishable_...">' +
    '<button class="btn btn--marca portao__btn" id="btnSalvarCfg">Ligar à nuvem</button>' +
  "</div></div>";
}
function telaLogin(mensagem, ok){
  travar();
  $("#modais").innerHTML =
  '<div class="cortina portao"><div class="portao__caixa">' +
    '<img class="portao__logo" src="' + logoSrc() + '" alt="Villa Ninita">' +
    "<h2>Alvenaria de vedação</h2>" +
    '<p class="portao__ajuda">Entre com o usuário que o Roberto cadastrou para você.</p>' +
    (mensagem ? '<div class="' + (ok ? "portao__ok" : "portao__erro") + '">' + esc(mensagem) + "</div>" : "") +
    '<label class="portao__r" for="loginEmail">E-mail</label>' +
    '<input class="portao__campo" type="email" id="loginEmail" autocomplete="username" ' +
      'inputmode="email" autocapitalize="off" value="' + esc(cfgLocal("email","")) + '">' +
    '<label class="portao__r" for="loginSenha">Senha</label>' +
    '<input class="portao__campo" type="password" id="loginSenha" autocomplete="current-password">' +
    '<button class="btn btn--marca portao__btn" id="btnEntrar">Entrar</button>' +
    '<button class="portao__link" id="btnEsqueci" type="button">Esqueci minha senha</button>' +
  "</div></div>";
  setTimeout(function(){
    const e = $("#loginEmail"), s = $("#loginSenha");
    if(e && !e.value) e.focus(); else if(s) s.focus();
  }, 60);
}

async function esqueciSenha(){
  const email = ($("#loginEmail").value || "").trim();
  if(!email || email.indexOf("@") < 1){
    telaLogin("Escreva seu e-mail no campo acima e toque de novo em \"Esqueci minha senha\".");
    return;
  }
  const b = $("#btnEsqueci");
  b.disabled = true; b.textContent = "Enviando…";
  try{
    await pedirRecuperacao(email);
    telaLogin("Se esse e-mail estiver cadastrado, chega nele um link para criar a senha nova. " +
              "O link vale uma vez só e expira em cerca de 1 hora.", true);
  }catch(e){
    const t = String(e && e.message || e);
    telaLogin(/rate limit|too many|security purposes/i.test(t)
      ? "Muitos pedidos seguidos. Espere alguns minutos e tente de novo."
      : "Não foi possível enviar o e-mail: " + t);
  }
}

function telaNovaSenha(mensagem){
  travar();
  $("#modais").innerHTML =
  '<div class="cortina portao"><div class="portao__caixa">' +
    '<img class="portao__logo" src="' + logoSrc() + '" alt="Villa Ninita">' +
    "<h2>Criar senha nova</h2>" +
    '<p class="portao__ajuda">' + esc((usuario && usuario.email) || "") +
      "<br>Escolha uma senha com pelo menos 6 caracteres.</p>" +
    (mensagem ? '<div class="portao__erro">' + esc(mensagem) + "</div>" : "") +
    '<label class="portao__r" for="novaSenha">Senha nova</label>' +
    '<input class="portao__campo" type="password" id="novaSenha" autocomplete="new-password">' +
    '<label class="portao__r" for="novaSenha2">Repita a senha</label>' +
    '<input class="portao__campo" type="password" id="novaSenha2" autocomplete="new-password">' +
    '<button class="btn btn--marca portao__btn" id="btnSalvarSenha">Salvar senha e entrar</button>' +
  "</div></div>";
  setTimeout(function(){ const c = $("#novaSenha"); if(c) c.focus(); }, 60);
}

async function salvarNovaSenha(){
  const s1 = $("#novaSenha").value || "", s2 = $("#novaSenha2").value || "";
  if(s1.length < 6){ telaNovaSenha("A senha precisa ter pelo menos 6 caracteres."); return; }
  if(s1 !== s2){ telaNovaSenha("As duas senhas não são iguais."); return; }
  const b = $("#btnSalvarSenha");
  b.disabled = true; b.textContent = "Salvando…";
  try{
    await trocarSenha(s1);
    limparEndereco();
    fecharModal();
    destravar();
    aviso("Senha nova salva. Use-a da próxima vez que entrar.");
    await carregarDaNuvem();
  }catch(e){
    const t = String(e && e.message || e);
    telaNovaSenha(/different from the old|same/i.test(t) ? "A senha nova precisa ser diferente da antiga."
      : /weak|short|at least/i.test(t) ? "Senha fraca demais. Use uma mais longa."
      : /session|expired|jwt/i.test(t) ? "O link expirou. Volte ao login e peça outro em \"Esqueci minha senha\"."
      : "Não foi possível salvar: " + t);
  }
}

async function fazerLogin(){
  const email = ($("#loginEmail").value || "").trim();
  const senha = $("#loginSenha").value || "";
  if(!email || !senha){ telaLogin("Preencha e-mail e senha."); return; }
  const b = $("#btnEntrar");
  b.disabled = true; b.textContent = "Entrando…";
  try{
    await entrar(email, senha);
    fecharModal();
    destravar();
    await carregarDaNuvem();
  }catch(e){
    telaLogin(/Invalid login/i.test(String(e && e.message)) ? "E-mail ou senha não conferem." : String(e && e.message || e));
  }
}

/* ---------- carga ---------- */
async function carregarDaNuvem(){
  est.conectado = true;
  est.podeGravar = true;
  try{
    const [situacao, plano, equipes, perfis] = await Promise.all([
      lerSituacao(), lerPlano(), lerEquipes(), lerPerfis().catch(function(){ return null; })
    ]);

    /* perfis é opcional: enquanto a migração 002 não rodar, a tabela
       não existe e todo mundo segue apontando, como antes */
    est.meuEmail = ((usuario && usuario.email) || "").trim().toLowerCase();
    if(perfis){
      est.perfis = perfis;
      const meu = perfis.find(function(p){
        return String(p.email || "").trim().toLowerCase() === est.meuEmail && p.ativo !== false;
      });
      est.papel = meu ? meu.papel : "apontador";
    } else {
      est.perfis = [];
      est.papel = "apontador";
    }
    est.podeGravar = est.papel !== "gestor";
    est.situacao = {};
    situacao.forEach(function(s){
      /* antes da migração 003 a visão não tem 'servico': tudo o que
         existe lá é levante, que é o que o painel media até agora */
      est.situacao[s.pavimento + "__" + s.parede + "__" + (s.servico || "elevacao")] = s;
    });
    est.plano = {};
    plano.forEach(function(p){
      est.plano[p.pavimento + "__" + p.parede] = { id:p.id, responsavel:p.responsavel, inicio:p.inicio, fim:p.fim };
    });
    est.equipes = equipes;
    est.aviso = "";
    if(usuario && usuario.email) definirMeuNome(cfgLocal("nome", ""));
    $("#alvUsuario").textContent = (usuario && usuario.email) || "";
  }catch(e){
    const t = String(e && (e.message || e));
    est.podeGravar = false;
    est.aviso = /relation .* does not exist|schema cache|alvenaria_/i.test(t)
      ? "As tabelas ainda não existem no banco. Rode migracoes/001_alvenaria.sql no Supabase: a planta e o catálogo funcionam, o apontamento não."
      : "Não foi possível ler os apontamentos: " + t;
  }
  repintar();
}

/* ---------- repintura ---------- */
function repintar(){
  Array.prototype.forEach.call(document.querySelectorAll("[data-servico]"), function(b){
    b.setAttribute("aria-pressed", String(b.dataset.servico === est.servico));
  });
  desenharPavimentos();
  desenharIndicadores();

  const abas = { mapa:"#alvMapa", prazos:"#alvPrazosTela", equipes:"#alvEquipesTela", material:"#alvMaterial", estoque:"#alvEstoqueTela", perdas:"#alvPerdasTela", relatorio:"#alvRelatorioTela", importar:"#alvImportarTela" };
  for(const k in abas){ const el = $(abas[k]); if(el) el.classList.toggle("oculto", est.aba !== k); }
  /* o relatório é da obra inteira e dos dois serviços: o seletor de
     serviço, os pavimentos e os indicadores do pavimento saem da frente */
  ["main > .alv-servico", "#alvPavs", "#alvIndicadores"].forEach(function(sel){
    const el = document.querySelector(sel);
    if(el) el.classList.toggle("oculto", est.aba === "relatorio" || est.aba === "perdas" || est.aba === "importar");
  });
  Array.prototype.forEach.call(document.querySelectorAll("[data-aba]"), function(b){
    b.setAttribute("aria-selected", String(b.dataset.aba === est.aba));
  });

  if(est.aba === "mapa"){
    desenharAptosMapa();
    desenharFiltros();
    /* o histórico é lido uma vez; quando chega, só o quadro é
       redesenhado — repintar inteiro aqui entraria em laço */
    garantirLancamentos(desenharDatasLocal);
    desenharDatasLocal();
    const naPlanta = est.vista === "planta";
    $("#alvPlanta").classList.toggle("oculto", !naPlanta);
    $("#alvMosaico").classList.toggle("oculto", naPlanta);
    $("#alvLegendaDim").classList.toggle("oculto", naPlanta);
    Array.prototype.forEach.call(document.querySelectorAll("[data-vista]"), function(b){
      b.setAttribute("aria-pressed", String(b.dataset.vista === est.vista));
    });
    /* selecionar várias vale na planta e no mosaico (desde 10/12/2026);
       a seleção atravessa a troca de vista */
    const bs = $("#alvSelecionar");
    bs.classList.remove("oculto");
    const bv = $("#alvMarcarVisiveis");
    if(bv) bv.classList.toggle("oculto", !est.selecionando);
    bs.setAttribute("aria-pressed", String(est.selecionando));
    bs.textContent = est.selecionando
      ? (quantasSelecionadas() ? "Sair da seleção (" + quantasSelecionadas() + ")" : "Cancelar seleção")
      : "Selecionar várias";
    bs.classList.toggle("btn--marca", est.selecionando);
    if(naPlanta) desenharPlanta(); else desenharMosaico();
  }
  if(est.aba !== "mapa" && est.selecionando){ est.selecionando = false; limparSelecao(); }
  desenharBarraLote();
  if(est.aba === "prazos") desenharPrazos();
  if(est.aba === "material") desenharMaterial();
  if(est.aba === "relatorio") desenharRelatorio();
  if(est.aba === "importar") desenharImportar();

  const av = $("#alvAviso");
  av.innerHTML = est.aviso ? "<strong>Atenção.</strong> " + esc(est.aviso) : "";
  av.classList.toggle("oculto", !est.aviso);
}
/* gravar ou excluir apontamento muda o histórico: o quadro de datas
   do mapa precisa reler antes da repintura, senão continua mostrando
   o 1º apontamento e o término antigos */
function repintarAposGravar(){ invalidarLancamentos(); repintar(); }
definirRepintar(repintarAposGravar);
definirRepintarLote(repintarAposGravar);

function pinoMaisPerto(ev, alvo){
  if(!ev || !ev.detail || ev.clientX == null) return alvo;   /* teclado */
  let melhor = alvo, dMin = Infinity;
  Array.prototype.forEach.call(document.querySelectorAll("#alvTela .alv-pino"), function(b){
    const r = b.getBoundingClientRect();
    const dx = r.left + r.width/2 - ev.clientX, dy = r.top + r.height/2 - ev.clientY;
    const d = dx*dx + dy*dy;
    if(d < dMin){ dMin = d; melhor = b; }
  });
  return melhor;
}

/* ---------- eventos ---------- */
document.addEventListener("click", function(ev){
  const alvo = ev.target.closest(
    "[data-pav],[data-aba],[data-vista],[data-zoom],[data-inverter],[data-filtro],[data-peca]," +
    "[data-pct],[data-lpct],[data-apto],[data-eqdel],[data-perfdel],[data-apdel],[data-selecionar],[data-periodo],[data-servico],[data-mescopo],[data-reldatas],[data-impsel]," +
    "#alvFechar,#alvRegistrar,#alvSalvarPlano,#btnEntrar,#btnEsqueci,#btnSalvarSenha,#btnSalvarCfg,#alvSair,#alvCortina," +
    "#alvEqAdd,#alvPerfAdd,#alvExpPav,#alvExpPredio,#alvExpEquipes,#alvRelImprimir,#alvRelExportar," +
    "#alvImpAnalisar,#alvImpLimpar,#alvImpTodas,#alvImpGravar," +
    "#alvLoteMaterial,#alvLotePlanejar,#alvLoteApontar,#alvLoteLimpar,#alvLoteRegistrar,#alvLoteSalvarPlano,#alvMarcarVisiveis");
  if(!alvo) return;

  if(alvo.dataset.periodo !== undefined){
    definirPeriodo(Number(alvo.dataset.periodo));
    desenharProducao();
    if(est.aba === "relatorio") desenharRelatorio();
    return;
  }
  /* importação em lote */
  if(alvo.dataset.impsel){ marcarLinha(alvo.dataset.impsel); return; }
  if(alvo.id === "alvImpAnalisar"){ analisarImportacao(); return; }
  if(alvo.id === "alvImpLimpar"){ limparTela(); return; }
  if(alvo.id === "alvImpTodas"){ marcarTodasLinhas(); return; }
  if(alvo.id === "alvImpGravar"){ gravarImportacao(alvo, repintarAposGravar); return; }

  /* relatório: abre as datas por apartamento do pavimento tocado */
  if(alvo.dataset.reldatas){ alternarDatasPav(alvo.dataset.reldatas); return; }
  if(alvo.dataset.mescopo){
    est.materialEscopo = alvo.dataset.mescopo;
    if(est.materialEscopo === "predio") recarregarConsumo();
    repintar();
    return;
  }
  if(alvo.dataset.apdel){ excluirApontamento(alvo); return; }
  if(alvo.dataset.apto !== undefined){
    alternarApto(alvo.dataset.apto);
    repintar();
    return;
  }
  if(alvo.id === "alvExpPav" || alvo.id === "alvExpPredio"){
    exportarMaterial(alvo.id === "alvExpPredio" ? "predio" : "pavimento", alvo);
    return;
  }
  if(alvo.id === "alvExpEquipes"){ exportarEquipes(lancamentosLidos(), alvo); return; }
  if(alvo.id === "alvRelImprimir"){ imprimirRelatorio(); return; }
  if(alvo.id === "alvRelExportar"){ exportarDoRelatorio(alvo); return; }
  if(alvo.id === "alvEqAdd"){ adicionarEquipe(alvo); return; }
  if(alvo.dataset.eqdel){ removerEquipe(alvo.dataset.eqdel); return; }
  if(alvo.id === "alvPerfAdd"){ adicionarPerfil(alvo); return; }
  if(alvo.dataset.perfdel){ removerPerfil(alvo.dataset.perfdel); return; }

  /* ---- lote ---- */
  if(alvo.dataset.selecionar){
    est.selecionando = !est.selecionando;
    if(!est.selecionando) limparSelecao();
    repintar();
    return;
  }
  if(alvo.id === "alvMarcarVisiveis"){
    visiveis().forEach(function(w){ est.selecao[w.id] = true; });
    repintar();
    return;
  }
  if(alvo.id === "alvLoteLimpar"){ limparSelecao(); repintar(); return; }
  if(alvo.id === "alvLoteMaterial"){ abrirMaterialLote(); return; }
  if(alvo.id === "alvLotePlanejar"){ abrirPlanejarLote(); return; }
  if(alvo.id === "alvLoteApontar"){ abrirApontarLote(); return; }
  if(alvo.id === "alvLoteRegistrar"){ registrarLote(alvo); return; }
  if(alvo.id === "alvLoteSalvarPlano"){ salvarPlanoLote(alvo); return; }
  if(alvo.dataset.lpct !== undefined){
    const v = Number(alvo.dataset.lpct);
    if($("#alvLotePct")) $("#alvLotePct").value = v;
    if($("#alvLotePctN")) $("#alvLotePctN").value = v;
    Array.prototype.forEach.call($("#alvFicha").querySelectorAll("[data-lpct]"), function(b){
      b.setAttribute("aria-pressed", String(Number(b.dataset.lpct) === v));
    });
    return;
  }

  if(alvo.id === "alvCortina" || alvo.id === "alvFechar"){ fecharFicha(); return; }
  if(alvo.id === "btnEntrar"){ fazerLogin(); return; }
  if(alvo.id === "btnEsqueci"){ esqueciSenha(); return; }
  if(alvo.id === "btnSalvarSenha"){ salvarNovaSenha(); return; }
  if(alvo.id === "btnSalvarCfg"){ salvarConfiguracao(); return; }
  if(alvo.id === "alvSair"){ sair().then(function(){ location.reload(); }); return; }
  if(alvo.id === "alvRegistrar"){ registrarApontamento(alvo); return; }
  if(alvo.id === "alvSalvarPlano"){ salvarPlanejamento(alvo); return; }

  if(alvo.dataset.pav){
    est.pav = alvo.dataset.pav; est.busca = "";
    est.materialEscopo = "pavimento";
    limparSelecao();   /* seleção não atravessa pavimento */
    guardarCfgLocal("pav", est.pav);
    repintar();
    window.scrollTo({ top:0, behavior:"smooth" });
    return;
  }
  if(alvo.dataset.aba){
    est.aba = alvo.dataset.aba;
    repintar();
    if(est.aba === "equipes") desenharEquipes();
    if(est.aba === "estoque") desenharEstoque(true);
    if(est.aba === "perdas") desenharPerdas(true);
    if(est.aba === "relatorio") recarregarRelatorio();
    return;
  }
  if(alvo.dataset.vista){
    est.vista = alvo.dataset.vista;
    guardarCfgLocal("vista", est.vista);
    repintar();
    return;
  }
  if(alvo.dataset.servico){
    est.servico = alvo.dataset.servico;
    guardarCfgLocal("servico", est.servico);
    if(!est.aberta) limparSelecao();
    repintar();
    if(est.aba === "equipes") desenharProducao();
    /* trocar de serviço dentro da ficha remonta a ficha, para o
       formulário passar a falar da unidade certa */
    if(est.aberta) abrirFicha(est.aberta);
    return;
  }
  if(alvo.dataset.zoom){
    const z = alvo.dataset.zoom;
    mudarZoom(z === "tudo" ? 1 : z === "mais" ? est.zoom*1.6 : est.zoom/1.6);
    return;
  }
  if(alvo.dataset.inverter){
    guardarCfgLocal("inverter", alternarInversao() ? "1" : "0");
    return;
  }
  if(alvo.dataset.filtro){ est.filtro = alvo.dataset.filtro; repintar(); return; }
  if(alvo.dataset.peca){
    /* no mosaico em modo de seleção o toque marca a peça;
       na planta e fora do modo, abre a ficha como sempre */
    if(est.selecionando && est.vista === "planta" && est.aba === "mapa"){
      /* pinos colados: as áreas de toque se sobrepõem, então vale o pino
         cujo centro está mais perto do dedo, não o que está por cima */
      const pino = pinoMaisPerto(ev, alvo);
      const id = pino.dataset.peca, marca = pino.dataset.marca;
      /* parede com vários pinos: acende só o tocado; a parede conta uma vez.
         Tocar noutro pino da mesma parede já marcada só muda o pino aceso. */
      if(est.selecao[id] && est.selecao[id] !== true && String(est.selecao[id]) !== String(marca))
        est.selecao[id] = String(marca);
      else alternarSelecao(id, marca);
      pintarPinos();
      desenharBarraLote();
      const bs = $("#alvSelecionar");
      if(bs) bs.textContent = quantasSelecionadas() ? "Sair da seleção (" + quantasSelecionadas() + ")" : "Cancelar seleção";
    } else if(est.selecionando && est.vista === "mosaico" && est.aba === "mapa"){
      alternarSelecao(alvo.dataset.peca);
      /* mexe só na peça tocada e na barra: redesenhar o pavimento
         inteiro a cada toque trava o celular num andar de 189 peças */
      const marcada = !!est.selecao[alvo.dataset.peca];
      alvo.classList.toggle("escolhida", marcada);
      alvo.setAttribute("aria-pressed", String(marcada));
      let visto = alvo.querySelector(".alv-bloco__check");
      if(marcada && !visto){
        visto = document.createElement("span");
        visto.className = "alv-bloco__check";
        visto.setAttribute("aria-hidden", "true");
        visto.textContent = "✓";
        alvo.appendChild(visto);
      }
      if(!marcada && visto) visto.remove();
      desenharBarraLote();
      const bs = $("#alvSelecionar");
      if(bs) bs.textContent = quantasSelecionadas() ? "Sair da seleção (" + quantasSelecionadas() + ")" : "Cancelar seleção";
    } else {
      abrirFicha(alvo.dataset.peca);
    }
    return;
  }

  if(alvo.dataset.pct !== undefined){
    const v = Number(alvo.dataset.pct);
    const w = est.porId[est.aberta];
    if(!w) return;
    const r = $("#alvPct"); if(r) r.value = v;
    const n = $("#alvPctN"); if(n) n.value = v;
    const m = $("#alvM2");
    if(m && temPrevisto(w)) m.value = (previsto(w)*v/100).toFixed(2);
    Array.prototype.forEach.call($("#alvFicha").querySelectorAll("[data-pct]"), function(b){
      b.setAttribute("aria-pressed", String(Number(b.dataset.pct) === v));
    });
    return;
  }
});

document.addEventListener("input", function(ev){
  const w = est.porId[est.aberta];
  const alvo = ev.target;

  if(alvo.id === "alvPct" && w){
    const v = Number(alvo.value);
    if($("#alvPctN")) $("#alvPctN").value = v;
    if($("#alvM2") && temPrevisto(w)) $("#alvM2").value = (previsto(w)*v/100).toFixed(2);
    Array.prototype.forEach.call($("#alvFicha").querySelectorAll("[data-pct]"), function(b){
      b.setAttribute("aria-pressed", String(Number(b.dataset.pct) === v));
    });
  }
  if(alvo.id === "alvPctN" && w){
    const v = Math.max(0, Math.min(100, Number(alvo.value) || 0));
    if($("#alvPct")) $("#alvPct").value = v;
    if($("#alvM2") && temPrevisto(w)) $("#alvM2").value = (previsto(w)*v/100).toFixed(2);
  }
  if(alvo.id === "alvM2" && w && temPrevisto(w)){
    const base = previsto(w);
    const m = Math.max(0, Math.min(base, Number(alvo.value) || 0));
    const v = Math.round(m/base*100);
    if($("#alvPct")) $("#alvPct").value = v;
    if($("#alvPctN")) $("#alvPctN").value = v;
  }
  if(alvo.id === "alvLotePct"){
    const v = Number(alvo.value);
    if($("#alvLotePctN")) $("#alvLotePctN").value = v;
    Array.prototype.forEach.call($("#alvFicha").querySelectorAll("[data-lpct]"), function(b){
      b.setAttribute("aria-pressed", String(Number(b.dataset.lpct) === v));
    });
  }
  if(alvo.id === "alvLotePctN"){
    const v = Math.max(0, Math.min(100, Number(alvo.value) || 0));
    if($("#alvLotePct")) $("#alvLotePct").value = v;
  }
  /* cadastro de equipe: mostra como o ponto e vírgula está sendo
     lido, para ninguém descobrir só depois de gravar */
  if(alvo.id === "alvEqNome" || alvo.id === "alvEqServ"){
    const p = $("#alvEqPreview");
    if(p){
      const prof = listaDePessoas(($("#alvEqNome") || {}).value);
      const serv = listaDePessoas(($("#alvEqServ") || {}).value);
      p.className = "alv-msg";
      p.innerHTML = (prof.length || serv.length)
        ? "Vai gravar " + esc(composicao({ nome: prof.join("; "), serventes: serv.join("; ") })) +
          ": <b>" + esc(prof.join(" · ") || "—") + "</b>" +
          (serv.length ? " e " + esc(serv.join(" · ")) : "")
        : "Mais de um nome? Separe por <b>ponto e vírgula</b>. " +
          "Os profissionais são o nome da equipe na hora de apontar.";
    }
  }
  if(alvo.id === "alvBusca"){
    est.busca = alvo.value;
    if(est.vista === "planta"){
      pintarPinos();
      const q = est.busca.trim().toUpperCase();
      const casa = (est.porPavimento[est.pav] || []).filter(function(x){ return x.codigo.indexOf(q) !== -1; });
      if(q.length >= 4 && casa.length === 1) irAtePeca(casa[0].codigo);
    } else {
      desenharMosaico();
    }
  }
});

document.addEventListener("change", function(ev){
  const sel = ev.target;

  /* período da produção: em change, não em input — redesenhar a cada
     tecla tiraria o foco do campo de data no meio da digitação */
  if(sel.id === "alvPerDe" || sel.id === "alvPerAte"){
    est.periodoDe = ($("#alvPerDe") && $("#alvPerDe").value) || "";
    est.periodoAte = ($("#alvPerAte") && $("#alvPerAte").value) || "";
    desenharProducao();
    return;
  }
  /* o mesmo período, escolhido no relatório */
  if(sel.id === "alvRelDe" || sel.id === "alvRelAte"){
    est.periodoDe = ($("#alvRelDe") && $("#alvRelDe").value) || "";
    est.periodoAte = ($("#alvRelAte") && $("#alvRelAte").value) || "";
    desenharRelatorio();
    return;
  }

  /* intervalo do apontamento: mantém as duas pontas coerentes e diz
     quantos dias de trabalho o lançamento está cobrindo */
  if(sel.id === "alvDataIni" || sel.id === "alvData")
    return ajustarIntervalo("alvDataIni", "alvData", "alvDias", sel.id);
  if(sel.id === "alvLoteDataIni" || sel.id === "alvLoteData")
    return ajustarIntervalo("alvLoteDataIni", "alvLoteData", "alvLoteDias", sel.id);

  /* "Outra (digitar)" na lista de equipes revela o campo livre */
  if(!sel || !sel.dataset || !sel.dataset.equipeSel) return;
  const caixa = $("#" + sel.dataset.equipeSel + "-box");
  if(!caixa) return;
  const livre = sel.value === "__outra";
  caixa.classList.toggle("oculto", !livre);
  if(livre){ const c = $("#" + sel.dataset.equipeSel); if(c) c.focus(); }
});

/* ------------------------------------------------------------
   Intervalo do apontamento

   Quem mexe numa ponta arrasta a outra se elas se cruzarem — é o
   que a pessoa quis dizer, e evita o erro "o começo está depois do
   término" só porque ela mudou o campo de baixo primeiro.
   ------------------------------------------------------------ */
function ajustarIntervalo(idIni, idFim, idAviso, mexido){
  const ini = $("#" + idIni), fim = $("#" + idFim), aviso = $("#" + idAviso);
  if(!ini || !fim) return;
  if(ini.value && fim.value && ini.value > fim.value){
    if(mexido === idIni) fim.value = ini.value; else ini.value = fim.value;
  }
  ini.max = fim.value || hojeISO();
  if(!aviso) return;
  const d = diasDoIntervalo(ini.value, fim.value);
  aviso.className = "alv-msg";
  aviso.textContent = d <= 1 ? "Um dia de trabalho."
    : d + " dias de trabalho — é o que entra na conta de " + unidade() + "/dia da equipe.";
}

document.addEventListener("keydown", function(ev){
  if(ev.key === "Escape" && est.aberta) fecharFicha();
  if(ev.key === "Enter" && $("#btnEntrar")) fazerLogin();
  if(ev.key === "Enter" && $("#btnSalvarSenha")) salvarNovaSenha();
});

let tempoResize;
window.addEventListener("resize", function(){
  clearTimeout(tempoResize);
  tempoResize = setTimeout(function(){ if(est.vista === "planta") aplicarZoom(); }, 180);
});
/* o giro do aparelho muda a largura depois do evento: espera o layout assentar */
window.addEventListener("orientationchange", function(){
  setTimeout(function(){ if(est.vista === "planta") aplicarZoom(); }, 320);
});

/* ---------- equipes ---------- */
async function adicionarEquipe(botao){
  const campoProf = $("#alvEqNome"), campoServ = $("#alvEqServ"), msg = $("#alvEqMsg");
  /* o texto vai gravado na forma canônica — "Matias; Severino" —
     porque é ele que o apontamento guarda para dizer quem executou */
  const nome = textoDePessoas(campoProf && campoProf.value);
  const serventes = textoDePessoas(campoServ && campoServ.value);
  function diz(t, erro){ if(msg){ msg.className = "alv-msg" + (erro ? " erro" : ""); msg.textContent = t; } }

  if(!nome){
    diz("Escreva ao menos um profissional. Mais de um, separe por ponto e vírgula.", true);
    if(campoProf) campoProf.focus();
    return;
  }
  const repetida = est.equipes.some(function(e){
    return textoDePessoas(e.nome).toLowerCase() === nome.toLowerCase();
  });
  if(repetida){ diz("Já existe uma equipe com esses profissionais.", true); return; }
  /* o mesmo nome dos dois lados quase sempre é engano */
  const cruzados = listaDePessoas(serventes).filter(function(s){
    return listaDePessoas(nome).some(function(p){ return p.toLowerCase() === s.toLowerCase(); });
  });
  if(cruzados.length){
    diz("\"" + cruzados.join("\", \"") + "\" está nos dois campos. Cada pessoa entra de um lado só.", true);
    return;
  }

  botao.disabled = true;
  diz("Gravando…");
  try{
    const nova = await gravarEquipe({ nome: nome, serventes: serventes });
    est.equipes.push(nova);
    est.equipes.sort(function(a,b){ return a.nome.localeCompare(b.nome, "pt-BR"); });
    desenharEquipes();
    aviso("Equipe de " + composicao(nova) + " cadastrada: " + nome + ".");
  }catch(e){
    diz(erroDeEquipe(e), true);
  }finally{
    botao.disabled = false;
  }
}

async function removerEquipe(id){
  const equipe = est.equipes.find(function(e){ return String(e.id) === String(id); });
  if(!equipe) return;
  try{
    await apagarEquipe(id);
    est.equipes = est.equipes.filter(function(e){ return String(e.id) !== String(id); });
    desenharEquipes();
    aviso("Equipe \"" + equipe.nome + "\" removida. Os apontamentos dela continuam no histórico.");
  }catch(e){
    aviso(erroDeEquipe(e), "erro");
  }
}

/* ---------- perfis de acesso ---------- */
async function adicionarPerfil(botao){
  const email = (($("#alvPerfEmail") || {}).value || "").trim().toLowerCase();
  const nome = (($("#alvPerfNome") || {}).value || "").trim();
  const papel = (($("#alvPerfPapel") || {}).value || "apontador");
  const msg = $("#alvPerfMsg");
  function diz(t, erro){ if(msg){ msg.className = "alv-msg" + (erro ? " erro" : ""); msg.textContent = t; } }

  if(!email || email.indexOf("@") < 1){ diz("Escreva o e-mail do usuário.", true); return; }
  if(est.perfis.some(function(p){ return String(p.email||"").toLowerCase() === email; })){
    diz("Esse e-mail já tem perfil.", true); return;
  }
  botao.disabled = true;
  diz("Gravando…");
  try{
    const novo = await gravarPerfil({ email: email, nome: nome, papel: papel });
    est.perfis.push(novo);
    est.perfis.sort(function(a,b){ return String(a.nome||a.email).localeCompare(String(b.nome||b.email), "pt-BR"); });
    if(email === est.meuEmail){ est.papel = novo.papel; est.podeGravar = novo.papel !== "gestor"; }
    desenharPerfis();
    aviso("Perfil de " + (nome || email) + " criado como " + papel + ".");
  }catch(e){
    diz(erroDePerfil(e), true);
  }finally{
    botao.disabled = false;
  }
}

async function removerPerfil(id){
  const p = est.perfis.find(function(x){ return String(x.id) === String(id); });
  if(!p) return;
  try{
    await apagarPerfil(id);
    est.perfis = est.perfis.filter(function(x){ return String(x.id) !== String(id); });
    desenharPerfis();
    aviso("Perfil de " + (p.nome || p.email) + " removido. A conta no Supabase continua existindo.");
  }catch(e){
    aviso(erroDePerfil(e), "erro");
  }
}

function erroDePerfil(e){
  const t = String((e && (e.message || e.hint || e.details)) || e || "");
  if(/relation .* does not exist|schema cache|alvenaria_perfis/i.test(t))
    return "A tabela de perfis ainda não existe. Rode migracoes/002_perfis.sql no Supabase.";
  if(/duplicate key|unique/i.test(t)) return "Esse e-mail já tem perfil.";
  if(/row-level security|permission denied|violates/i.test(t))
    return "Só um administrador pode mexer nos perfis.";
  if(/Failed to fetch|NetworkError/i.test(t)) return "Sem conexão. Tente de novo.";
  return "Não gravou: " + t;
}

function erroDeEquipe(e){
  const t = String((e && (e.message || e.hint || e.details)) || e || "");
  if(/serventes/i.test(t))
    return "Falta a migração 005_equipe_pessoas.sql no Supabase: a tabela de equipes ainda não tem a coluna de serventes.";
  if(/relation .* does not exist|schema cache|alvenaria_equipes/i.test(t))
    return "A tabela de equipes ainda não existe no banco. Rode migracoes/001_alvenaria.sql no Supabase.";
  if(/duplicate key|unique/i.test(t)) return "Já existe uma equipe com esses profissionais.";
  if(/row-level security|permission denied/i.test(t)) return "Seu usuário não tem permissão para gravar.";
  if(/Failed to fetch|NetworkError/i.test(t)) return "Sem conexão. Tente de novo quando o sinal voltar.";
  return "Não gravou: " + t;
}

function salvarConfiguracao(){
  const url = ($("#cfgUrl").value || "").trim().replace(/\/+$/, "");
  const chave = ($("#cfgChave").value || "").trim();
  const problema = problemaConfig(url, chave);
  if(problema){ telaConfiguracao(problema); return; }
  guardarCfgLocal("url", url);
  guardarCfgLocal("chave", chave);
  location.reload();
}

/* ---------- arranque ---------- */
(async function(){
  try{
    const v = cfgLocal("vista", "");
    if(v === "planta" || v === "mosaico") est.vista = v;
    const sv = cfgLocal("servico", "");
    if(sv === "elevacao" || sv === "marcacao" || sv === "faixa") est.servico = sv;
    est.inverter = cfgLocal("inverter", "1") !== "0";
    const p = cfgLocal("pav", "");

    await carregarCatalogo();
    if(p && est.pavPorCodigo[p]) est.pav = p;
    else est.pav = "TE";
    /* no celular a planta inteira não diz nada: começa aproximada */
    est.zoom = window.innerWidth < 700 ? 4 : 3;
    repintar();
  }catch(e){
    $("#alvAviso").classList.remove("oculto");
    $("#alvAviso").innerHTML = "<strong>Atenção.</strong> Não foi possível carregar o catálogo da alvenaria (" +
      esc(String(e && e.message || e)) + "). Confira se a pasta assets foi publicada inteira.";
    destravar();
    return;
  }

  const problema = problemaConfig(URL_SB, CHAVE_SB);
  if(problema){ telaConfiguracao(problema); return; }

  try{ conectar(); }
  catch(e){
    est.aviso = "A biblioteca do Supabase não carregou. A planta funciona; o apontamento não.";
    destravar(); repintar(); return;
  }

  const u = await sessaoAtual();
  if(LINK_EMAIL.recuperar && u){ telaNovaSenha(); return; }
  if(LINK_EMAIL.erro){
    limparEndereco();
    if(!u){
      telaLogin("O link do e-mail expirou ou já foi usado. Peça outro em \"Esqueci minha senha\".");
      return;
    }
  }
  if(!u){ telaLogin(); return; }
  destravar();
  await carregarDaNuvem();
})();
