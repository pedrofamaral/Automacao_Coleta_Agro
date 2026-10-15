import pandas as pd
import plotly.graph_objects as go
import streamlit as st

import dados
import estilo
from agro_pipeline.ml.features import nome_feature

st.title("Previsão de preços")
st.caption(
    "Experimento acadêmico de validação do dataset — não é recomendação de compra ou venda. "
    "O modelo é retreinado todo dia, logo depois da coleta."
)

ex = dados.ml_execucao()
if ex is None:
    st.info("O experimento ainda não foi executado. Rode `python -m agro_pipeline experimento`.")
    st.stop()

# Filtros (uma linha, valem para a página toda) -----------------------------------------------
f1, f2 = st.columns(2)
produto = f1.segmented_control("Produto", ["soja", "milho"], default="soja",
                               format_func=lambda p: estilo.NOME[p]) or "soja"
horizonte = f2.segmented_control("Prever quantos pregões à frente", [1, 5], default=5,
                                 format_func=lambda h: "1 pregão (próximo dia)" if h == 1 else "5 pregões (≈ 1 semana)") or 5

prev = dados.ml_previsoes(int(ex["id"]), produto, horizonte)
teste = prev[prev["tipo"] == "teste"]
futuro = prev[prev["tipo"] == "futuro"]

brl = lambda v: f"R$ {v:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")  # noqa: E731
pct = lambda v, casas=1: f"{v:+.{casas}%}".replace(".", ",")  # noqa: E731

# Previsão atual --------------------------------------------------------------------------------
st.subheader("Previsão atual")
if futuro.empty:
    st.info("Sem previsão futura nesta execução.")
else:
    f = futuro.iloc[-1]
    variacao = f["prev_xgboost"] / f["preco"] - 1
    c1, c2, c3, c4 = st.columns(4)
    c1.metric(f"Último preço ({f['data']:%d/%m/%Y})", brl(f["preco"]))
    c2.metric(f"Previsão do XGBoost para {f['data_alvo']:%d/%m/%Y}", brl(f["prev_xgboost"]),
              f"{pct(variacao, 2)} vs último preço", delta_color="off")
    c3.metric("Faixa provável (80%)", f"{brl(f['prev_xgboost_inf'])} a {brl(f['prev_xgboost_sup'])}",
              help="Em 80% dos casos dos últimos 2 anos, o erro do modelo ficou dentro desta faixa.")
    c4.metric("Previsão ingênua (amanhã = hoje)", brl(f["prev_ingenuo"]),
              help="A referência que o modelo precisa superar.")

# Gráfico previsto x real ----------------------------------------------------------------------
st.subheader("Previsto × real")
inicio_min, fim_max = teste["data_alvo"].min().date(), teste["data_alvo"].max().date()
periodo = st.slider("Período do gráfico", min_value=inicio_min, max_value=fim_max,
                    value=(max(inicio_min, (teste["data_alvo"].max() - pd.DateOffset(months=6)).date()), fim_max),
                    format="DD/MM/YYYY")
janela = teste[(teste["data_alvo"].dt.date >= periodo[0]) & (teste["data_alvo"].dt.date <= periodo[1])]

fig = go.Figure()
fig.add_trace(go.Scatter(x=janela["data_alvo"], y=janela["prev_ingenuo"], name="Ingênuo (amanhã = hoje)",
                         mode="lines", line=dict(color=estilo.tinta("muted"), width=1.5),
                         hovertemplate="%{y:.2f}<extra>ingênuo</extra>"))
fig.add_trace(go.Scatter(x=janela["data_alvo"], y=janela["prev_xgboost"], name="XGBoost (previsto)",
                         mode="lines", line=dict(color=estilo.cor("xgboost"), width=2),
                         hovertemplate="%{y:.2f}<extra>XGBoost</extra>"))
fig.add_trace(go.Scatter(x=janela["data_alvo"], y=janela["preco_alvo"], name="Preço real",
                         mode="lines", line=dict(color=estilo.tinta("primaria"), width=2),
                         hovertemplate="%{y:.2f}<extra>real</extra>"))
if not futuro.empty and periodo[1] == fim_max:
    f = futuro.iloc[-1]
    fig.add_trace(go.Scatter(
        x=[f["data_alvo"]], y=[f["prev_xgboost"]], name="Previsão atual (faixa 80%)", mode="markers",
        marker=dict(size=11, color=estilo.cor("xgboost"), line=dict(width=2, color=estilo.tinta("superficie"))),
        error_y=dict(type="data", symmetric=False, array=[f["prev_xgboost_sup"] - f["prev_xgboost"]],
                     arrayminus=[f["prev_xgboost"] - f["prev_xgboost_inf"]], color=estilo.cor("xgboost"),
                     thickness=2, width=8),
        hovertemplate="previsão: %{y:.2f}<extra></extra>",
    ))
estilo.mostrar(estilo.layout(fig, "R$/saca de 60 kg", altura=420))
st.caption(
    f"Cada ponto é a previsão feita {horizonte} pregão(ões) antes, plotada na data a que se refere. "
    "Nenhuma previsão usou dados posteriores ao dia em que foi feita (validação walk-forward)."
)

# Escolha um dia -------------------------------------------------------------------------------
st.subheader("Escolha um dia e compare")
dias = list(teste["data"].dt.date)
dia = st.select_slider("Dia em que a previsão foi feita", options=dias, value=dias[-1],
                       format_func=lambda d: d.strftime("%d/%m/%Y"))
linha = teste[teste["data"].dt.date == dia].iloc[0]
real = linha["preco_alvo"]
comparacao = pd.DataFrame([
    {"previsão": nome, "preço previsto": v, "erro (R$)": v - real, "erro (%)": 100 * (v / real - 1)}
    for nome, v in (("XGBoost", linha["prev_xgboost"]), ("Ingênuo (amanhã = hoje)", linha["prev_ingenuo"]),
                    ("Sazonal (ano anterior)", linha["prev_sazonal"]))
])
d1, d2 = st.columns([1, 2])
d1.metric(f"Preço em {linha['data']:%d/%m/%Y}", brl(linha["preco"]))
d1.metric(f"Preço real em {linha['data_alvo']:%d/%m/%Y}", brl(real))
d2.dataframe(comparacao, hide_index=True, width="stretch", column_config={
    "preço previsto": st.column_config.NumberColumn(format="R$ %.2f"),
    "erro (R$)": st.column_config.NumberColumn(format="%+.2f"),
    "erro (%)": st.column_config.NumberColumn(format="%+.2f%%"),
})
melhor = comparacao.loc[comparacao["erro (R$)"].abs().idxmin(), "previsão"]
d2.caption(f"Nesse dia, a previsão mais próxima do real foi: **{melhor}**.")

# Desempenho -------------------------------------------------------------------------------------
st.subheader("Desempenho no teste (2019 até hoje)")
met = dados.ml_metricas(int(ex["id"]), produto, horizonte)
geral = met[met["ano"].isna()].set_index("modelo")
xgb, ing = geral.loc["xgboost"], geral.loc["ingenuo"]
m1, m2, m3, m4 = st.columns(4)
m1.metric("Erro médio do XGBoost", brl(xgb["mae"]), help="MAE: média do erro absoluto, em R$/saca.")
m2.metric("Erro médio do ingênuo", brl(ing["mae"]))
m3.metric("XGBoost vs ingênuo", pct(1 - xgb["mae_rel_ingenuo"]),
          "melhor" if xgb["mae_rel_ingenuo"] < 1 else "pior", delta_color="normal" if xgb["mae_rel_ingenuo"] < 1 else "inverse",
          help="Quanto o XGBoost erra a menos (+) ou a mais (−) que o ingênuo.")
m4.metric("Acerto da direção (sobe/desce)", f"{xgb['acerto_direcao']:.1f}%".replace(".", ","), help="Ao acaso seria ~50%.")

por_ano = met[met["ano"].notna()].pivot(index="ano", columns="modelo", values="mae_rel_ingenuo")
fig = go.Figure()
fig.add_hline(y=1, line_width=1.5, line_color=estilo.tinta("muted"),
              annotation_text="ingênuo", annotation_position="bottom left",
              annotation_font_color=estilo.tinta("muted"))
fig.add_trace(go.Scatter(x=por_ano.index.astype(int), y=por_ano["xgboost"], name="XGBoost", mode="lines+markers",
                         line=dict(color=estilo.cor("xgboost"), width=2), marker=dict(size=8),
                         hovertemplate="%{x}: %{y:.3f}<extra>XGBoost</extra>"))
estilo.mostrar(estilo.layout(fig, "erro ÷ erro do ingênuo", altura=300, hover="closest"))
st.caption("Abaixo de 1 = o XGBoost errou menos que a previsão ingênua naquele ano.")
with st.expander("Ver todas as métricas"):
    tabela = geral.reset_index()[["modelo", "mae", "rmse", "mape", "acerto_direcao", "mae_rel_ingenuo"]]
    tabela["modelo"] = tabela["modelo"].map({"ingenuo": "Ingênuo", "sazonal": "Sazonal", "xgboost": "XGBoost"})
    st.dataframe(tabela, hide_index=True, width="stretch", column_config={
        "mae": st.column_config.NumberColumn("MAE (R$)", format="%.3f"),
        "rmse": st.column_config.NumberColumn("RMSE (R$)", format="%.3f"),
        "mape": st.column_config.NumberColumn("MAPE (%)", format="%.2f"),
        "acerto_direcao": st.column_config.NumberColumn("acerto de direção (%)", format="%.1f"),
        "mae_rel_ingenuo": st.column_config.NumberColumn("MAE ÷ ingênuo", format="%.3f"),
    })

# O que o modelo usa ----------------------------------------------------------------------------
st.subheader("O que o modelo mais usa")
imp = dados.ml_importancia(int(ex["id"]), produto, horizonte).head(10)[::-1]
fig = go.Figure(go.Bar(x=imp["ganho_pct"], y=[nome_feature(f) for f in imp["feature"]], orientation="h",
                       marker_color=estilo.cor("xgboost"), hovertemplate="%{x:.1f}% do ganho<extra></extra>"))
estilo.mostrar(estilo.layout(fig, altura=360, hover="closest"))
st.caption("Participação de cada variável no ganho total das árvores (média dos modelos do teste).")

# Ficha do modelo -------------------------------------------------------------------------------
st.subheader("Ficha do modelo")
p = ex["parametros"]["xgboost"]
st.markdown(f"""
O modelo é um **XGBoost**: uma soma de muitas árvores de decisão pequenas, em que cada nova árvore
tenta corrigir o erro das anteriores. Ele prevê a **variação percentual** do preço, convertida depois em
R$. Árvores não conseguem prever valores maiores que os que viram no treino, e o preço atual é o mais
alto da série; por isso prever a variação funciona melhor.

Escolhi os parâmetros **antes** do experimento, com uma configuração conservadora para dados de mercado,
que têm muito ruído. Não fiz otimização: isso estava fora do escopo e poderia fazer o modelo "decorar"
os anos de teste.

| Parâmetro | Valor | O que faz | Por que este valor |
|---|---|---|---|
| Número de árvores (`n_estimators`) | **{p['n_estimators']}** | Quantas árvores são somadas | Com aprendizado lento, muitas árvores pequenas acumulam o padrão aos poucos |
| Profundidade (`max_depth`) | **{p['max_depth']}** | Quantas "perguntas" cada árvore faz | Árvores rasas captam relações simples e não decoram o ruído |
| Taxa de aprendizado (`learning_rate`) | **{p['learning_rate']}** | Quanto cada árvore corrige do erro | Passos pequenos (3%) generalizam melhor que passos grandes |
| Amostra de dias (`subsample`) | **{p['subsample']}** | Cada árvore vê {p['subsample']:.0%} dos dias, sorteados | Variedade entre as árvores reduz o sobreajuste |
| Amostra de variáveis (`colsample_bytree`) | **{p['colsample_bytree']}** | Cada árvore vê {p['colsample_bytree']:.0%} das variáveis | Evita depender de uma única variável |
| Peso mínimo da folha (`min_child_weight`) | **{p['min_child_weight']}** | Mínimo de dados para criar uma regra | Não cria regra para poucos dias atípicos |

**Como treinei e testei:** validação *walk-forward* ano a ano. Para cada ano de
{ex['parametros']['primeiro_ano_teste']} até hoje, treino um modelo novo só com os anos anteriores e
testo naquele ano. São 8 anos × 2 produtos × 2 horizontes = **32 modelos** no teste, mais 4 modelos
treinados com todo o histórico para a previsão atual. O clima entra com 5 dias de atraso (o que a NASA
disponibiliza no dia), e o trecho em que a soja ficou congelada na fonte foi excluído.
""")
st.caption(f"Execução #{ex['id']} em {ex['criada_em']:%d/%m/%Y %H:%M} ({ex['ambiente']}), "
           f"dados de {ex['dataset_inicio']:%d/%m/%Y} a {ex['dataset_fim']:%d/%m/%Y}.")

# Previsões diárias passadas -------------------------------------------------------------------
st.subheader("Previsões feitas a cada dia")
hist = dados.ml_historico_futuro(produto, horizonte)
if hist.empty:
    st.caption("Ainda não há histórico.")
else:
    hist = hist.assign(erro=hist["prev_xgboost"] - hist["preco_real"],
                       dentro=[None if pd.isna(r) else ("✅ sim" if i <= r <= s else "❌ não")
                               for r, i, s in zip(hist["preco_real"], hist["prev_xgboost_inf"], hist["prev_xgboost_sup"])])
    st.dataframe(
        hist[["data", "data_alvo", "preco", "prev_xgboost", "prev_xgboost_inf", "prev_xgboost_sup", "preco_real", "erro", "dentro"]],
        hide_index=True, width="stretch",
        column_config={
            "data": st.column_config.DateColumn("feita em", format="DD/MM/YYYY"),
            "data_alvo": st.column_config.DateColumn("para", format="DD/MM/YYYY"),
            "preco": st.column_config.NumberColumn("preço no dia", format="R$ %.2f"),
            "prev_xgboost": st.column_config.NumberColumn("previsto", format="R$ %.2f"),
            "prev_xgboost_inf": st.column_config.NumberColumn("faixa (mín.)", format="R$ %.2f"),
            "prev_xgboost_sup": st.column_config.NumberColumn("faixa (máx.)", format="R$ %.2f"),
            "preco_real": st.column_config.NumberColumn("real", format="R$ %.2f"),
            "erro": st.column_config.NumberColumn("erro", format="%+.2f"),
            "dentro": "real dentro da faixa?",
        },
    )
    st.caption("O preço real aparece quando a data-alvo chega e a coleta diária grava o valor.")
