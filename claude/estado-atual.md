# Estado atual do projeto — passagem de contexto

> Documento de entrada para uma nova sessão. Leia este arquivo primeiro; ele resume tudo o que
> foi feito, onde está cada coisa e o que falta. Detalhes e números de cada decisão estão em
> `claude/decisoes.md` (fonte da verdade — **onde `plano.md` e `decisoes.md` divergirem, vale
> `decisoes.md`**; o plano foi escrito antes dos testes reais e cita Neon, Docker, TimescaleDB
> e CONAB, que foram trocados/cortados).
>
> Última atualização: **14/12/2026** (5ª sessão): **apresentação final preparada** — deck para
> **10 min** com demonstração ao vivo do painel; slides cortados ficam como reserva no fim (artifact "Apresentação final – pipeline de dados do agronegócio",
> https://claude.ai/artifact/CqaF8f3Ya24oEu3QeiyzsZ) e roteiro (Claude Doc "Roteiro da apresentação
> final", https://claude.ai/artifact/LF7MG5n9NE6rf9X8U1BHgM). **Comparação k-fold embaralhado ×
> temporal feita** (`python -m agro_pipeline kfold`, resultados em `docs/experimento/kfold/` e em
> `decisoes.md`, 14/12). Commits `9e2b06a` e `ae18666` enviados (painel de 24/10 + relatório).
> **Urgente:** o GitHub desativou o cron em 14/12 (`disabled_inactivity`); o push não reativa —
> Pedro precisa clicar em Actions → Coleta diária → Enable workflow. **Pendente:** 11 valores de
> precipitação NASA inflados (×24) de 11–18/09/2026 no banco (ver `decisoes.md`, 06/12); o
> Relatório Final (06/12) ainda diz que a k-fold não foi feita.

---

## 1. O projeto em 30 segundos

- **Quem:** Pedro Amaral, Ciência da Computação, PUC Minas (Poços de Caldas). Orientador:
  Prof. Leonardo Melo.
- **O quê:** Estágio Obrigatório (pré-TCC). **Entrega em 20/10/2026.**
- **Objetivo final do TCC:** prever preços agrícolas com ML. **Nesta etapa:** a infraestrutura
  de dados — pipeline automatizado que coleta, valida, versiona e guarda dados públicos de
  preço (soja, milho), câmbio (PTAX) e clima (NASA POWER), mais **um** experimento baseline
  para provar que o dataset serve para previsão.
- **Fora do escopo (cortado pelo orientador):** modelo otimizado/produtizado, frete/preço
  líquido por praça, motor de decisão de venda, dashboard de produto. O painel Streamlit
  (publicado, privado) é **ferramenta de apoio** para mostrar ETL e qualidade ao orientador.
- **Pedro prefere:** respostas em pt-BR; ver resultados verificados com números; decisões
  registradas para virar texto do relatório; aprovar antes de commits de etapas grandes.

## 2. Arquitetura

```
 fontes públicas                      pipeline (Python, src/agro_pipeline)                Supabase (Postgres 17)
 ───────────────                      ────────────────────────────────────                ──────────────────────
 CEPEA planilha .xls ─┐               Tarefa.buscar()  ──► coleta (payload bruto JSONB)
 CEPEA via agrobr ────┤  com retry    Tarefa.transformar() (pura)
 BCB PTAX via agrobr ─┼─────────────► validar()  (rejeita + conta motivos)
 NASA POWER via agrobr┘               gravar_observacoes() ─► observacao (serie, data, valor)
                                                           └► observacao_revisao (valor mudou)
                                      executar_checagens() ─► checagem_qualidade
                                      execucao (1 linha por rodada: status, ambiente, versão)
                                                                  │
 GitHub Actions: todo dia 22:00 UTC (19h BRT) ──► run            ▼
 painel/ (Streamlit local) ◄──────────────────────────── vw_dataset_diario (1 linha/dia,
                                                          1 coluna/série) ──► ML (bloco 7)
```

**Ideias centrais (explicar no relatório):**
1. **Modelo longo:** `serie` (catálogo) + `observacao` (serie_id, data, valor). Nova fonte ou
   frequência não muda schema; regras de qualidade valem para todas as séries.
2. **Catálogo em código** (`catalogo.py`) é a fonte da verdade; `init-db` sincroniza no banco.
   Cada série carrega os parâmetros das regras (calendário, limites físicos, faixa típica,
   defasagem máxima).
3. **Camada bruta:** todo payload recebido fica em `coleta.payload` → rastreabilidade e
   reprocessamento sem depender da fonte.
4. **Idempotência:** upsert só altera valor que mudou; mudança vira linha em
   `observacao_revisao`. Rodar duas vezes não muda nada (comprovado).
5. **Falhas isoladas por tarefa:** uma fonte quebrada não derruba as outras (execução
   `parcial`); retry 3× com backoff; CLI sai com código 1 → e-mail do GitHub.
6. **Validação ≠ qualidade:** validação de entrada **rejeita** linhas (nulo, futura, fora do
   limite físico, unidade/praça divergente, duplicada); checagens de qualidade **só alertam**
   sobre o que já está gravado (gaps, defasagem, saltos, repetidos, faixa típica).
7. **CEPEA híbrido:** agrobr só traz ~15 dias úteis → histórico pela planilha oficial; diário
   pelo agrobr; fallback automático para a planilha se o agrobr falhar.

## 3. Mapa do código

| Caminho | Papel |
|---|---|
| `src/agro_pipeline/catalogo.py` | 3 fontes, 25 séries (2 preço, 2 câmbio, 21 clima = 3 pontos × 7 variáveis), parâmetros de qualidade, `NAO_PUBLICA` (CEPEA não publica 24/12 e 31/12) |
| `src/agro_pipeline/config.py` | lê `.env`; normaliza `DATABASE_URL` (driver psycopg, `sslmode=require`); `hoje()` em America/Sao_Paulo; `versao_codigo()` |
| `src/agro_pipeline/collectors/base.py` | `Tarefa` (interface), `Busca`, `com_retry`, `FalhaBusca` |
| `src/agro_pipeline/collectors/cepea.py` | `TarefaCepea` híbrida; `ler_planilha` (xls com OLE corrompido → `ignore_workbook_corruption`); grava `proveniencia` do agrobr |
| `src/agro_pipeline/collectors/bcb.py` | `TarefaPtax` (datas dd/mm/aaaa; se houver 2 boletins no dia, fica o último) |
| `src/agro_pipeline/collectors/nasa_power.py` | `TarefaNasaPower` por ponto; `sobreposicao_dias = 30` |
| `src/agro_pipeline/validacao.py` | `validar(df, hoje)` → (válidas, rejeições por motivo) |
| `src/agro_pipeline/db/schema.sql` | tabelas + `vw_observacao`; RLS ligado (Supabase expõe `public` na API) |
| `src/agro_pipeline/db/inicializar.py` | aplica schema, sincroniza catálogo, **gera `vw_dataset_diario` a partir do catálogo** |
| `src/agro_pipeline/db/repositorio.py` | execuções, coletas, `gravar_observacoes` (COPY → staging → revisões → upsert) |
| `src/agro_pipeline/pipeline.py` | `executar()`: janela por tarefa, coleta, validação, gravação, checagens |
| `src/agro_pipeline/quality/checks.py` | regras de qualidade, calendário B3 (`holidays.financial_holidays("BVMF")`), `resumir()` |
| `src/agro_pipeline/cli.py` | `init-db`, `run`, `backfill`, `qualidade`, `experimento`, `criar-usuario-painel`; resumo no `GITHUB_STEP_SUMMARY` |
| `src/agro_pipeline/ml/` | experimento: `features.py` (sem vazamento, clima com 5 dias de atraso, `nome_feature`), `experimento.py` (walk-forward, previsão futura com faixa 80%, métricas, `resultados.md`), `persistencia.py` (grava tabelas `ml_*`), `graficos.py` (PNG do relatório) |
| `docs/experimento/` | resultados gerados do experimento (tabelas, CSVs, 3 figuras) |
| `painel/` | Streamlit: `app.py` (navegação; lê `st.secrets` e importa de `src/`), `dados.py`, `estilo.py`, `requirements.txt` (nuvem), `paginas/{sobre,operacao,qualidade,exploracao,previsao}.py` (página Previsão lê as tabelas `ml_*`) |
| `tests/unit/` | 30 testes (catálogo, coletores, validação, qualidade, ML/não vazamento); `tests/fixtures/cepea_soja_92.xls` é a planilha real |
| `.github/workflows/` | `coleta-diaria.yml` (cron + disparo manual run/backfill; depois da coleta **retreina o XGBoost** e grava a previsão do dia), `testes.yml` (pytest a cada push) |
| `docker-compose.yml` | **não usado** (sem virtualização na máquina); mantido como alternativa local |

## 4. Ambiente e acessos

- Windows 11, Python 3.13, `.venv` na raiz (instalado com `pip install -e ".[dev,painel]"`).
  Sem `uv`, sem `gh`. Docker instalado mas **inutilizável** (VT-x desligado na BIOS).
- **Banco:** Supabase, região us-west-2, conexão pelo **Session pooler** (porta 5432; a conexão
  direta do plano grátis é só IPv6). URL em `.env` (`DATABASE_URL=...`), **nunca commitar nem
  imprimir**. Usuário é o dono das tabelas (não afetado pelo RLS). ~31 MB de 500 MB.
- **GitHub:** https://github.com/pedrofamaral/Automacao_Coleta_Agro (público), branch `main`.
  Secret `DATABASE_URL` já cadastrado. Push funciona pelo git local (credencial do Windows).
  Status dos runs pode ser lido sem token: `https://api.github.com/repos/pedrofamaral/Automacao_Coleta_Agro/actions/runs`.
- Commits terminam com a linha `Co-Authored-By` indicada pelo sistema.
- **Painel publicado:** https://pipeline-agro-tcc.streamlit.app/ (Streamlit Community Cloud, conta do
  Pedro, app **privado** — convidar viewers em Settings → Sharing). Conecta com o usuário
  `painel_leitura` (somente leitura; `criar-usuario-painel` troca a senha e regrava
  `.streamlit/secrets.toml`, que deve então ser colado de novo nos Secrets do app).

## 5. Estado por bloco

| # | Bloco | Status | Evidência |
|---|---|---|---|
| 1 | Fundação (ambiente, viabilidade das fontes) | ✅ | teste real de cada fonte em `decisoes.md` |
| 2 | Banco (schema, catálogo, view) | ✅ | `init-db` idempotente; `anon` vê 0 linhas |
| 3 | Coletores + backfill | ✅ | 196.412 observações; 2ª rodada inseriu 0 / revisou 0 |
| 4 | Automação (GitHub Actions) | ✅ | execução #3 `github_actions` ok; testes verdes no CI |
| 5 | Qualidade | ✅ | 78 checagens, 74 ok, 4 avisos, 0 erros |
| — | Painel Streamlit (extra, interno) | ✅ publicado | página Sobre + 3 páginas; usuário somente leitura verificado |
| 6 | Testes de robustez com banco | ⏳ **próximo** | — |
| 7 | Experimento de validação (ML) | ✅ 14/10 | milho: XGBoost 6–8% melhor que o ingênuo; soja ≈ ingênuo; previsão diária no painel (página Previsão) |
| 8 | Documentação e relatório | ⏳ | — |

Execuções: #1–#4 em 27/09 (backfill + testes); **#5–#21 agendadas no GitHub Actions, 27/09 → 13/10,
17 de 17 com sucesso** (11–25 s cada; cron dispara com atraso, 21h–24h BRT). 0 revisões das fontes.

## 6. Dados no banco (27/09/2026)

| Série | Período | Dias |
|---|---|---|
| cepea.soja (Paranaguá/PR, R$/sc 60 kg) | 13/03/2006 → 25/09/2026 | 5.122 |
| cepea.milho (Campinas/SP) | 02/08/2004 → 25/09/2026 | 5.518 |
| bcb.ptax_venda / ptax_compra | 02/01/2004 → 25/09/2026 | 5.709 cada |
| nasa.{sorriso_mt, rio_verde_go, cascavel_pr}.{temp_media, temp_max, temp_min, precip_mm, umidade_rel, radiacao_mj, vento_ms} | 01/01/2004 → ~24/09/2026 | ~8.300 cada |

**Achados de qualidade (usar no relatório e tratar no ML):**
1. **Soja congelada em R$ na fonte:** R$ 61,17 por 82 dias úteis (29/09/2014 → 26/01/2015),
   enquanto a coluna US$ da mesma planilha varia. 11,1% dos dias da soja sem variação.
2. **Vento NASA em Sorriso/MT suspeito:** mediana 0,08 m/s (outros pontos 0,7–1,8). Idêntico
   na API crua → característica da fonte.
3. **Radiação NASA 07/09/2026 nula** nos 3 pontos — continuou nula na fonte e saiu da janela de
   30 dias de reconsulta: lacuna permanente de 1 dia (limitação a citar).
4. Saltos sinalizados são eventos reais (10/2008, 18/05/2017, 07/2012) → regra só alerta.
5. PTAX tem 1 data duplicada no payload histórico (2 boletins) → fica o último.
6. Localmente o CEPEA via agrobr vem do **cache DuckDB do agrobr** (`proveniencia.from_cache`);
   no Actions, sem cache, vem da fonte real.

**Insights exploratórios (painel, ~10 anos):** soja mais barata em fevereiro e mais cara em
novembro; milho mais barato em julho e mais caro em março; correlação das variações mensais
soja × milho +0,41, **soja × dólar +0,37**; anomalia de chuva no mesmo mês ~0 (testar lags).

## 7. Próximas tarefas (em ordem)

### 7.1 Documentação dos módulos — pedido explícito do Pedro
- Criar `docs/arquitetura.md`: cada módulo (coletores, validação, repositório, pipeline,
  qualidade, painel) com **o que faz e a ideia/decisão por trás** (ver seção 2 deste arquivo e
  `decisoes.md`). Escrever para servir de base aos capítulos de metodologia/implementação.
- Criar `README.md`: o que é, como instalar e rodar, comandos, fontes e **licenças/atribuição**
  (CEPEA CC BY-NC 4.0 exige atribuição), link do workflow.

### 7.2 Bloco 6 — testes de robustez com banco
- Implementar o comando **`reprocessar`** (ainda não existe): reconstruir `observacao` a partir
  de `coleta.payload` usando `Tarefa.transformar` + `validar` + `gravar_observacoes`, sem
  chamar as fontes. Precisa mapear cada coleta para a tarefa que a gerou (hoje `coleta` guarda
  `fonte` e `parametros` — produto no CEPEA, lat/lon na NASA; talvez gravar o nome da tarefa
  em `parametros`).
- Testes de integração em `tests/integration/` com banco de verdade:
  - idempotência (rodar 2×: 0 inserções, 0 revisões);
  - revisão (mock muda valor passado → 1 linha em `observacao_revisao`);
  - falha de rede (mock levanta erro → retry, coleta `falha`, demais seguem, execução `parcial`);
  - reprocessamento (apagar `observacao`, reconstruir, resultado idêntico).
- **Banco de teste:** sem Docker local. Opção recomendada: no CI, `services: postgres:16` no
  `testes.yml`; localmente, marcar os testes para rodar só com `TEST_DATABASE_URL` definido
  (nunca apontar testes destrutivos para o Supabase de produção).
- Métricas de operação para o relatório a partir da tabela `execucao` (taxa de sucesso,
  duração, completude) — o painel já mostra parte.

### 7.3 Bloco 7 — ✅ feito em 14/10
- Resultados em `docs/experimento/resultados.md`; desenho e interpretação em `decisoes.md`.
- Reexecutar com `python -m agro_pipeline experimento` (dados mudam a cada dia de coleta).

### 7.4 Bloco 8 — relatório
- Métricas de operação das ~3 semanas de coleta contínua, achados de qualidade, resultados do
  experimento; prints do painel e do resumo do Actions.

## 8. Cronograma

| Período | Planejado | Situação |
|---|---|---|
| 27/09–07/10 | blocos 1–4 | ✅ feitos em 27/09 |
| 08/10–12/10 | blocos 5–6 | bloco 5 ✅ em 27/09; bloco 6 pendente |
| 13/10–16/10 | bloco 7 | ✅ em 14/10 |
| 17/10–20/10 | bloco 8 + folga | pendente |

## 9. Pendências e cuidados

- [x] ~~Conferir as execuções agendadas~~ — 17/17 ok até 13/10.
- [ ] Ok do orientador para o painel como ferramenta interna (Pedro vai falar com ele).
- [ ] PTAX: usar `ptax_venda` como principal no ML (padrão de mercado) — confirmar com Pedro.
- **Streamlit Cloud não reinicia no deploy:** módulos importados ficam velhos em memória. O
  `painel/app.py` recarrega `dados` e `estilo` a cada execução; se surgir `AttributeError` em
  outro módulo (ex.: `agro_pipeline.*`) após um push, usar Manage app → Reboot app.
- **Nunca usar `%` no `schema.sql`** (nem em comentário): o psycopg trata como parâmetro e o
  `init-db` — e a coleta diária — quebra. Há teste para isso.
- **Gotchas:** no terminal do Windows usar `PYTHONIOENCODING=utf-8`; o `load_dotenv` precisa de
  `find_dotenv(usecwd=True)` (já em `config.py`); avisos "LF will be replaced by CRLF" do git são
  inofensivos; o log do agrobr precisa ser filtrado para WARNING (já na CLI); scripts avulsos com
  `from agrobr.sync import ...` devem fazer o mesmo `structlog.configure`.
- **GitHub Actions:** o cron é desativado após 60 dias sem commits em repositório público
  (não afeta o prazo); cron pode atrasar alguns minutos.
- Nunca imprimir a `DATABASE_URL`; ao inspecionar o `.env`, mostrar só a estrutura.
