-- ============================================================
-- MIGRAÇÃO 009 — FAIXA COMO SERVIÇO PRÓPRIO
-- Villa Ninita · Poço da Panela · Rio Ave
--
-- O QUE FAZ
--   A faixa vem antes da marcação e se mede igual a ela, em metro
--   linear (metros_m). Esta migração só deixa o banco aceitar
--   servico = 'faixa' nos apontamentos. A visão alvenaria_atual
--   já separa por serviço (migração 003) e não muda.
--
--   Nada é apagado nem alterado nos lançamentos que já existem.
--
-- COMO RODAR
--   Supabase > SQL Editor > New query > cole este arquivo > Run.
--   Deve aparecer "Success. No rows returned". Pode rodar de novo.
-- ============================================================

alter table public.alvenaria_apontamentos
  drop constraint if exists alvenaria_apont_servico_valido;

alter table public.alvenaria_apontamentos
  add constraint alvenaria_apont_servico_valido
  check (servico in ('faixa', 'marcacao', 'elevacao'));
