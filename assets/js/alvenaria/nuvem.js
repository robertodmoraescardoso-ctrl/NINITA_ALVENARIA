import { SUPABASE_URL, SUPABASE_CHAVE } from "../../../config.js";

/* ------------------------------------------------------------
   NUVEM — conexão, login e gravação da alvenaria

   Projeto Supabase próprio desta obra: banco, usuários e chaves
   só da alvenaria. As chaves de aparelho ficam com prefixo alv_
   para não colidir com outro sistema no mesmo navegador.
   ------------------------------------------------------------ */

export let sb = null;
export let usuario = null;

export function cfgLocal(nome, padrao){
  try { return localStorage.getItem("alv_" + nome) || padrao; } catch(e){ return padrao; }
}
export function guardarCfgLocal(nome, valor){
  try { localStorage.setItem("alv_" + nome, valor); } catch(e){}
}

export const URL_SB   = cfgLocal("url", SUPABASE_URL);
export const CHAVE_SB = cfgLocal("chave", SUPABASE_CHAVE);

function ehServiceRole(k){
  const partes = String(k || "").trim().split(".");
  if(partes.length !== 3) return false;
  try {
    const carga = JSON.parse(atob(partes[1].replace(/-/g, "+").replace(/_/g, "/")));
    return carga && carga.role === "service_role";
  } catch(e){ return false; }
}

/* Mesmas checagens do sistema de serviços: a chave secreta e a
   service_role dão acesso total ao banco e nunca ficam num site. */
export function problemaConfig(url, chave){
  const u = String(url || "").trim();
  const k = String(chave || "").trim();
  if(!u || u.indexOf("COLE") === 0)
    return "Falta a URL do projeto Supabase (formato https://<ref>.supabase.co).";
  if(/\/rest\/v1/i.test(u))
    return "A URL não pode terminar em /rest/v1/. Use só https://<ref>.supabase.co.";
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(u))
    return "A URL \"" + u + "\" não está no formato https://<ref>.supabase.co.";
  if(/^sb_secret_/.test(k) || ehServiceRole(k))
    return "Essa é a chave secreta, que só pode ser usada em servidor. Use a Publishable key.";
  if(!k)
    return "Falta a chave publicável (Publishable key, começa com sb_publishable_).";
  if(!(/^sb_publishable_.{20,}$/.test(k) || (/^eyJ/.test(k) && k.length > 40)))
    return "A chave não está no formato esperado: deve começar com sb_publishable_.";
  return "";
}

export function conectar(){
  if(!window.supabase) throw new Error("A biblioteca do Supabase não carregou.");
  sb = window.supabase.createClient(String(URL_SB).trim(), String(CHAVE_SB).trim(), {
    auth: { persistSession: true, autoRefreshToken: true }
  });
}

export async function sessaoAtual(){
  const r = await sb.auth.getSession();
  usuario = (r.data && r.data.session && r.data.session.user) || null;
  return usuario;
}

export async function entrar(email, senha){
  const r = await sb.auth.signInWithPassword({ email: email, password: senha });
  if(r.error) throw r.error;
  guardarCfgLocal("email", email);
  usuario = r.data.user;
  return usuario;
}

/* manda o e-mail de recuperação; o link volta para esta mesma página,
   que abre a tela de nova senha. O endereço precisa estar em
   Authentication → URL Configuration → Redirect URLs no Supabase. */
export async function pedirRecuperacao(email){
  const volta = location.origin + location.pathname;
  const r = await sb.auth.resetPasswordForEmail(email, { redirectTo: volta });
  if(r.error) throw r.error;
  guardarCfgLocal("email", email);
}

/* troca a senha de quem entrou pelo link de recuperação */
export async function trocarSenha(senha){
  const r = await sb.auth.updateUser({ password: senha });
  if(r.error) throw r.error;
  usuario = r.data.user;
  return usuario;
}

export async function sair(){
  try { await sb.auth.signOut(); } catch(e){}
  usuario = null;
}

/* ---------- leitura ---------- */

/* último apontamento de cada parede (visão alvenaria_atual) */
export async function lerSituacao(){
  const r = await sb.from("alvenaria_atual").select("*");
  if(r.error) throw r.error;
  return r.data || [];
}

export async function lerPlano(){
  const r = await sb.from("alvenaria_plano").select("*").is("excluido_em", null);
  if(r.error) throw r.error;
  return r.data || [];
}

/* devolve os dois serviços juntos: a ficha mostra o histórico
   inteiro da peça, com o serviço marcado em cada linha */
export async function lerHistorico(pavimento, parede){
  const r = await sb.from("alvenaria_apontamentos")
    .select("*")
    .eq("pavimento", pavimento).eq("parede", parede)
    .is("excluido_em", null)
    .order("data", { ascending:false })
    .order("criado_em", { ascending:false });
  if(r.error) throw r.error;
  return r.data || [];
}

export async function lerApontamentos(){
  const r = await sb.from("alvenaria_apontamentos")
    .select("pavimento,parede,servico,data_inicio,data,percentual,area_m2,metros_m,equipe,autor,criado_em")
    .is("excluido_em", null)
    .order("data", { ascending:true })
    .order("criado_em", { ascending:true });
  if(r.error) throw r.error;
  return r.data || [];
}

/* ---------- perfis de acesso ---------- */

export async function lerPerfis(){
  const r = await sb.from("alvenaria_perfis")
    .select("id,email,nome,papel,ativo,observacao")
    .is("excluido_em", null)
    .order("nome");
  if(r.error) throw r.error;
  return r.data || [];
}

export async function gravarPerfil(p){
  if(p.id){
    const r = await sb.from("alvenaria_perfis").update({
      email: String(p.email || "").trim().toLowerCase(),
      nome: p.nome || "", papel: p.papel, ativo: p.ativo !== false,
      observacao: p.observacao || "", atualizado_em: new Date().toISOString()
    }).eq("id", p.id).select().single();
    if(r.error) throw r.error;
    return r.data;
  }
  const r = await sb.from("alvenaria_perfis").insert({
    email: String(p.email || "").trim().toLowerCase(),
    nome: p.nome || "", papel: p.papel || "apontador", observacao: p.observacao || ""
  }).select().single();
  if(r.error) throw r.error;
  return r.data;
}

export async function apagarPerfil(id){
  const r = await sb.from("alvenaria_perfis")
    .update({ excluido_em: new Date().toISOString() })
    .eq("id", id);
  if(r.error) throw r.error;
}

/* ---------- equipes ---------- */

export async function lerEquipes(){
  const r = await sb.from("alvenaria_equipes")
    .select("id,nome,serventes,empresa,observacao,ativa")
    .is("excluido_em", null)
    .order("nome");
  if(r.error) throw r.error;
  return r.data || [];
}

/* nome = os profissionais, separados por ponto e vírgula; é a
   identidade da equipe e o que o apontamento guarda */
export async function gravarEquipe(e){
  if(e.id){
    const r = await sb.from("alvenaria_equipes").update({
      nome: e.nome, serventes: e.serventes || "",
      empresa: e.empresa || "", observacao: e.observacao || "",
      ativa: e.ativa !== false, atualizado_em: new Date().toISOString()
    }).eq("id", e.id).select().single();
    if(r.error) throw r.error;
    return r.data;
  }
  const r = await sb.from("alvenaria_equipes").insert({
    nome: e.nome, serventes: e.serventes || "", observacao: e.observacao || ""
  }).select().single();
  if(r.error) throw r.error;
  return r.data;
}

/* exclusão lógica: a equipe some da lista, mas os apontamentos
   que ela já assinou continuam dizendo o nome dela */
export async function apagarEquipe(id){
  const r = await sb.from("alvenaria_equipes")
    .update({ excluido_em: new Date().toISOString() })
    .eq("id", id);
  if(r.error) throw r.error;
}

/* ---------- gravação ---------- */

export async function gravarApontamento(ap){
  const r = await sb.from("alvenaria_apontamentos").insert({
    pavimento : ap.pavimento,
    parede    : ap.parede,
    servico   : ap.servico || "elevacao",
    /* o intervalo: começou em data_inicio, terminou/foi medido em data */
    data_inicio: ap.data_inicio || ap.data,
    data      : ap.data,
    percentual: ap.percentual,
    area_m2   : (ap.area_m2 === null || ap.area_m2 === undefined) ? null : ap.area_m2,
    metros_m  : (ap.metros_m === null || ap.metros_m === undefined) ? null : ap.metros_m,
    equipe    : ap.equipe || "",
    observacao: ap.observacao || "",
    autor     : (usuario && usuario.email) || ""
  }).select().single();
  if(r.error) throw r.error;
  return r.data;
}

/* Exclusão lógica, como a das equipes: a linha continua no banco
   com excluido_em preenchido, some da visão e das leituras, e dá
   para trazer de volta no SQL se tiver sido engano. Não existe
   DELETE em lugar nenhum deste sistema — medição apagada de
   verdade não se audita depois. */
export async function apagarApontamento(id){
  const r = await sb.from("alvenaria_apontamentos")
    .update({ excluido_em: new Date().toISOString() })
    .eq("id", id)
    .is("excluido_em", null)
    .select("id");
  if(r.error) throw r.error;
  if(!r.data || !r.data.length)
    throw new Error("O lançamento não foi encontrado ou já tinha sido excluído.");
  return r.data[0];
}

/* Sem upsert: o índice único é parcial (where excluido_em is null)
   e o ON CONFLICT do PostgREST não sabe lidar com isso. */
export async function gravarPlano(p){
  if(p.id){
    const r = await sb.from("alvenaria_plano").update({
      responsavel  : p.responsavel || "",
      inicio       : p.inicio || null,
      fim          : p.fim || null,
      observacao   : p.observacao || "",
      atualizado_em: new Date().toISOString()
    }).eq("id", p.id).select().single();
    if(r.error) throw r.error;
    return r.data;
  }
  const r = await sb.from("alvenaria_plano").insert({
    pavimento  : p.pavimento,
    parede     : p.parede,
    responsavel: p.responsavel || "",
    inicio     : p.inicio || null,
    fim        : p.fim || null,
    observacao : p.observacao || ""
  }).select().single();
  if(r.error) throw r.error;
  return r.data;
}

/* ---------- estoque central de blocos (migração 006) ---------- */

export async function lerEstoque(){
  const r = await sb.from("alvenaria_estoque")
    .select("id,tipo,data,sku,pallets,avulsos,blocos_por_pallet,blocos,pavimento,apartamento,observacao,autor,criado_em")
    .is("excluido_em", null)
    .order("data", { ascending:true })
    .order("criado_em", { ascending:true });
  if(r.error) throw r.error;
  return r.data || [];
}

/* várias linhas de uma vez: um recebimento costuma trazer vários SKUs */
export async function gravarEstoque(linhas){
  const autor = (usuario && usuario.email) || "";
  const r = await sb.from("alvenaria_estoque")
    .insert(linhas.map(function(l){
      return { tipo: l.tipo, data: l.data, sku: l.sku, pallets: l.pallets, avulsos: l.avulsos || 0,
               pavimento: l.pavimento || "", apartamento: l.apartamento || "",
               blocos_por_pallet: l.blocos_por_pallet, observacao: l.observacao || "", autor: autor };
    }))
    .select("id");
  if(r.error) throw r.error;
  return r.data || [];
}

/* exclusão lógica, como a dos apontamentos */
export async function apagarMovimento(id){
  const r = await sb.from("alvenaria_estoque")
    .update({ excluido_em: new Date().toISOString() })
    .eq("id", id)
    .is("excluido_em", null)
    .select("id");
  if(r.error) throw r.error;
  if(!r.data || !r.data.length) throw new Error("O lançamento não foi encontrado ou já tinha sido excluído.");
  return r.data[0];
}

/* ---------- pedidos de blocos — kanban de reposição (migração 008) ---------- */

export async function lerPedidos(){
  const r = await sb.from("alvenaria_pedidos")
    .select("id,data,sku,pallets,blocos_por_pallet,status,previsao,observacao,autor,criado_em")
    .is("excluido_em", null)
    .order("data", { ascending:true })
    .order("criado_em", { ascending:true });
  if(r.error) throw r.error;
  return r.data || [];
}

export async function gravarPedidos(linhas){
  const autor = (usuario && usuario.email) || "";
  const r = await sb.from("alvenaria_pedidos")
    .insert(linhas.map(function(l){
      return { data: l.data, sku: l.sku, pallets: l.pallets, blocos_por_pallet: l.blocos_por_pallet,
               status: "pedido", previsao: l.previsao || null, observacao: l.observacao || "", autor: autor };
    }))
    .select("id");
  if(r.error) throw r.error;
  return r.data || [];
}

export async function atualizarPedido(id, campos){
  const r = await sb.from("alvenaria_pedidos")
    .update(Object.assign({}, campos, { atualizado_em: new Date().toISOString() }))
    .eq("id", id).is("excluido_em", null).select("id");
  if(r.error) throw r.error;
  if(!r.data || !r.data.length) throw new Error("O pedido não foi encontrado.");
  return r.data[0];
}

/* cancelar = exclusão lógica */
export async function cancelarPedido(id){
  return atualizarPedido(id, { excluido_em: new Date().toISOString() });
}
