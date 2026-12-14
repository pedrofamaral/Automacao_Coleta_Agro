# Registro de decisões técnicas

Cada decisão relevante entra aqui com data, contexto e justificativa — isso vira material
direto para o capítulo de metodologia/implementação do relatório.

Formato:

```
## AAAA-MM-DD — Título curto
**Decisão:** o que foi escolhido
**Alternativas:** o que foi considerado e descartado
**Motivo:** por quê
```

---

## 2026-09-27 — Prazo e contexto
**Decisão:** entrega do Estágio Obrigatório (pré-TCC) em **20/10/2026**. Objetivo final do TCC
é previsão de preços com ML; nesta etapa, entrega = pipeline de dados + 1 experimento baseline.

## 2026-09-27 — CONAB fora do MVP de preços
**Decisão:** MVP de preços usa só CEPEA (soja, milho). CONAB vira fonte mensal opcional.
**Alternativas:** manter CONAB como segunda fonte de preço diário.
**Motivo:** o `agrobr` não expõe preço diário da CONAB (só safras, balanço e custo de produção,
mensais) e documenta problema no download das séries de soja/milho.

## 2026-09-27 — Fontes de câmbio e clima
**Decisão:** câmbio = BCB PTAX (compra e venda, diário). Clima = NASA POWER diário, 7 variáveis,
em 3 pontos de regiões produtoras: Sorriso-MT (−12,55; −55,71), Rio Verde-GO (−17,80; −50,93),
Cascavel-PR (−24,96; −53,46).
**Motivo:** ambos são APIs públicas sem autenticação, com histórico longo (NASA desde 1981).
Pontos representam produção de soja/milho, não a praça de formação de preço (Paranaguá/Campinas).

## 2026-09-27 — Postgres puro, sem TimescaleDB
**Decisão:** PostgreSQL 16 sem extensões.
**Alternativas:** PostgreSQL + TimescaleDB.
**Motivo:** volume da ordem de dezenas de milhares de linhas — hypertables não trazem ganho
mensurável; e Postgres puro roda em qualquer hospedagem gratuita (Neon, Supabase).

## 2026-09-27 — Hospedagem: GitHub Actions + Supabase
**Decisão:** agendamento e execução via GitHub Actions (cron diário `0 22 * * *` = 19h BRT);
banco no **Supabase** (plano gratuito, 500 MB; PostgreSQL 17.6, região us-west-2), conexão
pelo **Session pooler** (porta 5432). O mesmo banco é usado desde o desenvolvimento.
**Alternativas:** Neon (equivalente em recursos); Postgres local no Docker (descartado: a
virtualização está desligada na BIOS do notebook); cron/Agendador de Tarefas no PC; Vercel.
**Motivo:** coleta contínua exige máquina sempre disponível — PC desligado quebra a série.
Supabase escolhido pelo editor de tabelas/SQL (útil para inspeção e prints do relatório).
Conexão direta do Supabase gratuito é só IPv6, por isso o pooler (necessário para o GitHub
Actions). Volume estimado < 100 MB (~200 mil observações + payloads brutos). Vercel é voltado
a funções web com timeout curto, não a jobs em lote. Subir cedo gera ~2 semanas de execuções
registradas como evidência para o relatório.

## 2026-09-27 — Modelo de dados "longo" (catálogo de séries + observações)
**Decisão:** tabelas `serie` (catálogo) + `observacao` (serie_id, data, valor), em vez de uma
tabela por domínio (preco/cambio/clima). Dataset de ML sai de uma view pivotada.
**Motivo:** fontes com frequências diferentes e novas séries entram sem alterar o schema;
checagens de qualidade são escritas uma vez para todas as séries.

## 2026-09-27 — Camada bruta, revisões e log de execução
**Decisão:** toda coleta guarda o payload original (JSONB) em `coleta`; valores alterados
retroativamente pela fonte são registrados em `observacao_revisao`; cada rodada gera uma linha
em `execucao`.
**Motivo:** permite reprocessar sem depender da fonte, rastrear a origem de cada valor, provar
idempotência e medir a operação do pipeline (taxa de sucesso, completude).

## 2026-09-27 — Ferramentas
**Decisão:** Python 3.13 + venv/pip; `agrobr` (API síncrona em `agrobr.sync`); SQLAlchemy Core
com SQL explícito + psycopg 3; pytest.

## 2026-09-27 — Teste de viabilidade das fontes (agrobr 1.1.0)
Resultado de chamadas reais:

| Fonte | Chamada | Resultado |
|---|---|---|
| CEPEA soja | `cepea.indicador('soja', inicio='2000-01-01')` | **só 15 dias úteis** (04–25/09/2026), praça Paranaguá/PR, BRL/sc60kg, 0,7 s |
| CEPEA milho | idem | só 15 dias úteis, praça Campinas/SP |
| CEPEA planilha | `GET cepea.esalq.usp.br/br/indicador/series/soja.aspx?id=92` e `milho.aspx?id=77` | **série completa**: soja desde 13/03/2006 (5.122 dias), milho desde 02/08/2004 (5.518 dias); colunas R$ e US$; valores recentes idênticos aos do agrobr |
| BCB PTAX | `bcb.ptax(data_inicial='01/01/2004', ...)` | 5.710 dias desde 02/01/2004, 0,8 s. **Datas no formato dd/mm/aaaa** |
| NASA POWER | `clima_ponto(-12.55, -55.71, '2004-01-01', ...)` | 8.305 dias, 46 s, 2 últimos dias nulos (atraso da fonte) |

Achados:
- O agrobr lê a página de indicador do CEPEA, que só exibe ~15 dias; o cache DuckDB dele só
  acumula se for chamado diariamente. **Nosso pipeline é quem constrói o histórico.**
- A planilha do CEPEA é `.xls` com cabeçalho OLE corrompido: ler com
  `pd.read_excel(..., engine="xlrd", engine_kwargs={"ignore_workbook_corruption": True})`.
  4 linhas de cabeçalho; dados a partir da linha 5 (Data dd/mm/aaaa, À vista R$, À vista US$).
- NASA `WS2M` (vento) vem com média 0,11 m/s em Sorriso — valor idêntico na API crua da NASA,
  logo é característica da fonte, não bug. Tratar como variável suspeita (checagem de
  plausibilidade) e não usar como feature sem justificativa.

## 2026-09-27 — CEPEA: coletor híbrido (planilha + agrobr)
**Decisão:** backfill do CEPEA pela planilha oficial (série completa); coleta diária pelo
`agrobr` (janela de 15 dias úteis). Se o último dado no banco for mais antigo que a janela
do agrobr (pipeline parado >3 semanas), o coletor cai automaticamente para a planilha.
**Alternativas:** só planilha todo dia (400 KB, funciona, mas não usa o agrobr); só agrobr
(sem histórico).
**Motivo:** histórico longo é pré-requisito do ML; a coleta diária via agrobr traz parser
mantido e metadados de proveniência; o fallback cobre o cenário de indisponibilidade.
Divergências entre as duas fontes no mesmo dia viram checagem de qualidade.

## 2026-09-27 — Bloco 2 (banco) concluído: detalhes do schema
**Decisão:**
- Schema em `src/agro_pipeline/db/schema.sql`, idempotente; aplicado por
  `python -m agro_pipeline init-db` (rodado 2× seguidas sem erro no Supabase).
- Catálogo (3 fontes, 25 séries) definido em código (`catalogo.py`) e sincronizado no banco
  por upsert; série retirada do catálogo fica `ativa = FALSE`, sem apagar histórico.
- Cada série carrega `calendario` (dias úteis vs corridos → checagem de gaps) e
  `limite_min`/`limite_max` (faixa plausível → checagem de plausibilidade). As regras de
  qualidade ficam guiadas pelo catálogo, sem constantes espalhadas no código.
- `vw_dataset_diario` é **gerada a partir do catálogo** (uma coluna por série diária, uma linha
  por dia corrido entre a primeira e a última observação); nova série vira coluna sozinha.
- `observacao_revisao` referencia `serie`, não `observacao`, para o reprocessamento poder
  reconstruir `observacao` sem violar FK.
- **Segurança no Supabase:** tabelas do schema `public` ficam expostas na API REST com a chave
  `anon`. RLS ligado em todas as tabelas (sem policies) e views com `security_invoker = true`.
  Verificado: o papel `anon` enxerga 0 linhas; o pipeline (dono das tabelas) não é afetado.
- `config.py` normaliza a `DATABASE_URL` (driver `postgresql+psycopg`, `sslmode=require` fora do
  localhost), então a string copiada do painel funciona sem edição.

## 2026-09-27 — Bloco 3 (coletores + backfill) concluído
**Implementação:**
- Coletores como `Tarefa`s independentes (`collectors/`): CEPEA soja, CEPEA milho, PTAX e
  NASA × 3 pontos = 6 tarefas; cada uma gera 1 linha em `coleta`. Interface
  `buscar(inicio, fim)` (fala com a fonte, devolve payload bruto) + `transformar(registros)`
  (pura; reutilizável no reprocessamento).
- Retry com backoff exponencial (3 tentativas, 2 s/4 s). Falha isolada por tarefa → execução
  `parcial`; CLI sai com código 1 se algo falhar (alerta do GitHub Actions).
- Validação de entrada (`validacao.py`) guiada pelo catálogo; motivos gravados em
  `coleta.rejeicoes`: nulo, data futura, não positivo, fora da faixa, unidade/praça divergente,
  duplicada, série desconhecida.
- Gravação idempotente (`repositorio.gravar_observacoes`): COPY para tabela temporária →
  revisões registradas → upsert que só altera valor que mudou (tolerância 1e-9).
- Janela incremental = última data gravada − 10 dias de sobreposição; série sem dado cai no
  histórico completo (então `run` num banco vazio também faz o backfill).
- Log do structlog do agrobr filtrado para WARNING (sem isso sai debug com traceback).

**Resultados (execuções #1 e #2, local → Supabase):**

| Tarefa | Método | Recebidas | Inseridas | Período |
|---|---|---|---|---|
| cepea.soja | planilha | 5.122 | 5.122 | 13/03/2006 – 25/09/2026 |
| cepea.milho | planilha | 5.518 | 5.518 | 02/08/2004 – 25/09/2026 |
| bcb.ptax | agrobr | 5.710 | 11.418 (venda + compra) | 02/01/2004 – 25/09/2026 |
| nasa × 3 pontos | agrobr | 8.306 cada | 58.118 cada | 01/01/2004 – 24/09/2026 |

- Total: **196.412 observações**, banco com 31 MB. Backfill em 2 min 54 s; incremental em 18 s.
- **Idempotência comprovada:** a execução incremental logo após o backfill inseriu 0 e revisou 0.
- **Consistência entre fontes:** na incremental o CEPEA veio pelo agrobr (página do indicador)
  e os valores coincidiram exatamente com os da planilha (0 revisões).
- **PTAX:** o payload do BCB trouxe 1 data duplicada (2 boletins no mesmo dia); a transformação
  mantém o último boletim (fechamento).
- **NASA:** 24 valores nulos por ponto no backfill (últimos ~3 dias ainda não publicados; a
  radiação tem atraso maior, até 22/09). Rejeitados como `nulo` e recuperados nas próximas
  execuções graças à sobreposição de 10 dias.

## 2026-09-27 — Bloco 4 (automação) concluído
**Implementação:** repositório https://github.com/pedrofamaral/Automacao_Coleta_Agro (público).
- `.github/workflows/coleta-diaria.yml`: cron `0 22 * * *` (19h BRT) + disparo manual
  (`run`/`backfill`); `concurrency` impede duas coletas simultâneas; roda `init-db` antes
  (sincroniza catálogo) e depois o comando; `DATABASE_URL` vem do secret do repositório.
- `.github/workflows/testes.yml`: pytest a cada push.
- CLI escreve a tabela da execução no resumo do run (`GITHUB_STEP_SUMMARY`).

**Resultado:** testes verdes no Actions; primeira coleta na nuvem (execução #3,
`ambiente = github_actions`, versão `05a5e49`) com sucesso em 15 s. **O CEPEA respondeu a
partir de IP de datacenter nos EUA** (risco de bloqueio pelo Cloudflare não se confirmou),
porém levou 6,4 s contra 0,8 s localmente — convém registrar a fonte efetiva usada pelo agrobr
(`return_meta=True` → `selected_source`) para saber se veio do CEPEA ou do espelho.
Nada inserido (dados do dia já estavam no banco), como esperado.

## 2026-09-27 — Painel Streamlit como ferramenta interna (após o bloco 5)
**Decisão:** construir um painel Streamlit **local** de inspeção e análise exploratória
(operação do pipeline, qualidade das séries, exploração para as features do ML), depois do
bloco 5, com ~1 dia de esforço.
**Enquadramento:** não é o "dashboard de visualização" cortado do escopo — é ferramenta de
apoio às entregas de robustez, qualidade e validação. **Pendente: ok do orientador** (Pedro vai
comentar com ele).
**Motivo:** cronograma ~1 semana adiantado; gráficos servem de evidência no relatório.
Publicação na web (Streamlit Cloud) só com um usuário de banco somente leitura.

## 2026-09-27 — Bloco 5 (qualidade) concluído
**Implementação** (`quality/checks.py`): regras que **não alteram dados**, só geram alertas em
`checagem_qualidade`; rodam ao fim de toda execução e pelo comando `qualidade`. Parâmetros
por série no catálogo (`defasagem_max`, `tipico_min/max`, `NAO_PUBLICA`).

| Regra | Aplica a | Severidade | Reprova quando |
|---|---|---|---|
| completude | todas | aviso | falta dia esperado nos últimos 30 dias |
| defasagem | todas | **erro** (CLI sai com 1) | dias sem dado > máximo (CEPEA 3 úteis, PTAX 2 úteis, NASA 7 corridos) |
| saltos | preço, câmbio | aviso | z-score robusto do log-retorno > 6 nos últimos 30 dias |
| valores_repetidos | preço, câmbio | aviso | ≥ 5 dias seguidos com o mesmo valor nos últimos 30 dias |
| faixa_tipica | clima | aviso | mediana de 365 dias fora da faixa típica |
| rejeicoes, revisoes | execução | info | — (contagens) |

**Calibração com os dados reais:**
- Calendário = feriados da B3 (`holidays.financial_holidays("BVMF")`, inclui carnaval e Corpus
  Christi). PTAX bate 100% (0 faltantes, 0 extras em 5.709 dias). O CEPEA também não publica em
  24/12 e 31/12 — com isso soja fica 99,84% completa (8 faltantes) e milho 99,73% (15).
- Saltos: sem piso, o MAD zera em trechos parados e a soja dava 160 alarmes falsos. Com piso de
  1%/dia e limite z = 6 restam 9 (soja), 3 (milho), 3 (PTAX) — eventos reais: crise de 10/2008,
  "Joesley Day" 18/05/2017, seca nos EUA 07/2012. Por isso a regra alerta e não rejeita.

**Achados de qualidade nas fontes (material para o relatório):**
1. **Soja CEPEA congelada em R$:** 82 dias úteis seguidos em R$ 61,17 (29/09/2014 → 26/01/2015)
   na planilha oficial, enquanto a coluna em US$ varia (79 valores distintos no período). 11,1%
   dos dias da soja não têm variação (milho 1,8%, PTAX 0,5%). **Tratar no ML** (reconstruir
   R$ = US$ × PTAX ou excluir o trecho).
2. **Vento NASA em Sorriso/MT:** mediana anual 0,08 m/s (Rio Verde 1,78; Cascavel 0,73) —
   só esse ponto é suspeito.
3. **Radiação NASA 07/09/2026 nula** nos 3 pontos, ainda nula na fonte.

**Correção de desenho encontrada pela checagem:** a janela incremental (última data − 10 dias)
nunca revisitaria um buraco no meio da série. NASA passou a reconsultar 30 dias (= janela
recente da completude): lacuna recente sinalizada é recuperada sozinha quando a fonte publicar.

**Proveniência do CEPEA:** `coleta.parametros.proveniencia` guarda `selected_source`,
`attempted_sources`, `from_cache` do agrobr. Localmente veio do **cache DuckDB do agrobr**;
no Actions (sem cache) mostrará a fonte real.

**Testes:** 23 unitários (7 novos de qualidade, com séries sintéticas contendo cada problema).

## 2026-09-27 — Painel Streamlit (ferramenta interna) construído
**Implementação** (`painel/`, rodar com `streamlit run painel/app.py`): 3 páginas —
Operação (execuções, taxa de sucesso, coletas por execução com origem/proveniência),
Qualidade (último lote de checagens, completude por série, inspetor que destaca no gráfico
trechos repetidos, saltos e dias faltantes — reutilizando as funções de `quality/checks.py`)
e Exploração (preços, índice base 100, sazonalidade, correlação mensal preço × chuva, chuva
por região, download do dataset do período). Consultas com cache de 5 min.
**Visualização:** paleta de referência da skill de dataviz; cor fixa por entidade (soja azul,
milho laranja, dólar verde-água, soja em US$ amarelo; pontos de clima magenta/verde/violeta,
validados à parte em claro e escuro); sem eixo duplo (índice base 100 no lugar); cores de
status sempre com ícone; tabela equivalente para cada gráfico.
**Primeiros insights (período padrão, últimos ~10 anos):**
- Sazonalidade: soja mais barata em **fevereiro** (colheita) e mais cara em novembro; milho mais
  barato em **julho** (colheita da safrinha) e mais caro em março.
- Correlação das variações mensais: soja × milho r = +0,41; **soja × dólar r = +0,37** —
  o câmbio é candidato forte a feature. Anomalia de chuva tem correlação baixa com preço no
  mesmo mês (esperado: efeito defasado e global) — testar lags no bloco 7.
**Teste:** smoke test das 3 páginas e do `app.py` com `streamlit.testing.v1.AppTest`, sem
exceções. Falta o teste visual pelo Pedro.

## 2026-10-14 — Operação contínua: 17 dias sem falha
Execuções agendadas #5–#21 (27/09 → 13/10), todas `sucesso` no GitHub Actions, 11–25 s cada;
dados até 13/10. O cron do GitHub dispara com atraso (21h24–23h54 BRT em vez de 19h) — não
afeta a coleta. Radiação NASA de 07/09 segue nula na fonte e saiu da janela de 30 dias de
reconsulta: lacuna permanente de 1 dia (limitação a citar). 0 revisões de valores pelas fontes.

## 2026-10-14 — Publicação do painel no Streamlit Community Cloud
**Decisão:** publicar o painel (para o orientador ver o ETL e a qualidade), com:
- usuário de banco **`painel_leitura`** (comando `criar-usuario-painel`): `GRANT SELECT` +
  policy de SELECT só para ele em cada tabela (RLS continua bloqueando o `anon` da API) +
  `default_transaction_read_only = on`. Permissões reaplicadas em todo `init-db`, porque a
  `vw_dataset_diario` é recriada diariamente e perderia o GRANT.
- URL de conexão gravada em `.streamlit/secrets.toml` (fora do git) → colada nos Secrets do app;
  `painel/app.py` copia `st.secrets["DATABASE_URL"]` para o ambiente antes de importar o pipeline
  e importa de `src/` (o pacote não é instalado na nuvem); `painel/requirements.txt` sem agrobr.
- Página inicial **"Sobre o projeto"** com números ao vivo, como funciona, fontes, achados e
  próxima etapa.
**Verificado:** com o usuário de leitura, leitura de todas as tabelas/views ok; INSERT, DELETE e
DROP bloqueados; `anon` segue vendo 0 linhas; 4 páginas sem exceção (AppTest).
**Escopo:** continua ferramenta de apoio (dashboard de produto segue fora do escopo).

## 2026-10-14 — Bloco 7 (experimento de validação) concluído
**Implementação:** `src/agro_pipeline/ml/` (`features.py`, `experimento.py`, `graficos.py`),
comando `python -m agro_pipeline experimento` (requer `.[ml]`); resultados em
`docs/experimento/` (`resultados.md`, `metricas.csv`, `previsoes.csv`, 3 figuras).
**Desenho:**
- Alvo = log-retorno do preço CEPEA entre t e t+h (h = 1 e 5 pregões); preço previsto =
  preço_t × exp(retorno previsto). Prever retorno e não nível porque árvores não extrapolam
  (o preço de 2026 é o maior da série).
- Features no dia t: retornos do próprio preço (1/5/10/20), distância às médias 20/60,
  volatilidade 20, retornos do outro grão e do dólar PTAX, mês (seno/cosseno), chuva 30/90 dias
  e temperatura máxima 30 dias nas 3 regiões **com 5 dias de atraso** (disponibilidade real da
  NASA). Vento fora (suspeito em Sorriso).
- Walk-forward anual 2019–2026; treino só com linhas cujo **alvo** termina antes de 1º/jan do
  ano de teste (filtrar pela data t deixaria o fim do treino ver preços do ano de teste).
- Trecho congelado da soja excluído (29/09/2014 → 26/01/2015, ±100 dias de folga).
- XGBoost com parâmetros fixos (400 árvores, profundidade 3, lr 0,03) — sem otimização.
- Baselines: ingênuo (amanhã = hoje) e sazonal (variação do mesmo ponto do ano anterior).
- **Testes de não vazamento** (`tests/unit/test_ml.py`): mudar o futuro não altera features
  do passado; clima recente (< 5 dias) não entra; alvo alinhado; treino termina antes do teste;
  trecho congelado excluído.

**Resultados (≈1.940 dias de teste por caso):**

| | MAE XGBoost ÷ ingênuo | anos em que venceu | acerto de direção |
|---|---|---|---|
| soja h=1 | 1,018 (1,8% pior) | 1/8 | 53,0% |
| soja h=5 | 1,043 (4,3% pior) | 2/8 | 53,4% |
| milho h=1 | **0,938 (6,2% melhor)** | **8/8** | **63,2%** |
| milho h=5 | **0,919 (8,1% melhor)** | 6/8 | **65,6%** |

Sazonal ~45–50% pior que o ingênuo em todos os casos (sazonalidade média não ajuda a prever
o curto prazo).

**Interpretação (para o relatório):**
- **Milho Campinas é previsível no curto prazo:** retornos diários com autocorrelação forte
  (lag 1 = +0,34; lag 5 = +0,22). O XGBoost usa sobretudo os retornos recentes do próprio preço
  (retorno 5 = 21,6% e retorno 1 = 11% do ganho) — captura o *momentum* de um mercado mais
  doméstico e menos líquido. Ganho consistente ano a ano, não é sorte de um período.
- **Soja Paranaguá se comporta quase como passeio aleatório** (autocorrelação lag 1 = +0,11):
  é preço de exportação, formado por Chicago + dólar, que se ajusta rápido. O modelo espalha a
  importância por clima e sazonalidade sem ganho fora da amostra — sinal de que aprendeu ruído.
  Bater o ingênuo na soja exigirá informação que o dataset ainda não tem (futuros de Chicago,
  prêmio de porto) → motivação para as próximas fontes no TCC.
- **Conclusão do pré-TCC:** o dataset é utilizável para previsão — sem vazamento, com histórico
  consistente, e já permite superar o ingênuo onde há sinal (milho). Onde não supera (soja), o
  resultado é informativo e honesto, não falha do pipeline.

## 2026-10-14 — Previsão no painel e retreino diário
**Pedido do Pedro:** página no painel para o orientador escolher produto/horizonte, ver preço,
previsão, gráficos e entender o modelo e seus parâmetros.
**Decisão:**
- O experimento grava os resultados no banco (`ml_execucao`, `ml_previsao`, `ml_metrica`,
  `ml_importancia`; RLS + leitura para `painel_leitura`). O painel não treina nada — só lê.
- **Previsão futura:** além do walk-forward, 4 modelos treinados com todo o histórico de alvo
  conhecido preveem a partir do último dia com dado (data-alvo = h-ésimo pregão no calendário
  B3 + dias sem publicação do CEPEA). **Faixa de 80%** = quantis 10%/90% dos erros
  (real − previsto, em log-retorno) do próprio XGBoost no teste dos últimos 2 anos — empírica,
  sem supor distribuição.
- **Retreino diário:** novo passo no `coleta-diaria.yml` depois da coleta (roda mesmo com coleta
  parcial; não roda se o `init-db` falhou). ~25 s localmente.
- Previsões de teste: só a última execução fica no banco. Previsões "futuro" ficam todas →
  a página mostra o histórico "previsto × real × dentro da faixa?" crescendo a cada dia
  (avaliação real, fora da amostra, para o relatório).
- Página **Previsão**: filtros produto/horizonte; previsão atual com faixa; gráfico previsto ×
  real com período ajustável e o ponto futuro; "escolha um dia e compare"; desempenho por ano;
  importância; **ficha do modelo** explicando cada parâmetro; histórico diário.
- Parâmetros explicados (não são 40 árvores — são **400**): 400 árvores, profundidade 3,
  learning rate 0,03, subsample 0,8, colsample 0,8, min_child_weight 5. Escolhidos **antes** do
  experimento como configuração conservadora para série financeira ruidosa (muitas árvores
  rasas aprendendo devagar com amostragem); **não otimizados**.
**Escopo:** o "modelo de previsão produtizado" segue fora do escopo; a página é apresentada como
experimento acadêmico de validação ("não é recomendação"), a pedido explícito do Pedro.
**Bug evitado:** um `%` em comentário do `schema.sql` quebrava o `init-db` (o psycopg trata `%`
como marcador) — teria derrubado a coleta diária. Corrigido e coberto por teste
(`test_schema_nao_tem_porcento`).
**Primeira previsão (execução #1, dados até 14/10):** soja R$ 154,29 → 21/10: R$ 153,73
(150,30–156,37); milho R$ 65,43 → 21/10: R$ 64,73 (63,24–65,73).

## 2026-10-24 — Operação até 23/10 e proveniência real do CEPEA
- 28 execuções no GitHub Actions (27/09 → 23/10), **28/28 com sucesso**; retreino diário do
  modelo rodando desde 15/10 (`ml_execucao` #2–#10); 197.022 observações.
- **Proveniência no Actions:** o agrobr pega o CEPEA do **espelho Notícias Agrícolas**
  (`selected_source = noticias_agricolas`), não do site do CEPEA — o site bloqueia IP de
  datacenter (Cloudflare). Explica os ~7 s no Actions vs <1 s local (local vinha do cache
  DuckDB). Os valores bateram com a planilha oficial (0 revisões em todo o período).
- Exemplo (execução #31, 23/10, 12 s): CEPEA soja/milho 9 recebidas, 2 inseridas cada; PTAX 2
  inseridas (venda + compra); NASA 37 dias reconsultados por ponto, 6 inseridas, 27–31
  rejeitadas como nulas (dias ainda não publicados).

## 2026-10-24 — K-fold cross-validation: estudar agora, implementar depois
**Contexto:** o orientador pediu para estudar k-fold cross-validation (referência: DataCamp,
"K-Fold Cross-Validation", V. Chugani) para ajustar o treinamento.
**Decisão (Pedro, relatório de 26/10):** não implementar agora; no relatório, citar que o
treinamento está sendo estudado à luz da validação cruzada e que o próximo passo é treinar e
melhorar os modelos com ela.
**Pontos técnicos para quando implementar:**
- O k-fold padrão (`KFold(shuffle=True)`) supõe dados i.i.d. — inválido para série temporal
  (treinaria com o futuro). O próprio artigo recomenda *Time Series Split* / *forward chaining*.
- O walk-forward atual **já é** um k-fold temporal com k = 8 (um fold por ano de teste,
  janela de treino expansiva). Formalizar com `TimeSeriesSplit` + `gap` = horizonte h e reportar
  MAE por fold com média ± desvio padrão.
- Experimento didático: comparar k-fold embaralhado × temporal nos mesmos dados (esperado:
  embaralhado com erro artificialmente baixo por vazamento).
- Ajuste de hiperparâmetros (profundidade, learning rate, nº de árvores) por busca em grade com
  k-fold temporal **só no período de treino** (ex.: até 2018), avaliação final 2019–2026
  (validação aninhada) — comparar com os parâmetros fixos atuais.
- Pré-processamento (ex.: padronização) deve ser ajustado **dentro** de cada fold — o artigo
  sugere fazer antes, o que vaza informação (o XGBoost não precisa de padronização).

## 2026-12-06 — Relatório Final e balanço da operação (27/09 → 06/12)
**Relatório Final** gerado no modelo ABNT da PUC Minas: `docs/relatorio/gerar_relatorio_final.js`
(docx-js) → `finalizar_no_word.ps1` (Word atualiza o sumário e exporta a prévia em PDF);
figuras novas por `docs/relatorio/figuras_relatorio_final.py` (só leitura do banco). Status
declarados com honestidade: k-fold **não realizada**; testes de robustez, documentação e revisão
bibliográfica **parciais** (sem `reprocessar`, sem testes de integração, sem README/arquitetura).
**Operação (números do relatório):**
- 71 execuções no Actions (70 agendadas + 1 manual), uma por dia agendado; 426 coletas, 0 falhas,
  0 novas tentativas. **8 runs ficaram vermelhos no GitHub** (18/10, 19/10, 27–29/10, 11–12/11,
  24/11) por checagem de **defasagem** da NASA (radiação > 7 dias; em 29/10 todas as variáveis) —
  a coleta foi concluída; o `status` no banco é `sucesso`. O "28/28" do preliminar contava só o
  banco; o final corrige isso.
- Atraso do cron: mediana 3,6 h, máximo 23,4 h (início de dezembro). Sem perda de dado.
- CEPEA: espelho Notícias Agrícolas até ~08/11; **site do CEPEA direto a partir da semana de
  09/11**. 0 revisões em CEPEA/PTAX em todo o período.
- 198.025 observações, 41 MB; 53 retreinos do modelo; 128 previsões diárias conferidas
  (73% dentro da faixa de 80%; soja h=5 só 40% — alta forte da soja em out–nov).
**Incidente NASA (precipitação ×24):** entre 20 e 26/10 a precipitação chegou exatamente 24×
maior (ex.: 18,37 → 440,88 mm). Validação rejeitou os > 500 mm (24 rejeições, 4 datas × 6 runs);
o resto virou revisão; em 26/10 a fonte corrigiu (69 revisões de volta). **11 valores de 11 a
18/09/2026 (Cascavel 11–15 e 18/09; Rio Verde 12–16/09) continuam inflados no banco** — saíram da
janela de 30 dias antes da correção. Afetam chuva30/chuva90 até ~meados de dezembro.
Correção pendente: recoletar a janela (reprocessamento/backfill) + regra de plausibilidade por
histórico (a faixa típica usa mediana anual e não pega valor isolado).
Revisões totais: 696, todas NASA (reprocessamentos em 20/10 e 26/11, ~1 °C nas temperaturas,
mais o episódio ×24).
**Risco:** o GitHub desativa cron em repositório público após 60 dias sem atividade; último
commit em 14/10/2026 → desativação por volta de **13/12/2026** se nada for enviado.

## 2026-12-14 — Comparação k-fold embaralhado × temporal
**Decisão:** atender ao estudo de k-fold pedido pelo orientador com uma comparação controlada:
mesmo modelo (XGBoost com os parâmetros fixos), mesmas features e mesma métrica (MAE ÷ ingênuo);
só muda a separação treino/teste. Três esquemas: `KFold(8, shuffle=True)`;
`TimeSeriesSplit(8, gap=h)` (janela expansiva, h pregões de intervalo para nenhum alvo do treino
invadir o teste); walk-forward anual 2019–2026. O embaralhado também é medido **só nos dias de
2019 em diante** (os mesmos do walk-forward), para isolar o efeito do vazamento.
Comando `python -m agro_pipeline kfold` (só leitura, nada vai para o banco);
código em `src/agro_pipeline/ml/validacao_cruzada.py`, figura em `graficos.kfold`, saídas em
`docs/experimento/kfold/` (`resultados_kfold.md`, CSVs, `fig_kfold.png`). 2 testes novos em
`test_ml.py` (temporal: treino e alvos do treino terminam antes do teste; embaralhado: mistura
passado e futuro). 32 testes no total.
**Resultados (dados até 11/12/2026; redução do erro vs ingênuo nos mesmos dias de teste):**

| | embaralhado promete | walk-forward mede | TimeSeriesSplit (2008+) |
|---|---|---|---|
| milho h=1 | +8,1% | +6,0% | +4,2% |
| milho h=5 | +21,3% | +7,8% | +7,5% |
| soja h=1 | −0,5% | −1,8% | −6,4% |
| soja h=5 | **+10,7%** | **−4,5%** | −10,8% |

**Interpretação:**
- O vazamento cresce com o horizonte: com h = 5 o alvo de um dia se sobrepõe em 4 pregões ao dos
  vizinhos, que estão no treino do embaralhado. Na soja h=5 a conclusão **se inverte** (diria
  que o modelo vence o ingênuo em 8 de 8 folds, com 64% de acerto de direção).
- O TimeSeriesSplit confirma o walk-forward (milho melhor, soja pior). Na soja ele é mais
  pessimista porque os primeiros folds (2008–2015) treinam com ~550–1.650 dias.
- Validação formal: dias de treino posteriores ao início do teste = 0 em todos os folds temporais.
**Ambiente:** localmente (xgboost 3.4.1) o walk-forward difere na 3ª casa da execução diária no
Actions (milho h=5: 0,922 × 0,917; soja h=5: 1,045 × 1,050) — diferença de ambiente/versão, não
de dados (o recorte em 04/12 também não reproduz o hash da execução #53). A comparação vale
porque os três esquemas rodam no mesmo ambiente. Para a apresentação, o slide 10 mantém os
números do relatório (iguais aos do Actions/painel) e o slide da comparação usa a execução local.
**Pendente (TCC):** ajuste de hiperparâmetros por validação temporal só no período de treino
(validação aninhada), comparado com os parâmetros fixos.

## 2026-12-14 — Agendamento desativado por inatividade e apresentação final
- A API do GitHub mostrou `coleta-diaria.yml` em `disabled_inactivity` em 14/12 (último run
  agendado 14/12 09:53 UTC, sucesso; 79 execuções no Actions até aí). Commits `9e2b06a` (painel
  de 24/10 + experimento regerado) e `ae18666` (relatório final) enviados, mas **o push não
  reativa** o workflow: precisa do botão Enable workflow. Limitação da infraestrutura gratuita
  a citar.
- Apresentação: limite de **10 min**, com o app funcionando ao vivo. Deck (artifact Slides) com
  ~11 slides principais e ~3 min de demonstração do painel; os demais slides ficam no fim como
  reserva para perguntas e plano B. Roteiro em Claude Doc (checklist do dia, roteiro por slide,
  demonstração, perguntas prováveis, números). Links em `estado-atual.md`.

---

## Questões em aberto

- [x] ~~Profundidade do histórico do CEPEA via agrobr~~ — 15 dias; resolvido com a planilha.
- [x] ~~Praça de cada indicador~~ — soja Paranaguá/PR, milho Campinas/SP.
- [x] ~~Registrar a fonte efetiva do agrobr~~ — feito no bloco 5 (`proveniencia`).
- [x] ~~Tratamento do trecho congelado da soja no experimento~~ — excluído com folga (bloco 7).
- [x] ~~Vento de Sorriso/MT~~ — fora das features do experimento.
- [ ] Ok do orientador para o painel Streamlit como ferramenta interna.
- [ ] Série de PTAX: usar `cotacao_venda` como principal (padrão de mercado) — confirmar.
- [ ] **Licenças** — CEPEA é CC BY-NC 4.0 (ok para uso acadêmico, exige atribuição);
      documentar a licença de cada fonte no README.
