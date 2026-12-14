# TCC — Pipeline de dados públicos do agronegócio

**Comece por aqui:** @claude/estado-atual.md (passagem de contexto: o que foi feito, mapa do
código, dados no banco, próximas tarefas). Atualizar esse arquivo ao fim de cada sessão.

Contexto original do projeto (escopo, fontes): @claude/projeto.md
Decisões técnicas, resultados e questões em aberto: @claude/decisoes.md
Plano inicial (27/09, parcialmente superado — vale o decisoes.md): claude/plano.md

## Como trabalhar neste projeto

- Responder em português (pt-BR).
- Respeitar o escopo: não propor previsão otimizada, frete/logística, motor de decisão ou
  dashboard de produto sem pedido explícito — foram cortados pelo orientador. (O painel
  Streamlit existe como ferramenta interna de inspeção/EDA, ver decisoes.md.)
- Toda decisão técnica relevante (tecnologia, schema, trade-off) deve ser registrada em
  `claude/decisoes.md` com data e justificativa — é insumo para o relatório final.
- Ambiente de desenvolvimento: Windows 11, sem Docker (virtualização desligada na BIOS).
  Banco é o Supabase (conexão em `.env`, nunca commitar nem imprimir). Repositório:
  https://github.com/pedrofamaral/Automacao_Coleta_Agro

## Comandos (a partir da raiz, com `.venv`)

```
.venv/Scripts/python -m pytest                      # testes unitários
.venv/Scripts/python -m agro_pipeline init-db       # schema + catálogo (idempotente)
.venv/Scripts/python -m agro_pipeline run           # coleta incremental + qualidade
.venv/Scripts/python -m agro_pipeline backfill      # histórico completo (desde 2004)
.venv/Scripts/python -m agro_pipeline qualidade     # só as checagens
.venv/Scripts/python -m agro_pipeline experimento   # experimento de ML → docs/experimento/ (requer .[ml])
.venv/Scripts/python -m agro_pipeline kfold         # k-fold embaralhado × temporal → docs/experimento/kfold/ (só leitura)
.venv/Scripts/streamlit run painel/app.py           # painel (publicado: pipeline-agro-tcc.streamlit.app)
```
No terminal do Windows, usar `PYTHONIOENCODING=utf-8` se a saída quebrar acentos.
A coleta roda sozinha no GitHub Actions todo dia às 19h (BRT).
